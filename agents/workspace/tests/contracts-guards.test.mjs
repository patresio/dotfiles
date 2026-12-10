// Contratos (17), pisos determinísticos, prevenção de loops, gate de conclusão, adaptador de hooks.
// Run: node --test agents/workspace/tests/contracts-guards.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const L = await import("../jev/decision-layer.ts");
const C = await import("../jev/contracts.ts");
const T = await import("../jev/taskstate.ts");
const H = await import("../jev/hook.ts");
const labeled = JSON.parse(readFileSync(join(here, "..", "jev", "evals", "labeled.json"), "utf8"));

function setup({ mode = "shadow", stop = "shadow", loop = "active", timeoutMs = 400 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jev-ct-"));
  const stateDir = join(dir, "state");
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, "evaluations.json"), JSON.stringify(Object.fromEntries(L.POINTS.map((p) => [p, { questionVersion: "1", n: 10, accuracy: 1, coverage: 1, pass: true, at: "t" }]))));
  const cfgPath = join(dir, "c.json");
  writeFileSync(cfgPath, JSON.stringify({
    version: 1, killSwitch: false, allowActive: true, stateDir, dedupeTtlSeconds: 0, jevModel: "jev-1.14.0",
    mandatoryContext: ["AGENTS.md"], guards: { loop, stop },
    points: Object.fromEntries(L.POINTS.map((p) => [p, { mode, timeoutMs, minConfidence: 0.7, maxInputChars: 1500 }])),
  }));
  return { dir, stateDir, config: L.loadConfig(cfgPath) };
}

const ans = (label, p = 0.95) => ({ stopReason: "stop", model: "jev-1.14.0", answers: { q: { choice: label, confidence: p - 0.05, probabilities: { [label]: p } } } });
// choose(labels) decide o rótulo; por padrão o primeiro (ordem do contrato).
const deps = (choose = (labels) => labels[0], over = {}) => ({
  calls: 0,
  async classifyDirect(qs) { this.calls += 1; return over.direct ? over.direct(qs) : ans(choose(Object.keys(qs.q.criteria))); },
  async classifyRoute() { return null; },
});
const events = (d) => L.readEvents(d);

const SAMPLES = {
  model_router: { request: "implemente um endpoint com testes e revisão" },
  reasoning_router: { request: "refatore a autorização para suportar delegação" },
  complexity_judge: { request: "implemente um endpoint com testes e revisão" },
  tool_result_filter: { tool: "Bash", chars: 12000, isError: false, excerpt: "saída longa de teste" },
  design_judge: { files: ["frontend/src/A.tsx"], addedLines: ["color: #ff0000;"] },
  session_learning: { goal: "corrigir paginação", outcome: "descobri que o offset ignora o filtro", evidence: ["pytest -> ok"] },
  fix_equivalence: { file: "a.py", a: "x = 1", b: "x = 1  # igual" },
};
const sampleFor = (id) => SAMPLES[id] ?? labeled[id]?.[0];

test("JEV rejects unclassified node test commands but recognizes the Node test runner", () => {
  assert.equal(T.isEvidenceCommand("node test.mjs"), false);
  assert.equal(T.isEvidenceCommand("node --test test.mjs"), true);
});

test("17 contratos: pergunta atômica, rótulos, fallback, política, métrica e evento definidos", () => {
  const table = C.contractTable();
  assert.equal(table.length, 13); // 12 novos + fix_equivalence; os 4 originais estão em decision-layer
  for (const c of table) {
    assert.ok(c.labels.length >= 2, c.id);
    assert.ok(c.metric && c.event && c.effect, c.id);
  }
  assert.equal(L.POINTS.length, 17);
  for (const p of L.POINTS) assert.ok(L.QUESTION_VERSIONS[p], `versão de ${p}`);
});

