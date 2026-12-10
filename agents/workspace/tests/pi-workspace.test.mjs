import { test, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import workspace, { safeStopDetail, conservativeRoutedModel, contextWarningThreshold, effectivePiConfig, profileTarget, usageRecord, validEvidenceCount, redactCheckpointText, PROFILES } from "../pi/extensions/workspace.ts";
import { loadConfig, POINTS } from "../jev/decision-layer.ts";
import { currentSession, loadState, saveState } from "../jev/taskstate.ts";
import { normalize } from "../jev/hook.ts";
import { recordPending } from "../jev/delivery.ts";
import { summarize } from "../pi/usage.mjs";
import settings from "../pi/settings.json" with { type: "json" };
import { defaultYoloMode } from "../../pi/packages/nolo-default-yolo.ts";
import { LIMIT_REACHED_STALL_CEILING, activityFingerprint, canAutoResolveJevBlock, checkpointPath, classifyJevBlock, classifyProviderFailure, continuityLimits, describeStop, recordActivity, continuationInstruction, deriveNextAction, explicitStop, nextProgress, officialJevAcceptance, readCheckpoint, withinExecutionBudget, withinNoProgressLimit, writeCheckpoint } from "../pi/extensions/continuity.ts";

const roots = [];
const LIMIT_VARS = ["PI_WORKSPACE_MAX_AUTO_CONTINUE_MS", "PI_WORKSPACE_MAX_STALLED_CONTINUES", "PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS"];
const savedLimits = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
function useLimits(values) { for (const [name, value] of Object.entries(values)) process.env[name] = String(value); }
afterEach(() => { for (const name of LIMIT_VARS) { if (savedLimits[name] === undefined) delete process.env[name]; else process.env[name] = savedLimits[name]; } });
after(() => { for (const path of roots) rmSync(path, { recursive: true, force: true }); });

test("continuation next action comes from missing artifacts, evidence state, then the JEV gate", () => {
  const f = fixture();
  const criteria = ["alpha.txt exactly alpha=one", "smoke.test.mjs strict tests pass", "JEV evidence accepted", "JEV gate ACCEPT"];
  writeFileSync(join(f.repo, "alpha.txt"), "alpha=one");
  mkdirSync(join(f.repo, "smoke.test.mjs"));
  assert.match(deriveNextAction(criteria, f.repo, 1, -1, 0), /smoke\.test\.mjs/);
  rmSync(join(f.repo, "smoke.test.mjs"), { recursive: true });
  assert.match(deriveNextAction(criteria, f.repo, 1, -1, 0), /smoke\.test\.mjs/);

  writeFileSync(join(f.repo, "smoke.test.mjs"), "test\n");
  assert.match(deriveNextAction(criteria, f.repo, 2, -1, 0), /validation.*jev-decide evidence/i);
  assert.match(deriveNextAction(criteria, f.repo, 2, 2, 1), /jev-decide deliver once/i);
  const artifactAction = "complete the persisted acceptance criterion for smoke.test.mjs: create it";
  const missingEvidence = "Conclusão barrada (1/3): sem evidência de verificação. Faça: rode a verificação afetada depois da última edição";
  assert.equal(continuationInstruction(artifactAction, missingEvidence), artifactAction);
  assert.equal(continuationInstruction("run validation and record evidence", missingEvidence), missingEvidence);
  const reviewBlock = `${missingEvidence}; depois rode a revisão independente sobre este diff`;
  assert.equal(continuationInstruction(artifactAction, reviewBlock), reviewBlock);
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "pi-workspace-")); roots.push(root);
  const repo = join(root, "repo"); mkdirSync(repo);
  const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  git("init", "-q"); git("config", "user.email", "test@example.invalid"); git("config", "user.name", "Test");
  writeFileSync(join(repo, "app.js"), "export const a = 1;\n");
  git("add", "."); git("commit", "-qm", "initial");
  const configPath = join(root, "policy.json");
  writeFileSync(configPath, JSON.stringify({ version: 1, allowActive: true, stateDir: join(root, "jev"),
    guards: { loop: "active", stop: "active" }, requireCriteria: true,
    points: Object.fromEntries(POINTS.map((id) => [id, { mode: "off" }])), projects: { [repo]: {} } }));
  process.env.JEV_DECISIONS_CONFIG = configPath;
  process.env.JEV_CRG_SYNC = "0";
  process.env.XDG_STATE_HOME = join(root, "telemetry");
  const handlers = {}, commands = {}, entries = [], messages = [], notices = [];
  const pi = {
    on(name, fn) { handlers[name] = fn; },
    registerCommand(name, command) { commands[name] = command; },
    appendEntry(customType, data) { entries.push({ type: "custom", customType, data }); },
    sendMessage(message, options) { assert.equal(options?.triggerTurn, false); messages.push(message); },
    async exec(command, args, options) {
      try { return { code: 0, stdout: execFileSync(command, args, { cwd: options.cwd, encoding: "utf8", timeout: options.timeout, stdio: ["ignore", "pipe", "pipe"] }), stderr: "", killed: false }; }
      catch (error) { return { code: error.status ?? 1, stdout: error.stdout ?? "", stderr: error.stderr ?? "", killed: error.signal === "SIGTERM" }; }
    },
  };
  const ctx = { cwd: repo, waitForIdle: async () => {}, sessionManager: { getSessionId: () => "native-session", getBranch: () => entries },
    ui: { setStatus() {}, notify(text) { notices.push(text); } }, hasPendingMessages: () => false,
    getContextUsage: () => ({ tokens: 62000, percent: 62, contextWindow: 100000 }) };
  workspace(pi);
  const telemetryFile = join(root, "telemetry/pi/demands.jsonl");
  return { root, repo, configPath, handlers, commands, entries, messages, notices, ctx, pi, telemetryFile };
}

async function deliverThroughPiTool(f, id, toolCallId = "jev-deliver") {
  const command = `PI_WORKSPACE_TASK_ID=${id} jev-decide deliver --repo ${f.repo} --session ${id}`;
  const tool = { toolName: "bash", toolCallId, input: { command } };
  assert.equal((await f.handlers.tool_call(tool, f.ctx))?.block, undefined);
  const stdout = execFileSync("node", ["--no-warnings", new URL("../jev/jev-decide.ts", import.meta.url).pathname,
    "deliver", "--repo", f.repo, "--session", id], {
    cwd: f.repo, encoding: "utf8", env: { ...process.env, PI_WORKSPACE_TASK_ID: id },
  });
  const result = { content: [{ type: "text", text: stdout }], isError: false };
  await f.handlers.tool_execution_end({ ...tool, isError: false, result }, f.ctx);
  return JSON.parse(stdout);
}

test("Pi runtime is explicit; shadow classifications are removed without weakening guards", () => {
  assert.equal(normalize({ runtime: "pi", hook_event_name: "PreToolUse" }).agent, "pi");
  const f = fixture(); const cfg = loadConfig(f.configPath, f.repo);
  cfg.points.task_classification.mode = "shadow";
  const result = effectivePiConfig(cfg);
  assert.equal(result.points.task_classification.mode, "off");
  assert.equal(cfg.points.task_classification.mode, "shadow");
  assert.deepEqual(result.guards, cfg.guards);
});

test("orchestrated Pi session does not replace or add an interactive session pointer", async () => {
  const f = fixture();
  const previousOrchestrated = process.env.JEV_ORCHESTRATED;
  const previousTaskId = process.env.PI_WORKSPACE_TASK_ID;
  process.env.JEV_ORCHESTRATED = "1";
  process.env.PI_WORKSPACE_TASK_ID = "orchestrated-task";
  try {
    await f.handlers.session_start({}, f.ctx);
    assert.equal(currentSession(loadConfig(f.configPath, f.repo).stateDir, f.repo), null);
  } finally {
    if (previousOrchestrated === undefined) delete process.env.JEV_ORCHESTRATED;
    else process.env.JEV_ORCHESTRATED = previousOrchestrated;
    if (previousTaskId === undefined) delete process.env.PI_WORKSPACE_TASK_ID;
    else process.env.PI_WORKSPACE_TASK_ID = previousTaskId;
  }
});

test("profiles require validated mappings, discovered limits and supported reasoning", () => {
  const registry = { find: (_provider, id) => id === "fixture" ? { id, contextWindow: 64000, maxTokens: 8000, reasoning: false } : undefined };
  const catalog = { version: 1, validated: true, profiles: { DEV: { provider: "9router", model: "fixture" }, "PI-MEMORY": { provider: "9router", model: "fixture" } } };
  for (const profile of PROFILES) assert.throws(() => profileTarget({}, profile, registry), /catálogo validado/);
  assert.equal(profileTarget(catalog, "DEV", registry).thinking, "off");
  assert.equal(profileTarget(catalog, "PI-MEMORY", registry).thinking, "off");
  catalog.profiles.DEV.authorized = false;
  assert.throws(() => profileTarget(catalog, "DEV", registry), /autorização efetiva/);
  delete catalog.profiles.DEV.authorized;
  catalog.profiles.DEV.validated = false;
  assert.throws(() => profileTarget(catalog, "DEV", registry), /homologação/);
  delete catalog.profiles.DEV.validated;
  catalog.profiles.DEV.thinking = "high";
  assert.throws(() => profileTarget(catalog, "DEV", registry), /Thinking/);
  catalog.profiles.DEV.model = "missing";
  assert.throws(() => profileTarget(catalog, "DEV", registry), /não descoberto/);
});

