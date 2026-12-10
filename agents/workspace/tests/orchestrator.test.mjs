// Orquestrador LangGraph (jev-run): fluxo, limites, persistência, retomada e integração com o jev-decide real.
// Run: agents/workspace/tests/run-tests.sh   (adaptadores falsos; o teste de integração usa o jev-decide real com JEV desligado)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { main } = await import("../orchestrator/src/cli.ts");
const { mergePolicy } = await import("../orchestrator/src/policy.ts");
const L = await import("../jev/decision-layer.ts");
const D = await import("../jev/delivery.ts");
const R = await import("../jev/receipts.ts");

const verdict = (v, o = {}) => ({ verdict: v, exitCode: v === "accept" ? 0 : v === "incomplete" ? 1 : 2, reasons: o.reasons ?? [], advisories: [], diffClass: o.diffClass ?? "routine", review: o.review ?? { required: false, satisfied: true }, changes: { files: o.files ?? 1, added: 1, removed: 0, diffHash: "h", base: "HEAD" } });

// Adaptadores falsos com script de vereditos e contadores.
function fake({ verdicts = [verdict("accept")], executorCost = 0.1, matched = true, task = "implementation", skillRoute = {}, evidenceOk = true } = {}) {
  const calls = { register: 0, route: 0, execute: 0, verify: 0, deliver: 0, review: 0, prompts: [], selectedSkills: [] };
  let i = 0;
  return {
    calls,
    jev: {
      status: async () => ({ projectMatched: matched, requireCriteria: true }),
      register: async () => (calls.register++, { baseSha: "abc123" }),
      route: async () => (calls.route++, { ok: true, task, ...skillRoute }),
      evidence: async (_r, c) => {
        const ok = Array.isArray(evidenceOk) ? evidenceOk[Math.min(calls.verify, evidenceOk.length - 1)] : evidenceOk;
        calls.verify++;
        return { command: c, ok, exit: ok ? 0 : 1, summary: ok ? "ℹ pass 2" : "ℹ fail 1" };
      },
      deliver: async () => (calls.deliver++, verdicts[Math.min(i++, verdicts.length - 1)]),
      reviewCovers: async () => false,
    },
    executor: { run: async ({ prompt, run }) => (calls.execute++, calls.selectedSkills.push(run.selectedSkill), calls.prompts.push(prompt), { ok: true, costUsd: executorCost, turns: 4, subtype: "success", summary: "feito", timedOut: false, ms: 5 }) },
    reviewer: { review: async () => (calls.review++, { ok: true, receipt: "rcpt1", exit: 0, timedOut: false, head: "ok" }) },
  };
}
const stateDir = () => mkdtempSync(join(tmpdir(), "jev-orch-"));
const start = (sd, adapters, extra = []) => main(["start", "--repo", "/tmp/x", "--goal", "implementar a função de soma com testes", "--accept", "soma correta;testes passam", "--verify", "node --test t.js", ...extra], { stateDir: sd, adapters });
const lastJson = async (sd, f) => {
  const lines = [];
  const orig = console.log;
  console.log = (s) => lines.push(s);
  try {
    var code = await f();
  } finally {
    console.log = orig;
  }
  return { code, json: JSON.parse(lines.join("\n")) };
};

test("demanda aceita: register -> route -> execute -> verify -> judge -> finalize, status accepted, exit 0", async () => {
  const sd = stateDir(), a = fake();
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 0);
  assert.equal(json.status, "accepted");
  assert.deepEqual([a.calls.register, a.calls.route, a.calls.execute, a.calls.verify, a.calls.deliver], [1, 1, 1, 1, 1]);
  assert.deepEqual(json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "finalize"]);
  assert.match(a.calls.prompts[0], /Critérios de aceite[\s\S]*1\. soma correta[\s\S]*2\. testes passam/);
  assert.doesNotMatch(a.calls.prompts[0], /RECUSADA/);
});

test("entrega incompleta volta ao executor com os motivos do gate e é reavaliada", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["critério 2 sem cobertura"] }), verdict("accept")] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 0);
  assert.equal(json.status, "accepted");
  assert.equal(a.calls.execute, 2);
  assert.equal(a.calls.deliver, 2);
  assert.match(a.calls.prompts[1], /RECUSADA pelo gate/);
  assert.match(a.calls.prompts[1], /critério 2 sem cobertura/);
  assert.equal(json.execRuns, 2);
});

