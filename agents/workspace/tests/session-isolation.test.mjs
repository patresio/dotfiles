import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { loadState, newState, saveState, currentSession, setCurrentSession } from "../jev/taskstate.ts";
import { clearPending, recordPending, listPending } from "../jev/delivery.ts";
import { handleHook } from "../jev/hook.ts";
import { loadConfig } from "../jev/decision-layer.ts";

const cli = fileURLToPath(new URL("../jev/jev-decide.ts", import.meta.url));

test("aceite não limpa pendência de outra sessão que observou o mesmo diff", () => {
  const { state, a } = fixture();
  for (const id of ["workspace", "infra"]) recordPending(state, { sessionId: id, repo: a, verdict: "incomplete", reasons: ["sem evidência"], at: "t", diffHash: "shared", goal: id, via: "test" });
  clearPending(state, a, "workspace", "shared");
  assert.deepEqual(listPending(state, a).map((p) => p.sessionId), ["infra"]);
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "ws002-sessions-"));
  const a = join(dir, "a"), b = join(dir, "b"), state = join(dir, "state"), config = join(dir, "config.json");
  execFileSync("git", ["init", "-q", "-b", "main", a]);
  execFileSync("git", ["-C", a, "-c", "core.hooksPath=/dev/null", "-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-qm", "init", "--allow-empty"]);
  execFileSync("git", ["-C", a, "worktree", "add", "-q", "-b", "other", b]);
  writeFileSync(config, JSON.stringify({ version: 1, stateDir: state, points: {}, guards: { loop: "off", stop: "off" } }));
  const env = { ...process.env, CODEX_THREAD_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_TASK_ID: "", JEV_DECISIONS_CONFIG: config };
  const run = (repo, ...args) => spawnSync("node", [cli, ...args], { cwd: repo, env, encoding: "utf8" });
  return { dir, a, b, state, env, run, config };
}

test("hook e CLI correlacionam a demanda manual explícita sem trocar identidade do Pi", async () => {
  const f = fixture(); const previous = process.env.JEV_TASK_ID; const sync = process.env.JEV_CRG_SYNC;
  process.env.JEV_CRG_SYNC = "0";
  process.env.JEV_TASK_ID = "manual";
  try {
    const config = loadConfig(f.config, f.a);
    await handleHook({ hook_event_name: "SessionStart", session_id: "native", agent: "claude", cwd: f.a }, config, async () => { throw new Error("sem inferência"); });
    assert.equal(currentSession(f.state, f.a), "manual");
    await handleHook({ hook_event_name: "SessionStart", session_id: "pi-own", runtime: "pi", cwd: f.b }, config, async () => { throw new Error("sem inferência"); });
    assert.equal(currentSession(f.state, f.b), "pi-own");
  } finally {
    if (previous === undefined) delete process.env.JEV_TASK_ID; else process.env.JEV_TASK_ID = previous;
    if (sync === undefined) delete process.env.JEV_CRG_SYNC; else process.env.JEV_CRG_SYNC = sync;
  }
});

test("identificadores antes sanitizados ou truncados não colidem", () => {
  const { state, a } = fixture();
  const ids = ["a/b", "a_b", "x".repeat(90) + "A", "x".repeat(90) + "B"];
  ids.forEach((id) => saveState(state, { ...newState(id), repository: a, goal: id }));
  ids.forEach((id) => assert.equal(loadState(state, id, a).goal, id));
});

test("mesmo ID e HEAD em duas worktrees têm tarefas e evidências independentes", () => {
  const { state, a, b } = fixture();
  const first = loadState(state, "same", a); first.goal = "projeto A";
  first.evidence.push({ at: "t", command: "node --test", ok: true, seq: 0 });
  saveState(state, first);
  assert.equal(loadState(state, "same", b).goal, "");
  assert.equal(loadState(state, "same", b).evidence.length, 0);
  const second = loadState(state, "same", b); second.goal = "projeto B"; saveState(state, second);
  assert.equal(loadState(state, "same", a).goal, "projeto A");
  assert.equal(loadState(state, "same", b).goal, "projeto B");
  assert.equal(loadState(state, "same").goal, "", "inspeção sem worktree não escolhe entre dois donos");
});

