import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, openSync, closeSync, readdirSync, statSync, fsyncSync, renameSync, unlinkSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

export type ContinuityState = "RUNNING" | "CHECKPOINTING" | "COMPACTING" | "RESUMING" | "RECOVERING" | "WAITING_INPUT" | "BLOCKED" | "ACCEPTED" | "STOPPED";

export type StopReason = "EXECUTION_BUDGET_EXHAUSTED" | "NO_MATERIAL_PROGRESS" | "COMPACTION_WITHOUT_PROGRESS" | "USER_STOPPED"
  | "WAITING_AUTHORIZATION" | "EXTERNAL_BLOCKER" | "PROVIDER_LIMIT" | "JEV_NON_RESOLVABLE_BLOCK"
  /** Mesmo bloqueio do gate, mesmo candidato, mesma evidência: repetir a continuação não produz fato novo. */
  | "LOGICAL_BLOCKER"; // JEV_NON_RESOLVABLE_BLOCK is kept for old checkpoints and explicit opt-in use

export type ProgressSnapshot = { editSeq: number; evidenceSeq: number; evidenceCount: number; activityCount?: number };

export type ContinuityCheckpoint = {
  version: 1;
  taskId: string;
  repository: string;
  worktree: string;
  branch: string;
  headBase: string;
  goal: string;
  acceptance: string[];
  executionState: ContinuityState;
  acceptedDiffHash?: string;
  acceptedStateVersion?: string;
  progress: ProgressSnapshot;
  lastCompactionProgress: ProgressSnapshot;
  relevantFiles: string[];
  readFiles: string[];
  lastReadPath?: string;
  lastAction: string;
  nextAction: string;
  blockers: string[];
  evidence: Array<{ command: string; ok: boolean; seq: number; diffHash?: string }>;
  restrictions: string[];
  previousSessionId: string;
  startedAt: number;
  autoContinueCount: number;
  noProgressCount: number;
  compactionsWithoutProgress: number;
  lastProgressKey: string;
  stoppedByUser: boolean;
  /** Unique investigation fingerprints (reads, searches, commands, worker results); bounded. */
  activityKeys?: string[];
  activityCount?: number;
  lastMaterialProgressAt?: number;
  stopReason?: StopReason;
  stopDetail?: string;
  stoppedAt?: number;
  /** Fingerprint das condições materiais (estado + bloqueio normalizado) e quantas continuações já ocorreram sob ele. */
  blockerKey?: string;
  blockerStateKey?: string;
  blockerRepeats?: number;
  /** Condição que precisa mudar para retomar; persistida junto do bloqueio. */
  unblockCondition?: string;
};

/** Continuações permitidas sob o MESMO bloqueio material antes de estacionar a demanda (a 1ª tentativa é legítima). */
export const MAX_IDENTICAL_BLOCKER_CONTINUATIONS = 2;

const volatile = [/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, /\b[0-9a-f]{12,64}\b/g, /\((\d+)\/(\d+)\)/g, /\bpid[ =]\d+\b/gi];
/** Texto do bloqueio sem o que muda sozinho (horários, hashes de recibo, contadores): só a causa entra no fingerprint. */
export function normalizeBlocker(reason: string | undefined) {
  let text = (reason ?? "").toLowerCase();
  for (const re of volatile) text = text.replace(re, "~");
  return text.replace(/\s+/g, " ").trim();
}

export type MaterialState = { diffHash: string; editSeq: number; evidenceSeq: number; evidenceCount: number; remoteFactIds?: string[]; criteriaKey?: string };
/** Fingerprint estável das condições materiais. Atividade de leitura e timestamps NÃO entram: ler outro arquivo não muda o bloqueio. */
export function materialStateKey(s: MaterialState) {
  return digest(JSON.stringify([s.diffHash, s.editSeq, s.evidenceSeq, s.evidenceCount, [...(s.remoteFactIds ?? [])].sort(), s.criteriaKey ?? ""]));
}
export function blockerFingerprint(state: MaterialState, reason: string | undefined) {
  return { stateKey: materialStateKey(state), key: digest(`${materialStateKey(state)}\0${normalizeBlocker(reason)}`) };
}

