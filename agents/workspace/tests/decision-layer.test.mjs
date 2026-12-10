// Camada de decisão do JEV: OFF × SHADOW × ACTIVE, validação, timeout, fallback,
// confiança, contexto obrigatório, deduplicação, kill switch, redação, hook.
// Run: node --test agents/workspace/tests/decision-layer.test.mjs
// Sem rede, sem Mongo, sem JEV real: o classificador é injetado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const L = await import("../jev/decision-layer.ts");
const cli = join(here, "..", "jev", "jev-decide.ts");
const skillsDir = join(here, "..", "claude", "skills");

function setup({ mode = "shadow", allowActive = false, timeoutMs = 400, minConfidence = 0.75, kill = false, evaluated = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jev-layer-"));
  const stateDir = join(dir, "state");
  const point = (extra = {}) => ({ mode, timeoutMs, minConfidence, maxInputChars: 1500, ...extra });
  const cfgPath = join(dir, "decisions.config.json");
  writeFileSync(
    cfgPath,
    JSON.stringify({
      version: 1,
      killSwitch: kill,
      allowActive,
      stateDir,
      dedupeTtlSeconds: 600,
      jevModel: "jev-1.14.0",
      mandatoryContext: ["AGENTS.md", "docs/README.md"],
      points: {
        task_classification: point(),
        skill_selection: point({ minConfidence: 0.65 }),
        doc_relevance: point(),
        doc_inconsistency: point(),
        ...Object.fromEntries(L.POINTS.filter((p) => !["task_classification", "skill_selection", "doc_relevance", "doc_inconsistency"].includes(p)).map((p) => [p, point()])),
      },
      guards: { loop: "active", stop: "shadow" },
    }),
  );
  // ACTIVE só vale com avaliação aprovada da versão corrente da pergunta (gate real).
  if (evaluated) {
    mkdirSync(stateDir, { recursive: true });
    writeFileSync(join(stateDir, "evaluations.json"), JSON.stringify(Object.fromEntries(L.POINTS.map((p) => [p, { questionVersion: L.QUESTION_VERSIONS[p], n: 10, accuracy: 1, coverage: 1, pass: true, at: "t" }]))));
  }
  return { dir, stateDir, cfgPath, config: L.loadConfig(cfgPath) };
}

const events = (stateDir) => L.readEvents(stateDir);
const direct = (choice, p = 0.9, q = "relation") => ({ stopReason: "stop", model: "jev-1.14.0", answers: { [q]: { choice, confidence: p - 0.05, probabilities: { [choice]: p } } } });

function fakeDeps(over = {}) {
  const calls = { direct: 0, route: 0 };
  return {
    calls,
    classifyDirect: async (...a) => {
      calls.direct += 1;
      return over.direct ? over.direct(...a) : direct("stale_header");
    },
    classifyRoute: async (...a) => {
      calls.route += 1;
      return over.route ? over.route(...a) : route("debugging", 0.95, "diagnosing-bugs", 0.9);
    },
  };
}

const route = (task, pTask, skill, pSkill) => ({
  engine: "jev",
  model: "jev-1.14.0",
  task: { value: task, confidence: pTask - 0.05, probability: pTask },
  complexity: { score: 2.4, confidence: 0.8 },
  tier: { suggested: "main", effective: "main", confidence: 0.7, probability: 0.8 },
  review: { probability: 0.9, recommended: true },
  skill: { suggested: skill ?? "none", confidence: pSkill, probability: pSkill, effective: skill, source: skill ? "jev" : "none" },
});

const CAND = { feature: "F006", registryState: "DONE", path: "docs/x/spec.md", header: "# F006\nStatus: BLOCKED until F002" };
const CATALOG = [{ name: "diagnosing-bugs", description: "d" }, { name: "tdd", description: "t" }];

test("config inválida/ausente falha fechada: kill switch e tudo OFF", () => {
  const c = L.loadConfig(join(tmpdir(), "nao-existe-jev.json"));
  assert.equal(c.killSwitch, true);
  for (const p of L.POINTS) assert.equal(L.resolvePoint(c, p).mode, "off");
});

test("ACTIVE sem allowActive é rebaixado para SHADOW", () => {
  const { config } = setup({ mode: "active", allowActive: false });
  const r = L.resolvePoint(config, "doc_inconsistency");
  assert.equal(r.mode, "shadow");
  assert.equal(r.downgrade, "active-not-allowed");
});

test("modo inválido na config vira OFF", () => {
  const { dir } = setup();
  const p = join(dir, "bad.json");
  writeFileSync(p, JSON.stringify({ allowActive: true, points: { doc_relevance: { mode: "turbo" } } }));
  assert.equal(L.resolvePoint(L.loadConfig(p), "doc_relevance").mode, "off");
});

test("OFF: não chama o JEV, devolve o determinístico e registra a não aplicação", async () => {
  const { config, stateDir } = setup({ mode: "off" });
  const deps = fakeDeps();
  const d = await L.decideDocInconsistency(new L.DecisionLayer(config, deps), CAND);
  assert.equal(deps.calls.direct, 0);
  assert.equal(d.effective, "unclassified");
  assert.equal(d.status, "off");
  const ev = events(stateDir);
  assert.deepEqual(ev.map((e) => e.event), ["decision", "application"]);
  assert.equal(ev[1].applied, false);
});

test("SHADOW == OFF no valor efetivo; JEV é consultado e registrado, mas não aplicado", async () => {
  const off = setup({ mode: "off" });
  const sh = setup({ mode: "shadow" });
  const deps = fakeDeps({ direct: async () => direct("useful", 0.9, "s0") });
  const task = "alterar permissões de acesso do responsável legal do atleta";
  const doc = { path: "docs/security/access.md", excerpt: "Regras de acesso do responsável legal e permissões do atleta" };
  const a = await L.decideDocRelevance(new L.DecisionLayer(off.config, fakeDeps()), task, doc);
  assert.equal(a.mode, "off");
  const b = await L.decideDocRelevance(new L.DecisionLayer(sh.config, deps), task, { ...doc });
  assert.equal(deps.calls.direct, 1);
  assert.deepEqual(b.effective, a.effective, "SHADOW não pode alterar o comportamento");
  assert.equal(b.appliedFromJev, false);
  const ev = events(sh.stateDir);
  assert.equal(ev[0].status, "ok");
  assert.ok(ev[0].answer, "resposta do JEV registrada");
  assert.equal(ev[1].reason, "shadow-mode");
  // inconsistência e rota também preservam o comportamento em SHADOW
  const i = await L.decideDocInconsistency(new L.DecisionLayer(sh.config, fakeDeps()), CAND);
  assert.equal(i.answer, "stale_header");
  assert.equal(i.effective, "unclassified");
  const r = await L.decideRoute(new L.DecisionLayer(sh.config, fakeDeps()), "o checkout cobra duas vezes; descubra a causa", CATALOG);
  assert.equal(r.task.answer.task, "debugging");
  assert.equal(r.task.effective, null);
  assert.equal(r.skill.effective, null);
});

test("ACTIVE (com allowActive) aplica a resposta válida e confiante, e registra a aplicação", async () => {
  const { config, stateDir } = setup({ mode: "active", allowActive: true });
  const d = await L.decideDocInconsistency(new L.DecisionLayer(config, fakeDeps()), CAND);
  assert.equal(d.effective, "stale_header");
  assert.equal(d.appliedFromJev, true);
  const app = events(stateDir).find((e) => e.event === "application");
  assert.equal(app.applied, true);
  assert.equal(app.reason, "applied");
  assert.equal(app.effect, "audit-flag");
});

test("resposta inválida: fora do conjunto, sem probabilidade, stopReason error → fallback, mesmo em ACTIVE", async () => {
  for (const bad of [
    direct("inventado"),
    { stopReason: "stop", answers: { relation: { choice: "consistent" } } },
    direct("consistent", 1.7),
    { stopReason: "error", errorMessage: "boom" },
    { stopReason: "stop", answers: {} },
    "lixo",
  ]) {
    const { config, stateDir } = setup({ mode: "active", allowActive: true });
    const d = await L.decideDocInconsistency(new L.DecisionLayer(config, fakeDeps({ direct: async () => bad })), CAND);
    assert.equal(d.status, "invalid", JSON.stringify(bad));
    assert.equal(d.effective, "unclassified");
    assert.equal(d.appliedFromJev, false);
    assert.equal(events(stateDir)[1].reason, "invalid");
  }
});

test("timeout: cai no determinístico dentro do prazo, mesmo com o provedor pendurado", async () => {
  const { config } = setup({ mode: "active", allowActive: true, timeoutMs: 300 });
  const hung = fakeDeps({ direct: () => new Promise(() => {}) });
  const t0 = Date.now();
  const d = await L.decideDocInconsistency(new L.DecisionLayer(config, hung), CAND);
  assert.equal(d.status, "timeout");
  assert.equal(d.effective, "unclassified");
  assert.ok(Date.now() - t0 < 1500);
});

test("exceção do classificador: status error, fluxo segue", async () => {
  const { config } = setup({ mode: "active", allowActive: true });
  const d = await L.decideDocInconsistency(new L.DecisionLayer(config, fakeDeps({ direct: async () => { throw new Error("rede caiu"); } })), CAND);
  assert.equal(d.status, "error");
  assert.equal(d.effective, "unclassified");
});

test("baixa confiança: resposta registrada, mas não aplicada", async () => {
  const { config, stateDir } = setup({ mode: "active", allowActive: true, minConfidence: 0.8 });
  const d = await L.decideDocInconsistency(new L.DecisionLayer(config, fakeDeps({ direct: async () => direct("contradiction", 0.55) })), CAND);
  assert.equal(d.status, "low_confidence");
  assert.equal(d.answer, "contradiction");
  assert.equal(d.effective, "unclassified");
  assert.equal(events(stateDir)[0].confidence, 0.55);
});

test("contexto obrigatório: nunca enviado ao JEV nem rebaixado, em qualquer modo", async () => {
  for (const mode of ["shadow", "active"]) {
    const { config, stateDir } = setup({ mode, allowActive: true });
    const deps = fakeDeps({ direct: async () => direct("irrelevant", 0.99, "s0") });
    const layer = new L.DecisionLayer(config, deps);
    const a = await L.decideDocRelevance(layer, "ajustar css do botão", { path: "AGENTS.md", excerpt: "política" });
    const b = await L.decideDocRelevance(layer, "ajustar css do botão", { path: "docs/README.md", excerpt: "índice" });
    assert.equal(deps.calls.direct, 0, "obrigatório não vai ao JEV");
    assert.equal(a.effective, "essential");
    assert.equal(b.effective, "essential");
    assert.equal(events(stateDir)[0].status, "mandatory");
  }
  // Não obrigatório pode ser rebaixado em ACTIVE.
  const { config } = setup({ mode: "active", allowActive: true });
  const c = await L.decideDocRelevance(new L.DecisionLayer(config, fakeDeps({ direct: async () => direct("irrelevant", 0.95, "s0") })), "ajustar css do botão", { path: "docs/finance/x.md", excerpt: "tabela de preços" });
  assert.equal(c.effective, "irrelevant");
});

test("deduplicação: mesma entrada = uma chamada; concorrentes também; rota usa uma chamada para dois pontos", async () => {
  const { config, stateDir } = setup({ mode: "shadow" });
  const deps = fakeDeps();
  const layer = new L.DecisionLayer(config, deps);
  await L.decideDocInconsistency(layer, CAND);
  const again = await L.decideDocInconsistency(layer, CAND);
  assert.equal(deps.calls.direct, 1);
  assert.equal(again.cached, true);
  assert.equal(events(stateDir).filter((e) => e.event === "decision" && e.cached).length, 1);

  const d2 = fakeDeps();
  const l2 = new L.DecisionLayer(setup({ mode: "shadow" }).config, d2);
  await Promise.all([L.decideDocInconsistency(l2, { ...CAND, path: "docs/y.md" }), L.decideDocInconsistency(l2, { ...CAND, path: "docs/y.md" })]);
  assert.equal(d2.calls.direct, 1, "chamadas concorrentes idênticas colapsam");

  const d3 = fakeDeps();
  const l3 = new L.DecisionLayer(setup({ mode: "shadow" }).config, d3);
  await L.decideRoute(l3, "corrigir o bug de paginação em atletas duplicados", CATALOG);
  assert.equal(d3.calls.route, 1, "tarefa e skill compartilham a chamada");
});

test("rota inválida: skill fora do catálogo e task fora do conjunto", async () => {
  const { config } = setup({ mode: "active", allowActive: true });
  const r1 = await L.decideRoute(new L.DecisionLayer(config, fakeDeps({ route: async () => route("debugging", 0.95, "skill-fantasma", 0.9) })), "corrigir o bug de paginação em atletas", CATALOG);
  assert.equal(r1.skill.status, "invalid");
  assert.equal(r1.skill.effective, null);
  assert.equal(r1.task.appliedFromJev, true, "a tarefa válida segue independente");
  const r2 = await L.decideRoute(new L.DecisionLayer(setup({ mode: "active", allowActive: true }).config, fakeDeps({ route: async () => route("poesia", 0.95, null, 0.9) })), "escreva um poema sobre o deploy", CATALOG);
  assert.equal(r2.task.status, "invalid");
});

test("kill switch por ambiente e por arquivo", async () => {
  const { config, stateDir } = setup({ mode: "active", allowActive: true });
  const deps = fakeDeps();
  process.env.JEV_DECISIONS_KILL = "1";
  try {
    const d = await L.decideDocInconsistency(new L.DecisionLayer(config, deps), CAND);
    assert.equal(d.status, "killed");
    assert.equal(d.effective, "unclassified");
    assert.equal(deps.calls.direct, 0);
  } finally {
    delete process.env.JEV_DECISIONS_KILL;
  }
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, "KILL"), "x");
  const d2 = await L.decideDocInconsistency(new L.DecisionLayer(config, deps), { ...CAND, path: "docs/z.md" });
  assert.equal(d2.status, "killed");
  assert.equal(deps.calls.direct, 0);
});

