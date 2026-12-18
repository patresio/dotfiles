import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import workspace, { conservativeRoutedModel, contextWarningThreshold, orchestrationAdvice, profileTarget, usageRecord, PROFILES } from "../pi/extensions/workspace.ts";
import settings from "../pi/settings.json" with { type: "json" };
import { defaultYoloMode } from "../../pi/packages/nolo-default-yolo.ts";

const roots = [];
after(() => { for (const path of roots) rmSync(path, { recursive: true, force: true }); });

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "pi-workspace-")); roots.push(root);
  process.env.XDG_STATE_HOME = join(root, "telemetry");
  const handlers = {}, commands = {}, entries = [], messages = [];
  const pi = {
    on(name, fn) { handlers[name] = fn; },
    registerCommand(name, command) { commands[name] = command; },
    sendMessage(message) { messages.push(message); },
  };
  const ctx = { cwd: root, sessionManager: { getSessionId: () => "native-session", getBranch: () => entries },
    ui: { setStatus() {}, notify() {} }, getContextUsage: () => ({ tokens: 62000, percent: 62, contextWindow: 100000 }) };
  workspace(pi);
  return { root, handlers, commands, entries, messages, ctx, pi, telemetryFile: join(root, "telemetry/pi/demands.jsonl") };
}

test("a extensão não bloqueia ferramentas nem tem comandos de demanda; o fluxo automático fica ligado", () => {
  const f = fixture();
  assert.deepEqual(Object.keys(f.commands), ["profile"]);
  for (const name of ["tool_call", "agent_before_settle", "session_before_compact"]) assert.equal(f.handlers[name], undefined, name);
  for (const name of ["input", "agent_settled"]) assert.ok(f.handlers[name], name);
});

test("profiles require validated mappings, discovered limits and supported reasoning", () => {
  const registry = { find: (_provider, id) => id === "fixture" ? { id, contextWindow: 64000, maxTokens: 8000, reasoning: false } : undefined };
  const catalog = { version: 1, validated: true, profiles: { DEV: { provider: "9router", model: "fixture" } } };
  for (const profile of PROFILES) assert.throws(() => profileTarget({}, profile, registry), /catálogo validado/);
  assert.equal(profileTarget(catalog, "DEV", registry).thinking, "off");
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

test("Pi defaults to economical DEV and only cycles through named combos", () => {
  assert.equal(settings.defaultProvider, "9router");
  assert.equal(settings.defaultModel, "DEV");
  assert.equal(settings.defaultThinkingLevel, "low");
  assert.deepEqual(PROFILES, ["FAST", "DEV", "REASON", "REVIEW"]);
  const agentFiles = readdirSync(join(process.cwd(), "agents/pi/agents")).filter((f) => f.endsWith(".md"));
  for (const f of agentFiles) {
    const m = readFileSync(join(process.cwd(), "agents/pi/agents", f), "utf8").match(/^model:\s*(\S+)/m)?.[1];
    if (m) assert.ok(settings.enabledModels.includes(m), `${f}: ${m} must be in enabledModels`);
  }
  assert.ok(!settings.enabledModels.some((model) => /^(9router\/)?(cc\/|cx\/|gcli\/|oc\/)/.test(model)));
});

test("Pi loads the yolo default before pi-nolo", () => {
  const defaultYolo = settings.packages.indexOf("~/.pi/agent/packages/nolo-default-yolo.ts");
  const nolo = settings.packages.indexOf("~/.pi/agent/npm/node_modules/pi-nolo");
  assert.ok(defaultYolo >= 0, "default yolo package is configured");
  assert.ok(nolo >= 0, "pi-nolo package is configured");
  assert.ok(defaultYolo < nolo, "the default mode is written before pi-nolo initializes");
});

test("agents/pi/agents/*.md não mandam rodar jev-decide sem ressalva de fora do Pi", () => {
  const dir = join(process.cwd(), "agents/pi/agents");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
    const lines = readFileSync(join(dir, f), "utf8").split("\n");
    for (const [i, line] of lines.entries()) {
      if (line.includes("jev-decide") && !/(outside Pi|fora do Pi|never call jev-decide)/i.test(line)) {
        assert.fail(`${f}:${i + 1} cita jev-decide sem ressalva (outside Pi / fora do Pi)`);
      }
    }
  }
});

test("todos os paths ~/.agents/skills/<skill> citados em agents/ existem em agents/skills/", () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules" ? [] : e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith(".md") ? [join(d, e.name)] : []
  );
  for (const file of walk(join(process.cwd(), "agents"))) {
    const txt = readFileSync(file, "utf8");
    for (const m of txt.matchAll(/~\/\.agents\/skills\/([^/\s`]+)/g)) {
      assert.ok(existsSync(join(process.cwd(), "agents/skills", m[1])), `${file} cita skill inexistente: ${m[1]}`);
    }
  }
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

test("telemetry records usage and missing cache as unknown, never message text", () => {
  const record = usageRecord({ role: "assistant", provider: "9router", model: "fixture", content: "PRIVATE", usage: { input: 12, output: 3 }, stopReason: "stop" });
  assert.equal(record.cacheRead, null);
  assert.equal(record.input, 12);
  assert.ok(!JSON.stringify(record).includes("PRIVATE"));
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

test("sem cabeçalho de rota, o modelo do corpo da resposta vira routedModel; igual ao perfil não conta", async () => {
  const f = fixture(); await f.handlers.session_start({}, f.ctx);
  f.ctx.model = { provider: "9router", id: "DEV", contextWindow: 128000, maxTokens: 16384 };
  f.ctx.modelRegistry = { find: () => undefined };
  await f.handlers.message_end({ message: { role: "assistant", provider: "9router", model: "DEV", responseModel: "cf/@cf/openai/gpt-oss-120b", stopReason: "stop" } }, f.ctx);
  await f.handlers.message_end({ message: { role: "assistant", provider: "9router", model: "DEV", responseModel: "DEV", stopReason: "stop" } }, f.ctx);
  const rows = readFileSync(f.telemetryFile, "utf8").trim().split("\n").map(JSON.parse).filter((row) => row.event === "request");
  assert.deepEqual(rows.map((r) => [r.responseModel, r.routedModel]), [["cf/@cf/openai/gpt-oss-120b", "cf/@cf/openai/gpt-oss-120b"], ["DEV", null]]);
});

test("sinais de competência: demanda ampla recebe sugestões; pedido simples, comando, notificação e delegado não", async () => {
  const f = fixture();
  const big = "Implemente a autenticação com tenant, migre o schema, atualize a documentação e escreva testes para api e web, e valide tudo";
  const r = await f.handlers.before_agent_start({ messageType: "user", prompt: big }, f.ctx);
  assert.match(r.message.content, /\[SINAIS DE COMPETENCIA\]/);
  assert.equal(r.message.display, false);
  for (const prompt of ["ajustar um texto", "/orquestrar " + big, "<task-notification>" + big, "[SYSTEM NOTIFICATION - NOT USER INPUT] " + big, "[TAREFA DELEGADA] " + big, "Corrija o typo no README.md"]) {
    assert.equal(orchestrationAdvice(prompt, {}), undefined, prompt);
  }
  assert.equal(orchestrationAdvice(big, { TEAM_DELEGATE_ACTIVE: "codex/review" }), undefined);
  assert.match(orchestrationAdvice(big, { HERDR_ENV: "1" }), /herdr-delegate/);
  assert.match(orchestrationAdvice("Execute a ADR-001.", {}) ?? "", /docs-plan/);
});
