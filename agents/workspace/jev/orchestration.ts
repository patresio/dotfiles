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
  complexitySource?: ComplexitySource;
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

export function planOrchestration(i: { task?: string; complexity?: string; complexitySource?: ComplexitySource; prompt?: string; scope?: string[]; herdr?: boolean }): Plan {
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
    reason: `${i.task ?? "demanda"}${i.complexity ? `/${i.complexity}` : ""}${i.complexitySource ? ` [${i.complexitySource}]` : ""}${sensitive ? ", área sensível" : ""}`,
    complexitySource: i.complexitySource,
    roles: [...new Set(roles)],
    maxWorkers: workers,
  };
}

// ---- Roteamento híbrido de complexidade --------------------------------------------------------------------------
// 1) Claramente simples ou claramente complexo: decisão determinística, sem chamada de modelo.
// 2) Ambíguo: o `complexity_judge` do JEV (perfil standard) desempata, com timeout e limite de entrada próprios.
// 3) Juiz indisponível, em shadow/off, com baixa confiança ou lento: fallback determinístico e conservador, sempre rastreado.
export type ComplexitySource = "deterministic" | "judge" | "fallback";
export type ComplexityRoute = { complexity: string; source: ComplexitySource; tier: "simple" | "complex" | "ambiguous"; sensitive: boolean; judgeStatus?: string; latencyMs?: number };
export type ComplexityJudge = (request: string) => Promise<{ label: string; applied: boolean; status: string; latencyMs: number } | null>;
const LABELS = new Set(["trivial", "simple", "normal", "complex", "very_complex"]);

// Área sensível nunca fica abaixo de `normal`, em qualquer adaptador (Pi e hooks) e qualquer que seja a fonte.
export function clampSensitive(label: string, sensitive: boolean): string {
  return sensitive && ["trivial", "simple"].includes(label) ? "normal" : label;
}

export function triage(prompt: string, scope: string[] = []): { tier: ComplexityRoute["tier"]; sensitive: boolean; signals: number } {
  const groups = partitionScope(scope).length;
  const sensitive = SENSITIVE.test(prompt);
  // doc-sync sozinho (mencionar README) não torna um pedido ambíguo.
  const skills = SKILL_HINTS.filter(([re, name]) => name !== "doc-sync" && re.test(prompt)).length;
  const signals = [prompt.length > 200, (prompt.match(/;|,| e | and /g) ?? []).length >= 3, groups >= 2, sensitive, skills >= 1].filter(Boolean).length;
  const conj = (prompt.match(/;|,| e | and /g) ?? []).length;
  if (groups >= 3 || signals >= 3 || (sensitive && signals >= 2)) return { tier: "complex", sensitive, signals };
  if (signals === 0 && prompt.length <= 110 && conj <= 1) return { tier: "simple", sensitive, signals };
  return { tier: "ambiguous", sensitive, signals };
}

export async function resolveComplexity(i: { prompt: string; scope?: string[] }, judge?: ComplexityJudge, timeoutMs = 3500): Promise<ComplexityRoute> {
  const t = triage(i.prompt, i.scope);
  if (t.tier === "simple") return { complexity: "simple", source: "deterministic", ...t };
  if (t.tier === "complex") return { complexity: "complex", source: "deterministic", ...t };
  // Fallback conservador: sensível ou com 2+ sinais assume `normal` (orquestra); caso contrário `simple` (direto).
  const fallback = t.sensitive || t.signals >= 2 ? "normal" : "simple";
  if (!judge) return { complexity: fallback, source: "fallback", judgeStatus: "unavailable", ...t };
  try {
    const r = await Promise.race([judge(i.prompt), new Promise<null>((res) => setTimeout(() => res(null), timeoutMs))]);
    if (!r) return { complexity: fallback, source: "fallback", judgeStatus: "timeout", ...t };
    if (r.applied && LABELS.has(r.label)) {
      // Área sensível nunca é rebaixada abaixo de `normal` por um juiz.
      const label = clampSensitive(r.label, t.sensitive);
      return { complexity: label, source: "judge", judgeStatus: r.status, latencyMs: r.latencyMs, ...t };
    }
    return { complexity: fallback, source: "fallback", judgeStatus: r.status, latencyMs: r.latencyMs, ...t };
  } catch {
    return { complexity: fallback, source: "fallback", judgeStatus: "error", ...t };
  }
}

export function describePlan(p: Plan): string {
  const parts = [`orquestracao=${p.mode} (${p.reason})`];
  if (p.mode === "orchestrate") {
    parts.push(`papeis: ${p.roles.join(" → ")}; workers<=${p.maxWorkers}${p.groups.length > 1 ? ` (grupos de escopo: ${p.groups.map((g) => g[0]).join(", ")})` : ""}`);
    parts.push(`skills: ${p.skills.join(", ")}`);
    if (p.independentReview) parts.push("revisão independente obrigatória (team-delegate)");
    parts.push(p.herdr ? "workers visíveis: herdr-delegate; um por worktree" : "sem Herdr: use subagent síncrono (nunca async)");
    parts.push("trabalho de vários passos segue o caminho único por documento: Modo Especificação (/especificar) e depois Modo Execução (/executar-doc: jev-run docs-plan e docs-dispatch). Sem documento, e só então, conduza como coordenador (skill orchestrate): worker único = `subagent` agent worker com `async: false` explícito; paralelos ou visíveis = `herdr-delegate` pelo bash; o agente `orchestrator` só no /orquestrar; não rode plan.mjs com complexidade inventada; decisão final é do gate jev-decide deliver");
  }
  return parts.join(" | ");
}