test("cada contrato: inválida/timeout/erro → determinístico; SHADOW == OFF; ACTIVE aplica válida", async () => {
  for (const id of Object.keys(C.CONTRACTS)) {
    const input = sampleFor(id);
    assert.ok(input, `sem amostra para ${id}`);
    const off = await C.decideContract(new L.DecisionLayer(setup({ mode: "off" }).config, deps()), id, input);
    const sh = await C.decideContract(new L.DecisionLayer(setup({ mode: "shadow" }).config, deps()), id, input);
    assert.equal(sh.effective, off.effective, `${id}: SHADOW deve preservar o comportamento`);
    assert.equal(sh.appliedFromJev, false);
    for (const bad of [{ stopReason: "stop", answers: { q: { choice: "inventado", probabilities: { inventado: 1 } } } }, "lixo", { stopReason: "error" }]) {
      const d = await C.decideContract(new L.DecisionLayer(setup({ mode: "active" }).config, deps(undefined, { direct: async () => bad })), id, input);
      assert.equal(d.effective, off.effective, `${id}: inválida cai no determinístico`);
      assert.notEqual(d.status, "ok");
    }
    const hung = await C.decideContract(new L.DecisionLayer(setup({ mode: "active", timeoutMs: 250 }).config, deps(undefined, { direct: () => new Promise(() => {}) })), id, input);
    assert.equal(hung.status === "timeout" || hung.status === "mandatory", true, id);
    assert.equal(hung.effective, off.effective);
  }
});

test("contratos fora de ACTIVE (modelo, raciocínio, filtro, design, equivalência) nunca aplicam", async () => {
  for (const id of ["model_router", "reasoning_router", "tool_result_filter", "design_judge", "fix_equivalence"]) {
    const s = setup({ mode: "active" });
    const d = await C.decideContract(new L.DecisionLayer(s.config, deps((l) => l[l.length - 1])), id, sampleFor(id));
    assert.equal(d.mode, "shadow", id);
    assert.equal(d.appliedFromJev, false, id);
    assert.ok(C.CONTRACTS[id].apply.limitation || id === "fix_equivalence", `${id} documenta limitação`);
  }
});

test("piso determinístico: o JEV não rebaixa risco provado pelo código", async () => {
  const mk = () => new L.DecisionLayer(setup({ mode: "active" }).config, deps(() => "routine"));
  const sec = await C.decideContract(mk(), "diff_triage", { files: ["backend/core/domains/identity/permissions.py"], added: 3, removed: 0 });
  assert.equal(sec.effective, "security_sensitive");
  const mig = await C.decideContract(mk(), "diff_triage", { files: ["backend/core/migrations/0001_x.py"], added: 3, removed: 0 });
  assert.equal(mig.effective, "schema_change");
  const done = await C.decideContract(new L.DecisionLayer(setup({ mode: "active" }).config, deps(() => "complete")), "completion_judge", { goal: "g", criteria: ["c"], evidence: [], staleEvidence: false });
  assert.equal(done.effective, "unverified", "sem evidência nunca é complete");
  const stale = await C.decideContract(new L.DecisionLayer(setup({ mode: "active" }).config, deps(() => "complete")), "completion_judge", { goal: "g", criteria: ["c"], evidence: ["pytest -> ok"], staleEvidence: true });
  assert.equal(stale.effective, "unverified");
  const keep = await C.decideContract(new L.DecisionLayer(setup({ mode: "shadow" }).config, deps(() => "elide")), "tool_result_filter", { tool: "Bash", chars: 100, isError: true, excerpt: "erro" });
  assert.equal(keep.effective, "keep");
  // JEV pode ESCALAR acima do piso
  const esc = await C.decideContract(new L.DecisionLayer(setup({ mode: "active" }).config, deps(() => "schema_change")), "diff_triage", { files: ["backend/core/services/x.py", "backend/core/tests/test_x.py"], added: 1, removed: 0 });
  assert.equal(esc.effective, "schema_change");
});

test("diff_triage só envia caminhos e contagens ao JEV, nunca conteúdo", async () => {
  let sent;
  const d = deps(undefined, { direct: async (q) => ans("routine") });
  const layer = new L.DecisionLayer(setup({ mode: "shadow" }).config, { ...d, classifyDirect: async (qs, state) => { sent = JSON.stringify(state); return ans("routine"); } });
  await C.decideContract(layer, "diff_triage", { files: ["a/b.py"], added: 4, removed: 1, content: "SEGREDO-NO-DIFF" });
  assert.ok(!sent.includes("SEGREDO-NO-DIFF"));
  assert.match(sent, /a\/b\.py/);
});