test("estado legado sem worktree não concede evidência a uma tarefa nova", () => {
  const { state, a } = fixture();
  const legacy = newState("legacy"); legacy.goal = "antiga";
  legacy.evidence.push({ at: "t", command: "node --test", ok: true, seq: 0 });
  saveState(state, legacy);
  assert.equal(loadState(state, "legacy", a).evidence.length, 0);
  assert.equal(loadState(state, "legacy").goal, "antiga");
});

test("sessões concorrentes tornam o fallback ambíguo; identidade explícita continua funcionando", () => {
  const f = fixture();
  setCurrentSession(f.state, f.a, "one", "codex");
  assert.equal(currentSession(f.state, f.a), "one");
  setCurrentSession(f.state, f.a, "two", "claude");
  assert.equal(currentSession(f.state, f.a), null);
  assert.notEqual(f.run(f.a, "task", "--goal", "ambígua").status, 0);
  assert.notEqual(f.run(f.a, "deliver").status, 0);
  assert.equal(f.run(f.a, "task", "--session", "one", "--goal", "explícita", "--accept", "aceite").status, 0);
  const native = spawnSync("node", [cli, "task", "--goal", "nativa", "--accept", "aceite"], { cwd: f.a, env: { ...f.env, CODEX_THREAD_ID: "native" }, encoding: "utf8" });
  assert.equal(native.status, 0, native.stderr);
  assert.equal(JSON.parse(native.stdout).sessionId, "native");
});

test("task --new não reaproveita objetivo nem evidência da sessão anterior", () => {
  const f = fixture();
  assert.equal(f.run(f.a, "task", "--session", "one", "--goal", "primeira").status, 0);
  assert.notEqual(f.run(f.a, "task", "--session", "one", "--goal", "substituição").status, 0);
  const next = f.run(f.a, "task", "--new", "--goal", "segunda", "--accept", "aceite");
  assert.equal(next.status, 0, next.stderr);
  const id = JSON.parse(next.stdout).sessionId;
  assert.notEqual(id, "one");
  assert.equal(loadState(f.state, "one", f.a).goal, "primeira");
  assert.equal(loadState(f.state, id, f.a).evidence.length, 0);
});

test("mudança de critério invalida evidência sem apagá-la", () => {
  const f = fixture();
  assert.equal(f.run(f.a, "task", "--session", "criteria", "--goal", "g", "--accept", "inicial").status, 0);
  const st = loadState(f.state, "criteria", f.a);
  st.evidence.push({ at: "t", command: "node --test", ok: true, seq: st.editSeq });
  st.evidenceSeq = st.editSeq;
  saveState(f.state, st);
  assert.equal(f.run(f.a, "task", "--session", "criteria", "--accept", "revisado").status, 0);
  const changed = loadState(f.state, "criteria", f.a);
  assert.ok(changed.editSeq > changed.evidenceSeq);
  assert.equal(changed.evidence.length, 1);
});

test("processos CLI concorrentes com o mesmo ID não trocam evidência entre worktrees", async () => {
  const f = fixture();
  for (const [repo, goal] of [[f.a, "A"], [f.b, "B"]]) {
    assert.equal(f.run(repo, "task", "--session", "parallel", "--goal", goal, "--accept", "teste passa").status, 0);
    writeFileSync(join(repo, "ok.test.mjs"), "import {test} from 'node:test';test('ok',()=>{});\n");
  }
  await Promise.all([f.a, f.b].map((repo) => new Promise((resolve, reject) => {
    const p = spawn("node", [cli, "evidence", "--session", "parallel", "--cmd", "node --test ok.test.mjs"], { cwd: repo, env: f.env });
    let err = ""; p.stderr.on("data", (s) => err += s); p.stdout.resume();
    p.on("error", reject); p.on("close", (code) => code === 0 ? resolve() : reject(new Error(err)));
  })));
  assert.equal(loadState(f.state, "parallel", f.a).goal, "A");
  assert.equal(loadState(f.state, "parallel", f.b).goal, "B");
  assert.equal(loadState(f.state, "parallel", f.a).evidence.length, 1);
  assert.equal(loadState(f.state, "parallel", f.b).evidence.length, 1);
});