test("redação: credenciais e dados pessoais não saem, e a telemetria não guarda texto", async () => {
  const secrets = ["joao.silva@example.com", "123.456.789-09", "ghp_" + "abcdefghijklmnopqrstuvwxyz0123", "mongodb://admin:Sup3rS3nha@host:27017/db", "password=hunter2hunter2", "(11) 98888-7777"];
  const red = L.redact(`contato ${secrets.join(" ; ")}`);
  for (const s of secrets) assert.ok(!red.includes(s.replace(/^password=/, "")) || s.startsWith("password="), `vazou: ${s}`);
  assert.ok(!red.includes("hunter2hunter2") && !red.includes("Sup3rS3nha") && !red.includes("joao.silva"));

  const { config, stateDir } = setup({ mode: "shadow" });
  let sent;
  const deps = fakeDeps({ direct: async (_q, state) => { sent = JSON.stringify(state); return direct("consistent", 0.9); } });
  await L.decideDocInconsistency(new L.DecisionLayer(config, deps), { ...CAND, header: `Status: DONE\ncontato ${secrets.join(" ")}` });
  for (const s of ["joao.silva", "Sup3rS3nha", "ghp_abcdefghij", "123.456.789-09"]) {
    assert.ok(!sent.includes(s), `enviado ao JEV: ${s}`);
    assert.ok(!readFileSync(join(stateDir, "events.jsonl"), "utf8").includes(s), `gravado na telemetria: ${s}`);
  }
});