test("scope_guard: escopo vazio ou casando não consulta o JEV", async () => {
  const d = deps();
  const layer = new L.DecisionLayer(setup({ mode: "active" }).config, d);
  const a = await C.decideContract(layer, "scope_guard", { goal: "g", scope: [], file: "x.py" });
  const b = await C.decideContract(layer, "scope_guard", { goal: "g", scope: ["backend/"], file: "backend/a.py" });
  assert.equal(a.effective, "in_scope");
  assert.equal(b.effective, "in_scope");
  assert.equal(d.calls, 0);
});

// ---------------- Prevenção de loops (determinística) ----------------
const obs = (s, tool, input, failed = false) => T.observe(s, { tool, input, failed });

test("loop: investigação idêntica repetida gera UM aviso, com cooldown", () => {
  const s = T.newState("t1");
  const sig = [];
  for (let i = 0; i < 8; i++) sig.push(...obs(s, "Grep", { pattern: "get_active_membership" }));
  assert.equal(sig.filter((x) => x.kind === "repeat_investigation").length, 1);
  // investigação diferente não conta como repetição
  const s2 = T.newState("t2");
  const none = [];
  for (let i = 0; i < 8; i++) none.push(...obs(s2, "Grep", { pattern: `p${i}` }));
  assert.equal(none.length, 0);
});

test("loop: comando de verificação falhando repetido, e limite de tentativas de correção", () => {
  const s = T.newState("t3");
  const sig = [];
  for (let i = 0; i < 5; i++) {
    sig.push(...obs(s, "Edit", { file_path: `/r/a${i}.py`, new_string: `v${i}` }));
    sig.push(...obs(s, "Bash", { command: "pytest backend" }, true));
  }
  assert.ok(sig.some((x) => x.kind === "repeat_failure"));
  assert.ok(sig.some((x) => x.kind === "fix_attempt_limit"));
});

test("loop: edições repetidas no mesmo arquivo sem evidência; evidência verde zera", () => {
  const s = T.newState("t4");
  const sig = [];
  for (let i = 0; i < 4; i++) sig.push(...obs(s, "Edit", { file_path: "/r/x.py", new_string: `try${i}` }));
  assert.ok(sig.some((x) => x.kind === "fix_loop"));
  obs(s, "Bash", { command: "pytest" });
  assert.equal(s.evidenceSeq, s.editSeq);
  assert.equal(s.editsByFile["/r/x.py"].n, 0);
});

test("loop: falta de progresso e teto de intervenções (sem ciclo infinito)", () => {
  const s = T.newState("t5");
  const sig = [];
  for (let i = 0; i < 30; i++) sig.push(...obs(s, "Read", { file_path: `/r/f${i}.py` }));
  assert.equal(sig.filter((x) => x.kind === "no_progress").length, 1);
  const s2 = T.newState("t6");
  let total = 0;
  for (let i = 0; i < 400; i++) total += obs(s2, "Grep", { pattern: `rep${i % 3}` }).length + obs(s2, "Edit", { file_path: `/r/${i % 3}.py`, new_string: `x${i}` }).length;
  assert.ok(total <= T.LIMITS.maxInterventions, `total=${total}`);
});

test("nomes de ferramenta dos três runtimes são normalizados", () => {
  for (const [name, kind] of [["Bash", "shell"], ["run_terminal_command", "shell"], ["Edit", "edit"], ["edit_file", "edit"], ["apply_patch", "edit"], ["Read", "read"], ["read_file", "read"], ["Grep", "search"], ["Skill", "other"]]) assert.equal(T.toolKind(name), kind, name);
});

// ---------------- Adaptador de hooks ----------------
const base = (over) => ({ session_id: "s1", cwd: "/tmp", ...over });
const claudeEdit = (file, extra = {}) => base({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: file, new_string: "x=1" }, tool_use_id: `u-${Math.random()}`, ...extra });

