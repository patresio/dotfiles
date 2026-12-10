// Camada de decisão do JEV para o Claude Code.
//
// O JEV continua sendo só o classificador (createJevRouter / registro do Pi).
// Esta camada acrescenta o que faltava para uma decisão ser observável,
// testável e medível da entrada até a aplicação:
//   modo OFF | SHADOW | ACTIVE por ponto, config central, kill switch,
//   perguntas versionadas, validação da resposta, timeout, fallback
//   determinístico, trava de confiança, deduplicação e telemetria
//   (evento "decision", evento "application", evento "outcome").
//
// Regras que o código garante (e os testes cobrem):
//  - OFF e SHADOW devolvem exatamente o mesmo valor efetivo (o determinístico);
//    só ACTIVE pode devolver a resposta do JEV, e só com `allowActive: true`.
//  - Decisão probabilística nunca substitui permissão: nenhum ponto toca em
//    permissões, e o contexto obrigatório nunca é rebaixado nem enviado ao JEV.
//  - Qualquer falha (timeout, erro, resposta inválida, baixa confiança) cai no
//    valor determinístico: fail-open para o fluxo, fail-closed para a aplicação.
//  - O texto de entrada é redigido e truncado antes de sair; a telemetria
//    guarda hash e tamanho, nunca o texto.
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { discoverSkills, withDeadline } from "./shared.ts";

export type Mode = "off" | "shadow" | "active";
export const MODES: readonly Mode[] = ["off", "shadow", "active"];
// 16 contratos: 4 já existentes (task_classification = Intent Router, skill_selection = Skill Selector,
// doc_relevance = Context Selector, doc_inconsistency = Documentation Judge) + 12 em contracts.ts.
export const POINTS = [
  "task_classification", "skill_selection", "doc_relevance", "doc_inconsistency",
  "agent_router", "model_router", "reasoning_router", "memory_retrieval", "tool_result_filter",
  "complexity_judge", "diff_triage", "scope_guard", "completion_judge", "design_judge",
  "session_learning", "incident_triage",
  // apoio à prevenção de loops: equivalência semântica de estratégias de correção (nunca ACTIVE).
  "fix_equivalence",
] as const;
export type PointId = (typeof POINTS)[number];

// Versão das perguntas por ponto. Mudou a pergunta, mude a versão: a telemetria
// e a deduplicação separam as versões.
// doc_relevance v2: uma pergunta por trecho, vários trechos por chamada (lote).
// completion_judge v2: recebe também o diff sanitizado (cobertura de cada critério pela mudança e pela evidência).
export const QUESTION_VERSIONS = { ...Object.fromEntries(POINTS.map((p) => [p, "1"])), doc_relevance: "2", completion_judge: "2", scope_guard: "2" } as Record<PointId, string>;

// Só decisões reversíveis e de baixo risco, cujo efeito é consultivo/registro, podem chegar a ACTIVE.
// Modelo, raciocínio, filtro de tool result e design ficam de fora: o runtime não permite aplicá-los
// (ou faltam exemplos rotulados) e não simulamos o que não existe.
export const ACTIVE_ELIGIBLE: ReadonlySet<PointId> = new Set<PointId>([
  "task_classification", "skill_selection", "doc_relevance", "doc_inconsistency",
  "agent_router", "memory_retrieval", "complexity_judge", "diff_triage", "scope_guard",
  "completion_judge", "session_learning", "incident_triage",
]);

export type Evaluation = { catalog?: string; questionVersion: string; n: number; accuracy: number; coverage: number; pass: boolean; at: string };
export const EVAL_MIN = { n: 8, accuracy: 0.9, coverage: 0.6 };

// O catálogo de skills faz parte da pergunta do skill_selection: mudou o catálogo, a avaliação perde a validade.
export function catalogHash(): string {
  const dirs = (process.env.JEV_CONSULT_SKILL_DIRS ?? join(homedir(), ".claude/skills")).split(":");
  return createHash("sha256").update(discoverSkills(dirs, 48).map((x) => `${x.name}:${x.description}`).join("\n")).digest("hex").slice(0, 12);
}

export function readEvaluations(stateDir: string): Record<string, Evaluation> {
  try {
    return JSON.parse(readFileSync(join(stateDir, "evaluations.json"), "utf8"));
  } catch {
    return {};
  }
}

export const TASK_LABELS = ["mechanical", "implementation", "debugging", "architecture", "review", "research"] as const;
export const RELEVANCE_LABELS = ["essential", "useful", "irrelevant"] as const;
export const INCONSISTENCY_LABELS = ["consistent", "stale_header", "contradiction", "ambiguous"] as const;

export type PointConfig = { mode: Mode; timeoutMs: number; minConfidence: number; maxInputChars: number };
export type Config = {
  version: number;
  /** true quando o cwd casou com um overlay de `projects` (escopo explícito de hooks de usuário). */
  projectMatched: boolean;
  killSwitch: boolean;
  allowActive: boolean;
  stateDir: string;
  dedupeTtlSeconds: number;
  jevModel: string;
  mandatoryContext: string[];
  // Guardas determinísticas (texto consultivo com limites rígidos): loop = prevenção de repetição,
  // stop = barra conclusão sem evidência (no máx. 2 continuações por tarefa).
  guards: { loop: Mode; stop: Mode };
  /** Mudança de código sem critérios de aceite declarados não pode ser aceita pelo gate de entrega. */
  requireCriteria: boolean;
  points: Record<PointId, PointConfig>;
};

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CONFIG_PATH = join(here, "decisions.config.json");