test("resultado válido de teste com asserções falhas retorna ao executor, sem repetir o comando", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["evidência obrigatória ausente"] }), verdict("accept")], evidenceOk: [false, true] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 0);
  assert.equal(json.status, "accepted");
  assert.equal(a.calls.execute, 2, "resultado de teste negativo corrige a implementação");
  assert.equal(a.calls.verify, 2, "o teste roda novamente só após a correção");
  assert.equal(a.calls.deliver, 2, "o julgamento volta a executar após a evidência válida");
  assert.deepEqual(json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "execute", "verify", "judge", "finalize"]);
});

test("registro de evidência ausente retorna só à validação e preserva execução", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["evidência obrigatória ausente"] }), verdict("accept")] });
  a.jev.evidence = async (_r, c) => {
    const attempt = a.calls.verify++;
    return attempt === 0
      ? { command: c, ok: false, exit: null, summary: "registro de evidência ausente; comando não executado" }
      : { command: c, ok: true, exit: 0, summary: "1 pass" };
  };
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 0);
  assert.equal(json.status, "accepted");
  assert.equal(a.calls.execute, 1);
  assert.equal(a.calls.verify, 2);
  assert.equal(a.calls.deliver, 2);
  assert.deepEqual(json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "revalidate", "verify", "judge", "finalize"]);
});

test("falha ambiental da verificação não repete o comando nem a implementação", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["evidência ausente"] })], evidenceOk: false });
  a.jev.evidence = async (_r, c) => { a.calls.verify++; return { command: c, ok: false, exit: 127, summary: "node: command not found" }; };
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 1);
  assert.equal(json.status, "pending");
  assert.equal(a.calls.execute, 1);
  assert.equal(a.calls.verify, 1, "falha ambiental não repete um comando potencialmente parcial");
  assert.equal(json.history.some((h) => h.step === "revalidate"), false);
});

test("recusa textual do JEV para comando de evidência não reinicia execução nem repete comando", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["jev-decide evidence: comando não reconhecido como verificação"] })] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 1);
  assert.equal(json.status, "pending");
  assert.equal(a.calls.execute, 1);
  assert.equal(a.calls.verify, 1);
  assert.equal(a.calls.deliver, 1);
  assert.equal(json.history.some((h) => h.step === "revalidate"), false);
});

test("alteração crítica vai ao revisor, volta ao gate e só então é aceita", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("review_required", { diffClass: "security_sensitive", reasons: ["exige revisão"] }), verdict("accept", { diffClass: "security_sensitive", review: { required: true, satisfied: true, by: "codex", receipt: "rcpt1" } })] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 0);
  assert.equal(json.status, "accepted");
  assert.equal(a.calls.review, 1);
  assert.equal(a.calls.execute, 1, "revisão não reexecuta o executor");
  assert.deepEqual(json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "review", "judge", "finalize"]);
});

test("tentativas esgotadas terminam PENDENTES, nunca aceitas (executor limitado pela política)", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["sempre incompleta"] })] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 1);
  assert.equal(json.status, "pending");
  assert.equal(json.stopReason, "tentativas do executor esgotadas");
  assert.equal(a.calls.execute, 3, "maxExecutorRuns padrão = 3");
  assert.notEqual(json.verdict.verdict, "accept");
});

test("revisão sem recibo válido: no máximo maxReviewRuns, depois PENDENTE", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("review_required", { reasons: ["sem recibo"] })] });
  const { code, json } = await lastJson(sd, () => start(sd, a));
  assert.equal(code, 1);
  assert.equal(json.status, "pending");
  assert.equal(a.calls.review, 2, "maxReviewRuns padrão = 2");
  assert.equal(json.stopReason, "revisão independente sem recibo válido");
});