test("normalize: payloads de Claude, Codex e Grok (campos reais capturados)", () => {
  const claude = H.normalize({ hook_event_name: "UserPromptSubmit", session_id: "a", prompt: "oi", cwd: "/x" });
  assert.equal(claude.agent, "claude");
  const codex = H.normalize({ hook_event_name: "UserPromptSubmit", session_id: "a", turn_id: "t1", prompt: "oi", cwd: "/x", model: "m" });
  assert.equal(codex.agent, "codex");
  // Grok: camelCase + Claude-style, tool_input serializado como string
  const grok = H.normalize({ hookEventName: "post_tool_use", hook_event_name: "PostToolUse", sessionId: "g", session_id: "g", toolName: "run_terminal_command", tool_name: "run_terminal_command", tool_input: "{'command': 'echo probe'}", cwd: "/x" });
  assert.equal(grok.agent, "grok");
  assert.equal(grok.tool, "run_terminal_command");
  assert.equal(T.toolKind(grok.tool), "shell");
  const stop = H.normalize({ hook_event_name: "Stop", session_id: "a", stop_hook_active: true, last_assistant_message: "feito" });
  assert.equal(stop.stopHookActive, true);
  assert.equal(stop.lastMessage, "feito");
});

test("hook: loop guard injeta aviso consultivo (ACTIVE determinístico) e registra o guard", async () => {
  const s = setup({ mode: "shadow", loop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  let res = null;
  for (let i = 0; i < 3; i++) res = await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: { pattern: "abc" }, tool_use_id: `g${i}` }), s.config, async () => layer);
  assert.match(res.hookSpecificOutput.additionalContext, /Investigação idêntica repetida/);
  assert.equal(res.hookSpecificOutput.hookEventName, "PostToolUse");
  assert.equal(events(s.stateDir).filter((e) => e.event === "guard" && e.kind === "repeat_investigation" && e.action === "injected").length, 1);
});

test("hook: loop guard em SHADOW registra mas não injeta", async () => {
  const s = setup({ mode: "shadow", loop: "shadow" });
  const layer = new L.DecisionLayer(s.config, deps());
  let res = null;
  for (let i = 0; i < 3; i++) res = await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: { pattern: "abc" }, tool_use_id: `g${i}` }), s.config, async () => layer);
  assert.equal(res, null);
  assert.equal(events(s.stateDir).filter((e) => e.guard === "loop" && e.action === "shadow").length, 1);
});

test("hook: Stop sem evidência barra no máximo 2 vezes, respeita stop_hook_active e libera com evidência", async () => {
  const s = setup({ mode: "shadow", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps(() => "complete"));
  const get = async () => layer;
  await H.handleHook(claudeEdit("/tmp/x.py"), s.config, get);
  const stop = (extra = {}) => H.handleHook(base({ hook_event_name: "Stop", last_assistant_message: "pronto", ...extra }), s.config, get);
  const b1 = await stop({ last_assistant_message: "pronto 1" });
  assert.equal(b1.decision, "block");
  assert.match(b1.reason, /evidência/);
  const inCont = await stop({ stop_hook_active: true, last_assistant_message: "pronto 2" });
  assert.equal(inCont.decision, undefined, "nunca barra dentro de continuação de Stop");
  assert.match(inCont.systemMessage, /ENTREGA PENDENTE/, "mas registra e avisa que a entrega NÃO foi aceita");
  const b2 = await stop({ last_assistant_message: "pronto 3" });
  assert.equal(b2.decision, "block");
  const capped = await stop({ last_assistant_message: "pronto 4" });
  assert.equal(capped.decision, undefined, "teto de 2 continuações");
  assert.match(capped.systemMessage, /ENTREGA PENDENTE/);
  assert.ok(events(s.stateDir).some((e) => e.event === "delivery_pending"));
  assert.ok(events(s.stateDir).some((e) => e.guard === "stop" && e.action === "limit-reached"));
  // evidência sem hash de diff não é vinculável, mesmo se a saída diz PASS
  const s2 = setup({ mode: "shadow", stop: "active" });
  const l2 = new L.DecisionLayer(s2.config, deps(() => "complete"));
  await H.handleHook(claudeEdit("/tmp/y.py"), s2.config, async () => l2);
  await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "pytest backend" }, tool_use_id: "b1" }), s2.config, async () => l2);
  const unbound = await H.handleHook(base({ hook_event_name: "Stop", last_assistant_message: "ok" }), s2.config, async () => l2);
  assert.equal(unbound.decision, "block");
  assert.match(unbound.reason, /evidência/);
  assert.ok(events(s2.stateDir).some((e) => e.guard === "stop" && e.action === "block"));
});