test("9Router fallback metadata can only lower the active combo limits", () => {
  const combo = { provider: "9router", id: "DEV", contextWindow: 128000, maxTokens: 16384 };
  const smaller = { provider: "9router", id: "cf/small", contextWindow: 64000, maxTokens: 4096 };
  assert.deepEqual(conservativeRoutedModel(combo, smaller), { ...combo, contextWindow: 64000, maxTokens: 4096 });
  assert.equal(conservativeRoutedModel(combo, { ...smaller, contextWindow: 256000, maxTokens: 64000 }), undefined);
  assert.equal(conservativeRoutedModel(combo, { ...smaller, provider: "other" }), undefined);
});

test("agent-lean defaults to economical DEV and only cycles through named combos", () => {
  assert.equal(settings.defaultProvider, "9router");
  assert.equal(settings.defaultModel, "DEV");
  assert.equal(settings.defaultThinkingLevel, "low");
  assert.deepEqual(PROFILES, ["FAST", "DEV", "REASON", "REVIEW", "PI-MEMORY"]);
  assert.deepEqual(settings.enabledModels, ["9router/FAST", "9router/DEV", "9router/REASON", "9router/REVIEW", "9router/pi-memory"]);
  assert.ok(!settings.enabledModels.some((model) => /^(9router\/)?(cc\/|cx\/|gcli\/|oc\/)/.test(model)));
});

test("agent-lean loads the yolo default before pi-nolo", () => {
  const defaultYolo = settings.packages.indexOf("~/.pi/agent/packages/nolo-default-yolo.ts");
  const nolo = settings.packages.indexOf("~/.pi/agent/npm/node_modules/pi-nolo");
  assert.ok(defaultYolo >= 0, "default yolo package is configured");
  assert.ok(nolo >= 0, "pi-nolo package is configured");
  assert.ok(defaultYolo < nolo, "the default mode is written before pi-nolo initializes");
});

test("Nolo abre em yolo full por padrão; projeto e arquivo global podem sobrepor", () => {
  const root = mkdtempSync(join(tmpdir(), "pi-nolo-default-")); roots.push(root);
  const home = join(root, "home"), project = join(root, "project");
  mkdirSync(join(home, ".pi", "agent"), { recursive: true });
  mkdirSync(project, { recursive: true });
  assert.equal(defaultYoloMode(project, home), "full");
  writeFileSync(join(home, ".pi", "agent", "nolo.json"), JSON.stringify({ defaultYoloMode: "writes" }));
  assert.equal(defaultYoloMode(project, home), "writes");
  mkdirSync(join(project, ".pi"));
  writeFileSync(join(project, ".pi", "nolo.json"), JSON.stringify({ defaultYoloMode: "off" }));
  assert.equal(defaultYoloMode(project, home), "off");
});

test("context warning follows the model window and stays quiet after an effective compact", () => {
  const threshold = contextWarningThreshold(128000);
  assert.equal(threshold, 96000);
  assert.ok(61276 < threshold, "the previous 61,276-token compact result must not retrigger the warning");
  assert.equal(contextWarningThreshold(64000), 48000);
  assert.equal(contextWarningThreshold(undefined), 80000);
});

test("continuity checkpoint is atomic, private, isolated per demand, and bounded by progress", () => {
  const root = mkdtempSync(join(tmpdir(), "pi-continuity-")); roots.push(root);
  const a = { version: 1, taskId: "task-a", repository: "/fixture", worktree: "/fixture/wt", branch: "work",
    headBase: "abc", goal: "fixture", acceptance: ["criterion"], executionState: "RUNNING", progress: { editSeq: 1, evidenceSeq: -1, evidenceCount: 0 },
    lastCompactionProgress: { editSeq: 1, evidenceSeq: -1, evidenceCount: 0 },
    relevantFiles: ["a.md"], lastAction: "edited a.md", nextAction: "validate a.md", blockers: [], evidence: [], restrictions: [], previousSessionId: "old", autoContinueCount: 0, noProgressCount: 0, lastProgressKey: "1:-1:0", stoppedByUser: false };
  const path = writeCheckpoint(join(root, "state"), a);
  assert.equal(readCheckpoint(join(root, "state"), "task-a", "/fixture/wt").taskId, "task-a");
  assert.equal(readCheckpoint(join(root, "state"), "task-a", "/fixture/other-wt"), undefined);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.notEqual(checkpointPath(join(root, "state"), "task-a", "/fixture/wt"), checkpointPath(join(root, "state"), "task-b", "/fixture/wt"));
  assert.notEqual(checkpointPath(join(root, "state"), "task-a", "/fixture/wt"), checkpointPath(join(root, "state"), "task-a", "/fixture/other-wt"));
  assert.equal(nextProgress(a, 1, -1, 0).noProgressCount, 1);
  assert.equal(nextProgress(a, 2, -1, 0).noProgressCount, 0);
  assert.equal(explicitStop("pare"), true);
  assert.equal(explicitStop("retome a demanda"), false);
});

test("telemetry records usage and missing cache as unknown, never message text", () => {
  const record = usageRecord({ role: "assistant", provider: "9router", model: "fixture", content: "PRIVATE", usage: { input: 12, output: 3 }, stopReason: "stop" });
  assert.equal(record.cacheRead, null);
  assert.equal(record.input, 12);
  assert.ok(!JSON.stringify(record).includes("PRIVATE"));
});

test("compaction progress counts unique successful evidence for the current diff only", () => {
  const entries = [
    { command: "node --test tests/outputs.test.mjs", ok: true, diffHash: "current" },
    { command: "jev-decide evidence --cmd \"node --test tests/outputs.test.mjs\"", ok: true, diffHash: "current" },
    { command: "node --test tests/outputs.test.mjs", ok: false, diffHash: "current" },
    { command: "node --test tests/other.test.mjs", ok: true, diffHash: "old" },
  ];
  assert.equal(validEvidenceCount(entries, "current"), 1);
  entries.push({ command: "node --test tests/independent.test.mjs", ok: true, diffHash: "current" });
  assert.equal(validEvidenceCount(entries, "current"), 2);
});

test("checkpoint redaction covers secret arguments and authorization headers", () => {
  const safe = redactCheckpointText("test --password supersecret --token=abc Authorization: Bearer xyz");
  assert.ok(!/supersecret|abc|xyz/.test(safe));
  assert.match(safe, /password \[redacted\]/);
});

test("only an explicit current-task JEV deliver result can establish acceptance", () => {
  const result = { content: [{ type: "text", text: JSON.stringify({ verdict: "accept", exitCode: 0, changes: { diffHash: "current" } }) }] };
  assert.equal(officialJevAcceptance("PI_WORKSPACE_TASK_ID=task-a jev-decide deliver", result, false, "task-a", "task-a", "current"), true);
  assert.equal(officialJevAcceptance("PI_WORKSPACE_TASK_ID=task-b jev-decide deliver", result, false, "task-a", "task-a", "current"), false);
  assert.equal(officialJevAcceptance("jev-decide deliver --session task-b", result, false, "task-a", "task-a", "current"), false);
  assert.equal(officialJevAcceptance("jev-decide deliver", { content: [{ type: "text", text: "Gate de entrega: accept" }] }, false, "task-a", "task-a", "current"), false);
  assert.equal(officialJevAcceptance("jev-decide deliver", result, false, "task-a", "task-a", "other"), false);
  assert.equal(officialJevAcceptance("jev-decide deliver && echo done", result, false, "task-a", "task-a", "current"), false);
});

test("9Router upstream header metadata lowers only the current session model", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  f.ctx.model = { provider: "9router", id: "DEV", contextWindow: 128000, maxTokens: 16384 };
  f.ctx.modelRegistry = { find: (_provider, id) => id === "cf/fallback"
    ? { provider: "9router", id, contextWindow: 64000, maxTokens: 4096 } : undefined };
  f.pi.setModel = async (model) => { f.ctx.model = model; return true; };
  f.entries.push({ type: "custom", customType: "9router-last-route", data: { model: "cf/fallback" } });
  await f.handlers.message_end({ message: { role: "assistant", provider: "9router", model: "DEV", stopReason: "stop" } }, f.ctx);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.ctx.model.id, "DEV");
  assert.equal(f.ctx.model.contextWindow, 64000);
  assert.equal(f.ctx.model.maxTokens, 4096);
  const request = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse).find((row) => row.event === "request");
  assert.equal(request.routedModel, "cf/fallback");
});

