// Prevenção de loops, gate de conclusão e adaptador de hooks do JEV determinístico.
// Run: node --test agents/workspace/tests/contracts-guards.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const L = await import("./jev-kit.mjs");
// O gate de Stop só atua onde há política de entrega: estes testes simulam um projeto governado em /tmp.
const governedDir = mkdtempSync(join(tmpdir(), "jev-ct-projects-"));
writeFileSync(join(governedDir, "projects.json"), JSON.stringify({ projects: { fixtures: { paths: ["/tmp"] } } }));
process.env.JEV_PROJECTS_FILE = join(governedDir, "projects.json");
const T = await import("../jev/taskstate.ts");
const H = await import("../jev/hook.ts");

function setup({ stop = "active", loop = "active" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jev-ct-"));
  const stateDir = join(dir, "state");
  mkdirSync(stateDir, { recursive: true });
  const cfgPath = join(dir, "c.json");
  writeFileSync(cfgPath, JSON.stringify({ killSwitch: false, stateDir, guards: { loop, stop } }));
  return { dir, stateDir, config: L.loadConfig(cfgPath) };
}
const deps = () => ({});
const events = (d) => L.readEvents(d);

test("JEV rejects unclassified node test commands but recognizes the Node test runner", () => {
  assert.equal(T.isEvidenceCommand("node test.mjs"), false);
  assert.equal(T.isEvidenceCommand("node --test test.mjs"), true);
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

test("hook: evento duplicado (Grok lendo .claude e ~/.grok) é processado uma vez", async () => {
  const s = setup({ mode: "shadow", loop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const ev = base({ hook_event_name: "PostToolUse", tool_name: "Grep", tool_input: { pattern: "z" }, tool_use_id: "same-id" });
  await H.handleHook(ev, s.config, async () => layer);
  await H.handleHook(ev, s.config, async () => layer);
  assert.equal(T.loadState(s.stateDir, "s1").toolCalls, 1);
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

test("loop A: lint com a mesma causa falhando apesar de edições é negado na 4ª tentativa; causa nova ou sucesso reinicia", () => {
  const edit = (s, n) => T.observe(s, { tool: "Edit", input: { file_path: "src/a.ts", old_string: `x${n}`, new_string: `y${n}` } });
  const lint = (s, out) => T.observe(s, { ...bash("npm run lint"), failed: true, response: out });
  const s = T.newState("lA");
  for (let i = 1; i <= 3; i++) {
    assert.equal(T.preCheck(s, bash("npm run lint")), null, `tentativa ${i} permitida`);
    lint(s, `src/a.ts:${10 + i}:${i} error  'foo' is defined but never used  no-unused-vars\n✖ 1 problem (${i} error)`);
    edit(s, i);
  }
  const hit = T.preCheck(s, bash("npm run lint"));
  assert.equal(hit.kind, "identical_failure");
  assert.match(hit.deny, /mesma causa/);
  // causa diferente: nova hipótese, volta a ser permitido
  lint(s, "src/b.ts:3:1 error  Unexpected any  no-explicit-any");
  assert.equal(T.preCheck(s, bash("npm run lint")), null);
  // sucesso reinicia
  T.observe(s, { ...bash("npm run lint"), failed: false, response: "ok" });
  assert.equal(s.failFp["" + Object.keys(s.failFp)[0]], undefined);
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
