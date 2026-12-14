// Assistente de planejamento do orquestrador: detecta SINAIS de competência no pedido e no escopo e sugere agentes, skills,
// grupos de escopo disjuntos e a forma de delegar. Não classifica complexidade, não decide "direto vs orquestrar" e não
// concede permissão: a compreensão do pedido, do projeto, dos documentos e do trabalho em andamento é do orquestrador.
// Sem modelo e sem efeitos. Pedido simples (zero ou uma competência, sem área sensível nem referência a documento) não gera aviso.

export type Competency = { agent: string; skills: string[]; why: string };

export type Plan = {
  delegated: boolean;
  competencies: Competency[];
  sensitive: boolean;
  independentReview: boolean;
  documentRef: boolean;
  groups: string[][];
  maxWorkers: number;
  herdr: boolean;
  advice: boolean;
};

export const MAX_WORKERS = 4;

// Skills ESPECIALISTAS que acompanham cada sinal (as skills centrais de cada agente já vêm no frontmatter dele).
// Cada detector olha o texto do pedido e/ou os caminhos do escopo.
const DETECTORS: Array<{ id: string; agent: string; skills: string[]; text?: RegExp; path?: RegExp; sensitive?: boolean }> = [
  { id: "requisitos", agent: "spec-writer", skills: ["requirements-engineering", "docs"], text: /(requisit|\bprd\b|\breadme\b|documentar|especific|user stor|hist[óo]ria de usu|vis[ãa]o do produto|escopo)/i, path: /(^|\/)(docs?|specs?)\//i },
  { id: "arquitetura", agent: "architect", skills: ["software-architecture", "graph-investigation"], text: /(arquitetur|\badr\b|trade-?off|diagrama|contrato de api|desenho d[eo] (sistema|m[óo]dulo)|decis[ãa]o t[ée]cnica|limites? de m[óo]dulo)/i },
  { id: "backend", agent: "worker", skills: ["backend-engineering", "tdd"], text: /(\bapi\b|endpoint|backend|servi[çc]o|regra de neg[óo]cio|webhook|\bjob\b|server action|\brota\b|integra[çc][ãa]o com)/i, path: /(^|\/)(api|server|services?|backend|routes?)(\/|$)/i },
  { id: "banco", agent: "worker", skills: ["database-engineering"], text: /(banco de dados|\bschema\b|migra[çc]|\btabela|[íi]ndice|\bquery\b|\bsql\b|prisma|drizzle|postgres|constraint|backfill)/i, path: /(^|\/)(db|migrations?|prisma|drizzle|schema)(\/|$)/i, sensitive: true },
  { id: "seguranca", agent: "worker", skills: ["security-engineering"], text: /(seguran|autoriz|autentic|permiss|tenant|\blogin\b|senha|\btoken|segredo|credencia|\blgpd\b|vulnerab|[áa]rea administrativa|criptograf)/i, path: /(^|\/)(auth|middleware|security)(\/|$)/i, sensitive: true },
  { id: "frontend", agent: "frontend", skills: ["frontend-engineering", "unslop"], text: /(frontend|\bui\b|\bux\b|\btela\b|interface|componente|\bcss\b|layout|responsiv|visual|design|dashboard|landing|formul[áa]rio|p[áa]gina)/i, path: /(^|\/)(web|app|pages|components?|styles?|ui|frontend|public)(\/|$)|\.(tsx|jsx|css|scss|vue|svelte)$/i },
  { id: "qualidade", agent: "qa", skills: ["qa-engineering"], text: /(\bteste|cobertura|\be2e\b|regress|homologa|crit[ée]rios? de aceite|qualidade)/i, path: /(^|\/)(tests?|e2e|__tests__|spec)(\/|$)|\.(test|spec)\./i },
  { id: "entrega", agent: "devops", skills: ["delivery"], text: /(\bci\b|pipeline|docker|deploy|release|pull request|\bpr\b|\bmerge\b|github actions|integrar a branch)/i, path: /(^|\/)(\.github|docker|infra)(\/|$)|(^|\/)Dockerfile/i },
];

// Referência a documento, módulo ou lista de pendências: o orquestrador resolve com `jev-run docs-plan` antes de dimensionar.
const DOCUMENT_REF = /(\b(adr|prd|hld|lld|rfc|spec|doc)-?\d+\b|\bm\d{2}\b|pendente|terminar o|conclu[ií]r o|execut[ae] (a|o) |tudo (que|o que))/i;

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

// Toda tarefa enviada a um agente começa com este marcador: ele executa e não reorquestra (evita recursão).
export const DELEGATED_MARKER = "[TAREFA DELEGADA]";

function detect(prompt: string, paths: string[]): Array<Competency & { sensitive: boolean; id: string }> {
  const out: Array<Competency & { sensitive: boolean; id: string }> = [];
  for (const d of DETECTORS) {
    const byText = d.text?.test(prompt);
    const hit = paths.find((p) => d.path?.test(p));
    if (byText || hit) out.push({ id: d.id, agent: d.agent, skills: d.skills, sensitive: !!d.sensitive, why: byText ? "pedido" : `escopo: ${hit}` });
  }
  return out;
}

export function planOrchestration(i: { prompt?: string; scope?: string[]; herdr?: boolean }): Plan {
  const prompt = i.prompt ?? "";
  const herdr = !!i.herdr;
  if (prompt.includes(DELEGATED_MARKER)) return { delegated: true, competencies: [], sensitive: false, independentReview: false, documentRef: false, groups: [], maxWorkers: 1, herdr, advice: false };
  const scope = i.scope ?? [];
  const found = detect(prompt, scope);
  const sensitive = found.some((f) => f.sensitive);
  const groups = partitionScope(scope);
  const documentRef = DOCUMENT_REF.test(prompt);
  const agents = new Set(found.map((f) => f.agent));
  // Aviso só quando há algo a mais que um agente fazendo uma coisa: várias competências, área sensível, documento ou várias áreas.
  const advice = documentRef || sensitive || agents.size >= 2 || groups.length >= 2;
  return {
    delegated: false,
    competencies: found.map(({ agent, skills, why }) => ({ agent, skills, why })),
    sensitive,
    independentReview: sensitive,
    documentRef,
    groups,
    maxWorkers: Math.max(1, Math.min(MAX_WORKERS, groups.length || agents.size || 1)),
    herdr,
    advice,
  };
}

// Delegações sugeridas: uma por grupo de escopo (competências detectadas pelos próprios caminhos; sem sinal, `worker`).
// Funciona sem Herdr (subagent nativo em primeiro plano); com Herdr, workers paralelos visíveis em worktrees próprias.
export type Delegation = { owner: string[]; agent: string; skills: string[]; via: "herdr" | "subagent" };
export function delegationsFor(plan: Plan): Delegation[] {
  const via = plan.herdr ? "herdr" : "subagent";
  if (plan.groups.length) {
    return plan.groups.slice(0, plan.maxWorkers).map((g) => {
      const hits = detect("", g);
      const first = hits[0];
      return { owner: g, agent: first?.agent ?? "worker", skills: [...new Set(hits.flatMap((h) => h.skills))], via };
    });
  }
  return plan.competencies.slice(0, plan.maxWorkers).map((c) => ({ owner: [], agent: c.agent, skills: c.skills, via }));
}

export function describePlan(p: Plan): string {
  if (p.delegated) return "tarefa delegada: execute, não reorquestre";
  if (!p.advice) return "sem sinais que exijam coordenação: faça direto, com as skills que o trabalho pedir";
  const parts = ["SINAIS (sugestão; a compreensão do pedido, do projeto e dos documentos decide)"];
  if (p.competencies.length) parts.push(`competências: ${p.competencies.map((c) => `${c.agent}[${c.skills.join("+")}]`).join(", ")}`);
  if (p.documentRef) parts.push("há referência a documento/módulo/pendência: resolva com `jev-run docs-plan`/`docs-deps` (skill docs) antes de dividir; não peça IDs ao proprietário");
  if (p.groups.length > 1) parts.push(`áreas de escopo disjuntas: ${p.groups.map((g) => g[0]).join(", ")} (até ${p.maxWorkers} em paralelo, uma worktree cada)`);
  if (p.independentReview) parts.push("área sensível (segurança/autorização/tenant/schema): pede revisão independente (team-delegate review) antes de entregar");
  parts.push(p.herdr ? "paralelo visível: herdr-delegate; um escritor por worktree" : "sem Herdr: subagent nativo em primeiro plano (nunca async)");
  parts.push("em cada tarefa delegada, nomeie as skills especialistas sugeridas");
  return parts.join(" | ");
}
