// Regressão do plano de controle: deadlock de publicação, evidência genérica provando fato remoto, falha global, comando
// composto, recuperação por critério e livelock de continuação. Repositórios Git e remoto bare sintéticos; nenhum estado real.
// Run: node --test agents/workspace/tests/control-plane.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const L = await import("../jev/decision-layer.ts");
const D = await import("../jev/delivery.ts");
const T = await import("../jev/taskstate.ts");
const O = await import("../jev/obligations.ts");
const C = await import("../pi/extensions/continuity.ts");
process.env.JEV_CRG_SYNC = "0";
// A identidade de demanda do ambiente (quando o teste roda via jev-decide evidence) não pode vazar para o hook sob teste.
for (const k of ["JEV_TASK_ID", "PI_WORKSPACE_TASK_ID", "CODEX_THREAD_ID", "CLAUDE_SESSION_ID"]) delete process.env[k];

const sh = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" });
const put = (dir, f, c) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); };
function repo(files = { "docs/a.md": "a\n" }) {
  const dir = mkdtempSync(join(tmpdir(), "cp-repo-"));
  sh(dir, "init", "-q", "-b", "develop");
  sh(dir, "config", "user.email", "t@example.com"); sh(dir, "config", "user.name", "t");
  for (const [f, c] of Object.entries(files)) put(dir, f, c);
  sh(dir, "add", "-A"); sh(dir, "commit", "-qm", "base");
  return dir;
}
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "cp-state-"));
  const stateDir = join(dir, "state"); mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, "evaluations.json"), JSON.stringify(Object.fromEntries(L.POINTS.map((p) => [p, { questionVersion: L.QUESTION_VERSIONS[p], n: 10, accuracy: 1, coverage: 1, pass: true, at: "t" }]))));
  const cfgPath = join(dir, "c.json");
  writeFileSync(cfgPath, JSON.stringify({ version: 1, killSwitch: false, allowActive: true, stateDir, dedupeTtlSeconds: 0, jevModel: "jev-1.14.0", mandatoryContext: [], guards: { loop: "active", stop: "active" },
    points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "active", timeoutMs: 400, minConfidence: 0.6, maxInputChars: 6000 }])) }));
  return { stateDir, config: L.loadConfig(cfgPath) };
}
const ans = (label) => ({ stopReason: "stop", model: "jev-1.14.0", answers: { q: { choice: label, confidence: 0.99, probabilities: { [label]: 0.99 } } } });
/** Julgador otimista: responde "complete" para tudo. Prova que o julgador nunca decide fato remoto. */
const optimist = (seen = []) => ({ async classifyDirect(qs, state) { seen.push(state); return ans("complete"); }, async classifyRoute() { return null; } });
const GREEN = "node --test tests -> ok (3 pass)";
const input = (over = {}) => ({ goal: "g", scope: [], evidence: [GREEN], staleEvidence: false, latestFailed: false, demandId: "demand-A", remoteFacts: [], ...over });
const run = (s, r, i, phase, deps = optimist(), base) => {
  const layer = new L.DecisionLayer(s.config, deps);
  const changes = D.collectChanges(r, { base });
  return D.evaluateDelivery(layer, { ...i, evidenceDiffHash: changes.diffHash }, changes, { stateDir: s.stateDir, root: D.gitTop(r), phase });
};
const byId = (res, text) => res.criterionDiagnostics.find((d) => d.criterion.includes(text));

// Critérios do incidente (AC-INT-06/07/08 + um local + um semântico).
const ACCEPT = ["Reconciliação coerente das três vias documentada", "Commits e push para origin", "Pull Request merge into official develop", "Nova baseline oficial confirmada", "Contratos da Wave 1 preparados sem implementação"];

/** Candidato commitado numa branch de trabalho + remoto bare sintético. */
function candidate() {
  const r = repo({ "docs/a.md": "a\n", "docs/contracts/TC-901-wave1-a.md": "contract a\n" });
  const base = sh(r, "rev-parse", "HEAD").trim();
  sh(r, "checkout", "-q", "-b", "docs/work");
  put(r, "docs/recon.md", "reconciliação\n");
  sh(r, "add", "-A"); sh(r, "commit", "-qm", "work");
  const bare = mkdtempSync(join(tmpdir(), "cp-origin-")); sh(bare, "init", "-q", "--bare", "-b", "develop");
  sh(r, "remote", "add", "origin", bare);
  sh(r, "push", "-q", "origin", "develop:develop");
  return { r, base, bare };
}