function expandHome(p: string): string {
  return p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

const num = (v: unknown, d: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : d;

// Config inválida ou ausente cai no mais conservador: tudo OFF.
// `projects` sobrepõe a configuração para repositórios específicos (prefixo do cwd), na mesma config central.
// JEV_DECISIONS_FORCE_MODE=off|shadow força o modo de todos os pontos (comparação OFF × SHADOW);
// não existe força para active: ACTIVE só nasce da config e dos gates.
// Overlay PRIVADO de projetos (fora do repositório público): nome, caminhos reais, política de publicação.
// Padrão ~/.config/jev/projects.json; com JEV_DECISIONS_CONFIG explícito (testes, homologações) fica ao lado dessa config,
// para nunca tocar o arquivo real. JEV_PROJECTS_FILE sobrepõe ambos.
export function localProjectsPath(configPath: string = process.env.JEV_DECISIONS_CONFIG ?? DEFAULT_CONFIG_PATH): string {
  if (process.env.JEV_PROJECTS_FILE) return process.env.JEV_PROJECTS_FILE;
  if (process.env.JEV_DECISIONS_CONFIG) return join(dirname(process.env.JEV_DECISIONS_CONFIG), "projects.local.json");
  const current = join(homedir(), ".config/jev/projects.json");
  // Compatibilidade temporária: overlay privado criado antes da renomeação (~/.config/lean). Remover após a migração do host.
  const legacy = join(homedir(), ".config/lean/projects.json");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}
export function readLocalProjects(configPath?: string): Record<string, any> {
  try {
    return JSON.parse(readFileSync(localProjectsPath(configPath), "utf8")).projects ?? {};
  } catch {
    return {};
  }
}
export function loadConfig(path = process.env.JEV_DECISIONS_CONFIG ?? DEFAULT_CONFIG_PATH, cwd: string = process.cwd()): Config {
  let raw: any = {};
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    raw = { __invalid: true };
  }
  // Projetos do overlay privado entram como prefixos (cada caminho de um projeto herda o perfil dele).
  for (const proj of Object.values(readLocalProjects(path))) {
    for (const p of proj?.paths ?? []) raw.projects = { ...(raw.projects ?? {}), [p]: { profile: proj.profile ?? "standard" } };
  }
  let overlay = Object.entries(raw.projects ?? {}).find(([prefix]) => cwd === prefix || cwd.startsWith(prefix + "/"))?.[1] as any;
  // `profile`: o overlay herda de um perfil nomeado em `profiles` (política padrão global, sem repetir bloco por repositório).
  if (overlay?.profile) {
    const base = raw.profiles?.[overlay.profile];
    const { profile: _p, ...own } = overlay;
    overlay = base
      ? { ...base, ...own, guards: { ...base.guards, ...own.guards }, points: Object.fromEntries([...new Set([...Object.keys(base.points ?? {}), ...Object.keys(own.points ?? {})])].map((k) => [k, { ...base.points?.[k], ...own.points?.[k] }])) }
      : { __invalidProfile: true };
  }
  if (overlay?.__invalidProfile) overlay = undefined; // perfil inexistente: sem overlay, nada é ativado
  if (overlay) {
    raw = {
      ...raw, ...overlay,
      guards: { ...raw.guards, ...overlay.guards },
      points: Object.fromEntries([...new Set([...Object.keys(raw.points ?? {}), ...Object.keys(overlay.points ?? {})])].map((k) => [k, { ...raw.points?.[k], ...overlay.points?.[k] }])),
    };
  }
  const force = process.env.JEV_DECISIONS_FORCE_MODE;
  const forced: Mode | null = force === "off" || force === "shadow" ? force : null;
  const points = {} as Record<PointId, PointConfig>;
  for (const id of POINTS) {
    const p = raw.points?.[id] ?? {};
    points[id] = {
      mode: forced ?? (MODES.includes(p.mode) ? p.mode : "off"),
      timeoutMs: num(p.timeoutMs, 3000, 200, 15000),
      minConfidence: num(p.minConfidence, 0.8, 0, 1),
      maxInputChars: num(p.maxInputChars, 1500, 200, 20000),
    };
  }
  return {
    version: 1,
    projectMatched: Boolean(overlay),
    killSwitch: raw.killSwitch === true || raw.__invalid === true,
    allowActive: forced ? false : raw.allowActive === true,
    stateDir: expandHome(String(process.env.JEV_DECISIONS_STATE_DIR ?? raw.stateDir ?? "~/.claude/state/jev-decisions")),
    dedupeTtlSeconds: num(raw.dedupeTtlSeconds, 600, 0, 86400),
    jevModel: typeof raw.jevModel === "string" ? raw.jevModel : "jev-1.14.0",
    requireCriteria: raw.requireCriteria === true,
    mandatoryContext: Array.isArray(raw.mandatoryContext) ? raw.mandatoryContext.map(String) : [],
    guards: {
      loop: forced === "off" ? "off" : forced === "shadow" ? "shadow" : MODES.includes(raw.guards?.loop) ? raw.guards.loop : "off",
      stop: forced === "off" ? "off" : forced === "shadow" ? "shadow" : MODES.includes(raw.guards?.stop) ? raw.guards.stop : "off",
    },
    points,
  };
}

export type Resolved = PointConfig & { requestedMode: Mode; downgrade: string | null };

// Kill switch: config, variável de ambiente ou arquivo KILL no stateDir.
export function killed(config: Config): boolean {
  return config.killSwitch || process.env.JEV_DECISIONS_KILL === "1" || existsSync(join(config.stateDir, "KILL"));
}

export function resolvePoint(config: Config, id: PointId): Resolved {
  const p = config.points[id];
  if (killed(config)) return { ...p, mode: "off", requestedMode: p.mode, downgrade: "kill-switch" };
  if (p.mode === "active") {
    const down = (why: string): Resolved => ({ ...p, mode: "shadow", requestedMode: "active", downgrade: why });
    if (!config.allowActive) return down("active-not-allowed");
    if (!ACTIVE_ELIGIBLE.has(id)) return down("not-eligible-for-active");
    const ev = readEvaluations(config.stateDir)[id];
    if (!ev || !ev.pass || ev.questionVersion !== QUESTION_VERSIONS[id]) return down("no-passing-evaluation");
    if (id === "skill_selection" && ev.catalog !== undefined && ev.catalog !== catalogHash()) return down("catalog-changed-since-evaluation");
  }
  return { ...p, requestedMode: p.mode, downgrade: null };
}

// ---------- Sanitização: nada sensível sai, só o necessário ----------
const REDACTIONS: Array<[RegExp, string]> = [
  [/\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s/@:]{1,200}:[^\s/@]{1,200}@\S+/gi, "[uri-com-credencial]"],
  [/\bhttps?:\/\/\S*(?:invite|convite|token|reset|magic)\S*/gi, "[url-sensivel]"],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}\b/g, "[jwt]"],
  [/\bBearer\s+[\w.~+/=-]{8,}/gi, "Bearer [redigido]"],
  [/\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|xox[abps]|AKIA)[-_A-Za-z0-9]{10,}\b/g, "[token]"],
  [/\b(password|passwd|senha|secret|token|api[_-]?key)(\s*[:=]\s*)\S+/gi, "$1$2[redigido]"],
  [/(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}/g, "[email]"],
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[cnpj]"],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[cpf]"],
  [/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}-\d{4}\b/g, "[telefone]"],
  [/\b[A-Za-z0-9+/_-]{41,}={0,2}/g, "[segredo?]"],
];