test("real task CLI, serialized hooks, bounded gate continuations and task correlation", async () => {
  useLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: 3 });
  const f = fixture();
  await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Improve value | test passes | app.js", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  assert.ok(loadState(cfg.stateDir, id).acceptance.length);
  await assert.rejects(f.commands.demand.handler("Another task | passes | app.js", f.ctx), /ainda aberta/);
  const call = { toolCallId: "edit-1", toolName: "write", input: { path: "app.js", content: "export const a = 2;\n" } };
  await f.handlers.tool_call(call, f.ctx);
  writeFileSync(join(f.repo, "app.js"), call.input.content);
  await f.handlers.tool_execution_end({ ...call, isError: false, result: { content: [{ type: "text", text: "PRIVATE_CONTENT" }] } }, f.ctx);
  const boundary = { outcome: "completed", entries: [] };
  assert.equal((await f.handlers.agent_before_settle(boundary, f.ctx))?.continue, true);
  assert.equal((await f.handlers.agent_before_settle(boundary, f.ctx))?.continue, true);
  // the first settle after progress is not a stall; three stalled settles reach the limit of 3
  assert.equal((await f.handlers.agent_before_settle(boundary, f.ctx))?.continue, true);
  assert.equal(await f.handlers.agent_before_settle(boundary, f.ctx), undefined);
  assert.equal(loadState(cfg.stateDir, id).stopBlocks, 2);
  assert.ok(f.notices.some((text) => /PENDENTE/.test(text)));
  await f.handlers.message_end({ message: { role: "assistant", provider: "9router", model: "fixture", usage: { input: 40, output: 5, cacheRead: 30, cacheWrite: 0 }, stopReason: "stop" } }, f.ctx);
  f.ctx.getContextUsage = () => ({ tokens: 100000, percent: 78.125, contextWindow: 128000 });
  await f.handlers.turn_end({}, f.ctx);
  assert.equal(f.messages.filter((x) => x.customType === "workspace-context").length, 1);
  f.ctx.getContextUsage = () => ({ tokens: 61276, percent: 47.871875, contextWindow: 128000 });
  await f.handlers.session_compact({}, f.ctx);
  await f.handlers.turn_end({}, f.ctx);
  await f.handlers.turn_end({}, f.ctx);
  assert.equal(f.messages.filter((x) => x.customType === "workspace-context").length, 1);
  await f.handlers.session_start({}, f.ctx); // restore same demand
  await f.handlers.session_shutdown({}, f.ctx);
  const text = readFileSync(f.telemetryFile, "utf8");
  assert.ok(!text.includes("PRIVATE_CONTENT") && !text.includes("Improve value"));
  assert.equal(statSync(f.telemetryFile).mode & 0o777, 0o600);
  const report = summarize(text.trim().split("\n").map(JSON.parse), id)[0];
  assert.equal(report.requests, 1); assert.equal(report.tools, 1); assert.equal(report.accepted, false);
  assert.equal(report.maxContextTokens, 100000); assert.equal(report.cacheRead, 30);
  assert.deepEqual(report.sessions, ["native-session"]);
});

test("active incomplete demand auto continues after a final response and honors manual stop", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Process fixture documents | app.js updated; smoke.test.mjs exists and tests pass | app.js,smoke.test.mjs", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  const edit = { toolName: "write", toolCallId: "fixture-progress", input: { path: "app.js", content: "export const a = 9;\n" } };
  await f.handlers.tool_call(edit, f.ctx); writeFileSync(join(f.repo, "app.js"), edit.input.content);
  await f.handlers.tool_execution_end({ ...edit, result: "saved", isError: false }, f.ctx);
  const state = loadState(cfg.stateDir, id, f.repo); state.stopBlocks = 2; saveState(cfg.stateDir, state);
  const continued = await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx);
  assert.equal(continued?.continue, true);
  assert.equal(continued.entries.at(-1).customType, "workspace-continuation");
  assert.match(continued.entries.at(-1).content, /smoke\.test\.mjs/);
  const checkpoint = readCheckpoint(cfg.stateDir, id, f.repo);
  assert.equal(checkpoint.taskId, id);
  assert.equal(checkpoint.executionState, "RESUMING");
  assert.match(checkpoint.nextAction, /smoke\.test\.mjs/);
  f.handlers.input({ text: "pare" }, f.ctx);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "STOPPED");
  assert.equal(await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx), undefined);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "STOPPED");
});

test("a JEV block cannot bypass an explicit execution time budget", async () => {
  useLimits({ PI_WORKSPACE_MAX_AUTO_CONTINUE_MS: 4 * 60 * 60 * 1000 });
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Process fixture documents | app.js updated; smoke.test.mjs exists and tests pass | app.js,smoke.test.mjs", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const realNow = Date.now;
  Date.now = () => realNow() + 5 * 60 * 60 * 1000;
  let outcome;
  try { outcome = await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx); }
  finally { Date.now = realNow; }
  assert.equal(outcome, undefined);
  const cfg = loadConfig(f.configPath, f.repo);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "BLOCKED");
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).stopReason, "EXECUTION_BUDGET_EXHAUSTED");
});

test("productive continuation count is telemetry; stalled loops and total runtime remain bounded", () => {
  let previous;
  for (let turn = 1; turn <= 45; turn++) {
    const progress = nextProgress(previous, turn, 0, 0);
    assert.equal(progress.advanced, true);
    assert.ok(withinNoProgressLimit(progress.noProgressCount, 3));
    previous = { ...previous, lastProgressKey: progress.key, autoContinueCount: progress.autoContinueCount, noProgressCount: progress.noProgressCount };
  }
  assert.equal(previous.autoContinueCount, 45);
  const stalled = nextProgress(previous, 45, 0, 0);
  assert.equal(stalled.noProgressCount, 1);
  assert.ok(withinNoProgressLimit(stalled.noProgressCount, 3));
  assert.equal(withinNoProgressLimit(3, 3), false);
  assert.equal(withinExecutionBudget(1_000, 1_000 + 4 * 60 * 60 * 1000 - 1, 4 * 60 * 60 * 1000), true);
  assert.equal(withinExecutionBudget(1_000, 1_000 + 4 * 60 * 60 * 1000, 4 * 60 * 60 * 1000), false);
  assert.equal(canAutoResolveJevBlock("review_required: revisão independente com recibo", ["revisão independente com recibo"]), true);
  assert.equal(canAutoResolveJevBlock("review_required: revisão independente com recibo", ["testes passam"]), true);
  assert.equal(canAutoResolveJevBlock("confirmação obrigatória antes da publicação", ["publique"]), false);
});