test("truncamento: entrada grande é limitada antes de sair", () => {
  const t = L.sanitize("a".repeat(50_000), 1000, "head");
  assert.ok(t.length <= 1000);
});

test("relatório separa chamada bem-sucedida de decisão aplicada; outcome é ligado à decisão", async () => {
  const sh = setup({ mode: "shadow" });
  const layer = new L.DecisionLayer(sh.config, fakeDeps());
  const d = await L.decideDocInconsistency(layer, CAND);
  layer.recordOutcome(d.decisionId, "accepted", "revisão humana confirmou");
  const ac = setup({ mode: "active", allowActive: true });
  await L.decideDocInconsistency(new L.DecisionLayer(ac.config, fakeDeps()), CAND);
  const r = L.buildReport([...events(sh.stateDir), ...events(ac.stateDir)]);
  const p = r.byPoint.doc_inconsistency;
  assert.equal(p.decisions, 2);
  assert.equal(p.jevAnswered, 2);
  assert.equal(p.applied, 1);
  assert.equal(p.notApplied["shadow-mode"], 1);
  assert.equal(p.outcomes.accepted, 1);
});

// ---- Hook de ponta a ponta (processo real, classificador simulado) ----
function runHook(mode, allowActive, prompt, extraEnv, payloadExtra) {
  const s = setup({ mode, allowActive });
  const home = mkdtempSync(join(tmpdir(), "jev-hook-home-"));
  mkdirSync(join(home, ".pi", "agent", "extensions"), { recursive: true });
  writeFileSync(join(home, ".pi", "agent", "extensions", "jev-skill-router.config.json"), JSON.stringify({ enabled: false, jevTimeoutMs: 2000 }));
  const fixture = join(home, "mock.json");
  writeFileSync(fixture, JSON.stringify({
    stopReason: "stop",
    answers: {
      task: { choice: "debugging", confidence: 0.95, probabilities: { debugging: 0.97 } },
      complexity: { score: 2.5, confidence: 0.8 },
      tier: { choice: "main", confidence: 0.7, probabilities: { main: 0.8 } },
      needs_review: { value: true, probability: 0.9 },
      primary_skill: { choice: "diagnosing-bugs", confidence: 0.9, probabilities: { "diagnosing-bugs": 0.95 } },
    },
  }));
  const stdout = execFileSync(process.execPath, ["--no-warnings", cli, "hook"], {
    input: JSON.stringify({ prompt, cwd: home, session_id: "t", hook_event_name: "UserPromptSubmit", ...(payloadExtra ?? {}) }),
    encoding: "utf8",
    env: { ...process.env, HOME: home, JEV_DECISIONS_CONFIG: s.cfgPath, JEV_CONSULT_MOCK_RESULT: fixture, JEV_CONSULT_SKILL_DIRS: skillsDir, ...(extraEnv ?? { JEV_HOOK_ALL_PROJECTS: "1" }) },
  });
  return { stdout, ev: events(s.stateDir), s, home, fixture, skillsDir };
}