test("orçamento acumulado esgotado interrompe as correções e termina pendente", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete")], executorCost: 0.6 });
  const pf = join(sd, "p.json");
  writeFileSync(pf, JSON.stringify({ totalBudgetUsd: 1.0 }));
  const { json } = await lastJson(sd, () => start(sd, a, ["--policy", pf]));
  assert.equal(json.status, "pending");
  assert.equal(a.calls.execute, 2, "0,6 + 0,6 >= 1,0: não faz a 3ª tentativa");
  assert.equal(json.stopReason, "orçamento esgotado");
  assert.ok(json.costUsd >= 1.0);
});

test("custo indisponível fica desconhecido e interrompe retries automáticos", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete")], executorCost: null });
  const { json } = await lastJson(sd, () => start(sd, a));
  assert.equal(json.status, "pending");
  assert.equal(a.calls.execute, 1);
  assert.match(json.stopReason, /custo do executor indisponível/);
  const events = readFileSync(join(sd, "orchestrator/events.jsonl"), "utf8");
  assert.match(events, /"costKnown":false/);
});

test("sem nenhuma alteração numa demanda de código NÃO é aceite nem encerramento: volta ao executor e, esgotado, fica pendente; pesquisa pura é closed", async () => {
  let sd = stateDir();
  const a = fake({ verdicts: [verdict("accept", { files: 0 })] });
  let r = await lastJson(sd, () => start(sd, a));
  assert.equal(r.json.status, "pending");
  assert.equal(r.code, 1);
  assert.equal(a.calls.execute, 3, "o executor é chamado de novo enquanto restar tentativa");
  assert.match(a.calls.prompts[1], /nenhuma alteração foi produzida/);
  sd = stateDir();
  const b = fake({ task: "research" });
  r = await lastJson(sd, () => start(sd, b));
  assert.equal(r.json.status, "closed");
  assert.equal(r.code, 3);
  assert.equal(b.calls.execute, 0, "pesquisa não aciona o executor");
});

test("repositório não habilitado ou sem critérios: abortada antes de executar qualquer coisa", async () => {
  let sd = stateDir();
  let a = fake({ matched: false });
  let r = await lastJson(sd, () => start(sd, a));
  assert.equal(r.json.status, "aborted");
  assert.match(r.json.stopReason, /não habilitado/);
  assert.equal(a.calls.execute + a.calls.register, 0);
  sd = stateDir();
  a = fake();
  r = await lastJson(sd, () => main(["start", "--repo", "/tmp/x", "--goal", "implementar algo sem critérios", "--verify", "node --test t.js"], { stateDir: sd, adapters: a }));
  assert.equal(r.json.status, "aborted");
  assert.match(r.json.stopReason, /critérios/);
  assert.equal(a.calls.execute, 0);
});

test("interrupção e retomada (mesmo processo): nós já concluídos não são repetidos", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["r"] }), verdict("accept")] });
  const first = await lastJson(sd, () => start(sd, a, ["--run-id", "r1", "--interrupt-after", "execute"]));
  assert.equal(first.code, 10);
  assert.equal(first.json.status, "interrupted");
  assert.deepEqual(first.json.next, ["verify"]);
  assert.equal(a.calls.execute, 1);
  assert.equal(a.calls.verify, 0);
  const second = await lastJson(sd, () => main(["resume", "r1"], { stateDir: sd, adapters: a }));
  assert.equal(second.json.status, "accepted");
  assert.equal(a.calls.register, 1, "register não repete");
  assert.equal(a.calls.route, 1);
  assert.equal(a.calls.execute, 2, "1ª execução + 1 correção; a 1ª não foi refeita na retomada");
});

