import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendFileSync, chmodSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { DecisionLayer, loadConfig, realDeps, resolvePoint, type Config } from "../../jev/decision-layer.ts";
import { handleHook } from "../../jev/hook.ts";
import { loadState, saveState, setCurrentSession, wantsRepeat } from "../../jev/taskstate.ts";
import { collectChanges, gitTop, listPending } from "../../jev/delivery.ts";
import { resetLedger } from "../../jev/context-retrieval.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const PROFILES = ["FAST", "DEV", "REASON", "REVIEW", "PI-MEMORY"];
const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const CONTEXT_WARNING_RATIO = 0.75;
const CONTEXT_WARNING_FALLBACK = 80_000;

export function contextWarningThreshold(contextWindow?: number): number {
  if (typeof contextWindow !== "number" || !Number.isFinite(contextWindow) || contextWindow <= 0) return CONTEXT_WARNING_FALLBACK;
  return Math.floor(contextWindow * CONTEXT_WARNING_RATIO);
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

export default function workspace(pi: ExtensionAPI) {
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
      goal: state.goal, acceptance: state.acceptance, scope: state.scope })).digest("hex");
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
        acceptedHash = event.verdict === "accept" ? lastGateHash : undefined;
        acceptedVersion = acceptedHash ? stateVersion() : undefined;
        // A blocking Stop has not called recordPending yet.
        if (event.verdict === "accept") { persistedGateHash = lastGateHash; persistedVersion = stateVersion(); }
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
      setCurrentSession(config.stateDir, worktree, taskId, "pi");
      if (!orchestrated) advisory(await hook(ctx, "SessionStart", { source: "resume" }));
      ctx.ui.setStatus("workspace", `demanda ${taskId}`);
    }
    telemetry(ctx, "session_start", { gatesEnabled: config.projectMatched });
  }
  pi.on("session_start", async (event, ctx) => { await bindSession(ctx, event.reason === "fork"); });
  pi.on("session_tree", async (_event, ctx) => {
    await bindSession(ctx);
    if (taskId) resetLedger(config.stateDir, taskId);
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
      acceptedHash = undefined;
      acceptedVersion = undefined;
      lastGateHash = undefined;
      persistedGateHash = undefined;
      persistedVersion = undefined;
      setCurrentSession(config.stateDir, worktree, taskId, "pi");
      pi.appendEntry("workspace-demand", { taskId, worktree, piSessionId: ctx.sessionManager.getSessionId() });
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
      acceptedHash = accepted ? lastGateHash : undefined;
      acceptedVersion = accepted ? persistedVersion : undefined;
      telemetry(ctx, "delivery", { verdict: report.verdict, diffHash: report.changes?.diffHash, accepted });
      ctx.ui.notify(JSON.stringify({ taskId, verdict: report.verdict, reasons: report.reasons }), accepted ? "info" : "warning");
      pi.appendEntry("workspace-delivery", { taskId, accepted, diffHash: report.changes?.diffHash, stateVersion: persistedVersion });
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
    inputs.set(event.toolCallId, event.input);
    const result: any = await hook(ctx, "PreToolUse", { tool_name: event.toolName, tool_input: event.input, tool_use_id: event.toolCallId });
    if (result?.hookSpecificOutput?.permissionDecision === "deny") return { block: true, reason: result.hookSpecificOutput.permissionDecisionReason };
  });
  pi.on("before_agent_start", async (event, ctx) => {
    if (event.messageType !== "user") return;
    const selected = await resumePending(ctx, event.prompt);
    if (!selected) return;
    return { message: { customType: "workspace-demand-resumed", content: `Contexto operacional recuperado: demanda ${selected.sessionId}; worktree efetiva ${selected.repo}. A extensão encaminha ferramentas para essa worktree e mantém a identidade JEV original.`, display: false } };
  });
  pi.on("input", (event) => {
    // Preserve explicit requests to repeat without classifying the user's prompt.
    if (!taskId) return;
    const state = loadState(config.stateDir, taskId, worktree);
    state.allowRepeat = wantsRepeat(event.text);
    saveState(config.stateDir, state);
  });
  pi.on("tool_execution_end", async (event, ctx) => {
    const input = inputs.get(event.toolCallId);
    inputs.delete(event.toolCallId);
    telemetry(ctx, "tool", { tool: event.toolName, failed: event.isError, durationMs: event.durationMs });
    advisory(await hook(ctx, event.isError ? "PostToolUseFailure" : "PostToolUse", {
      tool_name: event.toolName, tool_input: input, tool_response: event.result, tool_use_id: event.toolCallId,
    }));
  });
  pi.on("message_end", (event, ctx) => {
    const usage = usageRecord(event.message);
    if (usage) telemetry(ctx, "request", usage);
  });
  pi.on("turn_end", (_event, ctx) => {
    const usage = ctx.getContextUsage();
    telemetry(ctx, "context", { tokens: usage?.tokens, percent: usage?.percent, contextWindow: usage?.contextWindow });
    const warningThreshold = contextWarningThreshold(usage?.contextWindow);
    if (!contextWarned && (usage?.tokens ?? 0) >= warningThreshold) {
      contextWarned = true;
      const percent = usage?.contextWindow ? Math.round((usage.tokens ?? 0) / usage.contextWindow * 100) : null;
      const level = percent === null ? `${warningThreshold} tokens` : `${percent}% da janela`;
      pi.sendMessage({ customType: "workspace-context", content: `Contexto em ${usage?.tokens ?? 0} tokens (${level}): finalize a demanda, faça /compact ou abra /new com handoff curto.`, display: true }, { triggerTurn: false });
    }
  });
  pi.on("session_compact", (_event, ctx) => {
    contextWarned = false;
    if (taskId) resetLedger(config.stateDir, taskId);
    telemetry(ctx, "compaction");
  });
  pi.on("agent_before_settle", async (event, ctx) => {
    if (event.outcome !== "completed") return;
    if (stillAccepted(ctx)) return;
    acceptedHash = undefined;
    acceptedVersion = undefined;
    const result: any = await hook(ctx, "Stop", { tool_use_id: `pi-settle-${++boundarySeq}` });
    if (result?.decision === "block") return { entries: [...event.entries, {
      type: "custom_message" as const, customType: "workspace-gate", content: result.reason, display: true,
    }], continue: true };
    if (result?.systemMessage) ctx.ui.notify(result.systemMessage, "warning");
  });
  pi.on("agent_settled", (_event, ctx) => {
    if (!stillAccepted(ctx)) return;
    const last = [...ctx.sessionManager.getBranch()].reverse().find((entry) =>
      entry.type === "custom" && entry.customType === "workspace-delivery" && (entry.data as any)?.taskId === taskId);
    if (last?.type === "custom" && (last.data as any)?.accepted && (last.data as any)?.stateVersion === acceptedVersion) return;
    pi.appendEntry("workspace-delivery", { taskId, accepted: true, diffHash: acceptedHash, stateVersion: acceptedVersion });
  });
  async function preservePending(ctx: ExtensionContext) {
    await queue;
    if (!taskId || !config.projectMatched) return;
    const state = loadState(config.stateDir, taskId, worktree);
    if (!state.editSeq) return;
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
    } catch {
      telemetry(ctx, "delivery", { verdict: "pending", via: "session_close_error" });
      ctx.ui.notify("Gate indisponível no fechamento; entrega pendente.", "warning");
    }
  }
  pi.on("session_before_switch", async (_event, ctx) => { await preservePending(ctx); });
  pi.on("session_before_tree", async (_event, ctx) => { await preservePending(ctx); });
  pi.on("session_shutdown", async (_event, ctx) => { await preservePending(ctx); telemetry(ctx, "session_end"); });
}