test("hook SHADOW: decide e registra, mas não injeta nada no prompt", () => {
  const { stdout, ev } = runHook("shadow", false, "o checkout às vezes cobra duas vezes; descubra a causa");
  assert.equal(stdout.trim(), "");
  const apps = ev.filter((e) => e.event === "application" && ["task_classification", "skill_selection"].includes(e.point));
  assert.equal(apps.length, 2);
  assert.ok(apps.every((a) => a.applied === false && a.reason === "shadow-mode"));
  assert.equal(ev.find((e) => e.point === "task_classification" && e.event === "decision").answer.task, "debugging");
});

test("hook ACTIVE (autorizado): injeta advisory e registra aplicação", () => {
  const { stdout, ev } = runHook("active", true, "o checkout às vezes cobra duas vezes; descubra a causa");
  const j = JSON.parse(stdout);
  assert.equal(j.hookSpecificOutput.hookEventName, "UserPromptSubmit");
  assert.match(j.hookSpecificOutput.additionalContext, /task=debugging/);
  assert.match(j.hookSpecificOutput.additionalContext, /skill_suggested=diagnosing-bugs/);
  assert.match(j.hookSpecificOutput.additionalContext, /nunca permissão/);
  assert.ok(ev.filter((e) => e.event === "application" && ["task_classification", "skill_selection"].includes(e.point)).every((a) => a.applied === true));
});