test("T05/T06/T07: autorização de publicação é acíclica e a entrega final continua exigindo os fatos pós-publicação", async () => {
  const s = setup(); const { r, base } = candidate();
  const pub = await run(s, r, input({ acceptance: ACCEPT }), "publish", optimist(), base);
  assert.equal(pub.verdict, "accept", "push autorizável sem exigir merge nem baseline");
  assert.equal(pub.phase, "publish");
  assert.equal(pub.deliveryAccepted, false, "autorização de publicação não é aceite da entrega");
  assert.equal(pub.deferred.length, 3, "push, merge e baseline adiados, não descartados");
  assert.equal(byId(pub, "Contratos").result, "MET");
  const fin = await run(s, r, input({ acceptance: ACCEPT }), "final", optimist(), base);
  assert.equal(fin.verdict, "incomplete");
  assert.equal(fin.deliveryAccepted, false);
  for (const t of ["push", "Pull Request", "baseline"]) assert.equal(byId(fin, t).result, "UNVERIFIED", t);
});

test("T08/T09/T10: evidência genérica verde e um julgador otimista nunca provam push, merge ou baseline", async () => {
  const s = setup(); const { r, base } = candidate(); const seen = [];
  const fin = await run(s, r, input({ acceptance: ACCEPT }), "final", optimist(seen), base);
  for (const t of ["push", "Pull Request", "baseline"]) {
    const d = byId(fin, t);
    assert.equal(d.result, "UNVERIFIED", t);
    assert.equal(d.judge.status, "deterministic", "o julgador semântico não é consultado para fato Git");
  }
  assert.ok(!seen.some((st) => /push|Pull Request|baseline/.test(st.criterion)), "nenhum critério de estado Git foi enviado ao julgador");
  assert.equal(byId(fin, "Commits").obligations.find((o) => o.predicate === "commit").met, true, "o commit local é verificável sem remoto");
});

function fakeGh(state, headSha, mergeSha) {
  return (cmd, args, cwd) => {
    if (cmd === "gh") return { status: 0, stderr: "", stdout: JSON.stringify({ state, baseRefName: "develop", headRefOid: headSha, mergeCommit: mergeSha ? { oid: mergeSha } : null, url: "https://example.test/pr/7" }) };
    return O.defaultRunner(cmd, args, cwd);
  };
}

test("T32: reprodução do incidente — fatos tipados em ordem fecham a entrega final; fora de ordem ou para outro candidato, não", async () => {
  const s = setup(); const { r, base, bare } = candidate();
  const head = sh(r, "rev-parse", "HEAD").trim();
  // merge antes do push: recusado
  assert.equal(O.verifyMerge(fakeGh("MERGED", head, head), r, "demand-A", { pr: 7, target: "develop", pushed: [] }).ok, false);
  // push do candidato
  sh(r, "push", "-q", "origin", "docs/work");
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" });
  assert.equal(push.ok, true);
  // push de branch inexistente / divergente é recusado
  assert.equal(O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "nao-existe" }).ok, false);
  // PR aberto (não MERGED) é recusado; merge de outro commit também
  assert.equal(O.verifyMerge(fakeGh("OPEN", head), r, "demand-A", { pr: 7, target: "develop", pushed: [push.fact] }).ok, false);
  assert.equal(O.verifyMerge(fakeGh("MERGED", "0".repeat(40), "1".repeat(40)), r, "demand-A", { pr: 7, target: "develop", pushed: [push.fact] }).ok, false);
  // integra de verdade no remoto (merge fast-forward em develop) e verifica
  const work = mkdtempSync(join(tmpdir(), "cp-int-")); sh(work, "clone", "-q", bare, ".");
  sh(work, "config", "user.email", "t@example.com"); sh(work, "config", "user.name", "t");
  sh(work, "fetch", "-q", "origin", "docs/work"); sh(work, "merge", "-q", "--no-ff", "-m", "merge", "FETCH_HEAD"); sh(work, "push", "-q", "origin", "develop");
  const mergeSha = sh(work, "rev-parse", "HEAD").trim();
  const merge = O.verifyMerge(fakeGh("MERGED", head, mergeSha), r, "demand-A", { pr: 7, target: "develop", pushed: [push.fact] });
  assert.equal(merge.ok, true);
  assert.equal(O.verifyBaseline(O.defaultRunner, r, "demand-A", { target: "develop", merged: [] }).ok, false, "baseline exige fato de merge");
  const baseline = O.verifyBaseline(O.defaultRunner, r, "demand-A", { target: "develop", merged: [merge.fact] });
  assert.equal(baseline.ok, true);
  const facts = [push.fact, merge.fact, baseline.fact].map((f) => O.signFact(s.stateDir, f));
  const fin = await run(s, r, input({ acceptance: ACCEPT, remoteFacts: facts }), "final", optimist(), base);
  assert.equal(fin.verdict, "accept"); assert.equal(fin.deliveryAccepted, true);
  // T11: fatos de OUTRA demanda não valem
  const other = await run(s, r, input({ acceptance: ACCEPT, remoteFacts: facts, demandId: "demand-B" }), "final", optimist(), base);
  assert.equal(other.deliveryAccepted, false);
  assert.equal(byId(other, "push").result, "UNVERIFIED");
});

