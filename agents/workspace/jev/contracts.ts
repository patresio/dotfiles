// Contratos de decisão do JEV (12 novos; os 4 primeiros pontos vivem em decision-layer.ts:
// task_classification = Intent Router, skill_selection = Skill Selector,
// doc_relevance = Context Selector, doc_inconsistency = Documentation Judge).
//
// Cada contrato define: entrada mínima, UMA pergunta atômica, rótulos, fallback determinístico,
// política de aplicação, evento de runtime e a métrica que o torna mensurável.
// Regra de segurança: o piso determinístico (`floor`) tem precedência. O JEV só pode ESCALAR
// a severidade; nunca rebaixar abaixo do que o código determinístico já provou.
import { DecisionLayer, resolvePoint, sanitize, tokens, validateChoice, type Decision, type PointId } from "./decision-layer.ts";

export type Risk = "none" | "low" | "medium" | "high";
export type RuntimeEvent = "SessionStart" | "UserPromptSubmit" | "Delegation" | "Investigation" | "PostEdit" | "Compaction" | "Validation" | "Stop";

export type Contract<I = any> = {
  id: PointId;
  title: string;
  event: RuntimeEvent;
  instructions: string;
  criteria: Record<string, string>;
  // Ordem crescente de severidade; habilita `floor`. Sem rank, não há piso.
  rank?: readonly string[];
  // Entrada mínima já sanitizada: o que sai para o JEV.
  state(input: I, maxChars: number): Record<string, unknown>;
  deterministic(input: I): string;
  floor?(input: I): string | null;
  // Entrada em que o JEV nem é consultado (a regra determinística basta).
  short?(input: I): { value: string; reason: string } | null;
  apply: { effect: string; mechanism: string; reversible: boolean; risk: Risk; limitation?: string };
  metric: string;
};

const labelsOf = (c: Contract) => Object.keys(c.criteria);
const list = (xs: string[] | undefined, n: number, each: number) => (xs ?? []).slice(0, n).map((x) => sanitize(String(x), each, "head"));
const spread = (length: number, limit: number) => {
  if (length === 0 || limit <= 0) return new Set<number>();
  if (length <= limit) return new Set(Array.from({ length }, (_, i) => i));
  if (limit === 1) return new Set([length - 1]);
  return new Set(Array.from({ length: limit }, (_, i) => Math.round(i * (length - 1) / (limit - 1))));
};

const TEST_FILE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.py$/;
const SOURCE_FILE = /\.(py|tsx?|jsx?)$/;
const SECURITY_PATH = /(auth|permission|tenant|membership|session|csrf|security|credential|secret|invite)/i;
const MIGRATION_PATH = /(^|\/)migrations?\//i;

export function diffFloor(files: string[]): string | null {
  if (files.some((f) => SECURITY_PATH.test(f) && !TEST_FILE.test(f))) return "security_sensitive";
  if (files.some((f) => MIGRATION_PATH.test(f))) return "schema_change";
  const src = files.filter((f) => SOURCE_FILE.test(f) && !TEST_FILE.test(f));
  if (src.length && !files.some((f) => TEST_FILE.test(f))) return "needs_tests";
  return null;
}

const severity = (c: Contract, v: string) => (c.rank ? c.rank.indexOf(v) : -1);