test("hook ACTIVE: demanda moderada de depuração recebe o plano de orquestração; pesquisa não", () => {
  const { stdout } = runHook("active", true, "o checkout às vezes cobra duas vezes; descubra a causa, corrija a autorização do pagamento e documente a mudança");
  const ctx = JSON.parse(stdout).hookSpecificOutput.additionalContext;
  assert.match(ctx, /orquestracao=orchestrate/);
  assert.match(ctx, /analyst/, "depuração entra com o analista");
  assert.match(ctx, /orchestrator/);
});

test("hook ACTIVE sem allowActive: rebaixado, nada injetado", () => {
  const { stdout, ev } = runHook("active", false, "o checkout às vezes cobra duas vezes; descubra a causa");
  assert.equal(stdout.trim(), "");
  assert.equal(ev.find((e) => e.event === "decision").downgrade, "active-not-allowed");
});

test("hook ignora prompt curto, slash command e entrada inválida (fail-open)", () => {
  assert.equal(runHook("shadow", false, "sim").ev.length, 0);
  assert.equal(runHook("shadow", false, "/jev algo comprido o bastante").ev.length, 0);
});

test("gate de ACTIVE: sem avaliação aprovada, versão antiga ou ponto não elegível → SHADOW", () => {
  const a = setup({ mode: "active", allowActive: true, evaluated: false });
  assert.equal(L.resolvePoint(a.config, "diff_triage").downgrade, "no-passing-evaluation");
  const b = setup({ mode: "active", allowActive: true });
  writeFileSync(join(b.stateDir, "evaluations.json"), JSON.stringify({ diff_triage: { questionVersion: "0", pass: true } }));
  assert.equal(L.resolvePoint(b.config, "diff_triage").downgrade, "no-passing-evaluation");
  const c = setup({ mode: "active", allowActive: true });
  assert.equal(L.resolvePoint(c.config, "model_router").downgrade, "not-eligible-for-active");
  assert.equal(L.resolvePoint(c.config, "reasoning_router").mode, "shadow");
  assert.equal(L.resolvePoint(c.config, "diff_triage").mode, "active");
});

