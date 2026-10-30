// Run: node --test agents/pi/tests/jev-skill-router.test.mjs
// HOME points to a temp dir so the real Laya/Mongo configs are never read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const home = mkdtempSync(join(tmpdir(), "jev-router-test-"));
process.env.HOME = home;
mkdirSync(join(home, ".pi", "agent", "extensions"), { recursive: true });
const configPath = join(home, ".pi", "agent", "extensions", "jev-skill-router.config.json");
const keyPath = join(home, "laya.key");
writeFileSync(keyPath, "test-key");

// The router reads its config when it is constructed, so each test writes its own.
function writeConfig(laya) {
  writeFileSync(configPath, JSON.stringify({
    enabled: laya,
    layaBaseUrl: "https://laya.test",
    apiKeyFile: keyPath,
    jevTimeoutMs: 500,
  }));
}

const LAYA_BODY = {
  model: "multilingual",
  answers: {
    task: { choice: "debugging", answer_confidence: 0.81 },
    complexity: { score: 2.4, answer_confidence: 0.7, probabilities: { 2: 0.6, 3: 0.4 } },
    tier: { choice: "main", answer_confidence: 0.66 },
    needs_review: { noul: 0.3 },
  },
};

const layaCalls = [];
function stubLaya(response) {
  layaCalls.length = 0;
  globalThis.fetch = async (url, init) => {
    layaCalls.push({ url, body: JSON.parse(init.body) });
    if (response === "fail") return new Response("down", { status: 503 });
    return new Response(JSON.stringify(response), { status: 200 });
  };
}

const { default: jevSkillRouter } = await import(
  "../extensions/jev-skill-router.shadow.ts"
);

const ANSWERS = {
  task: { choice: "implementation", confidence: 0.92, probabilities: { implementation: 0.96 } },
  complexity: { score: 2.1, confidence: 0.8 },
  tier: { choice: "main", confidence: 0.8, probabilities: { main: 0.87 } },
  needs_review: { value: true, probability: 0.9 },
};

function setup(classify, { jev = { id: "jev-latest" }, signal, laya = false, prompt } = {}) {
  writeConfig(laya);
  const handlers = {};
  const commands = {};
  const pi = {
    on: (name, fn) => { handlers[name] = fn; },
    events: { emit() {} },
    registerVirtualModel() {},
    registerCommand: (name, def) => { commands[name] = def; },
  };
  jevSkillRouter(pi);

  let notified = "";
  const ctx = {
    cwd: home,
    signal,
    modelRegistry: { findOfType: () => jev, classify },
    sessionManager: { getSessionId: () => "test-session" },
    ui: { notify: (message) => { notified = message; } },
  };
  const event = {
    messageType: "user",
    prompt: prompt ?? "please fix the failing build in the parser module",
    systemPromptOptions: { skills: [] },
  };

  return {
    start: () => handlers.before_agent_start(event, ctx),
    jevLast: async () => {
      await commands["jev-last"].handler("", ctx);
      return notified;
    },
  };
}

test("successful route injects bounded review policy and latency", async () => {
  const router = setup(async () => ({ stopReason: "stop", answers: ANSWERS }));
  const result = await router.start();

  assert.match(result.message.content, /run exactly one independent review pass/);
  assert.match(result.message.content, /Do not review those fixes again/);
  assert.doesNotMatch(result.message.content, /does NOT change the active model/);
  assert.equal(typeof result.message.details.latencyMs, "number");
  assert.match(await router.jevLast(), /latency: \d+ms/);
});

test("hung classifier times out instead of blocking the prompt", async () => {
  const router = setup(() => new Promise(() => {}));
  const startedAt = Date.now();
  const result = await router.start();

  assert.equal(result, undefined);
  assert.ok(Date.now() - startedAt < 2000, "handler must return after the deadline");
  assert.match(await router.jevLast(), /última falha: jev-timeout/);
});

test("classifier error is recorded with its message", async () => {
  const router = setup(async () => ({ stopReason: "error", errorMessage: "quota exceeded", answers: {} }));

  assert.equal(await router.start(), undefined);
  assert.match(await router.jevLast(), /última falha: jev-error: quota exceeded/);
});

test("missing JEV model is recorded", async () => {
  const router = setup(async () => assert.fail("must not classify"), { jev: null });

  assert.equal(await router.start(), undefined);
  assert.match(await router.jevLast(), /última falha: jev-unavailable/);
});

test("thrown exception is recorded and fails open", async () => {
  const router = setup(async () => { throw new Error("socket hang up"); });

  assert.equal(await router.start(), undefined);
  assert.match(await router.jevLast(), /última falha: jev-exception: socket hang up/);
});

