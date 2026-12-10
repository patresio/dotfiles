import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { DecisionLayer, loadConfig, realDeps, resolvePoint, type Config } from "../../jev/decision-layer.ts";
import { handleHook } from "../../jev/hook.ts";
import { describePlan, planOrchestration, DELEGATED_MARKER, resolveComplexity, type ComplexityRoute } from "../../jev/orchestration.ts";
import { decideContract } from "../../jev/contracts.ts";
import { filePathOf, LIMITS, loadState, saveState, setCurrentSession, wantsRepeat } from "../../jev/taskstate.ts";
import { collectChanges, gitTop, listPending } from "../../jev/delivery.ts";
import { resetLedger, retrievalScopeId } from "../../jev/context-retrieval.ts";
import { activityFingerprint, blockerFingerprint, classifyJevBlock, classifyProviderFailure, continuationInstruction, continuityLimits, deriveNextAction, describeStop, explicitStop, nextProgress, LIMIT_REACHED_STALL_CEILING, officialJevAcceptance, readCheckpoint, shouldWake, stallNudge, trackBlocker, materialStateKey, recordActivity, withinExecutionBudget, withinNoProgressLimit, writeCheckpoint, type ContinuityCheckpoint, type ContinuityState, type MaterialState, type StopReason } from "./continuity.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const PROFILES = ["FAST", "DEV", "REASON", "REVIEW", "PI-MEMORY"];
const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const CONTEXT_WARNING_RATIO = 0.75;
const CONTEXT_WARNING_FALLBACK = 80_000;
// Limits are read when used so an explicit PI_WORKSPACE_* setting applies without a reload.
const limits = () => continuityLimits(process.env);

export function contextWarningThreshold(contextWindow?: number): number {
  if (typeof contextWindow !== "number" || !Number.isFinite(contextWindow) || contextWindow <= 0) return CONTEXT_WARNING_FALLBACK;
  return Math.floor(contextWindow * CONTEXT_WARNING_RATIO);
}

const ORCHESTRATED_TOOLS = new Set(["read", "edit", "write", "grep", "find", "ls"]);
function inside(parent: string, candidate: string): boolean {
  const rel = relative(parent, candidate);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
}

function canonicalTarget(root: string, rawPath: string): string | null {
  const requested = resolve(root, rawPath);
  let existing = requested;
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return null;
    existing = parent;
  }
  try { return resolve(realpathSync(existing), relative(existing, requested)); }
  catch { return null; }
}

export function orchestratedToolBlockReason(toolName: string, input: Record<string, unknown>, cwd: string, scope: string[]): string | null {
  if (!ORCHESTRATED_TOOLS.has(toolName)) return `tool ${toolName} não permitido no executor orquestrado`;
  let root: string;
  try { root = realpathSync(gitTop(cwd)); }
  catch { return "raiz Git indisponível para o executor orquestrado"; }
  const rawPath = filePathOf(input);
  if (!rawPath && (toolName === "edit" || toolName === "write")) return "caminho de edição ausente no executor orquestrado";
  const target = canonicalTarget(root, rawPath);
  if (!target || !inside(root, target)) return "acesso fora da raiz Git bloqueado no executor orquestrado";
  if (toolName !== "edit" && toolName !== "write") return null;
  const scopes = scope.flatMap((item) => {
    const scoped = canonicalTarget(root, item);
    return scoped && inside(root, scoped) ? [scoped] : [];
  });
  if (!scopes.some((scoped) => inside(scoped, target))) return "edição fora do escopo registrado bloqueada no executor orquestrado";
  return null;
}

// No model aliases or inferred capabilities: the validated catalog owns the mapping.
export function profileTarget(catalog: any, name: string, registry: any) {
  const target = catalog?.profiles?.[name];
  if (catalog?.version !== 1 || catalog?.validated !== true || !PROFILES.includes(name) || !target) {
    throw new Error(`Perfil ${name} aguarda catálogo validado do 9Router.`);
  }
  if (target.validated === false || target.authorized === false) throw new Error("Perfil ainda sem homologação/autorização efetiva para o cliente.");
  if (target.provider !== "9router" || typeof target.model !== "string") throw new Error("Perfil deve apontar para 9router e um ID validado.");
  const model = registry.find(target.provider, target.model);
  if (!model || !Number.isSafeInteger(model.contextWindow) || model.contextWindow <= 0 || !Number.isSafeInteger(model.maxTokens) || model.maxTokens <= 0) {
    throw new Error("Modelo ainda não descoberto ou sem limites válidos; use /9router-reload.");
  }
  const thinking = target.thinking ?? "off";
  if (!thinkingLevels.includes(thinking) || (!model.reasoning && thinking !== "off")) throw new Error("Thinking incompatível com o modelo descoberto.");
  return { model, thinking };
}

// Shadow calls cannot affect execution. Keep active decisions and all deterministic guards.
export function effectivePiConfig(config: Config): Config {
  return { ...config, points: Object.fromEntries(Object.entries(config.points).map(([id, point]) =>
    [id, resolvePoint(config, id as any).mode === "shadow" ? { ...point, mode: "off" } : point])) as Config["points"] };
}

export function usageRecord(message: any) {
  if (message?.role !== "assistant") return null;
  const u = message.usage ?? {};
  return {
    provider: message.provider, model: message.model, api: message.api,
    input: u.input ?? null, output: u.output ?? null,
    cacheRead: u.cacheRead ?? null, cacheWrite: u.cacheWrite ?? null,
    totalTokens: u.totalTokens ?? null, cost: u.cost?.total ?? null,
    stopReason: message.stopReason,
    failed: message.stopReason === "error" || message.stopReason === "aborted",
  };
}