/** Decide se a continuação deve repetir. Sem mudança material, depois de MAX continuações, a demanda estaciona. */
export function trackBlocker(prev: Pick<ContinuityCheckpoint, "blockerKey" | "blockerRepeats"> | undefined, key: string) {
  const repeats = prev?.blockerKey === key ? (prev.blockerRepeats ?? 0) + 1 : 1;
  return { repeats, park: repeats > MAX_IDENTICAL_BLOCKER_CONTINUATIONS };
}

/** Uma demanda estacionada por bloqueio lógico só acorda quando o estado material muda (ou por retomada explícita). */
export function shouldWake(cp: Pick<ContinuityCheckpoint, "executionState" | "stopReason" | "blockerStateKey">, currentStateKey: string) {
  return cp.executionState === "BLOCKED" && cp.stopReason === "LOGICAL_BLOCKER" && !!cp.blockerStateKey && cp.blockerStateKey !== currentStateKey;
}

/**
 * Conservative hard ceiling used only when the JEV already stopped forcing continuations (limit-reached)
 * and the agent still makes no material progress, e.g. it never runs the required review. Independent of
 * PI_WORKSPACE_MAX_STALLED_CONTINUES; any material progress restarts the count.
 */
export const LIMIT_REACHED_STALL_CEILING = 30;

/** Stalled continuations after which the continuation prompt asks the agent to change approach (it never parks the demand). */
export const STALL_NUDGE_AFTER = 10;
export const MAX_ACTIVITY_KEYS = 2000;

export type ContinuityLimits = { budgetMs: number; stalledContinues: number; compactionsWithoutProgress: number };

/** Defaults seguros: o runtime, não o prompt, impede execução ilimitada. `0` desliga explicitamente; ausente ou inválido = padrão. */
export const DEFAULT_LIMITS: ContinuityLimits = { budgetMs: 12 * 60 * 60 * 1000, stalledContinues: 8, compactionsWithoutProgress: 3 };

function limitOr(value: string | undefined, fallback: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value.trim());
  if (!Number.isSafeInteger(parsed) || parsed < 0) return fallback;
  return parsed;
}

/**
 * PI_WORKSPACE_MAX_AUTO_CONTINUE_MS (padrão 12 h), PI_WORKSPACE_MAX_STALLED_CONTINUES (padrão 8) e
 * PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS (padrão 3): inteiro positivo = limite; `0` = sem limite (opt-out explícito);
 * ausente/inválido = padrão. Ao atingir o limite a demanda é estacionada (BLOCKED) com uma notificação e o trabalho é preservado.
 */
export function continuityLimits(env: Record<string, string | undefined>): ContinuityLimits {
  return {
    budgetMs: limitOr(env.PI_WORKSPACE_MAX_AUTO_CONTINUE_MS, DEFAULT_LIMITS.budgetMs),
    stalledContinues: limitOr(env.PI_WORKSPACE_MAX_STALLED_CONTINUES, DEFAULT_LIMITS.stalledContinues),
    compactionsWithoutProgress: limitOr(env.PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS, DEFAULT_LIMITS.compactionsWithoutProgress),
  };
}

export function checkpointPath(stateDir: string, taskId: string, worktree: string) {
  const key = createHash("sha256").update(`${taskId}\0${resolve(worktree)}`).digest("hex");
  return join(stateDir, "continuity", `${key}.json`);
}

export function readCheckpoint(stateDir: string, taskId: string, worktree: string): ContinuityCheckpoint | undefined {
  try {
    const value = JSON.parse(readFileSync(checkpointPath(stateDir, taskId, worktree), "utf8"));
    if (value?.version !== 1 || value.taskId !== taskId || resolve(value.worktree) !== resolve(worktree) || !Array.isArray(value.acceptance)
      || !Number.isSafeInteger(value.progress?.editSeq) || !Number.isSafeInteger(value.progress?.evidenceSeq)
      || !Number.isSafeInteger(value.progress?.evidenceCount)) return undefined;
    value.lastCompactionProgress ??= { ...value.progress };
    value.readFiles ??= [];
    value.compactionsWithoutProgress ??= 0;
    value.startedAt ??= Date.now();
    value.activityKeys = Array.isArray(value.activityKeys) ? value.activityKeys.filter((key: unknown) => typeof key === "string") : [];
    value.activityCount = Number.isSafeInteger(value.activityCount) ? value.activityCount : value.activityKeys.length;
    if (!Number.isSafeInteger(value.startedAt) || value.startedAt <= 0) return undefined;
    return value as ContinuityCheckpoint;
  } catch { return undefined; }
}