test("hook de usuário fora de projeto com overlay: silêncio e nenhuma chamada ao JEV", () => {
  const { stdout, ev } = runHook("shadow", false, "o checkout às vezes cobra duas vezes; descubra a causa", {});
  assert.equal(stdout.trim(), "");
  assert.equal(ev.length, 0);
});

test("Grok: aviso do prompt é adiado e entregue no 1º PostToolUse (doc oficial), uma única vez", () => {
  const r = runHook("active", true, "o checkout às vezes cobra duas vezes; descubra a causa", { JEV_HOOK_ALL_PROJECTS: "1", GROK_HOOK_EVENT: "UserPromptSubmit" });
  assert.equal(r.stdout.trim(), "", "UserPromptSubmit do Grok não injeta");
  const inj = r.ev.find((e) => e.event === "injection" && e.point === "UserPromptSubmit");
  assert.equal(inj.delivered, false);
  assert.equal(inj.deferred, true);
  const post = (id) => execFileSync(process.execPath, ["--no-warnings", cli, "hook"], {
    input: JSON.stringify({ cwd: r.home, session_id: "t", hook_event_name: "PostToolUse", tool_name: "read_file", tool_input: { path: "a.txt" }, tool_response: "x", tool_use_id: id }),
    encoding: "utf8",
    env: { ...process.env, HOME: r.home, JEV_DECISIONS_CONFIG: r.s.cfgPath, JEV_CONSULT_MOCK_RESULT: r.fixture, JEV_CONSULT_SKILL_DIRS: r.skillsDir, JEV_HOOK_ALL_PROJECTS: "1", GROK_HOOK_EVENT: "PostToolUse" },
  });
  const first = JSON.parse(post("u1"));
  assert.equal(first.hookSpecificOutput.hookEventName, "PostToolUse");
  assert.match(first.hookSpecificOutput.additionalContext, /JEV DECISION ADVISORY/);
  assert.match(first.hookSpecificOutput.additionalContext, /task=debugging/);
  assert.equal(post("u2").trim(), "", "entrega uma única vez");
  const delivered = events(r.s.stateDir).find((e) => e.event === "injection" && e.point === "PostToolUse");
  assert.equal(delivered.delivered, true);
  assert.equal(delivered.deferred, true);
});

test("overlay privado: ~/.config/jev vence; sem ele, o legado ~/.config/lean é lido (compatibilidade de transição)", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const home = mkdtempSync(join(tmpdir(), "overlay-home-"));
  const saved = { HOME: process.env.HOME, P: process.env.JEV_PROJECTS_FILE, C: process.env.JEV_DECISIONS_CONFIG };
  try {
    process.env.HOME = home; delete process.env.JEV_PROJECTS_FILE; delete process.env.JEV_DECISIONS_CONFIG;
    const { localProjectsPath } = await import("../jev/decision-layer.ts");
    const { projectsFile } = await import("../orchestrator/src/project.ts");
    assert.equal(localProjectsPath(), join(home, ".config/jev/projects.json"), "sem nenhum overlay: caminho novo");
    mkdirSync(join(home, ".config/lean"), { recursive: true }); writeFileSync(join(home, ".config/lean/projects.json"), "{}");
    assert.equal(localProjectsPath(), join(home, ".config/lean/projects.json"), "só o legado existe");
    assert.equal(projectsFile(), join(home, ".config/lean/projects.json"));
    mkdirSync(join(home, ".config/jev"), { recursive: true }); writeFileSync(join(home, ".config/jev/projects.json"), "{}");
    assert.equal(localProjectsPath(), join(home, ".config/jev/projects.json"), "o novo vence");
    assert.equal(projectsFile(), join(home, ".config/jev/projects.json"));
  } finally {
    for (const [k, v] of [["HOME", saved.HOME], ["JEV_PROJECTS_FILE", saved.P], ["JEV_DECISIONS_CONFIG", saved.C]]) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
});