test("queda real (SIGKILL no meio do nó) e retomada em OUTRO processo a partir do checkpoint SQLite", () => {
  const sd = stateDir();
  const counters = join(sd, "counters.txt");
  writeFileSync(counters, "");
  const helper = join(here, "orchestrator-fake-run.mjs");
  const run = (env, ...a) => spawnSync("node", ["--no-warnings", helper, sd, counters, "ok", ...a], { encoding: "utf8", env: { ...process.env, ...env } });
  const crashed = run({ JEV_RUN_CRASH_AT: "verify" }, "start", "--repo", "/tmp/x", "--run-id", "k1", "--goal", "implementar a função de soma com testes", "--accept", "soma correta", "--verify", "node --test t.js");
  assert.equal(crashed.signal, "SIGKILL", "o processo foi morto ao entrar em verify");
  const count = (k) => readFileSync(counters, "utf8").split("\n").filter((x) => x === k).length;
  assert.deepEqual([count("register"), count("route"), count("execute"), count("verify")], [1, 1, 1, 0]);
  const st = run({}, "status", "k1");
  assert.equal(st.status, 10, "após a queda o status é interrupted (retomável), não running");
  assert.equal(JSON.parse(st.stdout).status, "interrupted");
  const resumed = run({}, "resume", "k1");
  assert.equal(resumed.status, 0, resumed.stderr);
  assert.equal(JSON.parse(resumed.stdout).status, "accepted");
  assert.deepEqual([count("register"), count("route"), count("execute"), count("verify"), count("deliver")], [1, 1, 1, 1, 1], "nada concluído foi repetido");
  const events = readFileSync(join(sd, "orchestrator", "events.jsonl"), "utf8");
  assert.equal(events.split("\n").filter((l) => l.includes('"op":"executor.run"')).length, 1);
});

test("abort: encerra sem aceitar e avalia para registrar pendência", async () => {
  const sd = stateDir(), a = fake({ verdicts: [verdict("incomplete", { reasons: ["pendente"] })] });
  await lastJson(sd, () => start(sd, a, ["--run-id", "ab", "--interrupt-after", "execute"]));
  const r = await lastJson(sd, () => main(["abort", "ab"], { stateDir: sd, adapters: a }));
  assert.equal(r.json.status, "aborted");
  assert.equal(r.code, 2);
  assert.equal(a.calls.verify, 0, "abortada não roda mais nada além da avaliação final");
  assert.equal(a.calls.deliver, 1);
});

test("política: valores explícitos e validados; chave desconhecida ou fora de faixa é erro", () => {
  const p = mergePolicy({});
  assert.deepEqual([p.maxExecutorRuns, p.maxReviewRuns, p.executor.timeoutSec, p.totalBudgetUsd, p.wallClockSec], [3, 2, 600, 2, 2400]);
  assert.throws(() => mergePolicy({ maxExecutorRuns: 99 }), /fora de/);
  assert.throws(() => mergePolicy({ nada: 1 }), /desconhecida/);
  assert.throws(() => mergePolicy({ executor: { maxTurnsByAttempt: [] } }), /lista de inteiros/);
  assert.equal(mergePolicy({ executor: { maxTurnsByAttempt: [1, 25] } }).executor.maxTurnsByAttempt[1], 25);
});