export const CONTRACTS: Record<string, Contract> = {
  agent_router: {
    id: "agent_router",
    title: "Agent Router",
    event: "UserPromptSubmit",
    instructions: "Which agent setup suits this request best?",
    criteria: {
      claude_direct: "Claude Code alone can do it directly; delegation would only add overhead.",
      codex_review: "An independent read-only review or backend-focused second opinion adds value.",
      grok_investigate: "Broad read-only code search or investigation across many files is the main work.",
      team_parallel: "The request has clearly independent parts that can run in parallel in separate worktrees.",
    },
    state: (i: { request: string }, m) => ({ request: sanitize(i.request, m, "both") }),
    deterministic: () => "claude_direct",
    apply: { effect: "advisory-context", mechanism: "additionalContext sugerindo team-delegate (script existente)", reversible: true, risk: "low" },
    metric: "taxa de sugestões seguidas por team-delegate na mesma sessão",
  },
  model_router: {
    id: "model_router",
    title: "Model Router",
    event: "UserPromptSubmit",
    instructions: "Choose the minimum model tier that should reliably complete this request.",
    criteria: { fast: "A lightweight model suffices.", main: "The normal development model is appropriate.", deep: "A stronger reasoning model is justified." },
    state: (i: { request: string }, m) => ({ request: sanitize(i.request, m, "both") }),
    deterministic: () => "main",
    apply: { effect: "record-only", mechanism: "nenhum", reversible: true, risk: "none", limitation: "Claude Code, Codex e Grok não permitem trocar o modelo da sessão por hook; só registramos a recomendação." },
    metric: "concordância entre tier sugerido e modelo efetivamente usado (transcrição)",
  },
  reasoning_router: {
    id: "reasoning_router",
    title: "Reasoning Router",
    event: "UserPromptSubmit",
    instructions: "How much reasoning effort does this request need?",
    criteria: { low: "Mechanical or trivial.", medium: "Ordinary engineering work.", high: "Subtle correctness, design trade-offs or high uncertainty." },
    state: (i: { request: string }, m) => ({ request: sanitize(i.request, m, "both") }),
    deterministic: () => "medium",
    apply: { effect: "record-only", mechanism: "nenhum", reversible: true, risk: "none", limitation: "Esforço de raciocínio é configuração de sessão; hooks não o alteram." },
    metric: "concordância entre esforço sugerido e configurado",
  },
  memory_retrieval: {
    id: "memory_retrieval",
    title: "Memory Retrieval",
    event: "SessionStart",
    instructions: "Is this stored memory entry needed to carry out the task correctly?",
    criteria: { relevant: "The task depends on, or would be done wrongly without, this remembered fact.", not_relevant: "The entry is unrelated to the task." },
    state: (i: { task: string; title: string; summary: string }, m) => ({ task: sanitize(i.task, 600, "both"), memory: { title: sanitize(i.title, 120, "head"), summary: sanitize(i.summary, Math.min(m, 600), "head") } }),
    deterministic: (i: { task: string; title: string; summary: string }) => {
      const t = tokens(i.task);
      let hits = 0;
      for (const w of tokens(`${i.title} ${i.summary}`)) if (t.has(w)) hits += 1;
      return hits >= 2 ? "relevant" : "not_relevant";
    },
    apply: { effect: "memory-pointers", mechanism: "additionalContext com caminhos das memórias relevantes (não o conteúdo)", reversible: true, risk: "low" },
    metric: "memórias apontadas que foram de fato lidas (Read) na sessão",
  },
  tool_result_filter: {
    id: "tool_result_filter",
    title: "Tool Result Filter",
    event: "Compaction",
    instructions: "How should this old tool result be handled to preserve what is needed to continue?",
    criteria: { keep: "Exact output is still needed.", summarize: "Too large to keep, but holds findings or outcomes worth a summary.", elide: "Stale, duplicated or trivially reproducible." },
    rank: ["elide", "summarize", "keep"],
    state: (i: { tool: string; chars: number; isError: boolean; excerpt: string }, m) => ({ tool: i.tool, chars: i.chars, isError: i.isError, excerpt: sanitize(i.excerpt, m, "both") }),
    deterministic: (i: { chars: number; isError: boolean }) => (i.isError ? "keep" : i.chars > 8000 ? "summarize" : "keep"),
    floor: (i: { isError: boolean }) => (i.isError ? "keep" : null),
    apply: { effect: "record-only", mechanism: "nenhum", reversible: true, risk: "none", limitation: "Hooks do Claude/Codex/Grok não reescrevem resultado de ferramenta nativa nem controlam a compactação; só registramos." },
    metric: "tokens que o filtro teria evitado (chars em elide/summarize)",
  },
  complexity_judge: {
    id: "complexity_judge",
    title: "Complexity Judge",
    event: "UserPromptSubmit",
    instructions: "How complex is it to complete this request correctly?",
    criteria: { trivial: "Mechanical and local.", simple: "Small change, obvious implementation.", normal: "Several related steps.", complex: "Interactions, trade-offs, multiple components.", very_complex: "Architecture, distributed behavior, high uncertainty." },
    state: (i: { request: string }, m) => ({ request: sanitize(i.request, m, "both") }),
    deterministic: () => "normal",
    apply: { effect: "advisory-context", mechanism: "additionalContext (planejar antes de editar se complex+)", reversible: true, risk: "low" },
    metric: "correlação entre complexidade sugerida e nº de edições/tentativas da tarefa",
  },
  diff_triage: {
    id: "diff_triage",
    title: "Diff Triage",
    event: "PostEdit",
    instructions: "Classify the risk class of this change set from its file paths and size alone.",
    criteria: {
      routine: "Low-risk change with no sensitive area.",
      needs_tests: "Behavior changes in source files without accompanying tests.",
      schema_change: "Touches database schema, migrations or data contracts.",
      security_sensitive: "Touches authentication, authorization, tenancy, sessions, secrets or personal data handling.",
    },
    rank: ["routine", "needs_tests", "schema_change", "security_sensitive"],
    // Só caminhos e contagens saem; nunca o conteúdo do diff.
    state: (i: { files: string[]; added: number; removed: number }) => ({ files: list(i.files, 40, 160), added: i.added, removed: i.removed }),
    deterministic: (i: { files: string[] }) => diffFloor(i.files) ?? "routine",
    floor: (i: { files: string[] }) => diffFloor(i.files),
    apply: { effect: "review-route", mechanism: "additionalContext pós-edição: revisão independente/testes conforme a classe", reversible: true, risk: "low" },
    metric: "alterações security_sensitive encaminhadas para revisão antes do encerramento",
  },
  scope_guard: {
    id: "scope_guard",
    title: "Scope Guard",
    event: "PostEdit",
    instructions: "Given the task goal and its declared scope, is this edited file within what the task needs?",
    criteria: { in_scope: "Inside the declared scope paths (already decided before you are asked).", adjacent: "Outside the declared scope paths but a natural companion of the same change: its test, migration, type, fixture or doc.", out_of_scope: "Outside the declared scope paths and unrelated to the stated goal." },
    rank: ["in_scope", "adjacent", "out_of_scope"],
    state: (i: { goal: string; scope: string[]; file: string }, m) => ({ goal: sanitize(i.goal, Math.min(m, 600), "both"), declaredScope: list(i.scope, 20, 120), file: sanitize(i.file, 200, "head") }),
    deterministic: () => "out_of_scope",
    short: (i: { scope: string[]; file: string }) => {
      if (!i.scope?.length) return { value: "in_scope", reason: "sem escopo declarado: nada a afirmar" };
      return inDeclaredScope(i) ? { value: "in_scope", reason: "casa com o escopo declarado" } : null;
    },
    // Piso determinístico: "in_scope" significa estar nos caminhos declarados. Um arquivo fora deles nunca é in_scope,
    // seja qual for a resposta do classificador; só pode ser adjacente ou fora do escopo (o efeito só escala out_of_scope).
    floor: (i: { scope: string[]; file: string }) => (i.scope?.length && !inDeclaredScope(i) ? "adjacent" : undefined),
    apply: { effect: "scope-advisory", mechanism: "additionalContext + registro; nunca bloqueia (bloqueio é permissão, não decisão probabilística)", reversible: true, risk: "low" },
    metric: "edições fora do escopo sinalizadas e depois revertidas/justificadas",
  },
  completion_judge: {
    id: "completion_judge",
    title: "Completion Judge",
    event: "Stop",
    instructions: "Given the criteria, changed files and passing evidence, is every criterion demonstrably met? If evidence is missing, stale or failed, or the provided context reports omissions that may matter, choose unverified; do not infer a gap from unseen material.",
    criteria: { complete: "Every criterion is covered by the change and by passing evidence recorded after the last edit.", incomplete: "At least one criterion is not covered by the change or by any evidence.", unverified: "Evidence is missing, stale or failing." },
    rank: ["complete", "incomplete", "unverified"],
    // Metadados e conteúdo respeitam o orçamento do classificador. O piso determinístico
    // ainda recebe todos os caminhos; o contexto semântico informa explicitamente omissões.
    state: (i: { goal: string; criteria: string[]; evidence: string[]; staleEvidence?: boolean; latestFailed?: boolean; evidenceDiffHash?: string; diffHash?: string; changes?: Array<{ file: string; added: number; removed: number; excerpt?: string }> }, m) => {
      const changes = i.changes ?? [];
      const sourceCriteria = i.criteria ?? [];
      const sourceEvidence = i.evidence ?? [];
      const criteria = list(sourceCriteria, 12, 200);
      const evidence = list(sourceEvidence, 12, 200);
      const state: Record<string, any> = {
        goal: sanitize(i.goal, 300, "both"),
        criteria,
        changedFileCount: changes.length,
        files: [],
        representativeDiff: [],
        evidence,
        evidenceStatus: i.latestFailed ? "failed" : i.staleEvidence || (i.evidenceDiffHash !== undefined && i.evidenceDiffHash !== i.diffHash) ? "stale" : evidence.length ? "present" : "missing",
        context: {
          maxInputChars: m,
          complete: true,
          omitted: {
            criteria: Math.max(0, sourceCriteria.length - criteria.length) + sourceCriteria.filter((x) => String(x).length > 200).length,
            evidence: Math.max(0, sourceEvidence.length - evidence.length) + sourceEvidence.filter((x) => String(x).length > 200).length,
            files: 0,
            excerpts: 0,
            goal: false,
          },
        },
      };
      const length = () => JSON.stringify(state).length;
      const fits = () => length() <= m;

      // Evidências e objetivo são limitados depois dos critérios, que não podem desaparecer
      // silenciosamente. Se critérios sozinhos não cabem, o classificador não será chamado.
      while (!fits() && state.evidence.length) {
        state.evidence.pop();
        state.context.omitted.evidence += 1;
      }
      while (!fits() && state.goal.length > 0) {
        state.goal = state.goal.slice(0, Math.floor(state.goal.length / 2));
        state.context.omitted.goal = true;
      }
      if (!fits()) {
        return {
          changedFileCount: changes.length,
          context: {
            maxInputChars: m,
            complete: false,
            reason: "budget",
            omitted: { criteria: sourceCriteria.length, evidence: sourceEvidence.length, files: changes.length, excerpts: changes.filter((c) => c.excerpt).length },
          },
        };
      }

      for (let limit = Math.min(20, changes.length); limit >= 0; limit -= 1) {
        const indexes = spread(changes.length, limit);
        state.files = changes.filter((_, index) => indexes.has(index)).map((c) => ({ file: sanitize(c.file, 160, "both"), added: c.added, removed: c.removed }));
        state.context.omitted.files = changes.length - state.files.length;
        if (fits()) break;
      }
      const presented = new Set(state.files.map((f: any) => f.file));
      const sampled = changes.filter((c) => c.excerpt && presented.has(sanitize(c.file, 160, "both")));
      const excerptChars = Math.max(80, Math.floor(m / 48));
      const excerptCount = changes.filter((c) => c.excerpt).length;
      for (let limit = Math.min(20, sampled.length); limit >= 0; limit -= 1) {
        const indexes = spread(sampled.length, limit);
        state.representativeDiff = sampled.filter((_, index) => indexes.has(index)).map((c) => ({ file: sanitize(c.file, 160, "both"), addedLines: sanitize(c.excerpt!, excerptChars, "head") }));
        state.context.omitted.excerpts = excerptCount - state.representativeDiff.length;
        if (fits()) break;
      }
      state.context.complete = Object.values(state.context.omitted).every((value: any) => value === false || value === 0);
      return state;
    },
    deterministic: (i: { evidence: string[]; staleEvidence: boolean; latestFailed?: boolean }) => (!i.evidence?.length || i.staleEvidence || i.latestFailed ? "unverified" : "complete"),
    floor: (i: { evidence: string[]; staleEvidence: boolean; latestFailed?: boolean }) => (!i.evidence?.length || i.staleEvidence || i.latestFailed ? "unverified" : null),
    // Sem critério de aceite declarado não há o que cobrir: o JEV não é consultado e vale a regra determinística.
    short: (i: { criteria: string[]; evidence: string[]; staleEvidence: boolean; latestFailed?: boolean }) =>
      i.criteria?.length ? null : { value: !i.evidence?.length || i.staleEvidence || i.latestFailed ? "unverified" : "complete", reason: "sem critérios de aceite declarados: só evidência" },
    apply: { effect: "stop-gate", mechanism: "Stop hook (evaluateDelivery): barra no máx. 2 continuações por tarefa; respeita stop_hook_active; jev-decide deliver devolve o veredito como código de saída", reversible: true, risk: "low" },
    metric: "conclusões sem evidência ou com critério descoberto barradas; retrabalho após 'complete'",
  },
  design_judge: {
    id: "design_judge",
    title: "Design Judge",
    event: "PostEdit",
    instructions: "Does this UI change follow the design system instead of introducing raw values or duplicated components?",
    criteria: { consistent: "Uses design-system tokens and existing components.", raw_values: "Introduces raw colors, sizes or ad-hoc styles.", duplicate_component: "Recreates a component the design system already provides." },
    rank: ["consistent", "raw_values", "duplicate_component"],
    state: (i: { files: string[]; addedLines: string[] }, m) => ({ files: list(i.files, 20, 160), addedLines: list(i.addedLines, 30, 160).join("\n").slice(0, m) }),
    deterministic: (i: { addedLines: string[] }) => (i.addedLines?.some((l) => /#[0-9a-fA-F]{3,8}\b/.test(l)) ? "raw_values" : "consistent"),
    floor: (i: { addedLines: string[] }) => (i.addedLines?.some((l) => /#[0-9a-fA-F]{3,8}\b/.test(l)) ? "raw_values" : null),
    apply: { effect: "record-only", mechanism: "nenhum", reversible: true, risk: "none", limitation: "Sem conjunto rotulado nem catálogo do design system: fica em SHADOW." },
    metric: "violações de tokens detectadas por mudança de UI",
  },
  session_learning: {
    id: "session_learning",
    title: "Session Learning",
    event: "Stop",
    instructions: "Does this session outcome contain a confirmed, reusable lesson worth saving?",
    criteria: { save_lesson: "A non-obvious, verified fact, decision or pitfall useful to future sessions.", ignore: "Routine work, unverified claims or facts already derivable from code and git." },
    state: (i: { goal: string; outcome: string; evidence: string[] }, m) => ({ goal: sanitize(i.goal, 400, "both"), outcome: sanitize(i.outcome, m, "both"), evidence: list(i.evidence, 8, 160) }),
    deterministic: () => "ignore",
    apply: { effect: "lesson-candidate", mechanism: "grava candidato em lessons-candidates.jsonl; promoção ao Second Brain exige confirmação", reversible: true, risk: "low" },
    metric: "candidatos promovidos ao Second Brain / candidatos gerados",
  },
  incident_triage: {
    id: "incident_triage",
    title: "Incident Triage",
    event: "Validation",
    instructions: "What is the most likely class of this failed command?",
    criteria: {
      environment: "Missing tool, network, service down, path or environment problem.",
      flaky_test: "Intermittent or timing-dependent test failure.",
      code_defect: "Deterministic failure caused by the code under change.",
      data_or_fixture: "Missing or inconsistent test data, fixtures or migrations.",
      permission_or_policy: "Blocked by permissions, sandbox or policy.",
    },
    state: (i: { command: string; exitCode: number; tail: string }, m) => ({ command: sanitize(i.command, 200, "head"), exitCode: i.exitCode, outputTail: sanitize(i.tail, m, "tail") }),
    deterministic: (i: { tail: string }) =>
      /ECONNREFUSED|ENOTFOUND|command not found|No such file or directory|Cannot connect/i.test(i.tail) ? "environment"
      : /permission denied|EACCES|forbidden|403|sandbox/i.test(i.tail) ? "permission_or_policy"
      : "code_defect",
    apply: { effect: "triage-advisory", mechanism: "additionalContext: próxima ação por classe; conta como tentativa para o limite de correções", reversible: true, risk: "low" },
    metric: "tentativas de correção até o primeiro sucesso, por classe",
  },
};

CONTRACTS.fix_equivalence = {
  id: "fix_equivalence",
  title: "Fix Equivalence (apoio ao loop guard)",
  event: "PostEdit",
  instructions: "Do these two edits to the same file apply the same fixing strategy?",
  criteria: { same_strategy: "Semantically the same change, only reworded or reformatted.", different_strategy: "A genuinely different approach." },
  state: (i: { file: string; a: string; b: string }) => ({ file: sanitize(i.file, 160, "head"), editA: sanitize(i.a, 160, "head"), editB: sanitize(i.b, 160, "head") }),
  deterministic: (i: { a: string; b: string }) => (i.a === i.b ? "same_strategy" : "different_strategy"),
  floor: undefined,
  apply: { effect: "record-only", mechanism: "registro; só reforça o sinal fix_loop", reversible: true, risk: "none", limitation: "Apoio ao detector de loops; nunca aplicado." },
  metric: "pares equivalentes detectados que o determinístico não pegou",
};

export function validateContract(c: Contract, raw: unknown) {
  return validateChoice(raw, "q", labelsOf(c));
}

// Piso determinístico: o resultado efetivo nunca fica abaixo do que o código já provou.
// Arquivo de teste/spec: companheiro da mudança, não o alvo declarado.
const COMPANION = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[^/]+$|(^|\/)test_[^/]+$|_test\.[a-z]+$/;
// Uma entrada de escopo sem "/" final é um prefixo de nome (Button casa Button.tsx); ela não declara os testes desse nome.
// Diretórios (com "/") e entradas que já nomeiam testes continuam valendo para tudo abaixo deles.
const inDeclaredScope = (i: { scope: string[]; file: string }) => i.scope.some((s) => {
  const prefix = s.replace(/\*+$/, "");
  if (i.file !== s && !i.file.startsWith(prefix)) return false;
  return s.endsWith("/") || COMPANION.test(s) || /\.(test|spec)$|(^|\/)(tests?|__tests__)(\/|$)/.test(s) || !COMPANION.test(i.file);
});

export function applyFloor(c: Contract, input: unknown, value: string): string {
  const f = c.floor?.(input);
  if (!f || !c.rank) return value;
  return severity(c, value) >= severity(c, f) ? value : f;
}

export function decideContract(layer: DecisionLayer, id: string, input: any): Promise<Decision<string>> {
  const c = CONTRACTS[id];
  if (!c) throw new Error(`contrato desconhecido: ${id}`);
  const cfg = resolvePoint(layer.config, c.id);
  const state = c.state(input, cfg.maxInputChars);
  const contextShort = c.id === "completion_judge" && (state as any).context?.complete === false
    ? { value: "unverified", reason: "o contexto semântico omitiu critérios, evidências ou partes do diff por limite de entrada" }
    : null;
  const short = contextShort ?? c.short?.(input) ?? null;
  const q = { type: "choice", instructions: c.instructions, criteria: c.criteria };
  return layer.decide<string>({
    point: c.id,
    inputKey: JSON.stringify(state),
    inputChars: JSON.stringify(state).length,
    obtain: () => layer.deps.classifyDirect({ q }, state, { timeoutMs: cfg.timeoutMs, model: layer.config.jevModel }),
    validate: (raw) => validateContract(c, raw),
    deterministic: applyFloor(c, input, c.deterministic(input)),
    effect: c.apply.effect,
    shortCircuit: short ?? undefined,
    guard: (v) => applyFloor(c, input, v),
    meta: { contract: c.title },
  });
}

export const contractTable = () =>
  Object.values(CONTRACTS).map((c) => ({ id: c.id, title: c.title, event: c.event, labels: labelsOf(c), effect: c.apply.effect, risk: c.apply.risk, limitation: c.apply.limitation ?? null, metric: c.metric }));