test("T12/T13: candidato alterado depois do push invalida o fato de push", async () => {
  const s = setup(); const { r, base } = candidate();
  sh(r, "push", "-q", "origin", "docs/work");
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" });
  const crit = ["Commits e push para origin"];
  assert.equal(byId(await run(s, r, input({ acceptance: crit, remoteFacts: [O.signFact(s.stateDir, push.fact)] }), "final", optimist(), base), "push").result, "MET");
  // fato sem assinatura (editado à mão no JSON) ou com conteúdo adulterado não conta
  assert.equal(byId(await run(s, r, input({ acceptance: crit, remoteFacts: [push.fact] }), "final", optimist(), base), "push").result, "UNVERIFIED", "sem assinatura");
  assert.equal(byId(await run(s, r, input({ acceptance: crit, remoteFacts: [{ ...O.signFact(s.stateDir, push.fact), candidate: "f".repeat(40) }] }), "final", optimist(), base), "push").result, "UNVERIFIED", "adulterado");
  put(r, "docs/late.md", "x\n"); sh(r, "add", "-A"); sh(r, "commit", "-qm", "late");
  assert.equal(byId(await run(s, r, input({ acceptance: crit, remoteFacts: [O.signFact(s.stateDir, push.fact)] }), "final", optimist(), base), "push").result, "UNVERIFIED");
});

test("T14/T15: falha vinculada a um critério bloqueia só esse critério; falha geral mais recente bloqueia tudo; rerun da mesma identidade supera", async () => {
  const s = setup(); const { r, base } = candidate();
  const st = T.newState("demand-A");
  T.observe(st, { tool: "Bash", input: { command: "node --test tests/a.test.mjs" }, failed: false, criteria: [1] });
  T.observe(st, { tool: "Bash", input: { command: "node --test tests/b.test.mjs" }, failed: true, criteria: [2] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [2]);
  assert.equal(T.completionInput(st).latestFailed, false, "falha vinculada não contamina os demais critérios");
  const i = { ...D.deliveryInput(st), acceptance: ["critério um local", "critério dois local"], evidence: [GREEN], staleEvidence: false, demandId: "demand-A" };
  const res = await run(s, r, i, "final", optimist(), base);
  assert.equal(byId(res, "um").result, "MET");
  assert.equal(byId(res, "dois").result, "UNVERIFIED", "a falha relevante continua bloqueando");
  assert.ok(res.reasons.some((x) => /critério\(s\) 2/.test(x)));
  T.observe(st, { tool: "Bash", input: { command: "node --test tests/b.test.mjs" }, failed: false, criteria: [2] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [], "mesma verificação passando supera a falha; o histórico permanece");
  assert.equal(st.evidence.filter((e) => !e.ok).length, 1);
  T.observe(st, { tool: "Bash", input: { command: "node --test tests/c.test.mjs" }, failed: true });
  assert.equal(T.completionInput(st).latestFailed, true, "falha sem vínculo mantém a regra legada");
});

test("T16: comando composto — sucesso do shell não vira evidência; falha continua registrada", () => {
  for (const c of ["pytest -q; echo done", "pytest -q || true", "pytest -q | tail -3", "pytest -q && echo ok", "pytest -q & wait", "(pytest -q)", "echo $(pytest -q)", "pytest -q\nls", "pytest `echo x`"]) assert.equal(T.isSimpleCommand(c), false, c);
  for (const c of ["pytest -q", "cd app && pytest -q tests", "node --test 'a;b.test.mjs'", "pytest -q 2>&1", 'npm test -- --grep "a|b"']) assert.equal(T.isSimpleCommand(c), true, c);
  const st = T.newState("d");
  T.observe(st, { tool: "Bash", input: { command: "pytest -q tests/a; pytest -q tests/b || true" }, failed: false });
  assert.equal(st.evidence.length, 0); assert.equal(st.unattributed, 1);
  assert.equal(T.completionInput(st).latestFailed, false);
  T.observe(st, { tool: "Bash", input: { command: "pytest -q tests/a; pytest -q tests/b" }, failed: true });
  assert.equal(st.evidence.length, 1); assert.equal(st.evidence[0].ok, false); assert.equal(st.evidence[0].compound, true);
});

test("T04: recuperação por critério inclui artefatos nomeados fora do diff e todos os contratos relevantes", async () => {
  const contracts = Object.fromEntries(["a", "b", "c", "d"].map((x) => [`docs/contracts/TC-90${x}-wave1-${x}.md`, `contrato ${x}\n`]));
  const noise = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`docs/historical/TC-3${i}-old.md`, "histórico\n"]));
  const r = repo({ ...contracts, ...noise });
  for (let i = 0; i < 12; i++) put(r, `docs/historical/TC-3${i}-old.md`, "histórico\nmudou\n");
  put(r, "docs/recon.md", "x\n");
  const changes = D.collectChanges(r);
  const named = D.retrieveCriterionEvidence(D.gitTop(r), changes, "Contratos TC-90a-wave1-a.md e TC-90b preparados");
  assert.ok(named.files.some((f) => f.file.endsWith("TC-90a-wave1-a.md")) && named.files.some((f) => f.file.endsWith("TC-90b-wave1-b.md")), "artefato nomeado e não alterado é apresentado");
  assert.ok(named.files.findIndex((f) => /TC-90/.test(f.file)) < named.files.findIndex((f) => /historical/.test(f.file)) || !named.files.some((f) => /historical/.test(f.file)), "referenciado antes do histórico");
  // quatro contratos alterados cabem na primeira página (limite era 3)
  for (const x of ["a", "b", "c", "d"]) put(r, `docs/contracts/TC-90${x}-wave1-${x}.md`, `contrato ${x}\nprontidão wave1\n`);
  const page = D.retrieveCriterionEvidence(D.gitTop(r), D.collectChanges(r), "contracts wave1 prontidão");
  assert.equal(page.files.filter((f) => /wave1/.test(f.file)).length, 4);
});