test("integração: jev-decide REAL (task/evidence/deliver/pending/receipts) com executor e revisor simulados", async () => {
  const repo = mkdtempSync(join(tmpdir(), "jev-orch-repo-"));
  const sh = (...a) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8" });
  sh("init", "-q", "-b", "main"); sh("config", "user.email", "t@e.c"); sh("config", "user.name", "t");
  mkdirSync(join(repo, "app"), { recursive: true });
  writeFileSync(join(repo, "app/permissions.js"), "exports.can = () => false;\n");
  sh("add", "-A"); sh("commit", "-qm", "base");
  const sd = stateDir();
  const cfgPath = join(sd, "c.json");
  writeFileSync(cfgPath, JSON.stringify({ version: 1, allowActive: false, stateDir: sd, guards: { loop: "off", stop: "active" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])), profiles: { standard: { requireCriteria: true } }, projects: { [repo]: { profile: "standard" } } }));
  process.env.JEV_DECISIONS_CONFIG = cfgPath;
  const { realAdapters } = await import("../orchestrator/src/adapters.ts");
  const real = realAdapters({ reviewer: "codex" });
  let execs = 0, reviews = 0;
  const adapters = {
    ...real,
    jev: { ...real.jev, route: async () => ({ ok: true, task: "implementation" }) },
    executor: { run: async () => { execs++; writeFileSync(join(repo, "app/permissions.js"), "exports.can = (r) => ['admin','owner'].includes(r);\n"); writeFileSync(join(repo, "app/permissions.test.js"), "const t=require('node:test');const a=require('node:assert');const {can}=require('./permissions.js');t('admin',()=>a.ok(can('admin')));t('guest',()=>a.ok(!can('guest')));\n"); return { ok: true, costUsd: 0.05, turns: 3, subtype: "success", summary: "ok", timedOut: false, ms: 1 }; } },
    reviewer: { review: async () => { reviews++; const c = D.collectChanges(repo); const rd = mkdtempSync(join(tmpdir(), "jev-run-")); writeFileSync(join(rd, "result.md"), "Sem achados bloqueantes na revisão do diff (simulado).\nREVIEW_RESULT: PASS"); writeFileSync(join(rd, "command.txt"), "codex exec -s read-only\n"); const r = R.issueReceipt(sd, { agent: "codex", repo: D.gitTop(repo), base: c.base, scope: "uncommitted", diffHash: c.diffHash, rc: 0, runDir: rd }); return { ok: r.ok, receipt: r.ok ? r.receipt.id : null, exit: 0, timedOut: false, head: "" }; } },
  };
  const r = await lastJson(sd, () => main(["start", "--repo", repo, "--goal", "restringir a permissão a admin e owner", "--accept", "admin e owner podem;visitante não pode", "--scope", "app/", "--verify", "node --test app/permissions.test.js"], { stateDir: sd, adapters }));
  assert.equal(r.json.status, "accepted", JSON.stringify(r.json.history));
  assert.equal(execs, 1);
  assert.equal(reviews, 1, "permissions.js é crítico: exige revisão");
  assert.deepEqual(r.json.history.map((h) => h.step), ["register", "route", "execute", "verify", "judge", "review", "judge", "finalize"]);
  assert.match(r.json.history[4].detail, /review_required/);
  assert.equal(r.json.verdict.review.by, "codex");
  const pend = JSON.parse(execFileSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), "pending", "--repo", repo], { encoding: "utf8", env: process.env }));
  assert.equal(pend.pending.length, 0, "aceite não deixa pendência");
  delete process.env.JEV_DECISIONS_CONFIG;
});


test("LangGraph persists an applied skill and passes it to the executor; shadow does not change native context", async () => {
  for (const applied of [true,false]) {
    const sd=stateDir(),a=fake({skillRoute:{skill:'tdd',skillApplied:applied,skillDecisionId:'decision-fixture'}});
    const result=await lastJson(sd,()=>start(sd,a,['--run-id',`skills-${applied}`,'--interrupt-after','route']));
    assert.equal(result.json.status,'interrupted');
    assert.equal(result.json.selectedSkill,applied?'tdd':undefined);
    const resumed=await lastJson(sd,()=>main(['resume',`skills-${applied}`],{stateDir:sd,adapters:a}));
    assert.equal(resumed.json.status,'accepted');
    assert.equal(a.calls.route,1);
    assert.deepEqual(a.calls.selectedSkills,[applied?'tdd':undefined]);
  }
});