export function writeCheckpoint(stateDir: string, checkpoint: ContinuityCheckpoint) {
  const path = checkpointPath(stateDir, checkpoint.taskId, checkpoint.worktree);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temp = `${path}.${process.pid}.${createHash("sha256").update(String(Date.now())).digest("hex").slice(0, 10)}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(checkpoint, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    chmodSync(temp, 0o600);
    const tempFd = openSync(temp, "r");
    try { fsyncSync(tempFd); } finally { closeSync(tempFd); }
    renameSync(temp, path);
    const dirFd = openSync(dirname(path), "r");
    try { fsyncSync(dirFd); }
    finally { closeSync(dirFd); }
  } catch (error) {
    try { unlinkSync(temp); } catch { /* no temporary file was created */ }
    throw error;
  }
  return path;
}

export function nextProgress(previous: ContinuityCheckpoint | undefined, editSeq: number, evidenceSeq: number, evidenceCount: number, activityCount = 0) {
  const key = activityCount > 0 ? `${editSeq}:${evidenceSeq}:${evidenceCount}:${activityCount}` : `${editSeq}:${evidenceSeq}:${evidenceCount}`;
  const advanced = !previous || previous.lastProgressKey !== key;
  return {
    key,
    advanced,
    autoContinueCount: (previous?.autoContinueCount ?? 0) + 1,
    noProgressCount: advanced ? 0 : (previous?.noProgressCount ?? 0) + 1,
  };
}

export function withinNoProgressLimit(noProgressCount: number, limit: number) {
  return limit === 0 || noProgressCount < limit;
}

/** budgetMs 0 means no time limit; a positive value is an explicit user-configured budget. */
export function withinExecutionBudget(startedAt: number, now: number, budgetMs: number) {
  if (!Number.isSafeInteger(budgetMs) || budgetMs < 0) return false;
  if (budgetMs === 0) return true;
  return Number.isSafeInteger(startedAt) && Number.isSafeInteger(now) && startedAt > 0 && now >= startedAt && now - startedAt < budgetMs;
}

const INVESTIGATION_TOOLS = new Set(["read", "grep", "find", "ls"]);
const DELEGATION_TOOL = /subagent|delegate|herdr|worker/i;
const DELEGATION_COMMAND = /\b(?:team-delegate|herdr)\b/;

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function resultText(result: unknown): string {
  if (typeof result === "string") return result;
  const content = (result as any)?.content;
  if (Array.isArray(content)) return content.map((part: any) => (part?.type === "text" ? String(part.text ?? "") : "")).join("\n");
  try { return JSON.stringify(result ?? ""); } catch { return ""; }
}

/**
 * Objective fingerprint of a successful investigation step. Repeating the same
 * read/search/command yields the same fingerprint (no new progress); a new file,
 * query, command, or a delegated worker result yields a new one. Edits and JEV
 * evidence are excluded: editSeq/evidenceCount already track them.
 */
export function activityFingerprint(toolName: string, input: unknown, result: unknown): string | undefined {
  const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (toolName === "edit" || toolName === "write") return undefined;
  if (toolName === "bash") {
    const command = typeof args.command === "string" ? args.command.trim().replace(/\s+/g, " ") : "";
    if (!command || /jev-decide\s+(?:evidence|task|deliver)\b/.test(command)) return undefined;
    // No-op commands and commands that print nothing investigate nothing.
    if (/^(?:true|false|:|echo|printf|sleep|date|pwd|clear)\b/.test(command) || !resultText(result).trim()) return undefined;
    return digest(DELEGATION_COMMAND.test(command) ? `bash\0${command}\0${resultText(result)}` : `bash\0${command}`);
  }
  if (INVESTIGATION_TOOLS.has(toolName)) return digest(`${toolName}\0${JSON.stringify(Object.keys(args).sort().map((key) => [key, args[key]]))}`);
  if (DELEGATION_TOOL.test(toolName)) return digest(`${toolName}\0${JSON.stringify(args)}\0${resultText(result)}`);
  // Auxiliary or interaction tools are neither investigation nor delegation: never material progress.
  return undefined;
}

/**
 * Adds a fingerprint to the bounded set; returns true when it was new. Oldest entries are evicted first,
 * so repetition is detected within the last `cap` distinct activities. A cycle must therefore perform
 * `cap` distinct steps before it can repeat one, which is itself material work, and the guards below
 * (stall, compaction, budget, provider) keep applying to everything else.
 */
export function recordActivity(keys: Set<string>, key: string | undefined, cap = MAX_ACTIVITY_KEYS) {
  if (!key || keys.has(key)) return false;
  keys.add(key);
  while (keys.size > cap) keys.delete(keys.values().next().value as string);
  return true;
}

export function classifyJevBlock(reason: string | undefined, acceptance: string[]): StopReason | undefined {
  if (!reason) return undefined;
  if (/READY_FOR_PUBLICATION|confirmação obrigatória|permissão necessária|autorização explícita|fora do escopo|awaiting_owner/i.test(reason)) return "WAITING_AUTHORIZATION";
  // review_required is not a stop: the continuation carries the JEV reason so the agent obtains the review itself.
  return undefined;
}

export function canAutoResolveJevBlock(reason: string | undefined, acceptance: string[]) {
  return classifyJevBlock(reason, acceptance) === undefined;
}

const PROVIDER_LIMIT = /rate.?limit|quota|usage limit|too many requests|\b429\b|insufficient (?:credit|balance|quota)|billing|limit reached|exceeded your/i;

/** Classifies a failed agent run: a real provider limit versus any other external blocker. */
export function classifyProviderFailure(message: string | undefined): StopReason {
  return message && PROVIDER_LIMIT.test(message) ? "PROVIDER_LIMIT" : "EXTERNAL_BLOCKER";
}

export function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return "desconhecido";
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  return hours ? `${hours}h${String(minutes).padStart(2, "0")}m` : minutes ? `${minutes}m${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
}

export type StopFacts = {
  autoContinueCount: number; noProgressCount: number; stalledLimit: number;
  compactionsWithoutProgress: number; compactionLimit: number;
  startedAt: number; now: number; budgetMs: number; lastMaterialProgressAt?: number; nextAction?: string; detail?: string; unblockCondition?: string;
};

export function stallNudge(noProgressCount: number) {
  if (noProgressCount < STALL_NUDGE_AFTER) return "";
  return ` ATENÇÃO: ${noProgressCount} continuações seguidas sem progresso material. Mude de abordagem: execute concretamente o próximo critério ainda sem evidência, registre a evidência com jev-decide, ou rode jev-decide deliver e resolva os motivos reportados; se houver impedimento externo, diga qual.`;
}

export function describeStop(reason: StopReason, facts: StopFacts) {
  const headline: Record<StopReason, string> = {
    EXECUTION_BUDGET_EXHAUSTED: `orçamento de tempo configurado esgotado (${formatDuration(facts.budgetMs)}; PI_WORKSPACE_MAX_AUTO_CONTINUE_MS)`,
    NO_MATERIAL_PROGRESS: `${facts.noProgressCount} continuações seguidas sem progresso material (limite ${facts.stalledLimit}; PI_WORKSPACE_MAX_STALLED_CONTINUES)`,
    COMPACTION_WITHOUT_PROGRESS: `${facts.compactionsWithoutProgress} compactações seguidas sem progresso material (limite ${facts.compactionLimit}; PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS)`,
    USER_STOPPED: "interrupção solicitada pelo usuário",
    WAITING_AUTHORIZATION: "aguardando autorização/confirmação obrigatória",
    EXTERNAL_BLOCKER: "impedimento externo",
    PROVIDER_LIMIT: "limite de uso do provider atingido",
    JEV_NON_RESOLVABLE_BLOCK: "bloqueio do JEV que não pode ser resolvido automaticamente",
    LOGICAL_BLOCKER: "o gate reportou o mesmo bloqueio sobre o mesmo candidato e a mesma evidência; repetir a continuação não produz fato novo",
  };
  const progress = facts.lastMaterialProgressAt ? `há ${formatDuration(facts.now - facts.lastMaterialProgressAt)}` : "nenhum registrado";
  const unblock = reason === "LOGICAL_BLOCKER" ? ` Para retomar: ${facts.unblockCondition ?? "registre evidência nova, altere o candidato ou resolva o bloqueio externo"}; a demanda acorda sozinha quando o estado material mudar.` : "";
  return `Continuidade automática estacionada [${reason}]: ${headline[reason]}${facts.detail ? ` — ${facts.detail}` : ""}. `
    + `Continuações: ${facts.autoContinueCount}; tempo decorrido: ${formatDuration(facts.now - facts.startedAt)}; último progresso material: ${progress}. `
    + `Demanda preservada como pendente; próxima ação: ${facts.nextAction ?? "retome a demanda"}.${unblock}`;
}

export function deriveNextAction(acceptance: string[], worktree: string, editSeq: number, evidenceSeq: number, evidenceCount: number,
  lastReadPath?: string, readFiles: string[] = []) {
  const root = resolve(worktree);
  let hasArtifactCriterion = false;
  for (const criterion of acceptance) {
    if (!/\b(?:create|write|add|generate|produce|implement|test|exact(?:ly)?|contain|equal|match|pass)\b/i.test(criterion)) continue;
    const paths = criterion.match(/(?:^|[\s`"'(])([A-Za-z0-9_./-]+\.[A-Za-z0-9_-]+)(?=$|[\s`"'),;:])/g) ?? [];
    for (const candidate of paths) {
      hasArtifactCriterion = true;
      const path = candidate.trim().replace(/^[\s`"'(]+|[\s`"'),;:]+$/g, "");
      const absolute = resolve(root, path);
      const rel = relative(root, absolute);
      if (!rel || rel === ".." || rel.startsWith(`..${sep}`)) continue;
      try { if (statSync(absolute).isFile()) continue; } catch { /* missing artifact */ }
      return `complete the persisted acceptance criterion for ${rel}: ${criterion}`;
    }
  }
  // Nunca derive a próxima ação do "próximo arquivo irmão" do último lido: arquivos vizinhos (contratos históricos, planos de
  // outras demandas) não pertencem à demanda ativa. A ação vem dos critérios ainda sem evidência e do estado do gate.
  if (evidenceCount === 0 || evidenceSeq < editSeq) {
    return "run a validation relevant to the persisted changes and record its exact command with jev-decide evidence";
  }
  return "run jev-decide deliver once for the current diff and follow any reported blocker";
}

export function continuationInstruction(nextAction: string | undefined, blockReason?: string) {
  const missingVerification = blockReason
    && /Faça:.*rode a verificação afetada/i.test(blockReason)
    && !/revisão independente|confirmação obrigatória|permissão/i.test(blockReason);
  if (missingVerification && nextAction?.startsWith("complete the persisted acceptance criterion for ")) return nextAction;
  return blockReason ?? nextAction;
}

export function explicitStop(text: string) {
  return /^\s*(?:stop|pare|parar|pause|pausa|cancel|cancele|interrompa)\s*[.!]?\s*$/i.test(text);
}

export function officialJevAcceptance(command: string, result: any, isError: boolean, taskId: string, taskEnvironment: string | undefined, diffHash: string) {
  if (isError || result?.isError || !diffHash) return false;
  const match = command.match(/^\s*(?:(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s;&|]+))\s+)*(?:[^\s;&|]*\/)?jev-decide\s+deliver(?:\s+[^;&|]*)?\s*$/);
  if (!match) return false;
  const explicitTask = command.match(/(?:^|\s)PI_WORKSPACE_TASK_ID=(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/)?.slice(1).find(Boolean);
  const explicitSession = command.match(/(?:^|\s)--session(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/)?.slice(1).find(Boolean);
  if (explicitTask && explicitTask !== taskId) return false;
  if (explicitSession && explicitSession !== taskId) return false;
  if (!explicitTask && !explicitSession && taskEnvironment !== taskId) return false;

  const texts = typeof result === "string" ? [result]
    : Array.isArray(result?.content) ? result.content.filter((part: any) => part?.type === "text").map((part: any) => String(part.text ?? ""))
      : typeof result?.stdout === "string" ? [result.stdout] : [];
  for (const text of texts) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) continue;
    try {
      const report = JSON.parse(text.slice(start, end + 1));
      // A autorização de publicação (phase "publish") nunca é aceite da entrega.
      if (report.verdict === "accept" && report.exitCode === 0 && report.changes?.diffHash === diffHash && report.phase !== "publish" && report.deliveryAccepted !== false) return true;
    } catch { /* tool output was not a JEV delivery report */ }
  }
  return false;
}