export function redact(text: string): string {
  let out = text;
  for (const [re, to] of REDACTIONS) out = out.replace(re, to);
  return out;
}

// `keep`: head (docs), tail (pedido: a intenção costuma estar no fim) ou both.
export function sanitize(text: string, maxChars: number, keep: "head" | "tail" | "both" = "both"): string {
  const clean = redact(text).replace(/\r/g, "").trim();
  if (clean.length <= maxChars) return clean;
  const mark = "\n[…omitido…]\n";
  const budget = Math.max(0, maxChars - mark.length);
  if (keep === "head") return clean.slice(0, budget) + mark;
  if (keep === "tail") return mark + clean.slice(clean.length - budget);
  const tail = Math.floor(budget * 0.6);
  return clean.slice(0, budget - tail) + mark + clean.slice(clean.length - tail);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

// ---------- Dependências injetáveis (o que toca o JEV) ----------
export type DirectResult = {
  stopReason?: string;
  model?: string;
  usage?: unknown;
  errorMessage?: string;
  answers?: Record<string, any>;
};
export type Deps = {
  classifyDirect(questions: Record<string, unknown>, state: unknown, o: { timeoutMs: number; model: string }): Promise<DirectResult | null>;
  classifyRoute(request: string, skills: Array<{ name: string; description: string }>, o: { timeoutMs: number }): Promise<any | null>;
};

// ---------- Decisão ----------
export type Status = "ok" | "off" | "killed" | "timeout" | "error" | "invalid" | "low_confidence" | "mandatory";
export type Validated<A> = { ok: true; answer: A; confidence: number } | { ok: false; reason: string };

export type Decision<A> = {
  decisionId: string;
  point: PointId;
  mode: Mode;
  status: Status;
  reason: string;
  answer: A | null;
  confidence: number | null;
  effective: A;
  appliedFromJev: boolean;
  cached: boolean;
  guarded: boolean;
  latencyMs: number;
};

export type Spec<A> = {
  point: PointId;
  // Texto já sanitizado que representa a entrada (só o hash é registrado).
  inputKey: string;
  inputChars: number;
  obtain: () => Promise<unknown | null>;
  validate: (raw: unknown) => Validated<A>;
  deterministic: A;
  effect: string;
  // Entrada que nunca deve ir ao JEV (ex.: contexto obrigatório).
  shortCircuit?: { value: A; reason: string };
  // Aplicado ao valor efetivo; não pode ser contornado pelo JEV.
  guard?: (effective: A) => A;
  meta?: Record<string, unknown>;
};

export class DecisionLayer {
  readonly config: Config;
  readonly deps: Deps;
  private inflight = new Map<string, Promise<{ raw: unknown | null; err?: string }>>();
  telemetryFailures = 0;
  // Contexto de execução (preenchido pelo adaptador de hooks) para ligar eventos na mesma sessão.
  sessionId?: string;
  agent?: string;

  constructor(config: Config, deps: Deps) {
    this.config = config;
    this.deps = deps;
  }

  private logFile() {
    return join(this.config.stateDir, "events.jsonl");
  }

  emit(event: Record<string, unknown>): void {
    try {
      mkdirSync(this.config.stateDir, { recursive: true, mode: 0o700 });
      appendFileSync(this.logFile(), JSON.stringify({ schemaVersion: 1, ts: new Date().toISOString(), ...(this.sessionId ? { sessionId: this.sessionId } : {}), ...(this.agent ? { agent: this.agent } : {}), ...event }) + "\n");
    } catch {
      this.telemetryFailures += 1; // telemetria nunca derruba o fluxo
    }
  }

  private cachePath(key: string) {
    return join(this.config.stateDir, "cache", `${key}.json`);
  }

  private readCache(key: string): { answer: unknown; confidence: number } | null {
    const ttl = this.config.dedupeTtlSeconds * 1000;
    if (ttl <= 0) return null;
    try {
      const c = JSON.parse(readFileSync(this.cachePath(key), "utf8"));
      return Date.now() - c.at <= ttl ? c : null;
    } catch {
      return null;
    }
  }

  private writeCache(key: string, answer: unknown, confidence: number) {
    try {
      mkdirSync(join(this.config.stateDir, "cache"), { recursive: true, mode: 0o700 });
      writeFileSync(this.cachePath(key), JSON.stringify({ at: Date.now(), answer, confidence }));
    } catch {
      this.telemetryFailures += 1;
    }
  }

  // Uma chamada ao JEV por (ponto, versão, entrada) em voo ao mesmo tempo.
  private once(key: string, run: () => Promise<unknown | null>) {
    let p = this.inflight.get(key);
    if (!p) {
      p = run()
        .then((raw) => ({ raw }))
        .catch((e) => ({ raw: null, err: e instanceof Error ? e.message : String(e) }))
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }

  async decide<A>(spec: Spec<A>): Promise<Decision<A>> {
    const started = performance.now();
    const cfg = resolvePoint(this.config, spec.point);
    const decisionId = randomUUID().slice(0, 12);
    const version = QUESTION_VERSIONS[spec.point];
    const inputHash = sha256(spec.inputKey);
    const key = sha256(`${spec.point}|${version}|${inputHash}`).slice(0, 32);

    let status: Status = "ok";
    let reason = "";
    let answer: A | null = null;
    let confidence: number | null = null;
    let cached = false;
    let engineInfo: Record<string, unknown> = {};

    const finish = (): Decision<A> => {
      const jevUsable = status === "ok" && answer !== null;
      const wantsJev = cfg.mode === "active" && jevUsable;
      let effective = wantsJev ? (answer as A) : spec.deterministic;
      if (status === "mandatory") effective = spec.shortCircuit!.value;
      let guarded = false;
      if (spec.guard) {
        const g = spec.guard(effective);
        guarded = JSON.stringify(g) !== JSON.stringify(effective);
        effective = g;
      }
      const appliedFromJev = wantsJev && !guarded;
      const latencyMs = Math.round(performance.now() - started);
      const applicationReason =
        status === "ok" ? (cfg.mode === "active" ? (guarded ? "guard-override" : "applied") : "shadow-mode") : status === "mandatory" ? "mandatory-context" : status;
      this.emit({
        event: "decision",
        decisionId,
        point: spec.point,
        questionVersion: version,
        inputHash,
        inputChars: spec.inputChars,
        mode: cfg.mode,
        requestedMode: cfg.requestedMode,
        downgrade: cfg.downgrade,
        status,
        reason,
        answer,
        confidence,
        minConfidence: cfg.minConfidence,
        cached,
        latencyMs,
        ...engineInfo,
        ...(spec.meta ?? {}),
      });
      this.emit({
        event: "application",
        decisionId,
        point: spec.point,
        mode: cfg.mode,
        applied: appliedFromJev,
        reason: applicationReason,
        effect: spec.effect,
        effective,
        guarded,
      });
      return { decisionId, point: spec.point, mode: cfg.mode, status, reason, answer, confidence, effective, appliedFromJev, cached, guarded, latencyMs };
    };

    if (spec.shortCircuit) {
      status = "mandatory";
      reason = spec.shortCircuit.reason;
      return finish();
    }
    if (cfg.mode === "off") {
      status = cfg.downgrade === "kill-switch" ? "killed" : "off";
      reason = cfg.downgrade ?? "mode-off";
      return finish();
    }

    const hit = this.readCache(key);
    if (hit) {
      cached = true;
      answer = hit.answer as A;
      confidence = hit.confidence;
      return finish();
    }

    const { raw, err } = await this.once(key, () => withDeadline(spec.obtain(), cfg.timeoutMs));
    if (err) {
      status = "error";
      reason = err.slice(0, 200);
      return finish();
    }
    if (raw === null || raw === undefined) {
      status = "timeout";
      reason = `sem resposta em ${cfg.timeoutMs}ms`;
      return finish();
    }
    const r = raw as any;
    engineInfo = { engine: r.__engine ?? "jev", model: r.__model ?? r.model ?? null, usage: r.__usage ?? r.usage ?? null };
    let v: Validated<A>;
    try {
      v = spec.validate(raw);
    } catch (e) {
      v = { ok: false, reason: e instanceof Error ? e.message : String(e) };
    }
    if (!v.ok) {
      status = "invalid";
      reason = v.reason.slice(0, 200);
      return finish();
    }
    answer = v.answer;
    confidence = v.confidence;
    if (v.confidence < cfg.minConfidence) {
      status = "low_confidence";
      reason = `${v.confidence.toFixed(2)} < ${cfg.minConfidence}`;
      return finish();
    }
    this.writeCache(key, answer, confidence);
    return finish();
  }

  // O que aconteceu depois: aceito, rejeitado, retrabalho.
  recordOutcome(decisionId: string, result: "accepted" | "rejected" | "rework" | "unknown", note?: string) {
    this.emit({ event: "outcome", decisionId, result, note: note ? redact(note).slice(0, 300) : undefined });
  }
}

// ---------- Validadores ----------
const isProb = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;

export function validateChoice<L extends string>(raw: unknown, question: string, labels: readonly L[]): Validated<L> {
  const a = (raw as DirectResult | null)?.answers?.[question];
  if ((raw as DirectResult)?.stopReason !== "stop") return { ok: false, reason: `stopReason=${(raw as DirectResult)?.stopReason ?? "?"}` };
  if (!a || typeof a.choice !== "string") return { ok: false, reason: "resposta sem choice" };
  if (!labels.includes(a.choice as L)) return { ok: false, reason: `choice fora do conjunto: ${String(a.choice).slice(0, 40)}` };
  const p = a.probabilities?.[a.choice] ?? a.confidence;
  if (!isProb(p)) return { ok: false, reason: "probabilidade ausente ou fora de [0,1]" };
  return { ok: true, answer: a.choice as L, confidence: p };
}

// ---------- Pontos: rota (tarefa + skill) com UMA chamada ao núcleo ----------
export type TaskAnswer = { task: (typeof TASK_LABELS)[number]; complexity: number; tier: string; reviewRecommended: boolean };
export type SkillAnswer = { skill: string | null; source: string };

export function validateTask(route: any): Validated<TaskAnswer> {
  if (!route || typeof route !== "object") return { ok: false, reason: "rota vazia" };
  const value = route.task?.value;
  if (!TASK_LABELS.includes(value)) return { ok: false, reason: `task fora do conjunto: ${String(value).slice(0, 40)}` };
  const p = route.task.probability ?? route.task.confidence;
  if (!isProb(p)) return { ok: false, reason: "probabilidade da tarefa inválida" };
  const complexity = route.complexity?.score;
  if (typeof complexity !== "number" || !Number.isFinite(complexity)) return { ok: false, reason: "complexidade inválida" };
  return {
    ok: true,
    confidence: p,
    answer: { task: value, complexity, tier: String(route.tier?.effective ?? "main"), reviewRecommended: route.review?.recommended === true },
  };
}

export function validateSkill(route: any, catalog: Set<string>): Validated<SkillAnswer> {
  if (!route || typeof route !== "object") return { ok: false, reason: "rota vazia" };
  const eff = route.skill?.effective ?? null;
  if (eff !== null && (typeof eff !== "string" || !catalog.has(eff))) return { ok: false, reason: `skill fora do catálogo: ${String(eff).slice(0, 40)}` };
  const p = route.skill?.probability ?? route.skill?.confidence;
  if (!isProb(p)) return { ok: false, reason: "probabilidade da skill inválida" };
  return { ok: true, confidence: p, answer: { skill: eff, source: String(route.skill?.source ?? "none") } };
}

export async function decideRoute(layer: DecisionLayer, prompt: string, skills: Array<{ name: string; description: string }>) {
  const tc = resolvePoint(layer.config, "task_classification");
  const sc = resolvePoint(layer.config, "skill_selection");
  const request = sanitize(prompt, Math.max(tc.maxInputChars, sc.maxInputChars), "both");
  const catalog = new Set(skills.map((s) => s.name));
  const catalogKey = [...catalog].sort().join(",");
  // Uma chamada compartilhada pelos dois pontos (e deduplicada no layer).
  let shared: Promise<any | null> | null = null;
  const obtain = () => (shared ??= layer.deps.classifyRoute(request, skills, { timeoutMs: Math.max(tc.timeoutMs, sc.timeoutMs) }));
  const common = { inputChars: request.length, obtain };
  const [task, skill] = await Promise.all([
    layer.decide<TaskAnswer | null>({
      ...common,
      point: "task_classification",
      inputKey: request,
      validate: validateTask,
      deterministic: null,
      effect: "advisory-context",
    }),
    layer.decide<SkillAnswer | null>({
      ...common,
      point: "skill_selection",
      inputKey: `${request}\n#catalog:${catalogKey}`,
      validate: (r) => validateSkill(r, catalog),
      deterministic: null,
      effect: "advisory-context",
    }),
  ]);
  return { task, skill };
}

// ---------- Pontos de documentação ----------
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const STOP = new Set(["para", "como", "that", "with", "from", "this", "uma", "dos", "das", "com", "por", "que", "the", "and"]);
export const tokens = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter((t) => t.length > 3 && !STOP.has(t)));

export function isMandatory(config: Config, path: string): boolean {
  const p = path.replace(/^\.\//, "");
  return config.mandatoryContext.some((m) => p === m || p.endsWith(`/${m}`));
}

// Determinístico: sobreposição lexical entre a tarefa e o documento.
export function lexicalRelevance(task: string, doc: string): (typeof RELEVANCE_LABELS)[number] {
  const t = tokens(task);
  const d = tokens(doc);
  let hits = 0;
  for (const w of t) if (d.has(w)) hits += 1;
  return hits >= 3 ? "useful" : "irrelevant";
}

// Pergunta por trecho (chave sN em state.passages). Os critérios são os do contrato doc_relevance.
const RELEVANCE_CRITERIA = {
  essential: "The task cannot be done correctly without this passage: it defines the rule, contract, decision or state the task depends on.",
  useful: "The passage gives helpful background or related rules but the task could proceed without it.",
  irrelevant: "The passage is unrelated to the task.",
};
const relevanceQuestion = (key: string) => ({
  type: "choice",
  instructions: `Judge ONLY passage "${key}" in state.passages. Given the engineering task in state.task, how relevant is that passage for performing the task correctly?`,
  criteria: RELEVANCE_CRITERIA,
});
export const RELEVANCE_BATCH_MAX = 10;

const INCONSISTENCY_Q = {
  type: "choice",
  instructions:
    "The authority is the canonical source and always wins. Classify how the document header relates to the authority record. Historical remarks that explicitly say 'was X at this date' are not contradictions.",
  criteria: {
    consistent: "The header says the same thing as the authority, in other words or with extra detail.",
    stale_header: "The header shows an older state that the authority has since superseded; the document was just not updated.",
    contradiction: "The header asserts something incompatible with the authority and not explained as history.",
    ambiguous: "Not enough information to decide.",
  },
};

export const QUESTION_HASHES: Record<string, string> = {
  doc_relevance: sha256(JSON.stringify(relevanceQuestion("sN"))).slice(0, 12),
  doc_inconsistency: sha256(JSON.stringify(INCONSISTENCY_Q)).slice(0, 12),
};

export type RelevanceStats = { calls: number; inputTokens: number; outputTokens: number; ms: number };
export type RelevanceDecision = Decision<(typeof RELEVANCE_LABELS)[number]> & { probs: Record<string, number> | null };

// Vários trechos, UMA chamada ao JEV por lote (até `batchSize`). Cada trecho continua sendo uma decisão
// própria da camada (modo, validação, confiança, piso, telemetria). Só os trechos que precisam do JEV
// (sem cache, não obrigatórios, ponto ativo) entram no lote: os pedidos são coalescidos no mesmo tick.
export async function decideDocRelevanceMany(
  layer: DecisionLayer,
  task: string,
  docs: Array<{ path: string; excerpt: string; floor?: (typeof RELEVANCE_LABELS)[number] }>,
  opts: { batchSize?: number; stats?: RelevanceStats } = {},
): Promise<RelevanceDecision[]> {
  const cfg = resolvePoint(layer.config, "doc_relevance");
  const taskText = sanitize(task, 600, "both");
  const size = Math.max(1, Math.min(opts.batchSize ?? RELEVANCE_BATCH_MAX, 25));
  const rank = { irrelevant: 0, useful: 1, essential: 2 } as const;
  const wanted: number[] = [];
  const excerpts = docs.map((d) => sanitize(d.excerpt, cfg.maxInputChars, "head"));
  const probs = new Map<number, Record<string, number>>();
  let flush: Promise<Map<number, DirectResult | null>> | null = null;

  const run = async (): Promise<Map<number, DirectResult | null>> => {
    const out = new Map<number, DirectResult | null>();
    const groups: number[][] = [];
    for (let i = 0; i < wanted.length; i += size) groups.push(wanted.slice(i, i + size));
    await Promise.all(groups.map(async (group) => {
      const questions: Record<string, unknown> = {};
      const passages: Record<string, string> = {};
      for (const i of group) {
        questions[`s${i}`] = relevanceQuestion(`s${i}`);
        passages[`s${i}`] = `${sanitize(docs[i].path, 240, "head")}\n${excerpts[i]}`; // o título também pode carregar dado sensível
      }
      const t0 = performance.now();
      let r: DirectResult | null = null;
      try {
        r = await layer.deps.classifyDirect(questions, { task: taskText, passages }, { timeoutMs: cfg.timeoutMs, model: layer.config.jevModel });
      } catch {
        r = null;
      }
      if (opts.stats) {
        const u = (r?.usage ?? {}) as any;
        opts.stats.calls += 1;
        opts.stats.inputTokens += Number(u.input ?? 0);
        opts.stats.outputTokens += Number(u.output ?? 0);
        opts.stats.ms = Math.max(opts.stats.ms, Math.round(performance.now() - t0));
      }
      group.forEach((i, k) => out.set(i, r && { ...r, usage: k === 0 ? r.usage : null }));
    }));
    return out;
  };

  const results = await Promise.all(docs.map((doc, i) => {
    const mandatory = isMandatory(layer.config, doc.path);
    const floor = doc.floor;
    return layer.decide<(typeof RELEVANCE_LABELS)[number]>({
      point: "doc_relevance",
      inputKey: `${taskText}\n#${doc.path}\n${excerpts[i]}`,
      inputChars: taskText.length + excerpts[i].length,
      obtain: async () => {
        wanted.push(i);
        flush ??= new Promise((resolve) => setTimeout(() => resolve(run()), 0));
        const r = (await flush).get(i) ?? null;
        const a = (r as any)?.answers?.[`s${i}`];
        if (a?.probabilities && typeof a.probabilities === "object") probs.set(i, a.probabilities);
        // Cada decisão enxerga só a própria resposta, sob a pergunta "relevance" do validador.
        return r && { ...r, answers: { relevance: a } };
      },
      validate: (raw) => validateChoice(raw, "relevance", RELEVANCE_LABELS),
      deterministic: lexicalRelevance(taskText, `${doc.path} ${excerpts[i]}`),
      effect: "reading-list",
      shortCircuit: mandatory ? { value: "essential", reason: "contexto obrigatório: não enviado ao JEV" } : undefined,
      // Contexto obrigatório nunca é rebaixado; o piso determinístico (segurança) só sobe, nunca desce.
      guard: (v) => (mandatory ? "essential" : floor && rank[v] < rank[floor] ? floor : v),
      meta: { path: doc.path, questionHash: QUESTION_HASHES.doc_relevance, batch: true },
    });
  }));
  return results.map((d, i) => ({ ...d, probs: probs.get(i) ?? null }));
}

export async function decideDocRelevance(layer: DecisionLayer, task: string, doc: { path: string; excerpt: string }) {
  return (await decideDocRelevanceMany(layer, task, [doc]))[0];
}

export function decideDocInconsistency(
  layer: DecisionLayer,
  c: { feature: string; registryState: string; path: string; header: string },
) {
  const cfg = resolvePoint(layer.config, "doc_inconsistency");
  const header = sanitize(c.header, cfg.maxInputChars, "head");
  const state = {
    authority: { source: "Feature Registry (DELIVERY.md)", feature: c.feature, state: c.registryState },
    document: { path: c.path, header },
  };
  return layer.decide<(typeof INCONSISTENCY_LABELS)[number] | "unclassified">({
    point: "doc_inconsistency",
    inputKey: `${c.feature}|${c.registryState}|${c.path}\n${header}`,
    inputChars: header.length,
    obtain: () => layer.deps.classifyDirect({ relation: INCONSISTENCY_Q }, state, { timeoutMs: cfg.timeoutMs, model: layer.config.jevModel }),
    validate: (raw) => validateChoice(raw, "relation", INCONSISTENCY_LABELS),
    deterministic: "unclassified",
    effect: "audit-flag",
    meta: { path: c.path, feature: c.feature, questionHash: QUESTION_HASHES.doc_inconsistency },
  });
}

// ---------- Dependências reais (núcleo do JEV existente) ----------
export async function realDeps(): Promise<Deps> {
  const { loadModelRegistry } = await import("./shared.ts");
  // Biblioteca do Pi ausente ou quebrada: o JEV fica indisponível e vale o piso determinístico (mesmo caminho do timeout), sem derrubar o comando.
  let registry: any = null;
  try {
    registry = await loadModelRegistry();
  } catch {
    registry = null;
  }
  return {
    async classifyDirect(questions, state, o) {
      if (!registry) return { stopReason: "error", errorMessage: "jev-unavailable" };
      const jev = registry.findOfType("classifier", "typesafe", "jev-latest");
      if (!jev) return { stopReason: "error", errorMessage: "jev-unavailable" };
      const signal = AbortSignal.timeout(o.timeoutMs);
      const pinned = o.model ? { ...jev, id: o.model } : jev;
      let result: DirectResult | null = null;
      // Mesma política do núcleo: versão fixa e, se der erro, jev-latest.
      for (const model of [pinned, jev]) {
        if (signal.aborted) break;
        result = (await registry.classify(model, { state, questions }, { signal })) as DirectResult;
        if (result?.stopReason !== "error") break;
      }
      return result;
    },
    async classifyRoute(request, skills, o) {
      if (!registry) return null;
      const { createJevRouter } = await import("../../pi/extensions/jev-skill-router.shadow.ts");
      const router = createJevRouter();
      try {
        const ctx = { cwd: process.cwd(), modelRegistry: registry, sessionManager: { getSessionId: () => `claude-code:${process.env.CLAUDE_SESSION_ID ?? "cli"}` }, signal: AbortSignal.timeout(o.timeoutMs + 500) };
        const routed = await router.routeRequest(request, skills, ctx);
        return routed ? { ...routed.route, __engine: routed.route.engine, __model: routed.route.model, __usage: routed.route.usage } : null;
      } finally {
        await router.flush();
        await router.close();
      }
    },
  };
}

// ---------- Relatório: chamada ≠ decisão aplicada ----------
export function readEvents(stateDir: string): any[] {
  try {
    return readFileSync(join(stateDir, "events.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

const pct = (xs: number[], q: number) => (xs.length ? xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : null);

export function buildReport(events: any[]) {
  const decisions = events.filter((e) => e.event === "decision");
  const apps = new Map(events.filter((e) => e.event === "application").map((e) => [e.decisionId, e]));
  const outcomes = new Map<string, any[]>();
  for (const o of events.filter((e) => e.event === "outcome")) outcomes.set(o.decisionId, [...(outcomes.get(o.decisionId) ?? []), o]);
  const byPoint: Record<string, any> = {};
  for (const d of decisions) {
    const b = (byPoint[d.point] ??= { decisions: 0, byMode: {}, byStatus: {}, jevAnswered: 0, cached: 0, applied: 0, notApplied: {}, latencies: [] as number[], withOutcome: 0, outcomes: {}, tokens: { input: 0, output: 0, known: 0 } });
    b.decisions += 1;
    b.byMode[d.mode] = (b.byMode[d.mode] ?? 0) + 1;
    b.byStatus[d.status] = (b.byStatus[d.status] ?? 0) + 1;
    if (d.answer !== null && d.answer !== undefined) b.jevAnswered += 1;
    if (d.cached) b.cached += 1;
    if (!d.cached && typeof d.latencyMs === "number" && d.mode !== "off") b.latencies.push(d.latencyMs);
    const a = apps.get(d.decisionId);
    if (a?.applied) b.applied += 1;
    else if (a) b.notApplied[a.reason] = (b.notApplied[a.reason] ?? 0) + 1;
    const os = outcomes.get(d.decisionId);
    if (os) {
      b.withOutcome += 1;
      for (const o of os) b.outcomes[o.result] = (b.outcomes[o.result] ?? 0) + 1;
    }
    const u = d.usage as any;
    if (u && typeof u === "object") {
      const i = u.input ?? u.inputTokens ?? u.input_tokens;
      const o = u.output ?? u.outputTokens ?? u.output_tokens;
      if (typeof i === "number" || typeof o === "number") {
        b.tokens.input += Number(i) || 0;
        b.tokens.output += Number(o) || 0;
        b.tokens.known += 1;
      }
    }
  }
  for (const b of Object.values(byPoint)) {
    b.latencyMs = { p50: pct(b.latencies, 0.5), p95: pct(b.latencies, 0.95), n: b.latencies.length };
    delete b.latencies;
  }
  const guards: Record<string, Record<string, number>> = {};
  for (const g of events.filter((e) => e.event === "guard")) {
    const k = `${g.guard}:${g.kind ?? ""}`;
    (guards[k] ??= {})[g.action] = (guards[k][g.action] ?? 0) + 1;
  }
  // Linhagem de skill por sessão: seleção (JEV) -> carregamento (Skill/Read SKILL.md). Execução não é provável.
  const sel = new Map<string, Set<string>>();
  for (const d of decisions) {
    const sk = d.point === "skill_selection" && d.answer && typeof d.answer === "object" ? (d.answer as any).skill : null;
    if (sk && d.sessionId) (sel.get(d.sessionId) ?? sel.set(d.sessionId, new Set()).get(d.sessionId)!).add(sk);
  }
  const loads = events.filter((e) => e.event === "skill_loaded");
  let selected = 0;
  let selectedAndLoaded = 0;
  for (const [sid, set] of sel) {
    for (const sk of set) {
      selected += 1;
      if (loads.some((l) => l.sessionId === sid && l.skill === sk)) selectedAndLoaded += 1;
    }
  }
  // Execução só é provável para skills com comando observável: graph-investigation => carregou e depois usou o CRG.
  const crg = events.filter((e) => e.event === "crg_use");
  const gi = loads.filter((l) => l.skill === "graph-investigation");
  const graphExecuted = gi.filter((l) => crg.some((c) => c.sessionId === l.sessionId && String(c.ts) >= String(l.ts))).length;
  const skillLineage = {
    selected, selectedAndLoaded, loadedTotal: loads.length,
    executed: { "graph-investigation": { loaded: gi.length, executedAfterLoad: graphExecuted, crgUses: crg.length }, outras: "indisponível: não há sinal confiável de execução" },
  };
  return { totalDecisions: decisions.length, totalEvents: events.length, byPoint, guards, skillLineage };
}