test("hook: Stop em SHADOW nunca barra, só registra", async () => {
  const s = setup({ mode: "shadow", stop: "shadow" });
  const layer = new L.DecisionLayer(s.config, deps());
  await H.handleHook(claudeEdit("/tmp/x.py"), s.config, async () => layer);
  const r = await H.handleHook(base({ hook_event_name: "Stop", last_assistant_message: "feito" }), s.config, async () => layer);
  assert.equal(r?.decision, undefined, "SHADOW nunca barra");
  assert.ok(events(s.stateDir).some((e) => e.guard === "stop" && e.action === "shadow"));
  assert.ok(events(s.stateDir).some((e) => e.event === "delivery_pending"), "mas não aceita: fica pendente");
});

test("hook: triagem de diff encaminha alteração de risco (ACTIVE, avaliado); em SHADOW não injeta", async () => {
  const file = "/repo/backend/core/domains/identity/permissions.py";
  const act = setup({ mode: "active" });
  const r = await H.handleHook(claudeEdit(file), act.config, async () => new L.DecisionLayer(act.config, deps(() => "routine")));
  assert.match(r.hookSpecificOutput.additionalContext, /diff_triage=security_sensitive/);
  assert.match(r.hookSpecificOutput.additionalContext, /revisão independente/);
  const sh = setup({ mode: "shadow" });
  assert.equal(await H.handleHook(claudeEdit(file), sh.config, async () => new L.DecisionLayer(sh.config, deps(() => "routine"))), null);
  assert.ok(events(sh.stateDir).some((e) => e.point === "diff_triage" && e.event === "decision"));
});

test("hook: evento duplicado (Grok lendo .claude e ~/.grok) é processado uma vez", async () => {
  const s = setup({ mode: "shadow", loop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const ev = base({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: { pattern: "z" }, tool_use_id: "same-id" });
  await H.handleHook(ev, s.config, async () => layer);
  await H.handleHook(ev, s.config, async () => layer);
  assert.equal(T.loadState(s.stateDir, "s1").toolCalls, 1);
});

test("hook: linhagem de skill (selecionada → carregada) e execução marcada como indisponível", async () => {
  const s = setup({ mode: "shadow" });
  const layer = new L.DecisionLayer(s.config, deps());
  layer.sessionId = "s1";
  layer.emit({ event: "decision", point: "skill_selection", answer: { skill: "tdd", source: "jev" }, confidence: 0.9, status: "ok", mode: "shadow", decisionId: "d1" });
  await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "Skill", tool_input: { skill: "tdd" }, tool_use_id: "k1" }), s.config, async () => layer);
  const rep = L.buildReport(events(s.stateDir));
  assert.equal(rep.skillLineage.selected, 1);
  assert.equal(rep.skillLineage.selectedAndLoaded, 1);
  assert.match(rep.skillLineage.executed.outras, /indisponível/);
  // leitura direta do SKILL.md (Codex/Grok) também conta como carregamento
  await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "read_file", tool_input: { path: "/home/u/.agents/skills/tdd/SKILL.md" }, tool_use_id: "k2" }), s.config, async () => layer);
  assert.equal(events(s.stateDir).filter((e) => e.event === "skill_loaded").length, 2);
});

test("hook: kill switch silencia tudo, inclusive guardas determinísticas", async () => {
  const s = setup({ mode: "shadow", loop: "active" });
  process.env.JEV_DECISIONS_KILL = "1";
  try {
    const layer = new L.DecisionLayer(s.config, deps());
    let res = null;
    for (let i = 0; i < 4; i++) res = await H.handleHook(base({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: { pattern: "k" }, tool_use_id: `kk${i}` }), s.config, async () => layer);
    assert.equal(res, null);
    assert.equal(existsSync(join(s.stateDir, "tasks")), false);
  } finally {
    delete process.env.JEV_DECISIONS_KILL;
  }
});

// ---- Escalonamento da prevenção de loops (PreToolUse) ----
const bash = (command) => ({ tool: "Bash", input: { command } });
const failRun = (s, cmd) => T.observe(s, { ...bash(cmd), failed: true });

test("loop: comando de teste que falha 2x sem edição entre as tentativas tem a 3ª negada", () => {
  const s = T.newState("l1");
  failRun(s, "pytest tests/test_a.py");
  assert.equal(T.preCheck(s, bash("pytest tests/test_a.py")), null, "1ª falha: ainda pode repetir");
  failRun(s, "pytest tests/test_a.py");
  const hit = T.preCheck(s, bash("pytest tests/test_a.py"));
  assert.equal(hit.kind, "idle_failure");
  assert.match(hit.deny, /diagnosing-bugs/);
});