test("T17/T18: fatos determinísticos são estáveis e o fingerprint dos insumos semânticos é reproduzível", async () => {
  const s = setup(); const { r, base } = candidate();
  const i = input({ acceptance: ["Reconciliação coerente documentada", "Commits e push para origin"] });
  const a = await run(s, r, i, "final", optimist(), base), b = await run(s, r, i, "final", optimist(), base);
  assert.equal(byId(a, "push").result, byId(b, "push").result);
  assert.equal(byId(a, "Reconciliação").fingerprint, byId(b, "Reconciliação").fingerprint);
  put(r, "docs/recon.md", "mudou\n");
  const c = await run(s, r, i, "final", optimist(), base);
  assert.notEqual(byId(c, "Reconciliação").fingerprint, byId(a, "Reconciliação").fingerprint, "insumo diferente invalida o fingerprint");
  // incerteza semântica não vira MET sem o piso determinístico
  const pessimist = { async classifyDirect() { return ans("unverified"); }, async classifyRoute() { return null; } };
  assert.notEqual(byId(await run(s, r, i, "final", pessimist, base), "Reconciliação").result, "MET");
});

test("T01/T02/T03: a próxima ação nunca vem de arquivo irmão nem de contrato histórico", () => {
  const dir = mkdtempSync(join(tmpdir(), "cp-next-"));
  for (const f of ["TC-300-old.md", "TC-313-security.md", "PLAN-439.md"]) put(dir, `docs/${f}`, "histórico\n");
  const next = C.deriveNextAction(["Reconciliação documentada"], dir, 0, -1, 0, "docs/TC-300-old.md", ["docs/TC-300-old.md"]);
  assert.doesNotMatch(next, /TC-313|PLAN-439|read /);
  assert.match(next, /validation|jev-decide/);
});