test("official JEV ACCEPT cancels an already scheduled continuation and remains terminal", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Read the ordered fixture docs | both exact codes are reported | docs/**", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  const scheduled = await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx);
  assert.equal(scheduled?.continue, true);
  const report = await deliverThroughPiTool(f, id);
  assert.equal(report.verdict, "accept");
  let checkpoint = readCheckpoint(cfg.stateDir, id, f.repo);
  assert.equal(checkpoint.executionState, "ACCEPTED");
  assert.match(checkpoint.nextAction, /aceita pelo JEV/);
  const afterAccept = await f.handlers.agent_before_settle({ outcome: "completed", entries: scheduled.entries, continue: true }, f.ctx);
  assert.equal(afterAccept?.continue, false);
  assert.ok(!afterAccept.entries.some((entry) => entry.customType === "workspace-continuation"));
  await f.handlers.agent_settled({ aborted: false }, f.ctx);
  await f.handlers.session_compact({}, f.ctx);
  await f.handlers.session_shutdown({}, f.ctx);
  checkpoint = readCheckpoint(cfg.stateDir, id, f.repo);
  assert.equal(checkpoint.executionState, "ACCEPTED");
  assert.ok(f.entries.some((entry) => entry.customType === "workspace-delivery" && entry.data.taskId === id && entry.data.accepted));
});

test("official ACCEPT at the no-progress threshold wins over the guard", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Read the ordered fixture docs | report exact codes | docs/**", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  const scheduled = await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx);
  assert.equal(scheduled?.continue, true);
  const checkpoint = readCheckpoint(cfg.stateDir, id, f.repo);
  checkpoint.noProgressCount = 2;
  writeCheckpoint(cfg.stateDir, checkpoint);
  assert.equal((await deliverThroughPiTool(f, id)).verdict, "accept");
  const end = await f.handlers.agent_before_settle({ outcome: "completed", entries: scheduled.entries, continue: true }, f.ctx);
  assert.equal(end?.continue, false);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "ACCEPTED");
});

test("official ACCEPT after compaction stays terminal and incomplete tasks still use the guard", async () => {
  useLimits({ PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS: 4 });
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Read the ordered fixture docs | report both exact codes | docs/**", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  await f.handlers.session_compact({ reason: "threshold", willRetry: false }, f.ctx);
  assert.equal((await deliverThroughPiTool(f, id)).verdict, "accept");
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [], continue: true }, f.ctx))?.continue, false);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "ACCEPTED");

  const incomplete = fixture(); await incomplete.handlers.session_start({}, incomplete.ctx);
  await incomplete.commands.demand.handler("Modify the fixture | validation passes | app.js", incomplete.ctx);
  const incompleteId = incomplete.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  for (let i = 1; i <= 4; i++) {
    await incomplete.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, incomplete.ctx);
    await incomplete.handlers.session_compact({ reason: "threshold", willRetry: false }, incomplete.ctx);
  }
  assert.equal((await incomplete.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, incomplete.ctx))?.cancel, true);
  assert.equal(readCheckpoint(loadConfig(incomplete.configPath, incomplete.repo).stateDir, incompleteId, incomplete.repo).executionState, "BLOCKED");
});

test("native compaction stops after repeated attempts without material JEV progress", async () => {
  useLimits({ PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS: 4 });
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Complete a fixture task | validation passes | app.js", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  for (let i = 1; i <= 4; i++) {
    assert.equal(await f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx), undefined);
    await f.handlers.session_compact({ reason: "threshold", willRetry: false }, f.ctx);
  }
  const blocked = await f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx);
  assert.equal(blocked?.cancel, true);
  const checkpoint = readCheckpoint(loadConfig(f.configPath, f.repo).stateDir, id, f.repo);
  assert.equal(checkpoint.executionState, "BLOCKED");
  assert.equal(checkpoint.compactionsWithoutProgress, 5);
  assert.equal((await f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx))?.cancel, true);
  assert.equal(readCheckpoint(loadConfig(f.configPath, f.repo).stateDir, id, f.repo).compactionsWithoutProgress, 5);
  assert.equal(await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx), undefined);
  f.handlers.input({ text: "retome a próxima ação da demanda" }, f.ctx);
  assert.equal(readCheckpoint(loadConfig(f.configPath, f.repo).stateDir, id, f.repo).executionState, "RUNNING");
  assert.notEqual((await f.handlers.session_before_compact({ reason: "resumed", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx))?.cancel, true);
});

test("agent_settled preserves BLOCKED after the no-progress guard parks a demand", async () => {
  useLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: 3 });
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Complete the fixture task | validation passes | app.js", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  for (let i = 0; i < 3; i++) {
    assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, true);
  }
  assert.equal(await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx), undefined);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "BLOCKED");
  f.handlers.agent_settled({ aborted: false }, f.ctx);

  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "BLOCKED");
  f.handlers.input({ text: "retome a próxima ação da demanda" }, f.ctx);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "RUNNING");
});

test("agent_settled preserves WAITING_INPUT until a new user turn", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Complete the fixture task | validation passes | app.js", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  await f.handlers.session_shutdown({}, f.ctx);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "WAITING_INPUT");

  f.handlers.agent_settled({ aborted: false }, f.ctx);

  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "WAITING_INPUT");
});

test("agent_settled preserves STOPPED after an explicit user interruption", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Complete the fixture task | validation passes | app.js", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  f.handlers.input({ text: "pare" }, f.ctx);

  f.handlers.agent_settled({ aborted: false }, f.ctx);

  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo).executionState, "STOPPED");
});

test("native compact retry after a recoverable failure remains runnable", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Process fixture documents | all items have matching summaries;checks pass | docs/**", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  await f.handlers.session_compact_failed({ reason: "overflow", aborted: false, willRetry: true, fromExtension: false }, f.ctx);
  const checkpoint = readCheckpoint(loadConfig(f.configPath, f.repo).stateDir, id, f.repo);
  assert.equal(checkpoint.executionState, "RECOVERING");
  assert.notEqual((await f.handlers.session_before_compact({ reason: "retry", willRetry: true, preparation: { tokensBefore: 9000 } }, f.ctx))?.cancel, true);
});

test("checkpoint continuation never derives the next action from a sibling file of the last read one", async () => {
  const f = fixture(); mkdirSync(join(f.repo, "docs"));
  writeFileSync(join(f.repo, "docs/1.md"), "one\n"); writeFileSync(join(f.repo, "docs/2.md"), "two\n"); writeFileSync(join(f.repo, "docs/10.md"), "ten\n");
  await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Process the numbered documents in order | both summaries exist | docs/**,summaries/**", f.ctx);
  const read = { toolName: "read", toolCallId: "read-one", input: { path: "docs/1.md" } };
  await f.handlers.tool_call(read, f.ctx);
  await f.handlers.tool_execution_end({ ...read, isError: false, result: "one" }, f.ctx);
  const boundary = await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx);
  assert.equal(boundary?.continue, true);
  // Arquivos vizinhos não pertencem necessariamente à demanda: a ação vem dos critérios e do gate, nunca do "próximo arquivo".
  assert.doesNotMatch(boundary.entries.at(-1).content, /read docs\/2\.md/);
  assert.match(boundary.entries.at(-1).content, /validation relevant|jev-decide/);
  const checkpoint = readCheckpoint(loadConfig(f.configPath, f.repo).stateDir, f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId, f.repo);
  assert.deepEqual(checkpoint.readFiles, ["docs/1.md"]);
  assert.equal(checkpoint.lastAction, "read docs/1.md");
});

test("Pi denies repeated failed tools using the existing deterministic guard", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix app | test passes | app.js", f.ctx);
  for (let i = 0; i < 2; i++) {
    const event = { toolName: "bash", toolCallId: `failure-${i}`, input: { command: "node --test missing.mjs" } };
    await f.handlers.tool_call(event, f.ctx);
    await f.handlers.tool_execution_end({ ...event, isError: true, result: "failed" }, f.ctx);
  }
  const result = await f.handlers.tool_call({ toolName: "bash", toolCallId: "third", input: { command: "node --test missing.mjs" } }, f.ctx);
  assert.equal(result?.block, true);
  f.handlers.input({ text: "repita novamente o comando" }, f.ctx);
  assert.equal(await f.handlers.tool_call({ toolName: "bash", toolCallId: "explicit-repeat", input: { command: "node --test missing.mjs" } }, f.ctx), undefined);
});

test("switching after an aborted run records pending delivery without starting another turn", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix app | test passes | app.js", f.ctx);
  const call = { toolName: "write", toolCallId: "aborted-edit", input: { path: "app.js", content: "export const a = 4;\n" } };
  await f.handlers.tool_call(call, f.ctx); writeFileSync(join(f.repo, "app.js"), call.input.content);
  await f.handlers.tool_execution_end({ ...call, result: "done", isError: false }, f.ctx);
  assert.equal(await f.handlers.agent_before_settle({ outcome: "aborted", entries: [] }, f.ctx), undefined);
  await f.handlers.session_before_switch({}, f.ctx);
  await f.handlers.session_shutdown({}, f.ctx);
  const records = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse);
  const deliveries = records.filter((row) => row.event === "delivery");
  assert.equal(deliveries.length, 1); assert.equal(deliveries[0].verdict, "incomplete");
});

test("aborting after the first blocked Stop persists pending instead of trusting a cached hash", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix app | tests pass | app.js", f.ctx);
  const event = { toolName: "write", toolCallId: "blocked-edit", input: { path: "app.js", content: "export const a = 5;\n" } };
  await f.handlers.tool_call(event, f.ctx); writeFileSync(join(f.repo, "app.js"), event.input.content);
  await f.handlers.tool_execution_end({ ...event, result: "ok", isError: false }, f.ctx);
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, true);
  await f.handlers.session_before_switch({}, f.ctx);
  const records = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(records.filter((row) => row.event === "delivery" && row.via === "session_close").length, 1);
});

test("knowledge command reuses deterministic docs and Second Brain retrieval", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  mkdirSync(join(f.repo, "second-brain"));
  writeFileSync(join(f.repo, "second-brain/continuity.md"), "# Pagination decision\n\nPagination uses cursor offsets and preserves ordering between requests.\n");
  await f.commands.knowledge.handler("pagination cursor ordering decision", f.ctx);
  assert.ok(f.messages.some((message) => message.content.includes("second-brain/continuity.md")));
  f.messages.length = 0;
  await f.commands.knowledge.handler("pagination cursor ordering decision", f.ctx);
  assert.ok(!f.messages.some((message) => message.content.includes("second-brain/continuity.md")));
  await f.handlers.session_compact({}, f.ctx);
  await f.commands.knowledge.handler("pagination cursor ordering decision", f.ctx);
  assert.ok(f.messages.some((message) => message.content.includes("second-brain/continuity.md")));
});

test("successful evidence and deliver allow the next demand without reopening a session", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix value | test passes | app.js", f.ctx);
  writeFileSync(join(f.repo, "app.js"), "export const a = 2;\n");
  const id = f.entries.at(-1).data.taskId;
  // Use a real passing test rather than treating an arbitrary command as evidence.
  writeFileSync(join(f.repo, "check.test.mjs"), "import { test } from 'node:test'; test('ok', () => {});\n");
  await f.pi.exec("node", ["--no-warnings", new URL("../jev/jev-decide.ts", import.meta.url).pathname, "evidence", "--repo", f.repo, "--session", id, "--cmd", "node --test check.test.mjs"], { cwd: f.repo, timeout: 15000 });
  await f.commands.deliver.handler("", f.ctx);
  assert.ok(f.entries.some((entry) => entry.customType === "workspace-delivery" && entry.data.accepted));
  await f.commands.demand.handler("Next improvement | passes | app.js", f.ctx);
  assert.notEqual(f.entries.at(-1).data.taskId, id);
});

test("failed evidence and rejected deliver invalidate an earlier acceptance for the same diff", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix value | tests pass | app.js", f.ctx);
  const edit = { toolName: "write", toolCallId: "initial-edit", input: { path: "app.js", content: "export const a = 8;\n" } };
  await f.handlers.tool_call(edit, f.ctx); writeFileSync(join(f.repo, "app.js"), edit.input.content);
  await f.handlers.tool_execution_end({ ...edit, result: "ok", isError: false }, f.ctx);
  writeFileSync(join(f.repo, "check.test.mjs"), "import { test } from 'node:test'; test('ok', () => {});\n");
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cliPath = new URL("../jev/jev-decide.ts", import.meta.url).pathname;
  await f.pi.exec("node", ["--no-warnings", cliPath, "evidence", "--repo", f.repo, "--session", id, "--cmd", "node --test check.test.mjs"], { cwd: f.repo, timeout: 15000 });
  await f.commands.deliver.handler("", f.ctx);
  assert.ok(f.entries.at(-1).data.accepted);
  const call = { toolName: "bash", toolCallId: "failed-after-accept", input: { command: "node --test check.test.mjs" } };
  await f.handlers.tool_call(call, f.ctx);
  await f.handlers.tool_execution_end({ ...call, isError: true, result: "failure without diff change" }, f.ctx);
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, true);
  await f.commands.deliver.handler("", f.ctx);
  assert.equal(f.entries.at(-1).data.accepted, false);
  await assert.rejects(f.commands.demand.handler("New task | pass | app.js", f.ctx), /ainda aberta/);
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, true);
});

test("fork or resume in another worktree never reuses the original demand", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix app | pass | app.js", f.ctx);
  const id = f.entries.at(-1).data.taskId;
  const other = join(f.root, "other-worktree"); mkdirSync(other);
  execFileSync("git", ["init", "-q"], { cwd: other });
  f.ctx.cwd = other;
  await f.handlers.session_start({}, f.ctx);
  assert.notEqual(f.entries.at(-1).data.taskId, id);
  assert.equal(f.entries.at(-1).data.worktree, other);
});

test("automatic Stop acceptance remains accepted on close and next boundary", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Fix app | tests pass | app.js", f.ctx);
  const id = f.entries.at(-1).data.taskId;
  const edit = { toolName: "write", toolCallId: "auto-accept", input: { path: "app.js", content: "export const a = 9;\n" } };
  await f.handlers.tool_call(edit, f.ctx); writeFileSync(join(f.repo, "app.js"), edit.input.content);
  await f.handlers.tool_execution_end({ ...edit, result: "ok", isError: false }, f.ctx);
  writeFileSync(join(f.repo, "check.test.mjs"), "import { test } from 'node:test'; test('ok', () => {});\n");
  await f.pi.exec("node", ["--no-warnings", new URL("../jev/jev-decide.ts", import.meta.url).pathname, "evidence", "--repo", f.repo, "--session", id, "--cmd", "node --test check.test.mjs"], { cwd: f.repo, timeout: 15000 });
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, false);
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, false);
  f.handlers.agent_settled({}, f.ctx);
  await f.handlers.session_start({ reason: "resume" }, f.ctx);
  await f.handlers.session_before_switch({}, f.ctx);
  await f.handlers.session_shutdown({}, f.ctx);
  const records = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(records.filter((row) => row.event === "delivery").length, 1, JSON.stringify(records.filter((row) => row.event === "delivery")));
  assert.equal(records.find((row) => row.event === "delivery").verdict, "accept");
  const cfg = loadConfig(f.configPath, f.repo);
  assert.ok(loadState(cfg.stateDir, id).acceptance.length);
});

test("first bash tool detects same-size edits to existing WIP and cannot bypass the gate", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  writeFileSync(join(f.repo, "app.js"), "export const a = 2;\n"); // pre-existing WIP
  await f.commands.demand.handler("Fix app | tests pass | app.js", f.ctx);
  const id = f.entries.at(-1).data.taskId;
  const event = { toolName: "bash", toolCallId: "first-shell-edit", input: { command: "node -e 'editFile()'" } };
  await f.handlers.tool_call(event, f.ctx);
  writeFileSync(join(f.repo, "app.js"), "export const a = 3;\n"); // same status and line counts
  await f.handlers.tool_execution_end({ ...event, result: "ok", isError: false }, f.ctx);
  const cfg = loadConfig(f.configPath, f.repo);
  assert.ok(loadState(cfg.stateDir, id).editSeq > 0);
  assert.equal((await f.handlers.agent_before_settle({ outcome: "completed", entries: [] }, f.ctx))?.continue, true);
  await f.handlers.session_before_switch({}, f.ctx);
  assert.ok(f.notices.some((notice) => /pendente/.test(notice)));
});

test("startup and demand registration also work before the first git commit", async () => {
  const f = fixture();
  const fresh = join(f.root, "fresh"); mkdirSync(fresh); execFileSync("git", ["init", "-q"], { cwd: fresh });
  const policy = JSON.parse(readFileSync(f.configPath, "utf8")); policy.projects[fresh] = {};
  writeFileSync(f.configPath, JSON.stringify(policy)); f.ctx.cwd = fresh;
  await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Start project | tests pass | app.js", f.ctx);
  assert.ok(f.entries.at(-1).data.taskId.startsWith("pi-"));
});

test("tree navigation restores the active branch's demand and command attribution", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Task A | tests pass | app.js", f.ctx);
  const branchA = [...f.entries], idA = branchA.at(-1).data.taskId;
  const idB = "pi-branch-b";
  f.entries.push({ type: "custom", customType: "workspace-demand", data: { taskId: idB, worktree: f.repo, piSessionId: "native-session" } });
  await f.handlers.session_tree({}, f.ctx);
  assert.equal(process.env.PI_WORKSPACE_TASK_ID, idB);
  await f.handlers.session_before_tree({}, f.ctx);
  f.entries.splice(0, f.entries.length, ...branchA);
  await f.handlers.session_tree({}, f.ctx);
  assert.equal(process.env.PI_WORKSPACE_TASK_ID, idA);
  await f.commands.demand.handler("", f.ctx);
  assert.ok(f.notices.at(-1).includes(idA));
});

test("continuidade pela pasta oficial recupera demanda única e redireciona ferramentas à worktree", async () => {
  const f = fixture(), linked = join(f.root, "linked-worktree");
  execFileSync("git", ["worktree", "add", "-q", "-b", "pending-task", linked, "HEAD"], { cwd: f.repo });
  const cfg = loadConfig(f.configPath, f.repo), taskId = "task-existing-linked";
  const state = loadState(cfg.stateDir, taskId, linked);
  state.goal = "Atualizar app.js na demanda existente";
  state.acceptance = ["teste passa"];
  state.scope = ["app.js"];
  assert.equal(saveState(cfg.stateDir, state), true);
  recordPending(cfg.stateDir, { sessionId: taskId, repo: linked, verdict: "incomplete", reasons: ["teste pendente"], at: new Date().toISOString(), diffHash: "fixture", goal: state.goal, via: "fixture" });

  await f.handlers.session_start({}, f.ctx);
  const resumed = await f.handlers.before_agent_start({ messageType: "user", prompt: "Continue a demanda pendente deste projeto" }, f.ctx);
  assert.match(resumed.message.content, new RegExp(taskId));
  assert.equal(process.env.PI_WORKSPACE_TASK_ID, taskId);
  assert.equal(f.entries.at(-1).data.worktree, linked);

  const bash = { toolName: "bash", toolCallId: "linked-bash", input: { command: "pwd" } };
  await f.handlers.tool_call(bash, f.ctx);
  assert.match(bash.input.command, new RegExp(`cd '${linked.replaceAll("'", "'\\\\''")}'`));
  assert.equal(execFileSync("bash", ["-c", bash.input.command], { encoding: "utf8" }).trim(), linked);
  const read = { toolName: "read", toolCallId: "linked-read", input: { path: "app.js" } };
  await f.handlers.tool_call(read, f.ctx);
  assert.equal(read.input.path, join(linked, "app.js"));
  delete process.env.PI_WORKSPACE_TASK_ID;
});

test("continuidade ambígua pede seleção em vez de escolher demanda arbitrária", async () => {
  const f = fixture(), linkedA = join(f.root, "linked-a"), linkedB = join(f.root, "linked-b");
  execFileSync("git", ["worktree", "add", "-q", "-b", "pending-a", linkedA, "HEAD"], { cwd: f.repo });
  execFileSync("git", ["worktree", "add", "-q", "-b", "pending-b", linkedB, "HEAD"], { cwd: f.repo });
  const cfg = loadConfig(f.configPath, f.repo);
  for (const [taskId, repo] of [["pending-a", linkedA], ["pending-b", linkedB]]) {
    const state = loadState(cfg.stateDir, taskId, repo);
    state.goal = `Continuar ${taskId}`; state.acceptance = ["teste passa"];
    saveState(cfg.stateDir, state);
    recordPending(cfg.stateDir, { sessionId: taskId, repo, verdict: "incomplete", reasons: ["pendente"], at: new Date().toISOString(), diffHash: "fixture", goal: state.goal, via: "fixture" });
  }
  await f.handlers.session_start({}, f.ctx);
  let chosenLabel;
  f.ctx.ui.select = async (_title, options) => (chosenLabel = options[1]);
  await f.handlers.before_agent_start({ messageType: "user", prompt: "Continue a demanda pendente deste projeto" }, f.ctx);
  const selectedId = chosenLabel.match(/— ([^ ]+) \(/)?.[1];
  assert.ok(selectedId === "pending-a" || selectedId === "pending-b");
  assert.equal(process.env.PI_WORKSPACE_TASK_ID, selectedId);
  assert.equal(f.entries.at(-1).data.worktree, selectedId === "pending-a" ? linkedA : linkedB);
  delete process.env.PI_WORKSPACE_TASK_ID;
});

test("fork in the same worktree gets isolated task state and keeps that binding on resume", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Original task | tests pass | app.js", f.ctx);
  const originalId = f.entries.at(-1).data.taskId;
  f.ctx.sessionManager.getSessionId = () => "fork-session";
  await f.handlers.session_start({ reason: "fork" }, f.ctx);
  const forkId = f.entries.at(-1).data.taskId;
  assert.notEqual(forkId, originalId);
  assert.equal(f.entries.at(-1).data.piSessionId, "fork-session");
  const cfg = loadConfig(f.configPath, f.repo);
  assert.equal(loadState(cfg.stateDir, forkId).acceptance.length, 0);
  assert.ok(loadState(cfg.stateDir, originalId).acceptance.length);
  await f.handlers.session_start({ reason: "resume" }, f.ctx);
  assert.equal(process.env.PI_WORKSPACE_TASK_ID, forkId);
});

test("orquestração automática: demanda ampla recebe o plano no turno; pedido curto, comando e notificação não", async () => {
  const wide = "migrar o schema do tenant, corrigir a autorização do pagamento, documentar a mudança e cobrir com testes";
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  const r = await f.handlers.before_agent_start({ messageType: "user", prompt: wide }, f.ctx);
  assert.match(r.message.content, /\[ORQUESTRACAO AUTOMATICA\]/);
  assert.match(r.message.content, /orquestracao=orchestrate/);
  assert.match(r.message.content, /revisão independente obrigatória/);
  assert.equal(r.message.display, false);
  for (const prompt of ["ajustar um texto", "/demand algo", "<task-notification>fim</task-notification> migrar schema, autorização, documentação e testes"]) {
    assert.equal(await f.handlers.before_agent_start({ messageType: "user", prompt }, f.ctx), undefined, prompt);
  }
  const { orchestrationAdvice } = await import("../pi/extensions/workspace.ts");
  assert.equal(orchestrationAdvice(wide, [], { JEV_ORCHESTRATED: "1" }), undefined, "executor headless do grafo não se auto-orquestra");
  assert.equal(orchestrationAdvice(wide, [], { TEAM_DELEGATE_ACTIVE: "codex/review" }), undefined);
  assert.match(orchestrationAdvice(wide, [], { HERDR_ENV: "1" }), /herdr-delegate/);
});

test("exclusões da orquestração automática: comandos, notificações, headless, workers delegados, pedidos simples", async () => {
  const { orchestrationAdvice } = await import("../pi/extensions/workspace.ts");
  const big = "Implemente a autenticação com tenant, migre o schema, atualize a documentação e escreva testes para api e web, e valide tudo";
  assert.match(orchestrationAdvice(big, ["api/a.py", "web/b.ts", "docs/c.md"], {}) ?? "", /ORQUESTRACAO/, "controle: pedido grande orquestra");
  assert.equal(orchestrationAdvice("/orquestrar " + big, [], {}), undefined, "comando interno");
  assert.equal(orchestrationAdvice("<task-notification>" + big, [], {}), undefined, "notificação automática");
  assert.equal(orchestrationAdvice("[SYSTEM NOTIFICATION - NOT USER INPUT] " + big, [], {}), undefined);
  assert.equal(orchestrationAdvice(big, [], { JEV_ORCHESTRATED: "1" }), undefined, "executor headless do orquestrador");
  assert.equal(orchestrationAdvice(big, [], { TEAM_DELEGATE_ACTIVE: "1" }), undefined, "delegado externo");
  assert.equal(orchestrationAdvice("[TAREFA DELEGADA] " + big, ["api/a.py", "web/b.ts", "docs/c.md"], {}), undefined, "worker não reorquestra (sem recursão)");
  assert.equal(orchestrationAdvice("Corrija o typo no README.md", [], {}), undefined, "pedido simples");
});

// ---- Continuity without an arbitrary time cap ----------------------------------

const HOUR = 60 * 60 * 1000;
function simulatedClock() {
  const real = Date.now; let now = real();
  Date.now = () => now;
  return { advance(ms) { now += ms; }, restore() { Date.now = real; } };
}
let toolSeq = 0;
async function runTool(f, toolName, input, result = "ok") {
  const call = { toolName, toolCallId: `fixture-tool-${++toolSeq}`, input };
  assert.equal((await f.handlers.tool_call(call, f.ctx))?.block, undefined);
  await f.handlers.tool_execution_end({ ...call, isError: false, result }, f.ctx);
}
async function openDemand(f, text = "Audit the fixture docs | every document is analysed | docs/**") {
  await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler(text, f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  const state = loadState(cfg.stateDir, id, f.repo); state.stopBlocks = 2; saveState(cfg.stateDir, state);
  return { id, cfg, checkpoint: () => readCheckpoint(cfg.stateDir, id, f.repo) };
}
const settle = (f, extra = {}) => f.handlers.agent_before_settle({ outcome: "completed", entries: [], ...extra }, f.ctx);
const noLimitNotice = (f) => assert.ok(!f.notices.some((text) => /estacionada/.test(text)), f.notices.join("\n"));

test("limits: no time cap by default, explicit budgets honored, no-progress guards stay on", () => {
  assert.deepEqual(continuityLimits({}), { budgetMs: 0, stalledContinues: 0, compactionsWithoutProgress: 0 });
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_AUTO_CONTINUE_MS: "0" }).budgetMs, 0);
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_AUTO_CONTINUE_MS: String(72 * HOUR) }).budgetMs, 72 * HOUR);
  for (const invalid of ["-5", "abc", "1.5", "", "  ", "1e400"]) assert.equal(continuityLimits({ PI_WORKSPACE_MAX_AUTO_CONTINUE_MS: invalid }).budgetMs, 0, invalid);
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: "25" }).stalledContinues, 25);
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: "0" }).stalledContinues, 0);
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS: "30" }).compactionsWithoutProgress, 30);
  assert.equal(continuityLimits({ PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS: "-1" }).compactionsWithoutProgress, 0);
  assert.equal(withinExecutionBudget(1_000, 1_000 + 1000 * HOUR, 0), true);
  assert.equal(withinExecutionBudget(1_000, 1_000 + 2 * HOUR - 1, 2 * HOUR), true);
  assert.equal(withinExecutionBudget(1_000, 1_000 + 2 * HOUR, 2 * HOUR), false);
});

test("material progress: unique investigation counts, repetition and duplicate evidence do not", () => {
  const read = (path) => activityFingerprint("read", { path }, "text");
  assert.notEqual(read("a.md"), read("b.md"));
  assert.equal(read("a.md"), read("a.md"));
  assert.equal(activityFingerprint("bash", { command: "rg  foo  src" }, "x"), activityFingerprint("bash", { command: "rg foo src" }, "y"));
  assert.equal(activityFingerprint("ask_user", { question: "q1" }, "a"), undefined);
  assert.equal(activityFingerprint("todo", { item: "x" }, "ok"), undefined);
  assert.equal(activityFingerprint("bash", { command: "echo step 7" }, "step 7"), undefined);
  assert.equal(activityFingerprint("bash", { command: "rg foo src" }, ""), undefined);
  assert.equal(activityFingerprint("write", { path: "a", content: "x" }, "ok"), undefined);
  assert.equal(activityFingerprint("bash", { command: "jev-decide evidence --cmd 'node --test'" }, "ok"), undefined);
  const worker = (result) => activityFingerprint("subagent", { agent: "scout", task: "audit" }, result);
  assert.notEqual(worker("result 1"), worker("result 2"));
  assert.equal(worker("result 1"), worker("result 1"));
  const herdr = (result) => activityFingerprint("bash", { command: "herdr pane read 2" }, result);
  assert.notEqual(herdr("progress 10%"), herdr("done"));
  const keys = new Set();
  assert.equal(recordActivity(keys, read("a.md")), true);
  assert.equal(recordActivity(keys, read("a.md")), false);
  assert.equal(recordActivity(keys, undefined), false);
  for (let i = 0; i < 20; i++) recordActivity(keys, `k${i}`, 5);
  assert.equal(keys.size, 5);
  const evidence = [{ command: "node --test t.mjs", ok: true, diffHash: "d" }, { command: "jev-decide evidence --cmd \"node --test t.mjs\"", ok: true, diffHash: "d" }];
  assert.equal(validEvidenceCount(evidence, "d"), 1);
  assert.notEqual(nextProgress({ lastProgressKey: "0:-1:0", autoContinueCount: 0, noProgressCount: 0 }, 0, -1, 0, 1).key, "0:-1:0");
  assert.equal(nextProgress({ lastProgressKey: "0:-1:0", autoContinueCount: 0, noProgressCount: 0 }, 0, -1, 0, 0).advanced, false);
});

test("a productive demand runs 100 continuations over 50 simulated hours without any time limit", async () => {
  const clock = simulatedClock();
  try {
    const f = fixture(); const demand = await openDemand(f);
    for (let turn = 1; turn <= 100; turn++) {
      await runTool(f, "read", { path: `docs/part-${turn}.md` });
      clock.advance(30 * 60 * 1000);
      const outcome = await settle(f);
      assert.equal(outcome?.continue, true, `turn ${turn}`);
    }
    const checkpoint = demand.checkpoint();
    assert.equal(checkpoint.autoContinueCount, 100);
    assert.equal(checkpoint.executionState, "RESUMING");
    assert.equal(checkpoint.noProgressCount, 0);
    assert.ok(Date.now() - checkpoint.startedAt >= 50 * HOUR);
    assert.equal(checkpoint.stopReason, undefined);
    noLimitNotice(f);
  } finally { clock.restore(); }
});

test("investigation without edits is progress: reads, searches, commands, and worker results", async () => {
  const f = fixture(); const demand = await openDemand(f);
  let turn = 0;
  const steps = [
    ["read", { path: "docs/spec.md" }], ["grep", { pattern: "TODO", path: "docs" }], ["find", { pattern: "*.md", path: "docs" }],
    ["bash", { command: "git log --oneline -5" }], ["bash", { command: "rg -n handler agents" }], ["ls", { path: "docs" }],
  ];
  for (const [tool, input] of steps) { await runTool(f, tool, input); assert.equal((await settle(f))?.continue, true, `${tool} ${++turn}`); }
  // worker results arrive: same delegation call, new result each time
  for (let i = 1; i <= 15; i++) {
    await runTool(f, "subagent", { agent: "scout", task: "audit docs" }, `findings batch ${i}`);
    assert.equal((await settle(f))?.continue, true, `worker ${i}`);
  }
  for (let i = 1; i <= 12; i++) {
    await runTool(f, "bash", { command: "herdr pane read 2" }, `worker output ${i}`);
    assert.equal((await settle(f))?.continue, true, `herdr ${i}`);
  }
  const checkpoint = demand.checkpoint();
  assert.equal(loadState(demand.cfg.stateDir, demand.id, f.repo).editSeq, 0);
  assert.equal(checkpoint.noProgressCount, 0);
  assert.equal(checkpoint.activityCount, 6 + 15 + 12);
  noLimitNotice(f);
});

test("a large documentary audit survives many compactions while it keeps producing progress", async () => {
  const f = fixture(); const demand = await openDemand(f);
  for (let doc = 1; doc <= 40; doc++) {
    await runTool(f, "read", { path: `docs/${doc}.md` });
    const before = await f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 90000 } }, f.ctx);
    assert.notEqual(before?.cancel, true, `compaction ${doc}`);
    await f.handlers.session_compact({ reason: "threshold", willRetry: false }, f.ctx);
    assert.equal((await settle(f))?.continue, true, `turn ${doc}`);
  }
  const checkpoint = demand.checkpoint();
  assert.equal(checkpoint.compactionsWithoutProgress, 0);
  assert.equal(checkpoint.taskId, demand.id);
  assert.match(checkpoint.goal, /Audit the fixture docs/);
  assert.deepEqual(checkpoint.acceptance, ["every document is analysed"]);
  assert.equal(checkpoint.readFiles.length, 40);
  assert.equal(checkpoint.executionState, "RESUMING");
  noLimitNotice(f);
});

test("repeated commands and re-reads are not progress: an opted-in stall limit names the real cause", async () => {
  useLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: 10 });
  const f = fixture(); const demand = await openDemand(f);
  await runTool(f, "read", { path: "docs/same.md" });
  assert.equal((await settle(f))?.continue, true);
  const activity = demand.checkpoint().activityCount;
  // The same read again: the loop guard may block it, and if it runs it adds no progress.
  for (let i = 0; i < 2; i++) {
    const call = { toolName: "read", toolCallId: `repeat-${++toolSeq}`, input: { path: "docs/same.md" } };
    if (!(await f.handlers.tool_call(call, f.ctx))?.block) await f.handlers.tool_execution_end({ ...call, isError: false, result: "ok" }, f.ctx);
  }
  let continued = 0, outcome;
  for (let i = 0; i < 30; i++) {
    outcome = await settle(f);
    if (outcome?.continue) continued++; else break;
  }
  assert.equal(outcome, undefined);
  assert.equal(continued, 9);
  const checkpoint = demand.checkpoint();
  assert.equal(checkpoint.activityCount, activity);
  assert.equal(checkpoint.executionState, "BLOCKED");
  assert.equal(checkpoint.stopReason, "NO_MATERIAL_PROGRESS");
  assert.equal(checkpoint.noProgressCount, 10);
  const notice = f.notices.at(-1);
  assert.match(notice, /\[NO_MATERIAL_PROGRESS\]/);
  assert.match(notice, /Continuações: \d+; tempo decorrido: .*último progresso material: .*próxima ação:/);
  assert.ok(!/limite configurado/.test(notice));
  const ledger = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse).findLast((row) => row.event === "continuation_limited");
  assert.equal(ledger.reason, "NO_MATERIAL_PROGRESS");
});

test("an explicit time budget still parks the demand with EXECUTION_BUDGET_EXHAUSTED, and resume restarts the window", async () => {
  useLimits({ PI_WORKSPACE_MAX_AUTO_CONTINUE_MS: 2 * HOUR });
  const clock = simulatedClock();
  try {
    const f = fixture(); const demand = await openDemand(f);
    await runTool(f, "read", { path: "docs/one.md" });
    clock.advance(HOUR);
    assert.equal((await settle(f))?.continue, true);
    await runTool(f, "read", { path: "docs/two.md" });
    clock.advance(HOUR + 1);
    assert.equal(await settle(f), undefined);
    let checkpoint = demand.checkpoint();
    assert.equal(checkpoint.executionState, "BLOCKED");
    assert.equal(checkpoint.stopReason, "EXECUTION_BUDGET_EXHAUSTED");
    assert.ok(checkpoint.blockers[0].startsWith("EXECUTION_BUDGET_EXHAUSTED"));
    assert.match(f.notices.at(-1), /\[EXECUTION_BUDGET_EXHAUSTED\].*2h00m/);
    f.handlers.input({ text: "retome a demanda" }, f.ctx);
    checkpoint = demand.checkpoint();
    assert.equal(checkpoint.executionState, "RUNNING");
    assert.equal(checkpoint.stopReason, undefined);
    await runTool(f, "read", { path: "docs/three.md" });
    assert.equal((await settle(f))?.continue, true);
  } finally { clock.restore(); }
});

test("manual stop, provider limit, and external failure are recorded with their own reason", async () => {
  const stopped = fixture(); const stoppedDemand = await openDemand(stopped);
  stopped.handlers.input({ text: "pare" }, stopped.ctx);
  assert.equal(await settle(stopped), undefined);
  assert.equal(stoppedDemand.checkpoint().executionState, "STOPPED");
  assert.equal(stoppedDemand.checkpoint().stopReason, "USER_STOPPED");
  assert.ok(!stopped.notices.some((text) => /limite configurado/.test(text)));

  const aborted = fixture(); const abortedDemand = await openDemand(aborted);
  assert.equal(await aborted.handlers.agent_before_settle({ outcome: "aborted", entries: [] }, aborted.ctx), undefined);
  await aborted.handlers.agent_settled({ aborted: true }, aborted.ctx);
  assert.equal(abortedDemand.checkpoint().executionState, "STOPPED");
  assert.equal(abortedDemand.checkpoint().stopReason, "USER_STOPPED");
  aborted.handlers.input({ text: "continue a demanda" }, aborted.ctx);
  assert.equal(abortedDemand.checkpoint().executionState, "RUNNING");

  const limited = fixture(); const limitedDemand = await openDemand(limited);
  const failed = (errorMessage) => ({ outcome: "error", entries: [], context: { llmMessages: [{ role: "user" }, { role: "assistant", errorMessage }] } });
  assert.equal(await limited.handlers.agent_before_settle(failed("429 Too Many Requests: usage limit reached"), limited.ctx), undefined);
  assert.equal(limitedDemand.checkpoint().stopReason, "PROVIDER_LIMIT");
  assert.match(limited.notices.at(-1), /\[PROVIDER_LIMIT\]/);

  const external = fixture(); const externalDemand = await openDemand(external);
  await external.handlers.agent_before_settle(failed("ECONNREFUSED 127.0.0.1:20128"), external.ctx);
  assert.equal(externalDemand.checkpoint().stopReason, "EXTERNAL_BLOCKER");
  assert.equal(classifyProviderFailure("rate limit exceeded"), "PROVIDER_LIMIT");
  assert.equal(classifyProviderFailure("socket hang up"), "EXTERNAL_BLOCKER");
});

test("a compaction failure without retry parks the demand with a visible reason", async () => {
  const f = fixture(); const demand = await openDemand(f);
  await f.handlers.session_compact_failed({ reason: "429 rate limit exceeded", willRetry: false, aborted: false }, f.ctx);
  assert.equal(demand.checkpoint().executionState, "BLOCKED");
  assert.equal(demand.checkpoint().stopReason, "PROVIDER_LIMIT");
  assert.match(f.notices.at(-1), /\[PROVIDER_LIMIT\]/);
});

test("stop details never carry credentials or URLs", async () => {
  const text = safeStopDetail("401 from https://api.example.invalid/v1?key=abc api_key=sk-SECRET Authorization: Bearer tok123");
  assert.ok(!/SECRET|tok123|example\.invalid|abc/.test(text), text);
  const f = fixture(); const demand = await openDemand(f);
  await f.handlers.agent_before_settle({ outcome: "error", entries: [], context: { llmMessages: [{ role: "assistant", errorMessage: "429 rate limit token=sk-LEAK at https://h.invalid/x" }] } }, f.ctx);
  const saved = JSON.stringify(demand.checkpoint()) + f.notices.join("\n") + readFileSync(f.telemetryFile, "utf8");
  assert.ok(!/sk-LEAK|h\.invalid/.test(saved));
  assert.equal(demand.checkpoint().stopReason, "PROVIDER_LIMIT");
});

test("JEV blocks: only mandatory authorization stops; review_required keeps the demand going", () => {
  assert.equal(classifyJevBlock("confirmação obrigatória antes da publicação", ["publique"]), "WAITING_AUTHORIZATION");
  assert.equal(classifyJevBlock("autorização explícita necessária", ["x"]), "WAITING_AUTHORIZATION");
  assert.equal(classifyJevBlock("review_required: revisão independente com recibo", ["testes passam"]), undefined);
  assert.equal(classifyJevBlock("review_required: revisão independente com recibo", ["revisão independente com recibo"]), undefined);
  assert.equal(classifyJevBlock("Faça: rode a verificação afetada", ["testes"]), undefined);
  assert.equal(classifyJevBlock(undefined, ["x"]), undefined);
});

test("every stop reason has a specific diagnostic with attempts, elapsed time, last progress and next action", () => {
  const facts = { autoContinueCount: 42, noProgressCount: 10, stalledLimit: 10, compactionsWithoutProgress: 11, compactionLimit: 10,
    startedAt: 1_000, now: 1_000 + 3 * HOUR, budgetMs: 2 * HOUR, lastMaterialProgressAt: 1_000 + 2 * HOUR, nextAction: "rode os testes", detail: "detalhe" };
  const reasons = ["EXECUTION_BUDGET_EXHAUSTED", "NO_MATERIAL_PROGRESS", "COMPACTION_WITHOUT_PROGRESS", "USER_STOPPED", "WAITING_AUTHORIZATION", "EXTERNAL_BLOCKER", "PROVIDER_LIMIT", "JEV_NON_RESOLVABLE_BLOCK"];
  const texts = reasons.map((reason) => describeStop(reason, facts));
  assert.equal(new Set(texts.map((text) => text.split(":")[1].split("—")[0])).size, reasons.length);
  texts.forEach((text, i) => {
    assert.ok(text.includes(`[${reasons[i]}]`));
    assert.match(text, /Continuações: 42; tempo decorrido: 3h00m; último progresso material: há 1h00m\. .*próxima ação: rode os testes\./);
    if (reasons[i] !== "EXECUTION_BUDGET_EXHAUSTED") assert.ok(!/orçamento de tempo|limite configurado/.test(text), text);
  });
  assert.match(describeStop("NO_MATERIAL_PROGRESS", { ...facts, lastMaterialProgressAt: undefined }), /nenhum registrado/);
});

test("by default nothing parks a demand: stalled settles below the limit-reached ceiling and 30 empty compactions continue, with a change-of-approach nudge", async () => {
  const f = fixture(); const demand = await openDemand(f);
  let last;
  for (let i = 0; i < LIMIT_REACHED_STALL_CEILING - 5; i++) { last = await settle(f); assert.equal(last?.continue, true, `settle ${i}`); }
  assert.match(last.entries.at(-1).content, /ATENÇÃO: \d+ continuações seguidas sem progresso material\. Mude de abordagem/);
  for (let i = 0; i < 30; i++) {
    assert.notEqual((await f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx))?.cancel, true);
    await f.handlers.session_compact({}, f.ctx);
  }
  assert.notEqual(demand.checkpoint().executionState, "BLOCKED");
  assert.equal(demand.checkpoint().stopReason, undefined);
  noLimitNotice(f);
});

test("compaction without progress is its own reason and honors the explicit limit", async () => {
  useLimits({ PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS: 2 });
  const f = fixture(); const demand = await openDemand(f);
  const compact = () => f.handlers.session_before_compact({ reason: "threshold", willRetry: false, preparation: { tokensBefore: 9000 } }, f.ctx);
  for (let i = 0; i < 2; i++) { assert.equal(await compact(), undefined); await f.handlers.session_compact({}, f.ctx); }
  assert.equal((await compact())?.cancel, true);
  assert.equal(demand.checkpoint().stopReason, "COMPACTION_WITHOUT_PROGRESS");
  assert.match(f.notices.at(-1), /\[COMPACTION_WITHOUT_PROGRESS\]/);
});

test("a parked demand resumes through the official path with id, criteria, evidence and history intact", async () => {
  useLimits({ PI_WORKSPACE_MAX_STALLED_CONTINUES: 2 });
  const f = fixture(); const demand = await openDemand(f, "Audit the fixture docs | every document is analysed; report exists | docs/**");
  await runTool(f, "read", { path: "docs/1.md" });
  assert.equal((await settle(f))?.continue, true);
  assert.equal((await settle(f))?.continue, true);
  assert.equal(await settle(f), undefined);
  const parked = demand.checkpoint();
  assert.equal(parked.stopReason, "NO_MATERIAL_PROGRESS");
  // a legacy checkpoint (written before these fields existed) must still load
  for (const key of ["activityKeys", "activityCount", "lastMaterialProgressAt", "stopReason", "stopDetail", "stoppedAt"]) delete parked[key];
  writeCheckpoint(demand.cfg.stateDir, parked);
  const legacy = demand.checkpoint();
  assert.equal(legacy.activityCount, 0);
  f.handlers.input({ text: "retome a próxima ação da demanda" }, f.ctx);
  const resumed = demand.checkpoint();
  assert.equal(resumed.taskId, demand.id);
  assert.equal(resumed.executionState, "RUNNING");
  assert.equal(resumed.noProgressCount, 0);
  assert.deepEqual(resumed.acceptance, ["every document is analysed", "report exists"]);
  assert.deepEqual(resumed.readFiles, ["docs/1.md"]);
  // a fresh session resumes the very same demand instead of registering a new one
  await f.handlers.session_start({}, f.ctx);
  assert.equal(demand.checkpoint().taskId, demand.id);
  assert.equal(f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId, demand.id);
  await runTool(f, "read", { path: "docs/2.md" });
  assert.equal((await settle(f))?.continue, true);
});

test("a demand parked with an explicit reason stays parked in a new session until the user speaks", async () => {
  const f = fixture(); const demand = await openDemand(f);
  f.handlers.input({ text: "pare" }, f.ctx);
  assert.equal(demand.checkpoint().stopReason, "USER_STOPPED");
  await f.handlers.session_start({}, f.ctx);
  assert.equal(demand.checkpoint().executionState, "STOPPED");
  assert.equal(demand.checkpoint().stopReason, "USER_STOPPED");
  assert.equal(await settle(f), undefined);
  f.handlers.input({ text: "continue a demanda" }, f.ctx);
  assert.equal(demand.checkpoint().executionState, "RUNNING");
  assert.equal(demand.checkpoint().stopReason, undefined);
});

test("ACCEPT after a very long productive run ends the continuation and stays terminal", async () => {
  const clock = simulatedClock();
  try {
    const f = fixture(); const demand = await openDemand(f, "Read the ordered fixture docs | report exact codes | docs/**");
    for (let turn = 1; turn <= 30; turn++) {
      await runTool(f, "read", { path: `docs/step-${turn}.md` });
      clock.advance(HOUR);
      assert.equal((await settle(f))?.continue, true);
    }
    assert.equal((await deliverThroughPiTool(f, demand.id)).verdict, "accept");
    const end = await settle(f, { continue: true });
    assert.equal(end?.continue, false);
    assert.equal(demand.checkpoint().executionState, "ACCEPTED");
    assert.equal(demand.checkpoint().stopReason, undefined);
    noLimitNotice(f);
  } finally { clock.restore(); }
});

test("a project without gates has no continuity state: settle ends quietly and never parks with a fake EXTERNAL_BLOCKER", async () => {
  const f = fixture();
  const policy = JSON.parse(readFileSync(f.configPath, "utf8")); policy.projects = {};
  writeFileSync(f.configPath, JSON.stringify(policy));
  await f.handlers.session_start({}, f.ctx);
  await f.commands.demand.handler("Audit the fixture docs | every document is analysed | docs/**", f.ctx);
  const id = f.entries.findLast((entry) => entry.customType === "workspace-demand").data.taskId;
  const cfg = loadConfig(f.configPath, f.repo);
  assert.equal(cfg.projectMatched, false);
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo), undefined, "no continuity state exists");
  assert.ok(loadState(cfg.stateDir, id, f.repo).acceptance.length > 0, "the demand itself has criteria");
  const outcome = await settle(f);
  assert.ok(!outcome?.continue, "nothing to continue without continuity state");
  assert.ok(!f.notices.some((text) => /EXTERNAL_BLOCKER|estacionada/.test(text)), f.notices.join("\n"));
  assert.equal(readCheckpoint(cfg.stateDir, id, f.repo), undefined, "settle must not fabricate a BLOCKED checkpoint");
});

test("JEV limit-reached with a stalled agent parks at a conservative ceiling instead of looping forever", async () => {
  const f = fixture(); const demand = await openDemand(f, "Read the ordered fixture docs | report exact codes | docs/**");
  const state = loadState(demand.cfg.stateDir, demand.id, f.repo); state.stopBlocks = 2; saveState(demand.cfg.stateDir, state);
  let continued = 0, outcome;
  for (let i = 0; i < LIMIT_REACHED_STALL_CEILING + 5; i++) { outcome = await settle(f); if (outcome?.continue) continued++; else break; }
  assert.equal(outcome, undefined);
  assert.ok(continued >= LIMIT_REACHED_STALL_CEILING - 1 && continued <= LIMIT_REACHED_STALL_CEILING, `continued ${continued}`);
  assert.equal(demand.checkpoint().stopReason, "NO_MATERIAL_PROGRESS");
  assert.match(f.notices.at(-1), /limit-reached/);
  // progress (a new read) restarts the window: the ceiling applies only while the agent stalls
  f.handlers.input({ text: "continue a demanda" }, f.ctx);
  await runTool(f, "read", { path: "docs/new.md" });
  assert.equal((await settle(f))?.continue, true);
});

test("the limit-reached ceiling never applies while the agent makes progress", async () => {
  const f = fixture(); const demand = await openDemand(f);
  for (let i = 1; i <= LIMIT_REACHED_STALL_CEILING * 2; i++) {
    await runTool(f, "read", { path: `docs/p-${i}.md` });
    assert.equal((await settle(f))?.continue, true, `turn ${i}`);
  }
  assert.equal(demand.checkpoint().stopReason, undefined);
});