test("run não herda identidade operacional e só propaga vínculo explicitamente", async () => {
  const identityKeys = ["JEV_TASK_ID", "PI_WORKSPACE_TASK_ID", "CODEX_THREAD_ID", "CLAUDE_SESSION_ID"];
  const previous = Object.fromEntries(identityKeys.map((key) => [key, process.env[key]]));
  for (const key of identityKeys) process.env[key] = `foreign-${key}`;
  try {
    const { run } = await import("../orchestrator/src/adapters.ts");
    const read = ["-e", `process.stdout.write(JSON.stringify(${JSON.stringify(identityKeys)}.map(k => process.env[k] ?? null)))`];
    const inherited = await run(process.execPath, read, { timeoutMs: 5000 });
    assert.deepEqual(JSON.parse(inherited.stdout), identityKeys.map(() => null));
    const explicit = await run(process.execPath, read, { timeoutMs: 5000, env: { JEV_TASK_ID: "task-owned" } });
    assert.deepEqual(JSON.parse(explicit.stdout), ["task-owned", null, null, null]);
  } finally {
    for (const key of identityKeys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("executor Pi headless lê eventos JSON, usage e usa configuração nativa sem persistir sessão", async () => {
  const bin = mkdtempSync(join(tmpdir(), "fake-pi-"));
  const pi = join(bin, "pi");
  const bwrap = join(bin, "bwrap");
  const sourceAgent = join(bin, "source-agent");
  mkdirSync(join(sourceAgent, "npm", "node_modules", "pi-9router-ext"), { recursive: true });
  writeFileSync(join(sourceAgent, "npm", "node_modules", "pi-9router-ext", "package.json"), JSON.stringify({ name: "pi-9router-ext" }));
  writeFileSync(join(sourceAgent, "9router-config.json"), JSON.stringify({ baseUrl: "http://localhost:20128", apiKey: "fixture-secret" }));
  writeFileSync(join(bin, "package.json"), JSON.stringify({ name: "@earendil-works/pi-coding-agent" }));
  const argsCapture = join(bin, "args.txt");
  writeFileSync(pi, "#!/bin/sh\nexit 99\n");
  writeFileSync(bwrap, `#!/usr/bin/env node\nconst fs=require('node:fs');const args=process.argv.slice(2);const fd=Number(args[args.indexOf('--file')+1]);const config=JSON.parse(fs.readFileSync(fd,'utf8'));fs.writeFileSync('${argsCapture}',JSON.stringify({args,configKeys:Object.keys(config).sort(),envClean:process.env.OPENAI_API_KEY===undefined}));console.log(JSON.stringify({type:'turn_end'}));console.log(JSON.stringify({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'feito'}],stopReason:'stop',usage:{input:12,output:3,cacheRead:2,cacheWrite:0,totalTokens:15,cost:{total:0.001}}}}));console.log(JSON.stringify({type:'agent_settled',aborted:false}));\n`);
  chmodSync(pi, 0o755);
  chmodSync(bwrap, 0o755);
  const oldPath = process.env.PATH;
  const oldCapture = process.env.PI_ARGS_CAPTURE;
  const oldBwrap = process.env.JEV_RUN_BWRAP_BIN;
  const oldAgentDir = process.env.JEV_RUN_PI_AGENT_DIR;
  const oldApiKey = process.env.OPENAI_API_KEY;
  process.env.PATH = `${bin}:${oldPath ?? ""}`;
  process.env.PI_ARGS_CAPTURE = argsCapture;
  process.env.JEV_RUN_BWRAP_BIN = bwrap;
  process.env.JEV_RUN_PI_AGENT_DIR = sourceAgent;
  process.env.OPENAI_API_KEY = "fixture-secret";
  try {
    const { realAdapters } = await import("../orchestrator/src/adapters.ts");
    const a = realAdapters({ reviewer: "codex" });
    const result = await a.executor.run({ run: { runId: "r", sessionId: "orch-r", repo: bin, goal: "test executor", accept: [], scope: [], verify: [] }, prompt: "teste", attempt: 0, policy: mergePolicy({}) });
    assert.equal(result.ok, true);
    assert.equal(result.turns, 1);
    assert.equal(result.costUsd, 0.001);
    assert.deepEqual(result.tokenUsage, { input: 12, output: 3, cacheRead: 2, cacheWrite: 0, totalTokens: 15, cost: 0.001 });
    assert.equal(result.summary, "feito");
    const captured = JSON.parse(readFileSync(argsCapture, "utf8"));
    const args = captured.args.join("\n");
    assert.match(args, /--tools\nread,write,edit,grep,find,ls/);
    assert.match(args, /--no-mcp/);
    assert.match(args, /orchestrator-guard\.ts/);
    assert.match(args, /--unshare-pid/);
    assert.match(args, /--tmpfs\n\/home/);
    assert.match(args, /--remount-ro\n\/home/);
    assert.match(args, /--bind\n\/dev\/shm\/jev-pi-agent-[^\n]*\n[^\n]*\.pi\/agent/);
    assert.match(args, /--perms\n0400\n--file/);
    assert.match(args, /--bind\n.*fake-pi-.*\n.*fake-pi-/s);
    assert.equal(captured.envClean, true);
    assert.deepEqual(captured.configKeys, ["apiKey", "baseUrl", "enableReasoning"]);
    assert.doesNotMatch(args, /bash/);
  } finally {
    process.env.PATH = oldPath;
    if (oldCapture === undefined) delete process.env.PI_ARGS_CAPTURE;
    else process.env.PI_ARGS_CAPTURE = oldCapture;
    if (oldBwrap === undefined) delete process.env.JEV_RUN_BWRAP_BIN;
    else process.env.JEV_RUN_BWRAP_BIN = oldBwrap;
    if (oldAgentDir === undefined) delete process.env.JEV_RUN_PI_AGENT_DIR;
    else process.env.JEV_RUN_PI_AGENT_DIR = oldAgentDir;
    if (oldApiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldApiKey;
  }
});

test("guarda do executor limita caminhos e resolve symlinks antes de autorizar", async () => {
  const { symlinkSync } = await import("node:fs");
  const { default: guard } = await import("../pi/extensions/orchestrator-guard.ts");
  const repo = mkdtempSync(join(tmpdir(), "pi-guard-repo-"));
  const outside = mkdtempSync(join(tmpdir(), "pi-guard-outside-"));
  symlinkSync(outside, join(repo, "escape"));
  const handlers = new Map();
  const oldCwd = process.cwd();
  const oldOrchestrated = process.env.JEV_ORCHESTRATED;
  process.chdir(repo);
  try {
    delete process.env.JEV_ORCHESTRATED;
    const interactiveHandlers = new Map();
    guard({ on: (name, handler) => interactiveHandlers.set(name, handler) });
    assert.equal(interactiveHandlers.size, 0, "a extensão não restringe sessões interativas normais");
    process.env.JEV_ORCHESTRATED = "1";
    guard({ on: (name, handler) => handlers.set(name, handler) });
    const handler = handlers.get("tool_call");
    assert.equal(await handler({ toolName: "write", input: { path: "src/new.ts" } }, {}), undefined);
    assert.equal((await handler({ toolName: "read", input: { path: "escape/secret" } }, {})).block, true);
    assert.equal((await handler({ toolName: "bash", input: { command: "id" } }, {})).block, true);
    assert.equal((await handler({ toolName: "custom_network", input: {} }, {})).block, true);
  } finally {
    if (oldOrchestrated === undefined) delete process.env.JEV_ORCHESTRATED;
    else process.env.JEV_ORCHESTRATED = oldOrchestrated;
    process.chdir(oldCwd);
  }
});

test("bubblewrap deixa somente o checkout gravável e oculta arquivos irmãos", { skip: process.platform !== "linux" || spawnSync("bwrap", ["--version"]).status !== 0 }, async () => {
  const { closeSync, openSync, unlinkSync } = await import("node:fs");
  const base = mkdtempSync(join(tmpdir(), "pi-bwrap-fixture-"));
  const repo = join(base, "repo");
  const sibling = join(base, "sibling");
  const privateAgent = join(base, "agent");
  mkdirSync(repo); mkdirSync(sibling); mkdirSync(privateAgent);
  const configPath = join(base, "config.json");
  writeFileSync(configPath, JSON.stringify({ baseUrl: "fixture", apiKey: "secret-fixture" }));
  const configFd = openSync(configPath, "r");
  unlinkSync(configPath);
  try {
  const cmd = ["--die-with-parent", "--new-session", "--unshare-pid", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp", "--tmpfs", "/home", "--dir", base, "--dir", repo, "--dir", "/home/test", "--dir", "/home/test/.pi", "--dir", "/home/test/.pi/agent", "--remount-ro", "/tmp", "--remount-ro", "/home", "--bind", privateAgent, "/home/test/.pi/agent", "--bind", repo, repo, "--perms", "0400", "--file", "3", "/home/test/.pi/agent/9router-config.json", "--chdir", repo, "--", "/bin/sh", "-c", `touch '${join(repo, "inside")}' /home/test/.pi/agent/trust.json.lock && test -s /home/test/.pi/agent/9router-config.json && test ! -w /home/test/.pi/agent/9router-config.json && test -e /home/test/.pi/agent/trust.json.lock && test ! -e '${join(sibling, "canary")}' && test ! -w /tmp && test ! -w /home && test ! -w /etc/passwd`];
    const result = spawnSync("bwrap", cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe", configFd] });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(repo, "inside"), "utf8"), "");
  } finally { closeSync(configFd); }
});