test("T19/T20/T21/T22/T23: bloqueio lógico idêntico estaciona, leitura não é progresso e mudança material acorda", () => {
  const state = { diffHash: "d1", editSeq: 3, evidenceSeq: 3, evidenceCount: 1 };
  const reason = (n) => `Conclusão barrada (${n}/2): critério de aceite sem verificação suficiente: c3-4e10516e em 2026-12-10T15:30:20.239Z (receipt cfc4f559d32b)`;
  let cp; const key = (r, st = state) => C.blockerFingerprint(st, r);
  const f1 = key(reason(1)), f2 = key(reason(2));
  assert.equal(f1.key, f2.key, "contadores, horários e hashes de recibo não tornam o bloqueio novo");
  let t = C.trackBlocker(undefined, f1.key); assert.equal(t.park, false); cp = { blockerKey: f1.key, blockerRepeats: t.repeats };
  t = C.trackBlocker(cp, f2.key); assert.equal(t.park, false); cp = { blockerKey: f2.key, blockerRepeats: t.repeats };
  t = C.trackBlocker(cp, key(reason(3)).key); assert.equal(t.park, true, "terceira ocorrência idêntica estaciona");
  // nova evidência / novo candidato / fato remoto mudam a chave
  assert.notEqual(key(reason(1), { ...state, evidenceCount: 2 }).key, f1.key);
  assert.notEqual(key(reason(1), { ...state, diffHash: "d2" }).key, f1.key);
  assert.notEqual(key(reason(1), { ...state, remoteFactIds: ["x"] }).key, f1.key);
  assert.equal(C.trackBlocker({ blockerKey: f1.key, blockerRepeats: 2 }, key(reason(1), { ...state, evidenceCount: 2 }).key).park, false, "mudança material reinicia a contagem");
  // acorda só quando o estado material muda (T23)
  const parked = { executionState: "BLOCKED", stopReason: "LOGICAL_BLOCKER", blockerStateKey: f1.stateKey };
  assert.equal(C.shouldWake(parked, f1.stateKey), false);
  assert.equal(C.shouldWake(parked, key(reason(1), { ...state, evidenceCount: 2 }).stateKey), true);
  assert.equal(C.shouldWake({ ...parked, stopReason: "USER_STOPPED" }, "outro"), false, "parada do usuário não acorda sozinha");
  // uma notificação acionável com a condição de retomada (T22)
  const text = C.describeStop("LOGICAL_BLOCKER", { autoContinueCount: 3, noProgressCount: 0, stalledLimit: 0, compactionsWithoutProgress: 0, compactionLimit: 0, startedAt: 1, now: 2, budgetMs: 0, unblockCondition: "registrar evidência nova" });
  assert.match(text, /LOGICAL_BLOCKER/); assert.match(text, /registrar evidência nova/);
});

test("T24/T25: o checkpoint persiste e restaura demanda, fingerprint e contagem de repetição (compactação não zera)", () => {
  const dir = mkdtempSync(join(tmpdir(), "cp-ck-"));
  const wt = mkdtempSync(join(tmpdir(), "cp-wt-"));
  const cp = { version: 1, taskId: "t1", repository: wt, worktree: wt, branch: "b", headBase: "h", goal: "g", acceptance: ["a"], executionState: "BLOCKED", progress: { editSeq: 1, evidenceSeq: 1, evidenceCount: 1 }, lastCompactionProgress: { editSeq: 1, evidenceSeq: 1, evidenceCount: 1 },
    relevantFiles: [], readFiles: [], lastAction: "x", nextAction: "y", blockers: [], evidence: [], restrictions: [], previousSessionId: "p", startedAt: Date.now(), autoContinueCount: 4, noProgressCount: 0, compactionsWithoutProgress: 0, lastProgressKey: "k", stoppedByUser: false,
    stopReason: "LOGICAL_BLOCKER", blockerKey: "bk", blockerStateKey: "sk", blockerRepeats: 3, unblockCondition: "resolver" };
  C.writeCheckpoint(dir, cp);
  const back = C.readCheckpoint(dir, "t1", wt);
  assert.equal(back.blockerRepeats, 3); assert.equal(back.blockerKey, "bk"); assert.equal(back.unblockCondition, "resolver"); assert.equal(back.stopReason, "LOGICAL_BLOCKER");
});

test("T26/T27: demandas simultâneas são isoladas por identidade e estados antigos continuam legíveis", () => {
  const dir = mkdtempSync(join(tmpdir(), "cp-iso-")); const wt = repo();
  const a = T.loadState(dir, "demand-A", wt), b = T.loadState(dir, "demand-B", wt);
  a.remoteFacts = [{ id: "f1", kind: "push", demandId: "demand-A" }]; T.saveState(dir, a);
  assert.equal(T.loadState(dir, "demand-B", wt).remoteFacts, undefined);
  assert.equal(b.remoteFacts, undefined);
  // registro antigo, sem os campos novos
  const legacy = { ...T.newState("old"), goal: "g", acceptance: ["x"], evidence: [{ at: "t", command: "pytest", ok: true, seq: 0, diffHash: "h" }] };
  const di = D.deliveryInput(legacy);
  assert.equal(di.latestFailed, false); assert.deepEqual(di.failedCriteria, []); assert.deepEqual(di.remoteFacts, []);
});

test("T29/T30: autorização de publicação não conta como aceite da entrega para a continuidade", () => {
  const report = { verdict: "accept", exitCode: 0, phase: "publish", deliveryAccepted: false, changes: { diffHash: "h" } };
  const res = { content: [{ type: "text", text: JSON.stringify(report) }] };
  assert.equal(C.officialJevAcceptance("jev-decide deliver --phase publish", res, false, "t", "t", "h"), false);
  const fin = { ...report, phase: "final", deliveryAccepted: true };
  assert.equal(C.officialJevAcceptance("jev-decide deliver", { content: [{ type: "text", text: JSON.stringify(fin) }] }, false, "t", "t", "h"), true);
  // relatório anterior à fase (sem os campos) continua aceito dentro dos limites originais
  const legacy = { verdict: "accept", exitCode: 0, changes: { diffHash: "h" } };
  assert.equal(C.officialJevAcceptance("jev-decide deliver", { content: [{ type: "text", text: JSON.stringify(legacy) }] }, false, "t", "t", "h"), true);
});

