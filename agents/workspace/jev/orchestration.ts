// Planejador determinístico de orquestração: dado o tipo da demanda, a complexidade e o escopo, decide se o
// orquestrador entra, quais papéis e skills usar e quantos workers cabem. Sem modelo e sem efeitos: o hook do JEV
// injeta o resultado como aviso e o agente `orchestrator` executa. Nada aqui concede permissão.

export type Plan = {
  mode: "direct" | "orchestrate";
  reason: string;
  roles: string[];
  skills: string[];
  groups: string[][];
  maxWorkers: number;
  independentReview: boolean;
  herdr: boolean;
};

export const MAX_WORKERS = 4;
const SENSITIVE = /(seguran|autoriz|permiss|tenant|schema|migra[cç]|credencia|token|auth|lgpd|criptograf|rls\b)/i;
const SKILL_HINTS: Array<[RegExp, string]> = [
  [/(document|readme|adr\b|spec\b|prd\b|hld|lld)/i, "doc-sync"],
  [/(refator|reorganiz|renomei|extrair|simplific)/i, "refactor-safe"],
  [/(pull request|\bpr\b|merge|branch)/i, "pr-flow"],
  [/(deploy|\bci\b|pipeline|docker|infra|release|workflow)/i, "devops-preflight"],
];

// Agrupa caminhos por área (dois primeiros segmentos): cada grupo pode ter um dono sem colidir com os outros.
export function partitionScope(paths: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const raw of paths) {
    const p = raw.replace(/^\.\//, "").replace(/\/+$/, "");
    if (!p) continue;
    const key = p.split("/").slice(0, 2).join("/");
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()];
}

// Toda tarefa enviada a um worker começa com este marcador: o worker executa e não reorquestra (evita recursão).
export const DELEGATED_MARKER = "[TAREFA DELEGADA]";

export function planOrchestration(i: { task?: string; complexity?: string; prompt?: string; scope?: string[]; herdr?: boolean }): Plan {
  const prompt = i.prompt ?? "";
  if (prompt.includes(DELEGATED_MARKER)) return { skills: [], groups: [], maxWorkers: 1, independentReview: false, herdr: !!i.herdr, mode: "direct", reason: "tarefa delegada: execute, não reorquestre", roles: [] };
  const groups = partitionScope(i.scope ?? []);
  const sensitive = SENSITIVE.test(prompt);
  const skills = SKILL_HINTS.filter(([re]) => re.test(prompt)).map(([, s]) => s);
  const base = { skills: [...new Set([...skills, "completion-judge"])], groups, maxWorkers: 1, independentReview: sensitive, herdr: !!i.herdr };
  const direct = (reason: string, roles: string[] = []): Plan => ({ ...base, mode: "direct", reason, roles });

  if (i.task === "research") return direct("pesquisa: sem entrega de código", ["researcher"]);
  if (i.task === "review") return { ...direct("revisão: sem alteração de código", ["reviewer"]), skills: ["review-pack"] };
  if (i.task === "mechanical") return direct("tarefa mecânica");

  const complex = /complex/.test(i.complexity ?? "");
  const moderate = ["normal", "moderate"].includes(i.complexity ?? "") || complex;
  // Sem classificação de complexidade (ponto do JEV em SHADOW/OFF), sinais determinísticos do pedido e do escopo.
  const signals = [prompt.length > 200, (prompt.match(/;|,| e | and /g) ?? []).length >= 3, groups.length >= 2, sensitive, skills.length >= 1].filter(Boolean).length;
  const estimated = !i.complexity && (i.task === "architecture" || groups.length >= 3 || signals >= 2);
  const work = ["implementation", "debugging", "architecture"].includes(i.task ?? "implementation");
  if (!((moderate && work) || (estimated && work))) return direct("demanda pequena: um agente resolve");

  const roles = ["orchestrator"];
  if (i.task === "architecture" || complex || sensitive) roles.push("architect");
  if (i.task === "debugging") roles.push("analyst");
  if (skills.includes("refactor-safe")) roles.push("refactorer");
  const workers = Math.max(1, Math.min(MAX_WORKERS, groups.length || 1));
  roles.push(...Array(workers).fill("worker"));
  if (skills.includes("doc-sync")) roles.push("doc-writer");
  roles.push("validator", "reviewer", "judge");
  if (skills.includes("devops-preflight")) roles.push("devops");
  if (skills.includes("pr-flow")) roles.push("pr-manager");
  return {
    ...base,
    mode: "orchestrate",
    reason: `${i.task ?? "demanda"}${i.complexity ? `/${i.complexity}` : ""}${sensitive ? ", área sensível" : ""}`,
    roles: [...new Set(roles)],
    maxWorkers: workers,
  };
}

export function describePlan(p: Plan): string {
  const parts = [`orquestracao=${p.mode} (${p.reason})`];
  if (p.mode === "orchestrate") {
    parts.push(`papeis: ${p.roles.join(" → ")}; workers<=${p.maxWorkers}${p.groups.length > 1 ? ` (grupos de escopo: ${p.groups.map((g) => g[0]).join(", ")})` : ""}`);
    parts.push(`skills: ${p.skills.join(", ")}`);
    if (p.independentReview) parts.push("revisão independente obrigatória (team-delegate)");
    parts.push(p.herdr ? "workers visíveis: herdr-delegate; um por worktree" : "sem Herdr: use subagent síncrono (nunca async)");
    parts.push("conduza você mesmo como coordenador (skill orchestrate): worker único = `subagent` agent worker com `async: false` explícito; paralelos ou visíveis = `herdr-delegate` pelo bash; o agente `orchestrator` só no /orquestrar; não rode plan.mjs com complexidade inventada; decisão final é do gate jev-decide deliver");
  }
  return parts.join(" | ");
}