test("loop: edição entre as falhas reinicia a contagem (correção legítima não é bloqueada)", () => {
  const s = T.newState("l2");
  failRun(s, "pytest tests/test_a.py");
  T.observe(s, { tool: "Edit", input: { file_path: "/r/a.py", new_string: "x" } });
  failRun(s, "pytest tests/test_a.py");
  T.observe(s, { tool: "Edit", input: { file_path: "/r/a.py", new_string: "y" } });
  failRun(s, "pytest tests/test_a.py");
  assert.equal(T.preCheck(s, bash("pytest tests/test_a.py")), null);
});

test("loop: leitura idêntica no mesmo estado é negada na 5ª; após edição volta a valer", () => {
  const s = T.newState("l3");
  const read = { tool: "Read", input: { file_path: "/r/a.py" } };
  for (let i = 0; i < 4; i++) T.observe(s, read);
  assert.equal(T.preCheck(s, read).kind, "repeat_investigation");
  T.observe(s, { tool: "Edit", input: { file_path: "/r/a.py", new_string: "x" } });
  assert.equal(T.preCheck(s, read), null, "o código mudou: reler é legítimo");
});

test("loop: pedido explícito do usuário suspende sinais e negações do turno", () => {
  assert.equal(T.wantsRepeat("rode o teste 4 vezes seguidas"), true);
  assert.equal(T.wantsRepeat("repita a leitura do arquivo"), true);
  assert.equal(T.wantsRepeat("investigue a causa do bug de login"), false);
  const s = T.newState("l4");
  s.allowRepeat = true;
  const read = { tool: "Read", input: { file_path: "/r/a.py" } };
  const sig = [];
  for (let i = 0; i < 8; i++) sig.push(...T.observe(s, read));
  assert.equal(sig.length, 0, "nenhum aviso de repetição");
  assert.equal(T.preCheck(s, read), null, "nenhuma negação");
});

test("loop: teto de negações por tarefa; depois o guard falha aberto", () => {
  const s = T.newState("l5");
  const read = { tool: "Read", input: { file_path: "/r/a.py" } };
  for (let i = 0; i < 6; i++) T.observe(s, read);
  s.denials = T.LIMITS.maxDenials;
  assert.equal(T.preCheck(s, read), null);
});