test("user abort is not counted as a JEV failure", async () => {
  const controller = new AbortController();
  controller.abort();
  const router = setup(async () => ({ stopReason: "aborted", answers: {} }), { signal: controller.signal });

  assert.equal(await router.start(), undefined);
  assert.doesNotMatch(await router.jevLast(), /última falha/);
});

test("JEV route records model and chosen-option probability, without calling Laya", async () => {
  stubLaya(LAYA_BODY);
  const router = setup(
    async () => ({ stopReason: "stop", model: "jev-1.14.0", answers: ANSWERS }),
    { laya: true },
  );
  const { details } = (await router.start()).message;

  assert.equal(details.engine, "jev");
  assert.equal(details.model, "jev-1.14.0");
  assert.equal(details.task.probability, 0.96);
  assert.equal(details.tier.probability, 0.87);
  assert.equal(layaCalls.length, 0, "Laya is fallback only");
});

test("JEV failure falls back to a Laya route", async () => {
  stubLaya(LAYA_BODY);
  const router = setup(
    async () => ({ stopReason: "error", errorMessage: "quota exceeded", answers: {} }),
    { laya: true },
  );
  const result = await router.start();

  assert.equal(layaCalls.length, 1);
  assert.equal(result.message.details.engine, "laya");
  assert.equal(result.message.details.task.value, "debugging");
  assert.match(result.message.content, /engine=laya fallback_reason=jev-error: quota exceeded/);
  const last = await router.jevLast();
  assert.match(last, /Laya \(fallback: jev-error: quota exceeded\)/);
  assert.match(last, /fallback: laya$/m);
});

test("JEV timeout with Laya down leaves the turn unrouted", async () => {
  stubLaya("fail");
  const router = setup(() => new Promise(() => {}), { laya: true });

  assert.equal(await router.start(), undefined);
  const last = await router.jevLast();
  assert.match(last, /última falha: jev-timeout/);
  assert.match(last, /fallback: laya-failed: laya-http-503/);
});

test("disabled fallback is reported as such", async () => {
  const router = setup(async () => ({ stopReason: "error", errorMessage: "x", answers: {} }));

  assert.equal(await router.start(), undefined);
  assert.match(await router.jevLast(), /fallback: disabled/);
});

test("oversized prompt is clipped before reaching JEV", async () => {
  let sent;
  const prompt = "start " + "x".repeat(200_000) + " final instruction";
  const router = setup(async (_model, context) => {
    sent = context.state.request;
    return { stopReason: "stop", answers: ANSWERS };
  }, { prompt });
  const { details } = (await router.start()).message;

  assert.ok(sent.length <= 60_000, `sent ${sent.length} chars`);
  assert.ok(sent.startsWith("x") && sent.includes("final instruction"), "keeps the tail first");
  assert.equal(details.clientTruncated, true);
});

test("a failed prompt does not reuse the previous route", async () => {
  let fail = false;
  const router = setup(async () => fail
    ? { stopReason: "error", errorMessage: "x", answers: {} }
    : { stopReason: "stop", answers: ANSWERS });

  await router.start();
  fail = true;
  await router.start();
  assert.match(await router.jevLast(), /nenhuma classificação disponível/);
});

test("tier threshold uses the chosen-option probability, not confidence", async () => {
  const answers = {
    ...ANSWERS,
    task: { choice: "architecture", confidence: 0.9, probabilities: { architecture: 0.95 } },
    tier: { choice: "deep", confidence: 0.76, probabilities: { deep: 0.88 } },
  };
  const router = setup(async () => ({ stopReason: "stop", answers }));
  const { details, content } = (await router.start()).message;

  assert.equal(details.tier.effective, "deep");
  assert.match(content, /tier_suggested=deep probability=0\.88/);
});

test("JEV is called with the pinned version and retries on jev-latest after an error", async () => {
  const models = [];
  const router = setup(async (model) => {
    models.push(model.id);
    return models.length === 1
      ? { stopReason: "error", errorMessage: "model not found", answers: {} }
      : { stopReason: "stop", model: model.id, answers: ANSWERS };
  });
  const { details } = (await router.start()).message;

  assert.deepEqual(models, ["jev-1.14.0", "jev-latest"]);
  assert.equal(details.engine, "jev");
  assert.equal(details.model, "jev-latest");
});

test("retry never extends the deadline", async () => {
  let calls = 0;
  const router = setup(() => { calls++; return new Promise(() => {}); });
  const startedAt = Date.now();

  assert.equal(await router.start(), undefined);
  assert.equal(calls, 1);
  assert.ok(Date.now() - startedAt < 1500);
  assert.match(await router.jevLast(), /última falha: jev-timeout/);
});