function evidenceIdentity(command: string) {
  const wrapper = command.match(/(?:^|\s)jev-decide\s+evidence\s+--cmd\s+(["'])(.*?)\1/);
  const normalized = (wrapper?.[2] ?? command).trim().replace(/\s+/g, " ");
  return normalized;
}

export function validEvidenceCount(evidence: Array<{ command: string; ok: boolean; diffHash?: string }>, diffHash: string) {
  if (!diffHash) return 0;
  return new Set(evidence.filter((entry) => entry.ok && entry.diffHash === diffHash)
    .map((entry) => evidenceIdentity(entry.command))).size;
}

export function redactCheckpointText(text: string) {
  return text
    .replace(/(api[_-]?key|token|secret|password|authorization|proxy-authorization)\s*[:=]\s*(?:bearer\s+)?(?:"[^"]*"|'[^']*'|\S+)/gi, "$1=[redacted]")
    .replace(/(api[_-]?key|token|secret|password|authorization|proxy-authorization)\s+(?:bearer\s+)?(?:"[^"]*"|'[^']*'|\S+)/gi, "$1 [redacted]")
    .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]");
}

/** Stop details can quote provider errors or JEV text: redact secrets and URLs, bound the length. */
export function safeStopDetail(text: string | undefined) {
  if (!text) return undefined;
  return redactCheckpointText(text).replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]").replace(/\s+/g, " ").trim().slice(0, 200) || undefined;
}

function currentDiffHash(worktree: string, base?: string) {
  try { return collectChanges(worktree, { base }).diffHash; } catch { return ""; }
}

export function conservativeRoutedModel(selected: any, upstream: any) {
  if (!selected || !upstream || selected.provider !== "9router" || upstream.provider !== "9router"
    || !Number.isSafeInteger(selected.contextWindow) || !Number.isSafeInteger(selected.maxTokens)
    || !Number.isSafeInteger(upstream.contextWindow) || !Number.isSafeInteger(upstream.maxTokens)) return undefined;
  const contextWindow = Math.min(selected.contextWindow, upstream.contextWindow);
  const maxTokens = Math.min(selected.maxTokens, upstream.maxTokens, contextWindow);
  if (contextWindow === selected.contextWindow && maxTokens === selected.maxTokens) return undefined;
  return { ...selected, contextWindow, maxTokens };
}

const AUTOMATED_PROMPT = /^\s*(<system-reminder|<task-notification|<command-|\[SYSTEM NOTIFICATION)|NOT USER INPUT/;
export function orchestrationExcluded(prompt: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.JEV_ORCHESTRATED === "1" || env.TEAM_DELEGATE_ACTIVE) return true;
  const text = (prompt ?? "").trim();
  return text.length < 16 || text.startsWith("/") || AUTOMATED_PROMPT.test(text) || text.includes(DELEGATED_MARKER);
}

export function orchestrationAdvice(prompt: string, scope: string[] = [], env: NodeJS.ProcessEnv = process.env, route?: ComplexityRoute): string | undefined {
  if (env.JEV_ORCHESTRATED === "1" || env.TEAM_DELEGATE_ACTIVE) return undefined;
  const text = (prompt ?? "").trim();
  if (text.length < 16 || text.startsWith("/") || AUTOMATED_PROMPT.test(text)) return undefined;
  const plan = planOrchestration({ prompt: text, scope, herdr: !!env.HERDR_ENV, complexity: route?.complexity, complexitySource: route?.source });
  return plan.mode === "orchestrate" ? `[ORQUESTRACAO AUTOMATICA]\n${describePlan(plan)}` : undefined;
}

export default function workspace(pi: ExtensionAPI) {
  // Logs do pi-lens fora da árvore avaliada: sem isso ele grava em <cwd>/.pi-lens-probe-home (cwd em /tmp ou worktrees) e o hash do gate muda.
  process.env.PI_LENS_HOME ??= join(homedir(), ".pi-lens");
  let taskId: string | undefined;
  let config: Config;
  let layerPromise: Promise<DecisionLayer> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const inputs = new Map<string, unknown>();
  let contextWarned = false;
  let acceptedHash: string | undefined;
  let acceptedVersion: string | undefined;
  let boundarySeq = 0;
  let lastGateHash: string | undefined;
  let persistedGateHash: string | undefined;
  let persistedVersion: string | undefined;
  let worktree: string;
  let projectRoot: string;
  let continuation: ContinuityCheckpoint | undefined;
  let stoppedByUser = false;
  let lastCompletedAction: string | undefined;
  let nextActionOverride: string | undefined;
  let lastReadPath: string | undefined;
  const readFiles = new Set<string>();
  const activityKeys = new Set<string>();
  let activityCount = 0;
  // Set whenever a checkpoint observes material progress; consumed by the next settle boundary.
  let progressSinceSettle = false;

  function worktreePaths(root: string): string[] {
    try {
      return execFileSync("git", ["worktree", "list", "--porcelain"], { cwd: root, encoding: "utf8" })
        .split(/\r?\n/).filter((line) => line.startsWith("worktree "))
        .map((line) => realpathSync(line.slice(9)));
    } catch { return [root]; }
  }

  function sameGitProject(path: string, root: string): boolean {
    try {
      const common = (dir: string) => realpathSync(resolve(dir, execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: dir, encoding: "utf8" }).trim()));
      return common(path) === common(root);
    } catch { return false; }
  }

  function mapWorktreePath(value: unknown): string | undefined {
    if (typeof value !== "string" || !value) return undefined;
    if (!isAbsolute(value)) return resolve(worktree, value);
    const candidate = resolve(value), rel = relative(projectRoot, candidate);
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return value;
    return resolve(worktree, rel);
  }

  function routeToolToWorktree(event: any) {
    if (!worktree || worktree === projectRoot || !event.input) return;
    if (event.toolName === "bash" && typeof event.input.command === "string") {
      const quote = worktree.replaceAll("'", "'\\''");
      event.input.command = `cd '${quote}' && ( ${event.input.command}\n)`;
      return;
    }
    if (["read", "edit", "write", "grep", "find", "ls"].includes(event.toolName)) {
      if (typeof event.input.path === "string") event.input.path = mapWorktreePath(event.input.path) ?? event.input.path;
      else if (["grep", "find", "ls"].includes(event.toolName)) event.input.path = worktree;
    }
  }

  function isContinuationRequest(text: string): boolean {
    const action = /\b(?:continue|continuar|retome|retomar|resume|resumir)\b/i;
    const object = /\b(?:demand|task|demanda|tarefa)\b/i;
    return action.test(text) && object.test(text);
  }

  async function resumePending(ctx: ExtensionContext, text: string) {
    if (!isContinuationRequest(text)) return undefined;
    const current = taskId ? loadState(config.stateDir, taskId, worktree) : undefined;
    if (current?.acceptance.length) return undefined;
    const known = new Set(worktreePaths(projectRoot));
    const candidates = listPending(config.stateDir).filter((pending) => known.has(pending.repo)
      && sameGitProject(pending.repo, projectRoot) && loadState(config.stateDir, pending.sessionId, pending.repo).acceptance.length > 0);
    let selected = candidates.length === 1 ? candidates[0] : undefined;
    if (candidates.length > 1 && ctx.ui.select) {
      const labels = candidates.map((item) => `${item.goal || item.sessionId} — ${item.sessionId.slice(0, 12)} (${item.repo})`);
      const choice = await ctx.ui.select("Qual demanda pendente deste projeto?", labels);
      selected = candidates[labels.indexOf(choice ?? "")];
    }
    if (!selected) return undefined;
    taskId = selected.sessionId; worktree = selected.repo;
    setCurrentSession(config.stateDir, worktree, taskId, "pi");
    process.env.PI_WORKSPACE_TASK_ID = taskId;
    acceptedHash = undefined; acceptedVersion = undefined; lastGateHash = undefined;
    persistedGateHash = undefined; persistedVersion = undefined;
    pi.appendEntry("workspace-demand", { taskId, worktree, piSessionId: ctx.sessionManager.getSessionId() });
    ctx.ui.setStatus("workspace", `demanda ${taskId}`);
    telemetry(ctx, "demand_resume", { repository: projectRoot, worktree, pendingVerdict: selected.verdict });
    return selected;
  }

  function stateVersion() {
    const state = loadState(config.stateDir, taskId!, worktree);
    return createHash("sha256").update(JSON.stringify({ evidence: state.evidence, editSeq: state.editSeq,
      goal: state.goal, acceptance: state.acceptance, scope: state.scope,
      ...(state.remoteFacts?.length ? { remoteFacts: state.remoteFacts.map((fact) => fact.id) } : {}) })).digest("hex");
  }

  /** Condições materiais da demanda: candidato, evidência e fatos remotos. Leitura de arquivos e relógio não entram. */
  function materialState(state: ReturnType<typeof loadState>): MaterialState {
    const diffHash = currentDiffHash(worktree, state.baseSha);
    return { diffHash, editSeq: state.editSeq, evidenceSeq: state.evidenceSeq, evidenceCount: validEvidenceCount(state.evidence, diffHash),
      remoteFactIds: (state.remoteFacts ?? []).map((fact) => fact.id) };
  }

  function terminalAcceptanceCurrent() {
    if (continuation?.executionState !== "ACCEPTED" || !taskId || !worktree) return false;
    const state = loadState(config.stateDir, taskId, worktree);
    const current = continuation.acceptedDiffHash === currentDiffHash(worktree, state.baseSha)
      && continuation.acceptedStateVersion === stateVersion();
    if (!current) {
      continuation.executionState = "RUNNING";
      delete continuation.acceptedDiffHash;
      delete continuation.acceptedStateVersion;
      acceptedHash = undefined;
      acceptedVersion = undefined;
    }
    return current;
  }

  function checkpoint(ctx: ExtensionContext, status: ContinuityState, stop?: { reason: StopReason; detail?: string }) {
    if (!taskId || !config.projectMatched || !worktree) return;
    if (terminalAcceptanceCurrent()) status = "ACCEPTED";
    const state = loadState(config.stateDir, taskId, worktree);
    const diffHash = currentDiffHash(worktree, state.baseSha);
    const currentVersion = stateVersion();
    const evidenceCount = validEvidenceCount(state.evidence, diffHash);
    const progress = nextProgress(continuation, state.editSeq, state.evidenceSeq, evidenceCount, activityCount);
    if (progress.advanced) progressSinceSettle = true;
    const head = (args: string[]) => {
      try { return execFileSync("git", args, { cwd: worktree, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
      catch { return "unknown"; }
    };
    const latestEvidence = state.evidence.at(-1);
    const redact = redactCheckpointText;
    const relevantFiles = [...new Set([...Object.keys(state.editsByFile ?? {}), ...readFiles])].sort();
    // The recorded reason survives re-checkpointing while parked and is dropped once the demand runs again.
    const stopped = stop ?? (status === "STOPPED" ? { reason: "USER_STOPPED" as StopReason }
      : status === "BLOCKED" && continuation?.stopReason ? { reason: continuation.stopReason, detail: continuation.stopDetail } : undefined);
    const nextAction = nextActionOverride ?? deriveNextAction(state.acceptance, worktree, state.editSeq, state.evidenceSeq,
      evidenceCount, lastReadPath, [...readFiles]);
    continuation = {
      version: 1,
      taskId,
      repository: projectRoot,
      worktree,
      branch: head(["branch", "--show-current"]) || "detached",
      headBase: state.baseSha ?? "unknown",
      goal: redact(state.goal),
      acceptance: state.acceptance.map(redact),
      executionState: status,
      ...(status === "ACCEPTED" ? { acceptedDiffHash: diffHash, acceptedStateVersion: currentVersion } : {}),
      progress: { editSeq: state.editSeq, evidenceSeq: state.evidenceSeq, evidenceCount, activityCount },
      lastCompactionProgress: continuation?.lastCompactionProgress ?? { editSeq: state.editSeq, evidenceSeq: state.evidenceSeq, evidenceCount, activityCount },
      relevantFiles,
      readFiles: [...readFiles].sort(),
      ...(lastReadPath ? { lastReadPath } : {}),
      lastAction: latestEvidence?.command ?? lastCompletedAction ?? (state.editSeq ? "alterações persistidas na worktree" : "demanda registrada; nenhuma alteração observada"),
      nextAction,
      blockers: stopped ? [stopped.detail ? `${stopped.reason}: ${stopped.detail}` : stopped.reason] : stoppedByUser ? ["interrupção manual solicitada"] : [],
      evidence: state.evidence.map(({ command, ok, seq, diffHash }) => ({ command: redact(command), ok, seq, ...(diffHash ? { diffHash } : {}) })),
      restrictions: state.constraints.map(redact),
      previousSessionId: ctx.sessionManager.getSessionId(),
      startedAt: continuation?.startedAt ?? Date.now(),
      autoContinueCount: continuation?.autoContinueCount ?? 0,
      noProgressCount: progress.advanced ? 0 : continuation?.noProgressCount ?? 0,
      compactionsWithoutProgress: continuation?.compactionsWithoutProgress ?? 0,
      lastProgressKey: progress.key,
      stoppedByUser,
      activityKeys: [...activityKeys],
      activityCount,
      lastMaterialProgressAt: progress.advanced ? Date.now() : continuation?.lastMaterialProgressAt ?? continuation?.startedAt ?? Date.now(),
      ...(continuation?.blockerKey ? { blockerKey: continuation.blockerKey, blockerStateKey: continuation.blockerStateKey, blockerRepeats: continuation.blockerRepeats ?? 0 } : {}),
      ...(continuation?.unblockCondition && stopped ? { unblockCondition: continuation.unblockCondition } : {}),
      ...(stopped ? { stopReason: stopped.reason, ...(stopped.detail ? { stopDetail: stopped.detail } : {}), stoppedAt: continuation?.stoppedAt && !stop ? continuation.stoppedAt : Date.now() } : {}),
    };
    if (status === "ACCEPTED") continuation.nextAction = "demanda aceita pelo JEV; nenhuma continuação pendente";
    try { writeCheckpoint(config.stateDir, continuation); }
    catch { ctx.ui.setStatus("workspace-continuity", "checkpoint indisponível"); }
  }

  function markAccepted(ctx: ExtensionContext, diffHash: string) {
    if (!taskId || !config.projectMatched || !worktree || !diffHash) return false;
    if (terminalAcceptanceCurrent() && acceptedHash === diffHash) return true;
    const state = loadState(config.stateDir, taskId, worktree);
    if (currentDiffHash(worktree, state.baseSha) !== diffHash) return false;
    acceptedHash = diffHash;
    acceptedVersion = stateVersion();
    lastGateHash = diffHash;
    persistedGateHash = diffHash;
    persistedVersion = acceptedVersion;
    lastCompletedAction = "JEV delivery gate accepted the current diff";
    if (!continuation) checkpoint(ctx, "ACCEPTED");
    if (continuation) {
      continuation.executionState = "ACCEPTED";
      continuation.acceptedDiffHash = diffHash;
      continuation.acceptedStateVersion = acceptedVersion;
      continuation.nextAction = "demanda aceita pelo JEV; nenhuma continuação pendente";
      continuation.blockers = [];
      continuation.stoppedByUser = false;
    }
    checkpoint(ctx, "ACCEPTED");
    const prior = [...ctx.sessionManager.getBranch()].reverse().find((entry) => entry.type === "custom"
      && entry.customType === "workspace-delivery" && (entry.data as any)?.taskId === taskId
      && (entry.data as any)?.accepted === true && (entry.data as any)?.diffHash === diffHash);
    if (!prior) pi.appendEntry("workspace-delivery", { taskId, accepted: true, diffHash, stateVersion: acceptedVersion });
    return true;
  }

  function acceptedBoundary(ctx: ExtensionContext, event: any) {
    const checkpointAccepted = terminalAcceptanceCurrent();
    if (!checkpointAccepted && !stillAccepted(ctx)) return undefined;
    if (acceptedHash) markAccepted(ctx, acceptedHash);
    const entries = event.entries.filter((entry: any) => !(entry.type === "custom_message"
      && entry.customType === "workspace-continuation" && String(entry.content).includes(`(${taskId})`)));
    return { entries, continue: false };
  }

  /** Why automatic continuation must not proceed, or undefined when it may. Turn count is telemetry only. */
  function settleProgress(state: ReturnType<typeof loadState>) {
    const next = nextProgress(continuation, state.editSeq, state.evidenceSeq,
      validEvidenceCount(state.evidence, currentDiffHash(worktree, state.baseSha)), activityCount);
    const advanced = progressSinceSettle || next.advanced;
    return { ...next, advanced, noProgressCount: advanced ? 0 : (continuation?.noProgressCount ?? 0) + 1 };
  }
  function continuationStop(ctx: ExtensionContext, state: ReturnType<typeof loadState>, jevReason: string | undefined, progress: { noProgressCount: number }): { reason: StopReason; detail?: string } | undefined {
    if (!continuation || !taskId || !state.acceptance.length) return undefined;
    if (stoppedByUser) return { reason: "USER_STOPPED" };
    const blocked = classifyJevBlock(jevReason, state.acceptance);
    if (blocked) return { reason: blocked, detail: safeStopDetail(jevReason) };
    if (["BLOCKED", "STOPPED", "WAITING_INPUT"].includes(continuation.executionState)) {
      return continuation.stopReason ? { reason: continuation.stopReason, detail: continuation.stopDetail }
        : { reason: continuation.executionState === "STOPPED" ? "USER_STOPPED" : "EXTERNAL_BLOCKER",
          detail: continuation.executionState === "WAITING_INPUT" ? "aguardando nova entrada do usuário" : undefined };
    }
    const { budgetMs, stalledContinues } = limits();
    if (!withinExecutionBudget(continuation.startedAt, Date.now(), budgetMs)) return { reason: "EXECUTION_BUDGET_EXHAUSTED" };
    if (!withinNoProgressLimit(progress.noProgressCount, stalledContinues)) return { reason: "NO_MATERIAL_PROGRESS" };
    // JEV stopped forcing continuations (limit-reached) and the agent keeps stalling: bounded, not endless.
    if (state.stopBlocks >= LIMITS.maxStopBlocks && progress.noProgressCount >= LIMIT_REACHED_STALL_CEILING) {
      return { reason: "NO_MATERIAL_PROGRESS", detail: `JEV limit-reached (${state.stopBlocks} bloqueios) e ${progress.noProgressCount} continuações sem progresso; rode a revisão/verificação exigida (team-delegate) ou retome com uma instrução` };
    }
    return undefined;
  }
  function stopFacts(detail?: string) {
    const { budgetMs, stalledContinues, compactionsWithoutProgress } = limits();
    return {
      autoContinueCount: continuation?.autoContinueCount ?? 0, noProgressCount: continuation?.noProgressCount ?? 0, stalledLimit: stalledContinues,
      compactionsWithoutProgress: continuation?.compactionsWithoutProgress ?? 0, compactionLimit: compactionsWithoutProgress,
      startedAt: continuation?.startedAt ?? Date.now(), now: Date.now(), budgetMs, lastMaterialProgressAt: continuation?.lastMaterialProgressAt,
      nextAction: continuation?.nextAction, detail, unblockCondition: continuation?.unblockCondition,
    };
  }
  function parkDemand(ctx: ExtensionContext, stop: { reason: StopReason; detail?: string }, noProgressCount?: number) {
    // The checkpoint must reflect the attempt that triggered the guard.
    if (continuation && noProgressCount !== undefined) continuation.noProgressCount = noProgressCount;
    checkpoint(ctx, stop.reason === "USER_STOPPED" ? "STOPPED" : "BLOCKED", stop);
    const facts = stopFacts(stop.detail);
    telemetry(ctx, "continuation_limited", { reason: stop.reason, detail: stop.detail ?? null, autoContinueCount: facts.autoContinueCount,
      noProgressCount: facts.noProgressCount, compactionsWithoutProgress: facts.compactionsWithoutProgress,
      elapsedMs: facts.now - facts.startedAt, lastMaterialProgressAt: facts.lastMaterialProgressAt ?? null, nextAction: facts.nextAction ?? null });
    ctx.ui.notify(describeStop(stop.reason, facts), "warning");
  }
  function stillAccepted(ctx: ExtensionContext) {
    return !!acceptedHash && !!acceptedVersion && !!taskId && stateVersion() === acceptedVersion
      && collectChanges(worktree, { base: loadState(config.stateDir, taskId, worktree).baseSha }).diffHash === acceptedHash;
  }

  function telemetry(ctx: ExtensionContext, event: string, fields: Record<string, unknown> = {}) {
    try {
      const dir = join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"), "pi");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, "demands.jsonl");
      appendFileSync(file, JSON.stringify({ version: 1, at: new Date().toISOString(), event,
        taskId: taskId ?? null, piSessionId: ctx.sessionManager.getSessionId(), worktree: worktree ?? resolve(ctx.cwd), ...fields }) + "\n", { mode: 0o600 });
      chmodSync(file, 0o600);
    } catch { ctx.ui.setStatus("workspace-telemetry", "telemetria indisponível"); }
  }

  const layer = (ctx: ExtensionContext) => layerPromise ??= realDeps().then((deps) => {
    const value = new DecisionLayer(config, deps);
    const emit = value.emit.bind(value);
    value.emit = (event) => {
      emit(event);
      if (event.event === "delivery") telemetry(ctx, "delivery", {
        verdict: event.verdict, action: event.action, diffHash: (event.changes as any)?.diffHash,
      });
      if (event.event === "delivery") {
        lastGateHash = (event.changes as any)?.diffHash;
        // Autorização de publicação (phase "publish") não é aceite da entrega.
        acceptedHash = event.verdict === "accept" && event.phase !== "publish" ? lastGateHash : undefined;
        acceptedVersion = acceptedHash ? stateVersion() : undefined;
        // A blocking Stop has not called recordPending yet.
        if (event.verdict === "accept" && event.phase !== "publish") { persistedGateHash = lastGateHash; persistedVersion = stateVersion(); }
      }
      if (event.event === "delivery_pending") { persistedGateHash = lastGateHash; persistedVersion = stateVersion(); }
    };
    return value;
  });

  // Serialize state writes even when Pi executes sibling tools in parallel.
  function hook(ctx: ExtensionContext, event: string, fields: Record<string, unknown> = {}) {
    const run = queue.then(async () => {
      if (!taskId || !config.projectMatched) return null;
      return handleHook({ runtime: "pi", hook_event_name: event, session_id: taskId, cwd: worktree || ctx.cwd, ...fields }, config, () => layer(ctx));
    });
    queue = run.catch(() => undefined);
    return run;
  }

  function advisory(result: any) {
    const text = result?.hookSpecificOutput?.additionalContext;
    if (text) pi.sendMessage({ customType: "workspace-advisory", content: text, display: false }, { triggerTurn: false });
  }

  async function cli(ctx: ExtensionContext, args: string[]) {
    // Explicit task IDs prevent the CLI's repository pointer from attributing another
    // live session's evidence to this demand. The extension still maintains that pointer.
    const result = await pi.exec("node", ["--no-warnings", join(here, "../../jev/jev-decide.ts"), ...args,
      "--repo", worktree || ctx.cwd, ...(taskId ? ["--session", taskId] : [])], { cwd: worktree || ctx.cwd, timeout: 120000 });
    if (result.killed) throw new Error("JEV excedeu o prazo; entrega pendente.");
    return result;
  }

  async function bindSession(ctx: ExtensionContext, fork = false) {
    await queue;
    config = effectivePiConfig(loadConfig(undefined, ctx.cwd));
    projectRoot = gitTop(ctx.cwd);
    worktree = projectRoot;
    layerPromise = undefined;
    inputs.clear();
    const orchestrated = process.env.JEV_ORCHESTRATED === "1";
    taskId = orchestrated && process.env.PI_WORKSPACE_TASK_ID ? process.env.PI_WORKSPACE_TASK_ID : `pi-${ctx.sessionManager.getSessionId()}`;
    acceptedHash = undefined;
    acceptedVersion = undefined;
    lastGateHash = undefined;
    persistedGateHash = undefined;
    persistedVersion = undefined;
    contextWarned = false;
    let restored = false;
    let foreignDemand = false;
    const piSessionId = ctx.sessionManager.getSessionId();
    const knownWorktrees = new Set(worktreePaths(projectRoot));
    for (const entry of orchestrated ? [] : ctx.sessionManager.getBranch()) {
      if (entry.type !== "custom") continue;
      const entryWorktree = (entry.data as any)?.worktree;
      const entryTask = (entry.data as any)?.taskId;
      if (!fork && entry.type === "custom" && entry.customType === "workspace-demand"
        && (entry.data as any)?.piSessionId === piSessionId && knownWorktrees.has(entryWorktree)
        && typeof entryTask === "string") {
        taskId = entryTask; worktree = entryWorktree; acceptedHash = undefined; acceptedVersion = undefined; restored = true;
      }
      if (entry.type === "custom" && entry.customType === "workspace-demand"
        && ((entryWorktree !== worktree) || (entry.data as any)?.piSessionId !== piSessionId)) foreignDemand = true;
      if (!fork && entry.type === "custom" && entry.customType === "workspace-demand"
        && entryWorktree === worktree && (entry.data as any)?.piSessionId === piSessionId) {
        taskId = entryTask; acceptedHash = undefined; acceptedVersion = undefined; restored = true;
      }
      if (entry.type === "custom" && entry.customType === "workspace-delivery" && (entry.data as any)?.taskId === taskId) {
        acceptedHash = (entry.data as any)?.accepted ? (entry.data as any)?.diffHash : undefined;
        acceptedVersion = acceptedHash ? (entry.data as any)?.stateVersion : undefined;
        persistedGateHash = (entry.data as any)?.diffHash;
        persistedVersion = (entry.data as any)?.stateVersion;
      }
    }
    if (!restored && !orchestrated) {
      if (foreignDemand) taskId = `pi-${randomUUID()}`;
      pi.appendEntry("workspace-demand", { taskId, worktree, piSessionId });
      if (foreignDemand || fork) pi.sendMessage({ customType: "workspace-new-demand", content:
        "Esta sessão/worktree tem um ID de demanda próprio. Registre objetivo e critérios antes de editar; use --session \"$PI_WORKSPACE_TASK_ID\" nos comandos JEV.", display: true }, { triggerTurn: false });
    }
    if (taskId) {
      process.env.PI_WORKSPACE_TASK_ID = taskId;
      continuation = undefined;
      stoppedByUser = false;
      if (!orchestrated) setCurrentSession(config.stateDir, worktree, taskId, "pi");
      continuation = readCheckpoint(config.stateDir, taskId, worktree);
      stoppedByUser = continuation?.stoppedByUser ?? false;
      lastCompletedAction = continuation?.lastAction;
      nextActionOverride = undefined;
      lastReadPath = continuation?.lastReadPath;
      readFiles.clear();
      for (const path of continuation?.readFiles ?? []) readFiles.add(path);
      activityKeys.clear();
      for (const key of continuation?.activityKeys ?? []) activityKeys.add(key);
      activityCount = continuation?.activityCount ?? activityKeys.size;
      // A logical blocker wakes by itself when the material state changed (new evidence, candidate, remote fact).
      if (continuation && shouldWake(continuation, materialStateKey(materialState(loadState(config.stateDir, taskId, worktree))))) {
        continuation.executionState = "RUNNING"; continuation.blockerRepeats = 0;
        delete continuation.stopReason; delete continuation.stopDetail; delete continuation.stoppedAt; delete continuation.unblockCondition;
        telemetry(ctx, "continuation_woken", { reason: "material_state_changed" });
      }
      // A demand parked with an explicit reason stays parked across sessions until the user speaks again.
      const parked = continuation?.stopReason && ["BLOCKED", "STOPPED"].includes(continuation.executionState) ? continuation.executionState : undefined;
      checkpoint(ctx, parked ?? "RESUMING");
      progressSinceSettle = false;
      if (!orchestrated) advisory(await hook(ctx, "SessionStart", { source: "resume" }));
      ctx.ui.setStatus("workspace", `demanda ${taskId}`);
    }
    telemetry(ctx, "session_start", { gatesEnabled: config.projectMatched });
  }
  pi.on("session_start", async (event, ctx) => { await bindSession(ctx, event.reason === "fork"); });
  pi.on("session_tree", async (_event, ctx) => {
    await bindSession(ctx);
    if (taskId) resetLedger(config.stateDir, retrievalScopeId(gitTop(ctx.cwd), "pi", taskId));
  });

  pi.registerCommand("demand", {
    description: "Registrar demanda: objetivo | aceite 1;aceite 2 | caminhos,separados; sem argumento mostra ID",
    handler: async (args, ctx) => {
      if (!args.trim()) {
        ctx.ui.notify(taskId ? `Demanda ${taskId}; gates ${config.projectMatched ? "ativos conforme política" : "não habilitados neste repositório"}` : "Sem demanda. Use /demand objetivo | aceite | caminhos", "info");
        return;
      }
      const parts = args.split("|").map((part) => part.trim());
      if (parts.length !== 3 || parts.some((part) => !part)) throw new Error("Use /demand objetivo | aceite 1;aceite 2 | caminhos,separados");
      await ctx.waitForIdle();
      await queue;
      if (taskId && !stillAccepted(ctx) && loadState(config.stateDir, taskId, worktree).acceptance.length) throw new Error("Demanda ainda aberta. Entregue-a ou use /new; a pendência será preservada.");
      const id = `pi-${randomUUID()}`;
      const result = await pi.exec("node", ["--no-warnings", join(here, "../../jev/jev-decide.ts"), "task", "--repo", worktree,
        "--session", id, "--goal", parts[0], "--accept", parts[1], "--scope", parts[2]], { cwd: worktree, timeout: 15000 });
      if (result.code !== 0 || result.killed) throw new Error("JEV não registrou a demanda; nenhuma demanda anterior foi substituída.");
      taskId = id;
      process.env.PI_WORKSPACE_TASK_ID = taskId;
      continuation = undefined;
      stoppedByUser = false;
      lastCompletedAction = undefined;
      nextActionOverride = undefined;
      lastReadPath = undefined;
      readFiles.clear();
      activityKeys.clear();
      activityCount = 0;
      acceptedHash = undefined;
      acceptedVersion = undefined;
      lastGateHash = undefined;
      persistedGateHash = undefined;
      persistedVersion = undefined;
      setCurrentSession(config.stateDir, worktree, taskId, "pi");
      pi.appendEntry("workspace-demand", { taskId, worktree, piSessionId: ctx.sessionManager.getSessionId() });
      checkpoint(ctx, "RUNNING");
      advisory(await hook(ctx, "SessionStart", { source: "startup" }));
      telemetry(ctx, "demand_start", { gatesEnabled: config.projectMatched });
      ctx.ui.setStatus("workspace", `demanda ${id}`);
      ctx.ui.notify(`Demanda ${id}. ${config.projectMatched ? "" : "Projeto sem hooks: habilite com jev-decide enroll antes de desenvolver."}`, "info");
    },
  });

  pi.registerCommand("deliver", {
    description: "Executar gate existente e registrar o veredito da demanda",
    handler: async (_args, ctx) => {
      if (!taskId) throw new Error("Registre /demand antes de entregar.");
      await ctx.waitForIdle();
      await queue;
      const result = await cli(ctx, ["deliver"]);
      const report = JSON.parse(result.stdout);
      const accepted = result.code === 0 && report.verdict === "accept";
      lastGateHash = report.changes?.diffHash;
      persistedGateHash = lastGateHash;
      persistedVersion = stateVersion();
      acceptedHash = undefined;
      acceptedVersion = undefined;
      telemetry(ctx, "delivery", { verdict: report.verdict, diffHash: report.changes?.diffHash, accepted });
      ctx.ui.notify(JSON.stringify({ taskId, verdict: report.verdict, reasons: report.reasons }), accepted ? "info" : "warning");
      if (accepted && lastGateHash) markAccepted(ctx, lastGateHash);
      else pi.appendEntry("workspace-delivery", { taskId, accepted: false, diffHash: report.changes?.diffHash, stateVersion: persistedVersion });
    },
  });

  pi.registerCommand("knowledge", {
    description: "Buscar trechos de docs/ e second-brain/ pelo mecanismo JEV existente, sem classificação",
    handler: async (args, ctx) => {
      if (args.trim().length < 8) throw new Error("Use /knowledge pergunta com pelo menos 8 caracteres.");
      const result = await cli(ctx, ["retrieve", "--strategy", "det", "--task", args]);
      if (result.code !== 0) throw new Error("Recuperação indisponível; consulte docs/ e second-brain/ com rg.");
      pi.sendMessage({ customType: "workspace-knowledge", content: result.stdout.slice(0, 6000), display: true }, { triggerTurn: false });
      telemetry(ctx, "knowledge", { chars: result.stdout.length });
    },
  });

  pi.registerCommand("profile", {
    description: "Selecionar um perfil 9Router pelo catálogo privado validado",
    handler: async (args, ctx) => {
      const name = args.trim().toUpperCase();
      if (!name) { ctx.ui.notify(`Perfis: ${PROFILES.join(", ")}. Requer model-profiles.json validado em ~/.pi/agent.`, "info"); return; }
      let catalog;
      try {
        catalog = JSON.parse(readFileSync(join(process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi/agent"), "model-profiles.json"), "utf8"));
      } catch {
        throw new Error("Catálogo validado pendente ou inválido em ~/.pi/agent/model-profiles.json.");
      }
      const target = profileTarget(catalog, name, ctx.modelRegistry);
      if (!await pi.setModel(target.model)) throw new Error("Provedor sem credencial disponível.");
      pi.setThinkingLevel(target.thinking);
      telemetry(ctx, "profile", { profile: name, provider: target.model.provider, model: target.model.id, thinking: target.thinking });
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    routeToolToWorktree(event);
    if (process.env.JEV_ORCHESTRATED === "1") {
      const state = taskId ? loadState(config.stateDir, taskId, worktree) : undefined;
      const reason = orchestratedToolBlockReason(event.toolName, event.input as Record<string, unknown>, ctx.cwd, state?.scope ?? []);
      if (reason) return { block: true, reason: `Blocked by orchestrated-executor policy: ${reason}.` };
    }
    inputs.set(event.toolCallId, event.input);
    const result: any = await hook(ctx, "PreToolUse", { tool_name: event.toolName, tool_input: event.input, tool_use_id: event.toolCallId });
    if (result?.hookSpecificOutput?.permissionDecision === "deny") return { block: true, reason: result.hookSpecificOutput.permissionDecisionReason };
  });
  pi.on("before_agent_start", async (event, ctx) => {
    if (event.messageType !== "user") return;
    const selected = await resumePending(ctx, event.prompt);
    const notes: string[] = [];
    if (selected) notes.push(`Contexto operacional recuperado: demanda ${selected.sessionId}; worktree efetiva ${selected.repo}. A extensão encaminha ferramentas para essa worktree e mantém a identidade JEV original.`);
    // Orquestração automática: planejador determinístico (sem modelo, sem alterar a demanda). O aviso orienta; não concede permissão.
    const scope = taskId ? loadState(config.stateDir, taskId, worktree).scope : [];
    let route: ComplexityRoute | undefined;
    if (!orchestrationExcluded(event.prompt)) {
      // Híbrido: determinístico quando claro; complexity_judge (perfil standard) só no ambíguo; fallback rastreado.
      const judge = async (request: string) => {
        const l = await layer(ctx);
        const d = await decideContract(l, "complexity_judge", { request });
        return { label: String(d.effective), applied: d.appliedFromJev, status: d.status, latencyMs: d.latencyMs };
      };
      route = await resolveComplexity({ prompt: event.prompt, scope }, judge);
      (await layer(ctx)).emit({ event: "orchestration_route", agent: "pi", complexity: route.complexity, source: route.source, tier: route.tier, sensitive: route.sensitive, judgeStatus: route.judgeStatus ?? null, latencyMs: route.latencyMs ?? null });
    }
    const advice = orchestrationAdvice(event.prompt, scope, process.env, route);
    if (advice) notes.push(advice);
    if (!notes.length) return;
    return { message: { customType: selected ? "workspace-demand-resumed" : "workspace-orchestration", content: notes.join("\n\n"), display: false } };
  });
  pi.on("input", (event, ctx) => {
    // Preserve explicit requests to repeat without classifying the user's prompt.
    if (!taskId) return;
    stoppedByUser = explicitStop(event.text);
    const state = loadState(config.stateDir, taskId, worktree);
    state.allowRepeat = wantsRepeat(event.text);
    saveState(config.stateDir, state);
    if (stoppedByUser) {
      checkpoint(ctx, "STOPPED");
      return;
    }
    if (!stoppedByUser && (continuation?.executionState === "BLOCKED" || continuation?.executionState === "STOPPED")) {
      // An explicit user turn restarts the guards' windows; a spent time budget starts a fresh one.
      if (continuation.stopReason === "EXECUTION_BUDGET_EXHAUSTED") continuation.startedAt = Date.now();
      continuation.executionState = "RUNNING";
      continuation.compactionsWithoutProgress = 0;
      continuation.noProgressCount = 0;
      continuation.lastCompactionProgress = { editSeq: state.editSeq, evidenceSeq: state.evidenceSeq, evidenceCount: validEvidenceCount(state.evidence, currentDiffHash(worktree, state.baseSha)), activityCount };
      checkpoint(ctx, "RUNNING");
    }
  });
  pi.on("tool_execution_end", async (event, ctx) => {
    const input = inputs.get(event.toolCallId);
    inputs.delete(event.toolCallId);
    if (!event.isError && taskId && recordActivity(activityKeys, activityFingerprint(event.toolName, input, event.result))) activityCount++;
    if (!event.isError && input && typeof input === "object") {
      const path = (input as any).path;
      if (typeof path === "string") {
        const absolute = resolve(worktree, path);
        const rel = relative(worktree, absolute);
        if (rel && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) {
          lastCompletedAction = `${event.toolName} ${rel}`;
          if (event.toolName === "read") {
            lastReadPath = rel;
            readFiles.add(rel);
          }
        }
      } else if (event.toolName === "bash") {
        const command = (input as any).command;
        lastCompletedAction = "shell command completed";
        if (typeof command === "string" && taskId) {
          const state = loadState(config.stateDir, taskId, worktree);
          const diffHash = currentDiffHash(worktree, state.baseSha);
          if (officialJevAcceptance(command, event.result, event.isError, taskId, process.env.PI_WORKSPACE_TASK_ID, diffHash)) {
            const alreadyAccepted = terminalAcceptanceCurrent() || stillAccepted(ctx);
            if (markAccepted(ctx, diffHash) && !alreadyAccepted) telemetry(ctx, "delivery", { verdict: "accept", diffHash, via: "jev-cli-tool" });
          }
        }
        if (typeof command === "string" && /jev-decide\s+evidence\b/.test(command)) {
          nextActionOverride = "inspect the recorded verification evidence, then run the existing JEV delivery gate once";
        } else if (typeof command === "string" && /(?:verify|test|check)[^/\\]*\.sh|\.\/verify\.sh/.test(command)) {
          nextActionOverride = "if validation passed, record it with jev-decide evidence for that exact command; if it failed, fix the reported item before delivery";
        }
      }
    }
    telemetry(ctx, "tool", { tool: event.toolName, failed: event.isError, durationMs: event.durationMs });
    advisory(await hook(ctx, event.isError ? "PostToolUseFailure" : "PostToolUse", {
      tool_name: event.toolName, tool_input: input, tool_response: event.result, tool_use_id: event.toolCallId,
    }));
  });
  pi.on("message_end", (event, ctx) => {
    const usage = usageRecord(event.message);
    if (!usage) return;
    const route = [...ctx.sessionManager.getBranch()].reverse().find((entry) =>
      entry.type === "custom" && entry.customType === "9router-last-route");
    const routedModel = route?.type === "custom" ? (route.data as any)?.model : undefined;
    telemetry(ctx, "request", { ...usage, routedModel: typeof routedModel === "string" ? routedModel : null });
    if (ctx.model?.provider !== "9router" || typeof routedModel !== "string") return;
    const upstream = ctx.modelRegistry.find("9router", routedModel);
    if (!upstream) return;
    const conservative = conservativeRoutedModel(ctx.model, upstream);
    if (!conservative) return;
    void pi.setModel(conservative).then((changed) => {
      telemetry(ctx, changed ? "router_context_lowered" : "router_context_unavailable", {
        routedModel, selectedContextWindow: ctx.model?.contextWindow, observedContextWindow: upstream.contextWindow,
        selectedMaxTokens: ctx.model?.maxTokens, observedMaxTokens: upstream.maxTokens,
      });
      if (changed) contextWarned = false;
    }).catch(() => telemetry(ctx, "router_context_unavailable", { routedModel }));
  });
  pi.on("turn_end", (_event, ctx) => {
    const usage = ctx.getContextUsage();
    telemetry(ctx, "context", { tokens: usage?.tokens, percent: usage?.percent, contextWindow: usage?.contextWindow });
    const warningThreshold = contextWarningThreshold(usage?.contextWindow);
    if (!contextWarned && (usage?.tokens ?? 0) >= warningThreshold) {
      contextWarned = true;
      const percent = usage?.contextWindow ? Math.round((usage.tokens ?? 0) / usage.contextWindow * 100) : null;
      const level = percent === null ? `${warningThreshold} tokens` : `${percent}% da janela`;
      checkpoint(ctx, "CHECKPOINTING");
      pi.sendMessage({ customType: "workspace-context", content: `Contexto em ${usage?.tokens ?? 0} tokens (${level}). O Pi gerencia a compactação automática; o checkpoint da demanda foi persistido.`, display: true }, { triggerTurn: false });
    }
  });
  pi.on("session_before_compact", (event, ctx) => {
    if (taskId && continuation) {
      if (terminalAcceptanceCurrent()) return undefined;
      if (continuation.executionState === "BLOCKED") return { cancel: true };
      const state = loadState(config.stateDir, taskId, worktree);
      const baseline = continuation.lastCompactionProgress;
      const evidenceCount = validEvidenceCount(state.evidence, currentDiffHash(worktree, state.baseSha));
      const materiallyAdvanced = state.editSeq > baseline.editSeq
        || state.evidenceSeq > baseline.evidenceSeq
        || evidenceCount > baseline.evidenceCount
        || activityCount > (baseline.activityCount ?? 0);
      continuation.compactionsWithoutProgress = materiallyAdvanced ? 0 : (continuation.compactionsWithoutProgress ?? 0) + 1;
      const compactionLimit = limits().compactionsWithoutProgress;
      if (compactionLimit > 0 && continuation.compactionsWithoutProgress > compactionLimit) {
        checkpoint(ctx, "BLOCKED", { reason: "COMPACTION_WITHOUT_PROGRESS" });
        telemetry(ctx, "compaction_guard", { reason: "COMPACTION_WITHOUT_PROGRESS", consecutive: continuation.compactionsWithoutProgress,
          tokensBefore: event.preparation.tokensBefore, willRetry: event.willRetry });
        ctx.ui.notify(describeStop("COMPACTION_WITHOUT_PROGRESS", stopFacts()), "warning");
        return { cancel: true };
      }
    }
    checkpoint(ctx, "COMPACTING");
  });
  pi.on("session_compact", (_event, ctx) => {
    contextWarned = false;
    if (taskId) resetLedger(config.stateDir, retrievalScopeId(gitTop(ctx.cwd), "pi", taskId));
    telemetry(ctx, "compaction");
    if (taskId && continuation) {
      const state = loadState(config.stateDir, taskId, worktree);
      continuation.lastCompactionProgress = { editSeq: state.editSeq, evidenceSeq: state.evidenceSeq, evidenceCount: validEvidenceCount(state.evidence, currentDiffHash(worktree, state.baseSha)), activityCount };
    }
    checkpoint(ctx, "RESUMING");
  });
  pi.on("session_compact_failed", (event, ctx) => {
    // Pi may retry after overflow or a truncated response. Preserve the
    // checkpoint, but leave its native retry path runnable.
    const failure = classifyProviderFailure(String(event.reason ?? ""));
    if (event.willRetry) checkpoint(ctx, "RECOVERING");
    else {
      const detail = safeStopDetail(`compactação falhou${event.reason ? ` (${event.reason})` : ""}`);
      checkpoint(ctx, "BLOCKED", { reason: failure, detail });
      if (taskId) ctx.ui.notify(describeStop(failure, stopFacts(detail)), "warning");
    }
    telemetry(ctx, "compaction_failed", { reason: event.reason, aborted: event.aborted, willRetry: event.willRetry, fromExtension: event.fromExtension });
  });
  pi.on("agent_before_settle", async (event, ctx) => {
    if (event.outcome !== "completed") {
      // A failed or aborted run is not a time/progress limit: record why it ended.
      if (taskId && continuation && loadState(config.stateDir, taskId, worktree).acceptance.length && !terminalAcceptanceCurrent()) {
        if (event.outcome === "aborted") {
          checkpoint(ctx, "STOPPED", { reason: "USER_STOPPED", detail: "execução abortada pelo usuário" });
          telemetry(ctx, "continuation_stopped", { reason: "USER_STOPPED", outcome: "aborted" });
        }
        else {
          const last = [...(event.context?.llmMessages ?? [])].reverse().find((message: any) => message?.role === "assistant") as any;
          const detail = safeStopDetail(String(last?.errorMessage ?? "")) ?? "execução do agente falhou";
          const reason = classifyProviderFailure(detail);
          checkpoint(ctx, "BLOCKED", { reason, detail });
          telemetry(ctx, "continuation_stopped", { reason, outcome: "error", detail });
          ctx.ui.notify(describeStop(reason, stopFacts(detail)), "warning");
        }
      }
      return;
    }
    const accepted = acceptedBoundary(ctx, event);
    if (accepted) return accepted;
    if (stoppedByUser) { checkpoint(ctx, "STOPPED"); return; }
    if (stillAccepted(ctx)) { markAccepted(ctx, acceptedHash!); return acceptedBoundary(ctx, event); }
    if (continuation?.executionState === "BLOCKED") return;
    checkpoint(ctx, "CHECKPOINTING");
    acceptedHash = undefined;
    acceptedVersion = undefined;
    const result: any = await hook(ctx, "Stop", { tool_use_id: `pi-settle-${++boundarySeq}` });
    if (stillAccepted(ctx)) { markAccepted(ctx, acceptedHash!); return acceptedBoundary(ctx, event); }
    const state = taskId ? loadState(config.stateDir, taskId, worktree) : undefined;
    const jevReason = result?.decision === "block" ? result.reason : undefined;
    // A queued user message will drive the next turn; that is neither a stop nor a limit.
    if (state?.acceptance.length && ctx.hasPendingMessages()) return;
    const next = state && continuation ? settleProgress(state) : undefined;
    progressSinceSettle = false;
    let stop = state && next ? continuationStop(ctx, state, jevReason, next) : undefined;
    // Mesmo bloqueio do gate sobre o mesmo candidato/evidência/fatos: a continuação não produz fato novo. Estaciona com a causa e a
    // condição de retomada persistidas; ler outros arquivos não conta como mudança material.
    let tracked: ReturnType<typeof trackBlocker> | undefined;
    let fingerprint: ReturnType<typeof blockerFingerprint> | undefined;
    if (state && continuation && state.acceptance.length && !stop) {
      if (jevReason) {
        fingerprint = blockerFingerprint(materialState(state), jevReason);
        tracked = trackBlocker(continuation, fingerprint.key);
        continuation.blockerKey = fingerprint.key; continuation.blockerStateKey = fingerprint.stateKey; continuation.blockerRepeats = tracked.repeats;
        if (tracked.park) {
          continuation.unblockCondition = `resolver o bloqueio do gate (${safeStopDetail(jevReason)?.slice(0, 160) ?? "ver jev-decide deliver"})`;
          stop = { reason: "LOGICAL_BLOCKER", detail: safeStopDetail(`${tracked.repeats - 1} continuações sob o mesmo bloqueio: ${jevReason}`) };
        }
      } else if (continuation.blockerKey) { delete continuation.blockerKey; delete continuation.blockerStateKey; continuation.blockerRepeats = 0; }
    }
    if (state && continuation && next && state.acceptance.length && !stop) {
      continuation.autoContinueCount = next.autoContinueCount;
      continuation.noProgressCount = next.noProgressCount;
      continuation.lastProgressKey = next.key;
      if (next.advanced) continuation.lastMaterialProgressAt = Date.now();
      continuation.executionState = "RESUMING";
      continuation.nextAction = state.evidenceSeq < state.editSeq
        ? "executar as validações pendentes da demanda"
        : "retomar a demanda existente pelo próximo critério ainda sem evidência";
      checkpoint(ctx, "RESUMING");
      const instruction = continuationInstruction(continuation?.nextAction, jevReason);
      if (result?.decision !== "block") telemetry(ctx, "continuation", {
        autoContinueCount: continuation?.autoContinueCount ?? 0,
        noProgressCount: continuation?.noProgressCount ?? 0,
        activityCount,
      });
      return { entries: [...event.entries, {
        type: "custom_message" as const, customType: result?.decision === "block" ? "workspace-gate" : "workspace-continuation",
        content: `Retome a demanda existente (${taskId}). Objetivo original: ${continuation?.goal}. Critérios originais: ${continuation?.acceptance.join("; ")}. Progresso persistido: ${continuation?.relevantFiles.slice(-8).join(", ") || "nenhum arquivo registrado"}. Próxima ação: ${instruction}. Preserve os critérios e não repita etapas concluídas.${stallNudge(continuation?.noProgressCount ?? 0)}`, display: true,
      }], continue: true };
    }
    // Park only for a real, named cause; without continuity state there is nothing to park.
    if (state?.acceptance.length && !stoppedByUser && stop) parkDemand(ctx, stop, stop.reason === "NO_MATERIAL_PROGRESS" ? next?.noProgressCount : undefined);
    if (result?.systemMessage) ctx.ui.notify(result.systemMessage, "warning");
  });
  pi.on("agent_settled", (_event, ctx) => {
    if (!stillAccepted(ctx)) {
      if (taskId && loadState(config.stateDir, taskId, worktree).acceptance.length && !stoppedByUser
        && !["BLOCKED", "STOPPED", "WAITING_INPUT"].includes(continuation?.executionState ?? "")) checkpoint(ctx, "RUNNING");
      return;
    }
    checkpoint(ctx, "ACCEPTED");
    const last = [...ctx.sessionManager.getBranch()].reverse().find((entry) =>
      entry.type === "custom" && entry.customType === "workspace-delivery" && (entry.data as any)?.taskId === taskId);
    if (last?.type === "custom" && (last.data as any)?.accepted && (last.data as any)?.stateVersion === acceptedVersion) return;
    pi.appendEntry("workspace-delivery", { taskId, accepted: true, diffHash: acceptedHash, stateVersion: acceptedVersion });
  });
  async function preservePending(ctx: ExtensionContext) {
    await queue;
    if (!taskId || !config.projectMatched) return;
    if (terminalAcceptanceCurrent()) { checkpoint(ctx, "ACCEPTED"); return; }
    const state = loadState(config.stateDir, taskId, worktree);
    if (!state.editSeq) { checkpoint(ctx, stoppedByUser ? "STOPPED" : "WAITING_INPUT"); return; }
    if (stateVersion() === persistedVersion && collectChanges(worktree, { base: state.baseSha }).diffHash === persistedGateHash) return;
    // A cancelled run or /new must not silently lose an edited, unaccepted demand.
    // Record the gate once; do not start another model turn during shutdown.
    try {
      const result = await cli(ctx, ["deliver"]);
      const report = JSON.parse(result.stdout);
      lastGateHash = report.changes?.diffHash;
      persistedGateHash = lastGateHash;
      persistedVersion = stateVersion();
      telemetry(ctx, "delivery", { verdict: report.verdict, diffHash: lastGateHash, via: "session_close" });
      if (report.verdict !== "accept") ctx.ui.notify(`Entrega pendente (${report.verdict}).`, "warning");
      checkpoint(ctx, report.verdict === "accept" ? "ACCEPTED" : stoppedByUser ? "STOPPED" : "WAITING_INPUT");
    } catch {
      telemetry(ctx, "delivery", { verdict: "pending", via: "session_close_error" });
      ctx.ui.notify("Gate indisponível no fechamento; entrega pendente.", "warning");
      checkpoint(ctx, "BLOCKED");
    }
  }
  pi.on("session_before_switch", async (_event, ctx) => { await preservePending(ctx); });
  pi.on("session_before_tree", async (_event, ctx) => { await preservePending(ctx); });
  pi.on("session_shutdown", async (_event, ctx) => { await preservePending(ctx); telemetry(ctx, "session_end"); });
}