test("loop: hook PreToolUse nega em ACTIVE, só registra em SHADOW e nada em OFF", async () => {
  for (const [mode, expect] of [["active", "deny"], ["shadow", "shadow"], ["off", null]]) {
    const dir = mkdtempSync(join(tmpdir(), "jev-pre-"));
    const cfg = { version: 1, projectMatched: true, killSwitch: false, allowActive: true, stateDir: dir, dedupeTtlSeconds: 0, jevModel: "x", mandatoryContext: [], guards: { loop: mode, stop: "off" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off", timeoutMs: 1000, minConfidence: 0.8, maxInputChars: 1500 }])) };
    const s = { ...T.newState("hp"), repository: dir };
    for (let i = 0; i < 4; i++) T.observe(s, { tool: "Read", input: { file_path: "/r/a.py" } });
    T.saveState(dir, s);
    const layer = new L.DecisionLayer(cfg, null);
    const out = await H.handleHook({ hook_event_name: "PreToolUse", session_id: "hp", cwd: dir, tool_name: "Read", tool_input: { file_path: "/r/a.py" }, tool_use_id: "t1" }, cfg, async () => layer);
    if (expect === "deny") {
      assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
      assert.match(out.hookSpecificOutput.permissionDecisionReason, /negação 1\/3/);
    } else assert.equal(out, null);
    const ev = existsSync(join(dir, "events.jsonl")) ? readFileSync(join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
    const g = ev.find((e) => e.event === "guard" && e.kind === "repeat_investigation");
    assert.equal(g?.action, expect === null ? undefined : expect);
  }
});

test("hook: skill carregada via shell (Codex/Grok) e uso do CRG viram skill_loaded e crg_use; execução só após o carregamento", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jev-lin-"));
  const cfg = { version: 1, projectMatched: true, killSwitch: false, allowActive: false, stateDir: dir, dedupeTtlSeconds: 0, jevModel: "x", mandatoryContext: [], guards: { loop: "shadow", stop: "off" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off", timeoutMs: 1000, minConfidence: 0.8, maxInputChars: 1500 }])) };
  const layer = new L.DecisionLayer(cfg, null);
  const post = (tool, input, id) => H.handleHook({ hook_event_name: "PostToolUse", session_id: "lin", cwd: dir, tool_name: tool, tool_input: input, tool_response: "", tool_use_id: id, turn_id: "t" }, cfg, async () => layer);
  await post("exec_command", { cmd: "code-review-graph status" }, "a1"); // antes de carregar: não conta como execução
  await post("exec_command", { cmd: "cat /home/u/.agents/skills/graph-investigation/SKILL.md" }, "a2");
  await post("exec_command", { cmd: "crg-sync" }, "a3");
  await post("mcp__code-review-graph__list_graph_stats_tool", {}, "a4");
  await post("exec_command", { cmd: "rg -n crg-sync docs && cat notas-code-review-graph.md" }, "a5"); // só menciona: não é uso
  await post("code-review-graph__query_graph_tool", {}, "a6"); // formato de MCP do Grok
  await post("read_file", { target_file: "/home/u/.agents/skills/tdd/SKILL.md" }, "a7"); // Grok: campo target_file
  const ev = readFileSync(join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(ev.filter((e) => e.event === "skill_loaded" && e.skill === "graph-investigation").length, 1);
  assert.equal(ev.filter((e) => e.event === "skill_loaded" && e.skill === "tdd").length, 1, "Grok lê SKILL.md com target_file");
  assert.deepEqual(ev.filter((e) => e.event === "crg_use").map((e) => e.via), ["cli", "cli", "mcp", "mcp"]);
  const rep = L.buildReport(ev);
  assert.equal(rep.skillLineage.executed["graph-investigation"].loaded, 1);
  assert.equal(rep.skillLineage.executed["graph-investigation"].executedAfterLoad, 1);
});

// ---- Portão de skill (skill_selection ACTIVE) ----
function gateSetup(mode) {
  const dir = mkdtempSync(join(tmpdir(), "jev-gate-"));
  const points = Object.fromEntries(L.POINTS.map((p) => [p, { mode: p === "skill_selection" ? mode : "off", timeoutMs: 1000, minConfidence: 0.8, maxInputChars: 1500 }]));
  const cfg = { version: 1, projectMatched: true, killSwitch: false, allowActive: true, stateDir: dir, dedupeTtlSeconds: 0, jevModel: "x", mandatoryContext: [], guards: { loop: "off", stop: "off" }, points };
  const evals = { skill_selection: { questionVersion: L.QUESTION_VERSIONS.skill_selection, n: 12, accuracy: 1, coverage: 1, pass: true, at: new Date().toISOString(), catalog: L.catalogHash() } };
  writeFileSync(join(dir, "evaluations.json"), JSON.stringify(evals));
  const s = { ...T.newState("gate"), repository: dir }; s.pendingSkill = "graph-investigation"; T.saveState(dir, s);
  const layer = new L.DecisionLayer(cfg, null);
  const pre = (tool, input, id) => H.handleHook({ hook_event_name: "PreToolUse", session_id: "gate", cwd: dir, tool_name: tool, tool_input: input, tool_use_id: id }, cfg, async () => layer);
  const post = (tool, input, id) => H.handleHook({ hook_event_name: "PostToolUse", session_id: "gate", cwd: dir, tool_name: tool, tool_input: input, tool_response: "", tool_use_id: id }, cfg, async () => layer);
  return { dir, pre, post };
}

test("portão de skill: nega uma única vez a investigação antes de carregar a skill selecionada", async () => {
  const g = gateSetup("active");
  const first = await g.pre("Grep", { pattern: "x" }, "g1");
  assert.equal(first.hookSpecificOutput.permissionDecision, "deny");
  assert.match(first.hookSpecificOutput.permissionDecisionReason, /graph-investigation/);
  assert.equal(await g.pre("Grep", { pattern: "x" }, "g2"), null, "só atua uma vez");
});

test("portão de skill: carregar a skill (Skill tool ou SKILL.md) libera sem negar", async () => {
  const g = gateSetup("active");
  assert.equal(await g.pre("Skill", { skill: "graph-investigation" }, "g1"), null, "carregar a skill nunca é negado");
  await g.post("Skill", { skill: "graph-investigation" }, "g1");
  assert.equal(await g.pre("Grep", { pattern: "x" }, "g2"), null);
});

test("portão de skill: em SHADOW (ou sem gate) não nega nada", async () => {
  const g = gateSetup("shadow");
  assert.equal(await g.pre("Grep", { pattern: "x" }, "g1"), null);
});

// ---- Edição por shell não é "sem progresso" ----
test("shell que altera a árvore git (script Python) conta como edição e progresso", async () => {
  const { execFileSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "jev-tree-"));
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "a.txt"), "1\n"); git("add", "."); git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "i");
  const cfg = { version: 1, projectMatched: true, killSwitch: false, allowActive: false, stateDir: mkdtempSync(join(tmpdir(), "jev-treest-")), dedupeTtlSeconds: 0, jevModel: "x", mandatoryContext: [], guards: { loop: "shadow", stop: "off" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off", timeoutMs: 1000, minConfidence: 0.8, maxInputChars: 1500 }])) };
  const layer = new L.DecisionLayer(cfg, null);
  const sh = (cmd, id) => H.handleHook({ hook_event_name: "PostToolUse", session_id: "tr", cwd: dir, tool_name: "Bash", tool_input: { command: cmd }, tool_response: "", tool_use_id: id }, cfg, async () => layer);
  await sh("ls", "t1"); // baseline
  assert.equal(T.loadState(cfg.stateDir, "tr").editSeq, 0);
  await sh("python3 -c \"open('a.txt','a').write('2\\\\n')\"", "t2");
  writeFileSync(join(dir, "a.txt"), "1\n2\n"); // o efeito do script
  await sh("python3 edit.py", "t3");
  const st = T.loadState(cfg.stateDir, "tr");
  assert.equal(st.editSeq, 1, "mudança na árvore = 1 edição");
  await sh("ls", "t4");
  assert.equal(T.loadState(cfg.stateDir, "tr").editSeq, 1, "sem mudança: nada novo");
});

test("scope_guard: fora dos caminhos declarados nunca é in_scope, mesmo que o classificador diga (piso adjacent); out_of_scope é preservado", async () => {
  const C = await import("../jev/contracts.ts");
  const c = C.CONTRACTS.scope_guard;
  const input = { goal: "g", scope: ["backend/core/domains/athletes/"], file: "backend/core/tests/test_athletes.py" };
  assert.equal(C.applyFloor(c, input, "in_scope"), "adjacent");
  assert.equal(C.applyFloor(c, input, "adjacent"), "adjacent");
  assert.equal(C.applyFloor(c, input, "out_of_scope"), "out_of_scope", "o piso nunca esconde out_of_scope");
  assert.equal(C.applyFloor(c, { ...input, file: "backend/core/domains/athletes/api.py" }, "in_scope"), "in_scope");
  assert.equal(C.applyFloor(c, { ...input, scope: [] }, "in_scope"), "in_scope", "sem escopo declarado: nada a afirmar");
});

test("scope_guard: prefixo de nome não declara o teste do mesmo nome; diretório declarado cobre seus testes", async () => {
  const C = await import("../jev/contracts.ts");
  const c = C.CONTRACTS.scope_guard;
  const base = { goal: "g" };
  assert.equal(C.applyFloor(c, { ...base, scope: ["frontend/src/components/Button"], file: "frontend/src/components/Button.test.tsx" }, "in_scope"), "adjacent");
  assert.equal(c.short({ scope: ["frontend/src/components/Button"], file: "frontend/src/components/Button.tsx" })?.value, "in_scope");
  assert.equal(c.short({ scope: ["frontend/src/components/Button"], file: "frontend/src/components/Button.test.tsx" }), null);
  assert.equal(c.short({ scope: ["backend/athletes/"], file: "backend/athletes/tests/test_api.py" })?.value, "in_scope");
  assert.equal(c.short({ scope: ["frontend/src/components/Button.test"], file: "frontend/src/components/Button.test.tsx" })?.value, "in_scope");
});