test("T31: entrega final não passa com critério obrigatório sem fato; planNextActions só libera a fase seguinte quando a anterior fechou", async () => {
  const s = setup(); const { r, base } = candidate();
  const fin = await run(s, r, input({ acceptance: ACCEPT }), "final", optimist(), base);
  assert.equal(fin.deliveryAccepted, false);
  const next = fin.nextActions;
  assert.ok(next.every((a) => a.demandId === "demand-A" && a.criterion && a.expected));
  assert.equal(next.find((a) => a.action === "verify_remote_push").eligible, false, "push só é elegível depois da autorização de publicação");
  const pub = await run(s, r, input({ acceptance: ACCEPT }), "publish", optimist(), base);
  assert.equal(pub.nextActions.find((a) => a.action === "verify_remote_push").eligible, true);
  assert.equal(pub.nextActions.find((a) => a.action === "verify_remote_baseline").eligible, false);
});

test("T05/T29 pelo hook real: git push é autorizado com merge e baseline pendentes; sem critério local satisfeito continua negado; a pendência não é limpa", async () => {
  const H = await import("../jev/hook.ts");
  const T2 = await import("../jev/taskstate.ts");
  const r = repo({ "docs/a.md": "a\n" });
  const s = setup();
  const layer = new L.DecisionLayer(s.config, optimist());
  const get = async () => layer;
  const ev = (id, o) => ({ session_id: id, cwd: r, ...o });
  put(r, "docs/a.md", "b\n");
  for (const id of ["h1", "h2"]) {
    await H.handleHook(ev(id, { hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "docs/a.md"), new_string: "b" }, tool_use_id: `e-${id}` }), s.config, get);
    const st = T2.loadState(s.stateDir, id);
    st.goal = "integrar"; st.registeredAt = new Date().toISOString();
    st.acceptance = id === "h1" ? ["Documento atualizado", "Pull Request merge into official develop", "Nova baseline oficial confirmada"] : ["Documento atualizado", "Nova baseline oficial confirmada"];
    if (id === "h1") st.evidence.push({ at: "t", command: "node --test", ok: true, seq: st.editSeq, diffHash: D.collectChanges(r).diffHash });
    if (id === "h1") st.evidenceSeq = st.editSeq;
    T2.saveState(s.stateDir, st);
  }
  const push = (id) => H.handleHook(ev(id, { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git push -u origin feat/x" }, tool_use_id: `p-${id}` }), s.config, get);
  assert.equal(await push("h1"), null, "publicação autorizada: os critérios pós-publicação ficam adiados");
  assert.equal((await push("h2"))?.hookSpecificOutput?.permissionDecision, "deny", "sem evidência local o push continua barrado");
  // o Stop final continua exigindo os fatos: não aceita só porque a publicação foi autorizada
  const stop = await H.handleHook(ev("h1", { hook_event_name: "Stop", last_assistant_message: "ok", stop_hook_active: false }), s.config, get);
  assert.equal(stop?.decision, "block");
  assert.match(stop.reason, /critério de aceite sem verificação suficiente/);
});

test("revisão: publicação não adia a parte local do critério misto, e fato antigo não vale após novo commit (merge/baseline incluídos)", async () => {
  const s = setup(); const { r, base } = candidate();
  const crit = ["Commits e push para origin"];
  // sem evidência local: o critério misto não é adiado, é barrado
  const noEv = await run(s, r, input({ acceptance: crit, evidence: [] }), "publish", optimist(), base);
  assert.equal(byId(noEv, "push").result, "UNVERIFIED"); assert.equal(noEv.verdict, "incomplete");
  // cadeia completa assinada, depois novo commit: nada vale
  sh(r, "push", "-q", "origin", "docs/work");
  const head = sh(r, "rev-parse", "HEAD").trim();
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" }).fact;
  const merge = { ...push, kind: "merge", id: "m1", target: "develop", pr: 7, mergeSha: head };
  const baseline = { ...push, kind: "baseline", id: "b1", target: "develop" };
  const facts = [push, merge, baseline].map((f) => O.signFact(s.stateDir, f));
  const all = ["Commits e push para origin", "Pull Request merge into official develop", "Nova baseline oficial confirmada"];
  assert.equal((await run(s, r, input({ acceptance: all, remoteFacts: facts }), "final", optimist(), base)).deliveryAccepted, true);
  put(r, "docs/late.md", "x\n"); sh(r, "add", "-A"); sh(r, "commit", "-qm", "late");
  const after = await run(s, r, input({ acceptance: all, remoteFacts: facts }), "final", optimist(), base);
  assert.equal(after.deliveryAccepted, false);
  for (const t of ["push", "Pull Request", "baseline"]) assert.equal(byId(after, t).result, "UNVERIFIED", t);
});

test("identidade remota: push no fork (origin) não prova integração; merge e baseline só valem no remoto oficial (upstream) com --repo explícito", async () => {
  const { r } = candidate();
  const official = mkdtempSync(join(tmpdir(), "cp-upstream-")); sh(official, "init", "-q", "--bare", "-b", "develop");
  sh(r, "remote", "add", "upstream", official); sh(r, "push", "-q", "upstream", "develop:develop");
  sh(r, "push", "-q", "origin", "docs/work");
  const head = sh(r, "rev-parse", "HEAD").trim();
  assert.equal(O.authoritativeRemote(O.defaultRunner, r), "upstream");
  assert.equal(O.repoSlug("git@github.com:Patrese-Tech/base11.git"), "Patrese-Tech/base11");
  assert.equal(O.repoSlug("https://github.com/patresio/base11"), "patresio/base11");
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" });
  assert.equal(push.ok, true);
  assert.match(push.fact.repoIdentity, /cp-origin-/, "o push é do fork de publicação");
  const calls = [];
  const gh = (cmd, args, cwd) => { if (cmd === "gh") { calls.push(args); return { status: 0, stderr: "", stdout: JSON.stringify({ state: "MERGED", baseRefName: "develop", headRefOid: head, mergeCommit: { oid: head }, url: "https://example.test/x" }) }; } return O.defaultRunner(cmd, args, cwd); };
  // merge/baseline contra o fork são recusados, mesmo que o PR conste como MERGED lá
  const viaFork = O.verifyMerge(gh, r, "demand-A", { pr: 7, target: "develop", remote: "origin", pushed: [push.fact] });
  assert.equal(viaFork.ok, false); assert.match(viaFork.reason, /não é o oficial/);
  assert.equal(O.verifyBaseline(O.defaultRunner, r, "demand-A", { target: "develop", remote: "origin", merged: [] }).ok, false);
  // padrão = oficial; o gh recebe --repo; o fato aponta para o remoto oficial, e a ligação com o push é o commit candidato
  const merge = O.verifyMerge(gh, r, "demand-A", { pr: 7, target: "develop", pushed: [push.fact] });
  assert.equal(merge.ok, true);
  assert.ok(calls[0].includes("--repo") && calls[0][calls[0].indexOf("--repo") + 1] === official);
  assert.match(merge.fact.repoIdentity, /cp-upstream-/);
  // o baseline do oficial só fecha quando o oficial de fato contém a entrega
  assert.equal(O.verifyBaseline(O.defaultRunner, r, "demand-A", { target: "develop", merged: [merge.fact] }).ok, false, "upstream/develop ainda não contém o candidato");
  sh(r, "push", "-q", "upstream", "docs/work:develop");
  assert.equal(O.verifyBaseline(O.defaultRunner, r, "demand-A", { target: "develop", merged: [merge.fact] }).ok, true);
});

test("merge em remoto GitHub exige URL do PR em github.com/<oficial>/pull/", () => {
  const { r } = candidate();
  sh(r, "remote", "add", "upstream", "git@github.com:Patrese-Tech/base11.git"); sh(r, "push", "-q", "origin", "docs/work");
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" }).fact;
  const gh = (url) => (cmd, args, cwd) => cmd === "gh" ? { status: 0, stderr: "", stdout: JSON.stringify({ state: "MERGED", baseRefName: "develop", headRefOid: push.candidate, mergeCommit: { oid: push.candidate }, ...(url ? { url } : {}) }) } : O.defaultRunner(cmd, args, cwd);
  for (const url of [undefined, "https://example.com/Patrese-Tech/base11/pull/7", "https://github.com/patresio/base11/pull/7"]) assert.equal(O.verifyMerge(gh(url), r, "demand-A", { pr: 7, target: "develop", pushed: [push] }).ok, false, String(url));
  assert.equal(O.verifyMerge(gh("https://github.com/Patrese-Tech/base11/pull/7"), r, "demand-A", { pr: 7, target: "develop", pushed: [push] }).ok, true);
});

test("o destino nomeado no critério restringe o fato: push só no remoto citado, merge/baseline só na branch citada", async () => {
  const s = setup(); const { r, base } = candidate(); sh(r, "push", "-q", "origin", "docs/work");
  const push = O.verifyPush(O.defaultRunner, r, "demand-A", { branch: "docs/work" }).fact;
  assert.equal(push.remote, "origin");
  const sign = (f) => O.signFact(s.stateDir, f);
  const merge = { ...push, kind: "merge", id: "m", target: "develop", pr: 7, mergeSha: push.candidate };
  const baseline = { ...push, kind: "baseline", id: "b", target: "develop" };
  const res = (acceptance, facts) => run(s, r, input({ acceptance, remoteFacts: facts.map(sign) }), "final", optimist(), base);
  assert.equal(byId(await res(["Commits e push para origin"], [push]), "push").result, "MET");
  assert.equal(byId(await res(["Commits e push para upstream"], [push]), "push").result, "UNVERIFIED", "push em origin não satisfaz upstream");
  assert.equal(byId(await res(["Pull Request merge into official develop"], [push, merge]), "Pull Request").result, "MET");
  assert.equal(byId(await res(["Pull Request merge into main"], [push, merge]), "Pull Request").result, "UNVERIFIED", "merge em develop não satisfaz main");
  assert.equal(byId(await res(["Nova baseline oficial confirmada em main"], [push, merge, baseline]), "baseline").result, "UNVERIFIED");
});

test("sem diff próprio, critério de estado Git pendente continua bloqueando a aceitação", async () => {
  const s = setup(); const r = repo({ "docs/a.md": "a\n" });
  const res = await run(s, r, input({ acceptance: ["Commits e push para origin"], evidence: [] }), "final", optimist());
  assert.equal(res.verdict, "incomplete"); assert.equal(res.deliveryAccepted, false);
  assert.match(res.reasons.join(";"), /sem verificação suficiente/);
});

test("sem diff próprio, a fase publish também não autoriza com critério de estado Git pendente", async () => {
  const s = setup(); const r = repo({ "docs/a.md": "a\n" });
  const res = await run(s, r, input({ acceptance: ["Commits e push para origin"] }), "publish", optimist());
  assert.equal(res.verdict, "incomplete");
});

test("a mesma verificação com outro runner supera a falha vinculada anterior; outro alvo não", () => {
  const same = ["python3 -m pytest -q scripts/t.py -k a", "uvx pytest -q scripts/t.py -k a", "uv run --with pytest pytest -q scripts/t.py -k a"];
  assert.notEqual(T.verificationId("uv run --quiet pytest -q t.py"), T.verificationId("pytest -q t.py"), "opção desconhecida: identidade distinta (conservador)");
  assert.notEqual(T.verificationId("env MODE=prod pytest -q t.py"), T.verificationId("env MODE=test pytest -q t.py"), "ambiente diferente é outra verificação");
  assert.notEqual(T.verificationId("cd a && pytest -q t.py"), T.verificationId("cd b && pytest -q t.py"), "diretório diferente é outra verificação");
  assert.equal(new Set(same.map(T.verificationId)).size, 1);
  assert.notEqual(T.verificationId("pytest -q scripts/t.py -k a"), T.verificationId("pytest -q scripts/t.py -k b"));
  const st = T.newState("d");
  T.observe(st, { tool: "Bash", input: { command: "python3 -m pytest -q scripts/t.py -k a" }, failed: true, criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [3]);
  T.observe(st, { tool: "Bash", input: { command: "pytest -q scripts/t.py -k b" }, failed: false, criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [3], "outro alvo não esconde a falha");
  T.observe(st, { tool: "Bash", input: { command: "uvx pytest -q scripts/t.py -k a" }, failed: false, criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, []);
});

test("falha gravada com identidade antiga continua superável pela mesma verificação (identidade recalculada do comando)", () => {
  const st = T.newState("d");
  st.evidence.push({ at: "t", command: "python3 -m pytest -q t.py -k a", ok: false, seq: 0, verification: "hash-antigo-qualquer", criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [3]);
  T.observe(st, { tool: "Bash", input: { command: "uvx pytest -q t.py -k a" }, failed: false, criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, []);
});

test("comando longo (truncado no registro) não é recalculado: dois comandos de mesmo prefixo não se superam", () => {
  const st = T.newState("d"); const long = (k) => `pytest -q ${"x".repeat(130)} -k ${k}`;
  T.observe(st, { tool: "Bash", input: { command: long("a") }, failed: true, criteria: [3] });
  T.observe(st, { tool: "Bash", input: { command: long("b") }, failed: false, criteria: [3] });
  assert.deepEqual(T.completionInput(st).failedCriteria, [3]);
});
