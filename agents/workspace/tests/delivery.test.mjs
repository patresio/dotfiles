// Avaliação de entrega: diff sanitizado, veredito (accept | incomplete | review_required), consumo pelo Stop e pelo CLI,
// perfil global de configuração. JEV simulado; git real em diretório temporário.
// Run: node --test agents/workspace/tests/delivery.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const L = await import("../jev/decision-layer.ts");
const D = await import("../jev/delivery.ts");
const T = await import("../jev/taskstate.ts");
const H = await import("../jev/hook.ts");
const R = await import("../jev/receipts.ts");
const C = await import("../jev/contracts.ts");
process.env.JEV_CRG_SYNC = "0"; // SessionStart não dispara crg-sync em segundo plano nos testes

test('a later failed review revokes approval until a new passing review', () => {
  const s = setup(), r = repo(), c = D.collectChanges(r);
  assert.equal(receipt(s, r, c).ok, true);
  assert.equal(R.findReceipts(s.stateDir, { repo: D.gitTop(r), base: c.base, diffHash: c.diffHash }).length, 1);
  assert.equal(receipt(s, r, c, { result: 'Confirmed blocking finding.\nREVIEW_RESULT: FAIL' }).ok, false);
  assert.equal(R.findReceipts(s.stateDir, { repo: D.gitTop(r), base: c.base, diffHash: c.diffHash }).length, 0);
  assert.equal(receipt(s, r, c).ok, true);
  assert.equal(R.findReceipts(s.stateDir, { repo: D.gitTop(r), base: c.base, diffHash: c.diffHash }).length, 1);
});

// Recibo como o team-delegate o emite (artefatos coerentes + diff do gate); `over` permite fraudes controladas.
function receipt(s, r, changes, { agent = "codex", scope = "uncommitted", rc = 0, result = "Sem achados bloqueantes na revisão do diff.\nREVIEW_RESULT: PASS", over = {} } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), "jev-run-"));
  writeFileSync(join(runDir, "result.md"), result);
  writeFileSync(join(runDir, "command.txt"), `bwrap ... ${agent} exec -s read-only\n`);
  return R.issueReceipt(s.stateDir, { agent, repo: D.gitTop(r), base: changes.base, scope, diffHash: changes.diffHash, rc, runDir, ...over });
}
const ctx = (s, r, extra = {}) => ({ stateDir: s.stateDir, root: D.gitTop(r), ...extra });

const sh = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" });
function repo(files = { "app/a.py": "x = 1\n" }) {
  const dir = mkdtempSync(join(tmpdir(), "jev-dl-repo-"));
  sh(dir, "init", "-q", "-b", "main");
  sh(dir, "config", "user.email", "t@example.com");
  sh(dir, "config", "user.name", "t");
  for (const [f, c] of Object.entries(files)) put(dir, f, c);
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "base");
  return dir;
}
const put = (dir, f, c) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); };

function setup({ mode = "shadow", stop = "active", points = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jev-dl-"));
  const stateDir = join(dir, "state");
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, "evaluations.json"), JSON.stringify(Object.fromEntries(L.POINTS.map((p) => [p, { questionVersion: L.QUESTION_VERSIONS[p], n: 10, accuracy: 1, coverage: 1, pass: true, at: "t" }]))));
  const cfgPath = join(dir, "c.json");
  writeFileSync(cfgPath, JSON.stringify({
    version: 1, killSwitch: false, allowActive: true, stateDir, dedupeTtlSeconds: 0, jevModel: "jev-1.14.0", mandatoryContext: [], guards: { loop: "active", stop },
    points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: points[p] ?? mode, timeoutMs: 400, minConfidence: 0.6, maxInputChars: 4000 }])),
  }));
  return { dir, stateDir, cfgPath, config: L.loadConfig(cfgPath) };
}
const ans = (label) => ({ stopReason: "stop", model: "jev-1.14.0", answers: { q: { choice: label, confidence: 0.9, probabilities: { [label]: 0.95 } } } });
const deps = (byPoint = {}, seen = []) => ({
  async classifyDirect(qs, state) {
    seen.push({ qs, state });
    const labels = Object.keys(qs.q.criteria);
    const want = Object.entries(byPoint).find(([k]) => labels.includes(k))?.[1];
    return ans(want ?? labels[0]);
  },
  async classifyRoute() { return null; },
});
const events = (d) => L.readEvents(d);
const input = (over = {}) => ({ goal: "g", acceptance: ["testes passam"], scope: [], evidence: ["node --test -> ok (3 pass)"], staleEvidence: false, latestFailed: false, ...over });
const evaluate = (layer, value, changes, context) => D.evaluateDelivery(layer, { ...value, ...(value.evidence.length && value.evidenceDiffHash === undefined ? { evidenceDiffHash: changes.diffHash } : {}) }, changes, context);

test("collectChanges: caminhos e linhas adicionadas, mas nunca conteúdo de segredo/dado, e redige o que sai", () => {
  const r = repo({ "app/a.py": "x = 1\n", "data/alunos.csv": "nome,cpf\n", ".env": "A=1\n" });
  const fakeToken = "ghp_" + "abcdefghijklmnopqrstuvwxyz0123";
  put(r, "app/a.py", `x = 1\nowner = 'dono@example.com'\ntoken = '${fakeToken}'\n`);
  put(r, "data/alunos.csv", "nome,cpf\nMaria,123.456.789-09\n");
  put(r, ".env", "SECRET=abc\n");
  put(r, "tests/test_a.py", "def test_a(): assert 1\n");
  const c = D.collectChanges(r);
  const byFile = Object.fromEntries(c.files.map((f) => [f.file, f]));
  assert.ok(byFile["app/a.py"].excerpt.includes("[email]") && /\[(token|redigido)\]/.test(byFile["app/a.py"].excerpt));
  assert.ok(!JSON.stringify(c).includes(fakeToken));
  assert.ok(!JSON.stringify(c).includes("dono@example.com") && !JSON.stringify(c).includes("123.456.789-09") && !JSON.stringify(c).includes("SECRET=abc"));
  assert.ok(byFile["data/alunos.csv"].omitted && !byFile["data/alunos.csv"].excerpt);
  assert.ok(byFile[".env"].omitted);
  assert.equal(byFile["tests/test_a.py"].test, true);
  assert.match(byFile["tests/test_a.py"].excerpt, /def test_a/);
  // o hash muda com o conteúdo, mesmo com as mesmas contagens
  const h1 = c.diffHash;
  put(r, "tests/test_a.py", "def test_a(): assert 2\n");
  assert.notEqual(D.collectChanges(r).diffHash, h1);
});

test("completion_judge recupera evidência após o 20º arquivo, diagnostica critério ausente e rejeita evidência de diff anterior", async () => {
  const files = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`docs/${String(i).padStart(2, "0")}-filler.md`, "base\n"]));
  files[".env"] = "PRIVATE_ENV_VALUE\n";
  const r = repo(files);
  for (let i = 0; i < 25; i++) put(r, `docs/${String(i).padStart(2, "0")}-filler.md`, `base\nchanged ${i}\n`);
  put(r, ".env", "PRIVATE_ENV_VALUE_UPDATED\n");
  // A coleta amostra o diff de forma distribuída: escolhe um arquivo que ficou sem trecho e põe nele a evidência do critério.
  const target = D.collectChanges(r).files.find((f) => f.omitted && /filler/.test(f.file)).file;
  put(r, target, "base\nAcceptance coverage fulfilled by the current implementation.\n");
  const changes = D.collectChanges(r);
  const required = changes.files.find((f) => f.file === target);
  assert.ok(required && required.omitted && !required.excerpt, "a evidência está num arquivo sem trecho inicial");
  const s = setup({ mode: "active" });
  const seen = [];
  const layer = new L.DecisionLayer(s.config, {
    ...deps(),
    async classifyDirect(qs, state) {
      seen.push({ qs, state });
      const c = state.criterion ?? "";
      const label = c.includes("coverage fulfilled") && state.changes.some((f) => f.file === target) ? "complete" : c.includes("coverage fulfilled") ? "unverified" : "incomplete";
      return ans(label);
    },
  });
  const res = await evaluate(layer, input({ acceptance: ["Acceptance coverage fulfilled", "Unrelated migration requirement implemented"] }), changes, ctx(s, r));
  assert.equal(res.criterionDiagnostics[0].result, "MET");
  assert.equal(res.criterionDiagnostics[1].result, "UNVERIFIED", "NOT_MET não é provado enquanto restarem arquivos não examinados");
  assert.equal(res.verdict, "incomplete", "contexto insuficiente continua pendente sem alegar que o trabalho não foi realizado");
  assert.ok(seen.some((x) => x.state.changes?.some((f) => f.file === target)), "recuperou evidência após o vigésimo arquivo");

  const previousCount = seen.length;
  const prior = await evaluate(layer, input({ acceptance: ["Acceptance coverage fulfilled"], evidenceDiffHash: "previous-diff", staleEvidence: false }), changes, ctx(s, r));
  assert.equal(prior.completion, "unverified");
  assert.equal(prior.verdict, "incomplete");
  assert.ok(seen.slice(previousCount).filter((x) => x.state.changes).every((x) => x.state.evidence.length === 0), "evidência do diff anterior não foi apresentada ao julgador");

  const unclearStart = seen.length;
  const unclearLayer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, state) { seen.push({ qs, state }); return ans("unverified"); } });
  const unclear = await evaluate(unclearLayer, input({ acceptance: ["criteria with no matching context"] }), changes, ctx(s, r));
  assert.equal(unclear.criterionDiagnostics[0].result, "UNVERIFIED");
  assert.ok(unclear.criterionDiagnostics[0].missing);
  const unclearLedger = events(s.stateDir).filter((e) => e.event === "completion_evidence" && e.criterionId === unclear.criterionDiagnostics[0].id).at(-1);
  assert.ok(unclearLedger && unclearLedger.diffHash === changes.diffHash && unclearLedger.omitted.length);
  assert.equal(unclearLedger.attempts, 4, "registra tentativas locais do critério (até 4 páginas), não total acumulado");
  const unclearStates = seen.slice(unclearStart).map((x) => x.state).filter((state) => state.criterion);
  assert.equal(unclearStates.length, 4);
  for (let i = 1; i < unclearStates.length; i++) assert.ok(unclearStates[i].changes.length > unclearStates[i - 1].changes.length, "cada lote preserva o anterior e adiciona fontes novas");
  const privateEvidence = await evaluate(layer, input({ acceptance: ["Acceptance coverage fulfilled"], evidence: ["PRIVATE_EVIDENCE_MARKER -> ok"] }), changes, ctx(s, r));
  assert.equal(privateEvidence.criterionDiagnostics[0].result, "MET");
  const ledger = JSON.stringify(events(s.stateDir));
  assert.doesNotMatch(ledger, /PRIVATE_EVIDENCE_MARKER|\.env/, "o ledger não persiste resumo privado nem caminho sensível");
});

test("NOT_MET continua bloqueando quando todo o conjunto pertinente foi examinado", async () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  const changes = D.collectChanges(r);
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect() { return ans("incomplete"); } });
  const result = await evaluate(layer, input({ acceptance: ["Required behavior is absent"] }), changes, ctx(s, r));
  assert.equal(result.criterionDiagnostics[0].result, "NOT_MET", "sem fontes omitidas, o julgador pode registrar não atendido");
  assert.equal(result.verdict, "incomplete");
});

test("sem julgamento JEV aplicado (erro, off, shadow) vale o piso determinístico: evidência verde do diff aceita, sem evidência não", async () => {
  const files = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`docs/${i}-a.md`, "base\n"]));
  const r = repo(files);
  for (let i = 0; i < 8; i++) put(r, `docs/${i}-a.md`, `base\nchanged ${i}\n`);
  const changes = D.collectChanges(r);
  for (const mode of ["active", "shadow", "off"]) {
    const s = setup({ mode });
    let calls = 0;
    const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, state) { if (state?.criterion) calls += 1; throw new Error("classificador fora do ar"); } });
    const res = await evaluate(layer, input({ acceptance: ["Documentos consolidados"] }), changes, ctx(s, r));
    const d = res.criterionDiagnostics[0];
    assert.equal(d.result, "MET", `${mode}: piso determinístico`);
    assert.match(d.justification, /piso determinístico/);
    assert.equal(res.verdict, "accept", `${mode}: o classificador indisponível não pode travar a entrega`);
    assert.ok(calls <= 1, `${mode}: mais contexto não ajuda quando o classificador não responde (${calls} chamadas)`);
    if (mode === "active") assert.equal(d.judge.status, "error");
    const noEvidence = await evaluate(layer, input({ acceptance: ["Documentos consolidados"], evidence: [] }), changes, ctx(s, r));
    assert.equal(noEvidence.criterionDiagnostics[0].result, "UNVERIFIED", `${mode}: sem evidência nunca aceita`);
    assert.equal(noEvidence.verdict, "incomplete");
  }
});

test("completion_judge recebe metadados do recibo independente validado para o diff exato", async () => {
  const r = repo({ "app/auth.py": "allow = False\n" });
  put(r, "app/auth.py", "allow = True\n");
  const s = setup({ mode: "active" });
  const changes = D.collectChanges(r);
  const issued = receipt(s, r, changes);
  assert.equal(issued.ok, true);
  const seen = [];
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, state) { seen.push(state); return ans("complete"); } });
  const result = await evaluate(layer, input(), changes, ctx(s, r));
  assert.equal(result.review.satisfied, true);
  const completionContext = seen.find((state) => state.criterion);
  assert.equal(completionContext.review.receiptId, issued.receipt.id);
  assert.equal(completionContext.review.diffHash, changes.diffHash);
  assert.equal(completionContext.review.result, "PASS");
});

test("deliveryInput descarta evidência sem hash e limita resumos ao hash mais recente conhecido", () => {
  const state = T.newState("evidence-identity");
  state.goal = "g";
  state.acceptance = ["evidence criterion"];
  state.evidence = [
    { at: "t1", command: "old check", ok: true, seq: 1, diffHash: "old-hash", summary: "old" },
    { at: "t2", command: "unbound check", ok: true, seq: 2, summary: "unknown" },
  ];
  const unbound = D.deliveryInput(state);
  assert.deepEqual(unbound.evidence, []);
  assert.equal(unbound.staleEvidence, true);
  state.evidence.push({ at: "t3", command: "current check", ok: true, seq: 3, diffHash: "current-hash", summary: "current" });
  const bound = D.deliveryInput(state);
  assert.deepEqual(bound.evidence, ["current check -> ok (current)"]);
  assert.equal(bound.evidenceDiffHash, "current-hash");
});

test("evaluateDelivery rejeita evidência sem identidade explícita do diff", async () => {
  const r = repo(); put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  const seen = [];
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, state) { if (state.criterion) seen.push(state); return ans("complete"); } });
  const result = await D.evaluateDelivery(layer, input(), D.collectChanges(r), ctx(s, r));
  assert.equal(result.completion, "unverified");
  assert.deepEqual(seen[0].evidence, [], "resumo sem identidade de diff não chega ao julgador");
  assert.match(result.reasons.join(" "), /não possui vínculo com o hash/);
});

test("completion_judge invalida contexto se o diff mudar durante a chamada e respeita maxInputChars", async () => {
  const r = repo({ "app/a.py": "x = 1\n", "tests/a.test.mjs": "assert.equal(1, 1)\n" });
  put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  let changed = false;
  const mutating = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect() {
    if (!changed) { put(r, "app/a.py", "x = 3\n"); changed = true; }
    return ans("complete");
  } });
  const changedResult = await evaluate(mutating, input(), D.collectChanges(r), ctx(s, r));
  assert.equal(changedResult.completion, "unverified");
  assert.equal(changedResult.criterionDiagnostics[0].result, "UNVERIFIED");
  assert.match(changedResult.reasons.join(" "), /diff mudou durante a avaliação/);

  const bounded = setup({ mode: "active" });
  bounded.config.points.completion_judge.maxInputChars = 64;
  let calls = 0;
  const constrained = new L.DecisionLayer(bounded.config, { ...deps(), async classifyDirect(qs, state) { if (state.criterion) calls++; return ans("complete"); } });
  const tooLargeInput = input({ goal: "g".repeat(2000), acceptance: ["c".repeat(2000)] });
  assert.equal(tooLargeInput.goal.length, 2000);
  assert.equal(tooLargeInput.acceptance[0].length, 2000);
  const tooLarge = await evaluate(constrained, tooLargeInput, D.collectChanges(r), ctx(bounded, r));
  assert.equal(calls, 0, "contexto fixo acima do limite não é enviado ao modelo");
  assert.equal(tooLarge.criterionDiagnostics[0].result, "UNVERIFIED");
});

test("revalidação do completion usa a base fixada da demanda, não HEAD móvel", async () => {
  const r = repo({ "app/a.py": "x = 1\n", "tests/a.test.mjs": "assert.equal(1, 1)\n" });
  const taskBase = sh(r, "rev-parse", "HEAD").trim();
  put(r, "app/a.py", "x = 2\n");
  sh(r, "add", "-A"); sh(r, "commit", "-qm", "intermediate task commit");
  put(r, "app/a.py", "x = 3\n");
  const changes = D.collectChanges(r, { base: taskBase });
  assert.notEqual(changes.base, "HEAD");
  const s = setup({ mode: "active" });
  const layer = new L.DecisionLayer(s.config, deps({ complete: "complete" }));
  const result = await evaluate(layer, input(), changes, ctx(s, r));
  assert.equal(result.criterionDiagnostics[0].result, "MET");
  assert.equal(result.completion, "complete");
  assert.equal(result.reasons.some((reason) => /diff mudou durante a avaliação/.test(reason)), false);
});

test("hash sintético de estado não autoriza enviar arquivo inteiro como diff", async () => {
  const r = repo({ "app/a.py": "confidential unrelated content\n" });
  const state = T.newState("state-only");
  state.editsByFile[join(r, "app/a.py")] = { n: 1, lastDigest: [] };
  const changes = D.changesFromState(state, r);
  const s = setup({ mode: "active" });
  let criterionCalls = 0;
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, inputState) { if (inputState.criterion) criterionCalls++; return ans("complete"); } });
  const result = await evaluate(layer, input(), changes, ctx(s, r));
  assert.equal(result.criterionDiagnostics[0].result, "UNVERIFIED");
  assert.equal(criterionCalls, 0);
  const ledger = JSON.stringify(events(s.stateDir).filter((e) => e.event === "completion_evidence"));
  assert.doesNotMatch(ledger, /confidential unrelated content/);
  assert.match(ledger, /hash de estado não vincula/);
});

test("completion judge: limita o payload, registra omissões e não julga um diff incompleto como gap", async () => {
  const files = Object.fromEntries(Array.from({ length: 76 }, (_, i) => [`docs/decision-${String(i + 1).padStart(3, "0")}.md`, `versao antiga ${i + 1}\n`]));
  const r = repo(files);
  for (let i = 0; i < 76; i++) put(r, `docs/decision-${String(i + 1).padStart(3, "0")}.md`, `versao atual ${i + 1}\n`);

  const changes = D.collectChanges(r);
  assert.equal(changes.files.length, 76, "metadados não são truncados na coleta");
  assert.ok(changes.files[0].excerpt);
  assert.ok(changes.files.at(-1).excerpt, "a amostra alcança o fim do diff");
  assert.ok(changes.files.filter((f) => f.excerpt).length <= 20);

  const state = C.CONTRACTS.completion_judge.state({
    goal: "consolidar decisões", criteria: ["todas as decisões ficam cobertas"], evidence: ["docs-check -> ok"], changes: changes.files,
  }, 4000);
  assert.equal(state.changedFileCount, 76);
  assert.ok(state.files.length < 76, "o contexto semântico é limitado independentemente do piso determinístico");
  assert.ok(state.files.length <= 20);
  assert.equal(state.files[0].file, "docs/decision-001.md");
  assert.equal(state.files.at(-1).file, "docs/decision-076.md", "a amostra de metadados alcança o fim do diff");
  assert.ok(state.context.omitted.files > 0);
  assert.ok(JSON.stringify(state).length <= 4000, "o payload respeita o limite do classificador");
  assert.equal(state.context.complete, false);
  assert.ok(state.representativeDiff.some((f) => f.file === "docs/decision-076.md"), "o conteúdo representativo não fica preso aos primeiros arquivos");
  assert.ok(state.representativeDiff.length <= 20);

  const s = setup({ mode: "active" });
  let calls = 0;
  const layer = new L.DecisionLayer(s.config, { classifyDirect: async () => { calls += 1; return ans("complete"); }, classifyRoute: async () => null });
  const decision = await C.decideContract(layer, "completion_judge", {
    goal: "consolidar decisões", criteria: ["todas as decisões ficam cobertas"], evidence: ["docs-check -> ok"], staleEvidence: false, changes: changes.files,
  });
  assert.equal(decision.effective, "unverified");
  assert.equal(decision.status, "mandatory");
  assert.equal(calls, 0, "o avaliador não recebe uma entrada que excedeu seu orçamento");

  const tinyBudget = C.CONTRACTS.completion_judge.state({
    goal: "g", criteria: Array.from({ length: 30 }, (_, i) => `criterion ${i}`.padEnd(200, "x")), evidence: [], changes: [],
  }, 200);
  assert.ok(JSON.stringify(tinyBudget).length <= 200);
  assert.equal(tinyBudget.context.complete, false);});

test("entrega aderente: critério + evidência verde + JEV complete => accept; o JEV recebe o diff sanitizado", async () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  put(r, "tests/test_a.py", "def test_x(): assert True\n");
  const s = setup({ mode: "active" });
  const seen = [];
  const layer = new L.DecisionLayer(s.config, deps({ complete: "complete" }, seen));
  const res = await evaluate(layer, input(), D.collectChanges(r), ctx(s, r));
  assert.equal(res.verdict, "accept");
  assert.equal(res.exitCode, 0);
  const sent = seen.find((x) => x.state.criteria);
  assert.deepEqual(sent.state.criteria, ["testes passam"]);
  assert.ok(sent.state.changes.some((c) => c.file === "tests/test_a.py" && /assert True/.test(c.addedLines)), "o julgador recebe o trecho sanitizado do critério");
  assert.equal(res.decisions.completion_judge.appliedFromJev, true);
});

test("entrega incompleta: JEV incomplete é CONSUMIDO em ACTIVE (bloqueia) e ignorado em SHADOW", async () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  const act = setup({ mode: "active" });
  const a = await evaluate(new L.DecisionLayer(act.config, deps({ incomplete: "incomplete" })), input({ acceptance: ["testes passam", "mensagem em pt-BR"] }), D.collectChanges(r), ctx(act, r));
  assert.equal(a.verdict, "incomplete");
  assert.equal(a.exitCode, 1);
  assert.match(a.reasons.join(" "), /critério de aceite/);
  assert.match(D.blockMessage(a, "s", 1, 2), /confira cada critério/);
  assert.doesNotMatch(D.blockMessage(a, "s", 1, 2), /rode a verificação/, "evidência presente: a ação certa é cobrir o critério");
  const shd = setup({ mode: "shadow" });
  const b = await evaluate(new L.DecisionLayer(shd.config, deps({ incomplete: "incomplete" })), input({ acceptance: ["x", "y"] }), D.collectChanges(r), ctx(shd, r));
  assert.equal(b.verdict, "accept", "SHADOW registra, não aplica");
  assert.equal(b.decisions.completion_judge.answer, "incomplete");
});

test("piso determinístico: o JEV 'complete' nunca substitui evidência ausente, velha ou falha", async () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  const layer = () => new L.DecisionLayer(s.config, deps({ complete: "complete" }));
  for (const over of [{ evidence: [] }, { staleEvidence: true }, { latestFailed: true }]) {
    const res = await evaluate(layer(), input(over), D.collectChanges(r), ctx(s, r));
    assert.equal(res.verdict, "incomplete", JSON.stringify(over));
    assert.notEqual(res.completion, "complete");
  }
});

test("mudança crítica exige revisão com RECIBO para este diff, mesmo com o JEV dizendo routine/complete; edição posterior invalida", async () => {
  const r = repo({ "app/permissions.py": "ALLOW = []\n", "tests/test_perm.py": "def test(): pass\n" });
  put(r, "app/permissions.py", "ALLOW = ['admin']\n");
  const s = setup({ mode: "active" });
  const mk = () => new L.DecisionLayer(s.config, deps({ routine: "routine", complete: "complete" }));
  const c1 = D.collectChanges(r);
  const r1 = await evaluate(mk(), input(), c1, ctx(s, r));
  assert.equal(r1.verdict, "review_required", JSON.stringify(r1));
  assert.equal(r1.exitCode, 2);
  assert.equal(r1.diffClass, "security_sensitive", "piso determinístico vence o JEV");
  assert.match(r1.reasons.join(" "), /origem comprovada/);
  const ok = receipt(s, r, c1, { agent: "grok" });
  assert.ok(ok.ok, JSON.stringify(ok));
  const r2 = await evaluate(mk(), input(), c1, ctx(s, r));
  assert.equal(r2.verdict, "accept");
  assert.equal(r2.review.by, "grok");
  put(r, "app/permissions.py", "ALLOW = ['admin', 'root']\n");
  const r3 = await evaluate(mk(), input(), D.collectChanges(r), ctx(s, r));
  assert.equal(r3.verdict, "review_required", "o recibo cobre outro diff");
});

test("recibo: só vale se verdadeiro, íntegro e do mesmo repositório/base/diff; autodeclaração não gera nada", async () => {
  const r = repo({ "app/tenant.py": "T = 1\n" });
  put(r, "app/tenant.py", "T = 2\n");
  const s = setup({ mode: "shadow" });
  const c = D.collectChanges(r);
  const verdict = async () => (await evaluate(new L.DecisionLayer(s.config, deps()), input(), c, ctx(s, r))).verdict;
  // 1) a emissão recusa execução falha, escopo que não identifica o diff, agente inválido e artefatos incoerentes
  assert.equal(receipt(s, r, c, { rc: 1 }).ok, false);
  assert.equal(receipt(s, r, c, { scope: "commit" }).ok, false);
  assert.equal(receipt(s, r, c, { agent: "humano" }).ok, false);
  assert.equal(receipt(s, r, c, { result: "" }).ok, false);
  assert.equal(receipt(s, r, c, { over: { runDir: join(tmpdir(), "nao-existe") } }).ok, false);
  assert.equal(await verdict(), "review_required");
  // 2) recibo de outro repositório, de outra base ou de outro diff não vale
  const other = repo({ "app/tenant.py": "T = 1\n" });
  put(other, "app/tenant.py", "T = 2\n");
  assert.ok(receipt(s, other, D.collectChanges(other)).ok);
  assert.ok(receipt(s, r, c, { over: { base: "deadbeef" } }).ok);
  assert.ok(receipt(s, r, c, { over: { diffHash: "0000000000000000" } }).ok);
  assert.equal(await verdict(), "review_required");
  // 3) recibo verdadeiro vale; adulterá-lo (mac, resultado gravado) invalida
  const good = receipt(s, r, c);
  assert.equal(await verdict(), "accept");
  const f = join(s.stateDir, "receipts", `${good.receipt.id}.json`);
  const rec = JSON.parse(readFileSync(f, "utf8"));
  writeFileSync(f, JSON.stringify({ ...rec, agent: "grok" }));
  assert.equal(await verdict(), "review_required", "campo alterado: mac não confere");
  writeFileSync(f, JSON.stringify(rec));
  assert.equal(await verdict(), "accept");
  writeFileSync(join(rec.runDir, "result.md"), "resultado reescrito depois da revisão, sem relação");
  assert.equal(await verdict(), "review_required", "artefato alterado depois do recibo");
});

test("critérios: mudança de código sem critérios não é aceita quando a política exige; doc-only e política frouxa passam", async () => {
  const r = repo({ "app/a.py": "x = 1\n", "docs/x.md": "# x\n" });
  const s = setup({ mode: "shadow" });
  const run = (c, extra) => evaluate(new L.DecisionLayer(s.config, deps()), input({ acceptance: [] }), c, ctx(s, r, extra));
  put(r, "app/a.py", "x = 2\n");
  const code = D.collectChanges(r);
  const strict = await run(code, { requireCriteria: true });
  assert.equal(strict.verdict, "incomplete");
  assert.match(strict.reasons.join(" "), /sem critérios de aceite/);
  assert.match(D.blockMessage(strict, "s", 1, 2), /jev-decide task --goal/);
  assert.equal((await run(code, { requireCriteria: false })).verdict, "accept", "política frouxa: só evidência");
  sh(r, "checkout", "--", "app/a.py");
  put(r, "docs/x.md", "# y\n");
  assert.equal((await run(D.collectChanges(r), { requireCriteria: true })).verdict, "accept", "doc-only não exige critérios");
});

test("evidência obsoleta: verde registrada em outro diff (mesmo sem o hook ver a edição) não vale", async () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  const run = (over) => evaluate(new L.DecisionLayer(s.config, deps({ complete: "complete" })), input(over), D.collectChanges(r), ctx(s, r));
  const hashNow = D.collectChanges(r).diffHash;
  assert.equal((await run({ evidenceDiffHash: hashNow })).verdict, "accept");
  put(r, "app/a.py", "x = 3\n"); // alteração fora do hook: editSeq não muda
  const stale = await run({ evidenceDiffHash: hashNow, staleEvidence: false });
  assert.equal(stale.verdict, "incomplete");
  assert.match(stale.reasons.join(" "), /anterior à última alteração/);
});

test("trabalho já commitado na sessão continua sendo avaliado (base = HEAD do início da demanda)", async () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  const s = setup({ mode: "shadow", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const ev = (o) => ({ session_id: "sc", cwd: r, ...o });
  await H.handleHook(ev({ hook_event_name: "SessionStart", source: "startup" }), s.config, async () => layer);
  put(r, "app/a.py", "x = 2\n");
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/a.py"), new_string: "x = 2" }, tool_use_id: "e" }), s.config, async () => layer);
  sh(r, "commit", "-qam", "feat: x");
  assert.equal(D.collectChanges(r).files.length, 0, "contra HEAD o diff sumiu depois do commit");
  const b = await H.handleHook(ev({ hook_event_name: "Stop", last_assistant_message: "pronto" }), s.config, async () => layer);
  assert.equal(b.decision, "block", "o gate ainda enxerga a mudança commitada e a falta de evidência");
  assert.equal(events(s.stateDir).find((e) => e.event === "delivery").changes.files, 1);
});

test("incompleta e crítica ao mesmo tempo: veredito incomplete e a mensagem lista as duas ações", async () => {
  const r = repo({ "app/tenant.py": "T = 1\n" });
  put(r, "app/tenant.py", "T = 2\n");
  const s = setup({ mode: "shadow" });
  const res = await evaluate(new L.DecisionLayer(s.config, deps()), input({ evidence: [] }), D.collectChanges(r), ctx(s, r));
  assert.equal(res.verdict, "incomplete");
  const msg = D.blockMessage(res, "sess-1", 1, 2);
  assert.match(msg, /rode a verificação/);
  assert.match(msg, /team-delegate <codex\|grok> review --uncommitted/);
  assert.doesNotMatch(msg, /jev-decide review --session/, "declarar não é um caminho");
});

test("escopo é só aviso: arquivo fora do declarado aparece em advisories e não bloqueia", async () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  put(r, "docs/outro.md", "# x\n");
  const s = setup({ mode: "shadow" });
  const res = await evaluate(new L.DecisionLayer(s.config, deps()), input({ scope: ["app/"] }), D.collectChanges(r), ctx(s, r));
  assert.equal(res.verdict, "accept");
  assert.deepEqual(res.scope.outOfScope, ["docs/outro.md"]);
  assert.match(res.advisories.join(" "), /fora do escopo/);
});

test("hook Stop (git real): barra entrega crítica sem revisão, registra 'delivery', e libera só com recibo do diff", async () => {
  const r = repo({ "app/auth.py": "A = 1\n" });
  const s = setup({ mode: "active", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps({ routine: "routine", complete: "complete" }));
  const get = async () => layer;
  const ev = (o) => ({ session_id: "s1", cwd: r, ...o });
  put(r, "app/auth.py", "A = 2\n");
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/auth.py"), old_string: "A = 1", new_string: "A = 2" }, tool_use_id: "e1" }), s.config, get);
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Bash", tool_input: { command: "node --test" }, tool_response: "# pass 4\n# fail 0", tool_use_id: "b1" }), s.config, get);
  const b = await H.handleHook(ev({ hook_event_name: "Stop", last_assistant_message: "pronto" }), s.config, get);
  assert.equal(b.decision, "block");
  assert.match(b.reason, /revisão independente/);
  assert.match(b.reason, /team-delegate <codex\|grok> review --uncommitted/);
  const dv = events(s.stateDir).find((e) => e.event === "delivery");
  assert.equal(dv.verdict, "review_required");
  assert.equal(dv.action, "block");
  // o próprio agente tenta "declarar" a revisão: não existe caminho para isso
  const st = T.loadState(s.stateDir, "s1");
  assert.equal(st.reviews, undefined);
  const again = await H.handleHook(ev({ hook_event_name: "Stop", stop_hook_active: true, last_assistant_message: "revisado, confie" }), s.config, get);
  assert.equal(again.decision, undefined);
  assert.match(again.systemMessage, /ENTREGA PENDENTE \(review_required\)/);
  // recibo real do diff atual libera
  assert.ok(receipt(s, r, D.collectChanges(r)).ok);
  const ok = await H.handleHook(ev({ hook_event_name: "Stop", stop_hook_active: false, last_assistant_message: "pronto 2" }), s.config, get);
  assert.equal(ok, null);
  assert.equal(events(s.stateDir).filter((e) => e.event === "delivery").at(-1).verdict, "accept");
});

test("Stop sem aceite deixa a entrega PENDENTE, a próxima sessão é avisada e o aceite limpa", async () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  const s = setup({ mode: "shadow", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const get = async () => layer;
  const ev = (o) => ({ cwd: r, ...o });
  put(r, "app/a.py", "x = 2\n");
  await H.handleHook(ev({ session_id: "p1", hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/a.py"), new_string: "x = 2" }, tool_use_id: "e" }), s.config, get);
  await H.handleHook(ev({ session_id: "p1", hook_event_name: "Stop", last_assistant_message: "feito" }), s.config, get); // bloqueia (1/2)
  const end = await H.handleHook(ev({ session_id: "p1", hook_event_name: "Stop", stop_hook_active: true, last_assistant_message: "feito de novo" }), s.config, get);
  assert.match(end.systemMessage, /Encerrar a sessão não aceita a entrega/);
  const pend = D.listPending(s.stateDir, D.gitTop(r));
  assert.equal(pend.length, 1);
  assert.equal(pend[0].verdict, "incomplete");
  // codex não tem canal de aviso confirmado no Stop: registra igual, sem systemMessage
  const cx = await H.handleHook(ev({ session_id: "p2", turn_id: "t", hook_event_name: "Stop", last_assistant_message: "x" }), s.config, get);
  assert.equal(cx, null);
  // nova sessão no mesmo repositório recebe a lista no SessionStart
  const start = await H.handleHook(ev({ session_id: "p3", hook_event_name: "SessionStart", source: "startup" }), s.config, get);
  assert.match(start.hookSpecificOutput.additionalContext, /ENTREGAS PENDENTES/);
  assert.match(start.hookSpecificOutput.additionalContext, /incomplete/);
  // aceite (evidência no diff atual) limpa
  const st = T.loadState(s.stateDir, "p1");
  st.evidence.push({ at: "t", command: "node --test", ok: true, seq: st.editSeq, diffHash: D.collectChanges(r).diffHash });
  st.evidenceSeq = st.editSeq;
  T.saveState(s.stateDir, st);
  assert.equal(await H.handleHook(ev({ session_id: "p1", hook_event_name: "Stop", last_assistant_message: "ok" }), s.config, get), null);
  assert.equal(D.listPending(s.stateDir, D.gitTop(r)).filter((p) => p.sessionId === "p1").length, 0);
  assert.equal(T.loadState(s.stateDir, "p1").acceptance.length, 0, "próxima demanda recomeça");
});

test("push/PR só passam pelo gate de entrega: nega no máximo 2 vezes, depois falha aberto com pendência registrada; aceite libera", async () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  const s = setup({ mode: "shadow", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const get = async () => layer;
  const ev = (o) => ({ session_id: "g1", cwd: r, ...o });
  put(r, "app/a.py", "x = 2\n");
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/a.py"), new_string: "x = 2" }, tool_use_id: "e" }), s.config, get);
  const push = (cmd, id) => H.handleHook(ev({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: cmd }, tool_use_id: id }), s.config, get);
  const d1 = await push("git push -u origin feat/x", "p1");
  assert.equal(d1.hookSpecificOutput.permissionDecision, "deny");
  assert.match(d1.hookSpecificOutput.permissionDecisionReason, /Entrega não aceita pelo gate/);
  assert.equal((await push("gh pr create --fill", "p2")).hookSpecificOutput.permissionDecision, "deny");
  assert.equal(await push("git push", "p3"), null, "teto de 2 negações: falha aberto");
  assert.equal(D.listPending(s.stateDir, D.gitTop(r)).length, 1, "mas a entrega segue pendente");
  assert.equal(await push("echo 'git push' > nota.txt", "p4"), null, "menção em texto não é entrega");
  // com o gate aceitando, o push passa sem negação
  const s2 = setup({ mode: "shadow", stop: "active" });
  const l2 = new L.DecisionLayer(s2.config, deps());
  const ev2 = (o) => ({ session_id: "g2", cwd: r, ...o });
  await H.handleHook(ev2({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/a.py"), new_string: "x = 2" }, tool_use_id: "e" }), s2.config, async () => l2);
  const st = T.loadState(s2.stateDir, "g2");
  st.evidence.push({ at: "t", command: "node --test", ok: true, seq: st.editSeq, diffHash: D.collectChanges(r).diffHash });
  st.evidenceSeq = st.editSeq;
  T.saveState(s2.stateDir, st);
  assert.equal(await H.handleHook(ev2({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git push" }, tool_use_id: "q" }), s2.config, async () => l2), null);
  assert.ok(events(s2.stateDir).some((e) => e.via === "delivery-gate" && e.verdict === "accept"));
});

test("registro da demanda: ponteiro de sessão por repositório, aviso `registre_demanda` e `jev-decide task` sem --session", async () => {
  const r = repo();
  const s = setup({ mode: "active" });
  const route = { task: { value: "implementation", probability: 0.95 }, complexity: { score: 2 }, tier: { effective: "main" }, review: { recommended: false }, skill: { effective: null, probability: 0.9 } };
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyRoute() { return route; } });
  const res = await H.handleHook({ session_id: "d1", cwd: r, hook_event_name: "UserPromptSubmit", prompt: "implemente a exportação de relatórios em CSV para o módulo de vendas" }, s.config, async () => layer);
  assert.match(res.hookSpecificOutput.additionalContext, /registre_demanda: .*jev-decide task --goal/);
  assert.equal(T.currentSession(s.stateDir, D.gitTop(r)), "d1");
  assert.ok(T.loadState(s.stateDir, "d1").baseSha, "HEAD de partida registrado");
  // já registrado: o aviso não repete
  const st = T.loadState(s.stateDir, "d1");
  st.acceptance = ["exporta CSV"];
  T.saveState(s.stateDir, st);
  const again = await H.handleHook({ session_id: "d1", cwd: r, hook_event_name: "UserPromptSubmit", prompt: "agora ajuste o cabeçalho das colunas do relatório exportado" }, s.config, async () => layer);
  assert.ok(!again || !/registre_demanda/.test(again.hookSpecificOutput?.additionalContext ?? ""));
  // CLI sem --session usa a sessão ativa do repositório
  const cfg = JSON.parse(readFileSync(s.cfgPath, "utf8"));
  const out = spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), "task", "--goal", "exportar CSV", "--accept", "gera CSV;tem teste", "--scope", "app/"], { cwd: r, env: { ...process.env, CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_DECISIONS_CONFIG: s.cfgPath }, encoding: "utf8" });
  assert.equal(out.status, 0, out.stderr);
  const got = T.loadState(cfg.stateDir, "d1");
  assert.deepEqual(got.acceptance, ["gera CSV", "tem teste"]);
  assert.deepEqual(got.scope, ["app/"]);
  // sem sessão ativa: erro claro, nada é inventado
  const other = repo();
  const bad = spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), "task", "--goal", "x"], { cwd: other, env: { ...process.env, CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_DECISIONS_CONFIG: s.cfgPath }, encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /Sessão ausente ou ambígua/);
});

test("limite de revisões externas: a 3ª revisão da tarefa dispara o aviso de pendência (mecanismo de sinais existente)", () => {
  const st = T.newState("rl");
  const cmd = { command: "team-delegate codex review --uncommitted" };
  const out = [];
  for (let i = 0; i < 3; i++) out.push(...T.observe(st, { tool: "Bash", input: cmd, response: "ok" }));
  assert.equal(out.filter((x) => x.kind === "review_loop").length, 1);
  assert.match(out[0].message, /pendente/);
  assert.equal(T.observe(T.newState("x"), { tool: "Bash", input: { command: "echo team-delegate codex review" }, response: "" }).length, 0, "menção não conta");
});

test("hook Stop com stop em SHADOW: registra o veredito e a ação 'shadow', sem barrar", async () => {
  const r = repo({ "app/auth.py": "A = 1\n" });
  const s = setup({ mode: "shadow", stop: "shadow" });
  const layer = new L.DecisionLayer(s.config, deps());
  put(r, "app/auth.py", "A = 2\n");
  const ev = (o) => ({ session_id: "s2", cwd: r, ...o });
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/auth.py"), new_string: "A = 2" }, tool_use_id: "e1" }), s.config, async () => layer);
  const r2 = await H.handleHook(ev({ hook_event_name: "Stop", last_assistant_message: "x" }), s.config, async () => layer);
  assert.equal(r2.decision, undefined, "SHADOW nunca barra");
  assert.match(r2.systemMessage, /ENTREGA PENDENTE/, "mas também não aceita");
  assert.equal(events(s.stateDir).find((e) => e.event === "delivery").action, "shadow");
});

test("evidência registra o resumo curto da saída e a falha mais recente invalida a verde anterior", () => {
  const s = T.newState("x");
  T.observe(s, { tool: "Bash", input: { command: "pytest -q" }, response: "...\n12 passed in 1.2s\n" });
  assert.match(T.completionInput(s).evidence[0], /12 passed/);
  s.evidenceSeq = s.editSeq;
  assert.equal(T.completionInput(s).latestFailed, false);
  T.observe(s, { tool: "Bash", input: { command: "pytest -q" }, failed: true, response: "1 failed" });
  assert.equal(T.completionInput(s).latestFailed, true);
});

test("perfil global: o overlay herda de `profiles`, sem repetir bloco; perfil inexistente não ativa nada", () => {
  const dir = mkdtempSync(join(tmpdir(), "jev-prof-"));
  const p = join(dir, "c.json");
  writeFileSync(p, JSON.stringify({
    version: 1, allowActive: false, stateDir: join(dir, "s"), guards: { loop: "active", stop: "shadow" }, points: { diff_triage: { mode: "shadow" } },
    profiles: { standard: { allowActive: true, guards: { stop: "active" }, points: { diff_triage: { mode: "active" } } } },
    projects: { "/r/um": { profile: "standard" }, "/r/dois": { profile: "standard", points: { diff_triage: { mode: "shadow" } } }, "/r/tres": { profile: "inexistente" } },
  }));
  const a = L.loadConfig(p, "/r/um/sub");
  assert.equal(a.projectMatched, true);
  assert.equal(a.allowActive, true);
  assert.equal(a.guards.stop, "active");
  assert.equal(a.guards.loop, "active");
  assert.equal(a.points.diff_triage.mode, "active");
  assert.equal(L.loadConfig(p, "/r/dois").points.diff_triage.mode, "shadow", "o overlay próprio vence o perfil");
  const c = L.loadConfig(p, "/r/tres");
  assert.equal(c.projectMatched, false);
  assert.equal(c.allowActive, false);
  assert.equal(L.loadConfig(p, "/r/quatro").projectMatched, false);
});

test("CLI: enroll, task/deliver (código de saída = veredito), receipt só do team-delegate e review que apenas consulta", () => {
  const r = repo({ "app/auth.py": "A = 1\n" });
  put(r, "app/auth.py", "A = 2\n");
  const dir = mkdtempSync(join(tmpdir(), "jev-cli-"));
  const cfg = join(dir, "c.json");
  const stateDir = join(dir, "state");
  writeFileSync(cfg, JSON.stringify({
    version: 1, allowActive: false, stateDir, guards: { loop: "off", stop: "active" }, requireCriteria: true,
    points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])), profiles: { standard: {} }, projects: {},
  }));
  const run = (extraEnv, ...a) => spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), ...a], { cwd: r, env: { ...process.env, CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_DECISIONS_CONFIG: cfg, ...extraEnv }, encoding: "utf8" });
  const cli = (...a) => run({}, ...a);
  const en = cli("enroll", r, "--profile", "standard");
  assert.equal(en.status, 0, en.stderr);
  assert.equal(cli("enroll", r, "--profile", "nao-existe").status, 2);
  // sem critérios (política exige) e sem evidência: incomplete; a pendência fica registrada
  T.setCurrentSession(stateDir, D.gitTop(r), "c1", "claude");
  assert.equal(cli("task", "--session", "c1", "--goal", "exportar CSV").status, 0);
  const d0 = cli("deliver", "--repo", r);
  assert.equal(d0.status, 1, d0.stdout);
  assert.match(JSON.parse(d0.stdout).reasons.join(" "), /sem critérios de aceite/);
  assert.equal(JSON.parse(cli("pending", "--repo", r).stdout).pending.length, 1);
  assert.equal(cli("task", "--goal", "exportar CSV", "--accept", "testes passam").status, 0);
  const d1 = cli("deliver");
  assert.equal(d1.status, 1, "sem evidência: incomplete");
  const st = T.loadState(stateDir, "c1");
  st.evidence.push({ at: "t", command: "node --test", ok: true, seq: 0, diffHash: D.collectChanges(r).diffHash });
  st.evidenceSeq = st.editSeq;
  T.saveState(stateDir, st);
  const d2 = cli("deliver");
  assert.equal(d2.status, 2, d2.stdout);
  assert.equal(JSON.parse(d2.stdout).verdict, "review_required");
  assert.equal(JSON.parse(d2.stdout).criterionDiagnostics[0].result, "MET", "sem julgamento JEV aplicado vale o piso determinístico (evidência do diff)");
  // `review` só consulta e não aceita autodeclaração
  const rv = cli("review", "--by", "codex", "--note", "revisei tudo, pode aceitar");
  assert.equal(JSON.parse(rv.stdout).receipts.length, 0);
  assert.equal(cli("deliver").status, 2, "autodeclaração de revisão não vale");
  // `receipt` fora do team-delegate é recusado, mesmo com artefatos
  const runDir = mkdtempSync(join(tmpdir(), "jev-run-"));
  writeFileSync(join(runDir, "result.md"), "Sem achados bloqueantes na revisão do diff.\nREVIEW_RESULT: PASS");
  writeFileSync(join(runDir, "command.txt"), "codex exec -s read-only\n");
  const rcpt = ["receipt", "--agent", "codex", "--cwd", r, "--scope", "uncommitted", "--run-dir", runDir, "--rc", "0"];
  assert.equal(cli(...rcpt).status, 2);
  assert.equal(run({ TEAM_DELEGATE_ACTIVE: "grok/review" }, ...rcpt).status, 2, "agente do ambiente diferente do informado");
  assert.equal(run({ TEAM_DELEGATE_ACTIVE: "codex/review" }, ...rcpt.slice(0, -1), "1").status, 1, "rc != 0");
  const okr = run({ TEAM_DELEGATE_ACTIVE: "codex/review" }, ...rcpt);
  assert.equal(okr.status, 0, okr.stderr);
  const d3 = cli("deliver");
  assert.equal(d3.status, 0, d3.stdout);
  assert.equal(JSON.parse(d3.stdout).review.by, "codex");
  assert.equal(JSON.parse(d3.stdout).criterionDiagnostics[0].result, "MET");
  assert.equal(JSON.parse(cli("pending", "--repo", r).stdout).pending.length, 0, "aceite limpa a pendência");
  // editar depois da revisão: o recibo deixa de cobrir o diff
  put(r, "app/auth.py", "A = 3\n");
  assert.equal(cli("deliver").status, 1, "evidência e revisão são do diff anterior");
});

test("CLI: deliver --help é uma consulta sem carregar ou mutar estado do JEV", () => {
  const r = repo();
  const dir = mkdtempSync(join(tmpdir(), "jev-help-"));
  const cfg = join(dir, "c.json");
  const stateDir = join(dir, "state");
  writeFileSync(cfg, JSON.stringify({ version: 1, stateDir, points: {} }));
  const result = spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), "deliver", "--help"], {
    cwd: r,
    env: { ...process.env, HOME: dir, XDG_STATE_HOME: join(dir, "xdg"), CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", CLAUDE_SESSION_ID: "", JEV_DECISIONS_CONFIG: cfg },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Uso: jev-decide deliver/);
  assert.equal(existsSync(stateDir), false, "help não cria estado, demanda, pendência ou recibo");
  assert.equal(existsSync(join(dir, "xdg")), false, "help não grava telemetria");
});

test("recibo --base: só com árvore limpa (a revisão cobre commits); o rótulo da base é o ancestral e casa com o gate da sessão", async () => {
  const r = repo({ "app/permissions.py": "ALLOW = []\n" });
  const start = sh(r, "rev-parse", "HEAD").trim();
  put(r, "app/permissions.py", "ALLOW = ['admin']\n");
  sh(r, "commit", "-qam", "feat: permite admin");
  const dir = mkdtempSync(join(tmpdir(), "jev-cli-"));
  const cfg = join(dir, "c.json");
  writeFileSync(cfg, JSON.stringify({ version: 1, stateDir: join(dir, "state"), guards: { loop: "off", stop: "active" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])) }));
  const runDir = mkdtempSync(join(tmpdir(), "jev-run-"));
  writeFileSync(join(runDir, "result.md"), "Sem achados bloqueantes na revisão do diff.\nREVIEW_RESULT: PASS");
  writeFileSync(join(runDir, "command.txt"), "codex review --base x\n");
  const rcpt = () => spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), "receipt", "--agent", "codex", "--cwd", r, "--scope", "base", "--base", start, "--run-dir", runDir, "--rc", "0"], { env: { ...process.env, CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_DECISIONS_CONFIG: cfg, TEAM_DELEGATE_ACTIVE: "codex/review" }, encoding: "utf8" });
  put(r, "nota.txt", "alteração não commitada\n");
  assert.equal(rcpt().status, 1, "árvore suja: a revisão --base não cobre o diff do gate");
  sh(r, "clean", "-fdq");
  const ok = rcpt();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).base, start, "rótulo = ancestral comum");
  // o gate da sessão (base = HEAD de partida) encontra o recibo
  const stateDir = join(dir, "state");
  const changes = D.collectChanges(r, { base: start });
  assert.equal(changes.base, start);
  assert.equal(R.findReceipts(stateDir, { repo: D.gitTop(r), base: changes.base, diffHash: changes.diffHash }).length, 1);
});

test("jev-decide evidence: EXECUTA a verificação, registra amarrada ao diff, e recusa comando não reconhecido ou que falha/estoura", () => {
  const r = repo({ "app/a.js": "exports.a = 1;\n", "app/a.test.js": "require('node:test')('ok', () => {});\n" });
  put(r, "app/a.js", "exports.a = 2;\n");
  const dir = mkdtempSync(join(tmpdir(), "jev-ev-"));
  const cfg = join(dir, "c.json");
  const stateDir = join(dir, "state");
  writeFileSync(cfg, JSON.stringify({ version: 1, stateDir, guards: { loop: "off", stop: "active" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])) }));
  const cli = (...a) => spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), ...a], { cwd: r, env: { ...process.env, NODE_TEST_CONTEXT: undefined, JEV_DECISIONS_CONFIG: cfg }, encoding: "utf8" });
  assert.equal(cli("task", "--session", "e1", "--goal", "g", "--accept", "a").status, 0);
  assert.ok(T.loadState(stateDir, "e1").baseSha, "task fixa a base da demanda");
  const ok = cli("evidence", "--session", "e1", "--cmd", "node --test app/a.test.js");
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const j = JSON.parse(ok.stdout);
  assert.equal(j.ok, true);
  assert.equal(j.diffHash, D.collectChanges(r, { base: T.loadState(stateDir, "e1").baseSha }).diffHash);
  assert.equal(T.loadState(stateDir, "e1").evidence.at(-1).diffHash, j.diffHash);
  assert.equal(cli("evidence", "--session", "e1", "--cmd", "echo oi").status, 2, "comando que não é verificação reconhecida não vira evidência");
  const bad = cli("evidence", "--session", "e1", "--cmd", "node --test app/nao-existe.test.js");
  assert.equal(bad.status, 1);
  assert.equal(T.loadState(stateDir, "e1").evidence.at(-1).ok, false);
  writeFileSync(join(r, "app/slow.test.js"), "require('node:test')('slow', async () => { await new Promise((ok) => setTimeout(ok, 60000)); });\n");
  const slow = cli("evidence", "--session", "e1", "--cmd", "node --test app/slow.test.js", "--timeout", "1");
  assert.equal(slow.status, 1);
  assert.equal(JSON.parse(slow.stdout).exit, "timeout");
});

test("execução orquestrada (JEV_ORCHESTRATED=1): o Stop do executor não barra e não registra pendência; o grafo é quem decide", async () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  const s = setup({ mode: "shadow", stop: "active" });
  const layer = new L.DecisionLayer(s.config, deps());
  const ev = (o) => ({ session_id: "orq", cwd: r, ...o });
  put(r, "app/a.py", "x = 2\n");
  await H.handleHook(ev({ hook_event_name: "PostToolUse", tool_name: "Edit", tool_input: { file_path: join(r, "app/a.py"), new_string: "x = 2" }, tool_use_id: "e" }), s.config, async () => layer);
  const code = `const H = await import(${JSON.stringify(join(here, "..", "jev", "hook.ts"))}); const L = await import(${JSON.stringify(join(here, "..", "jev", "decision-layer.ts"))});
    const cfg = L.loadConfig(${JSON.stringify(s.cfgPath)}); const layer = new L.DecisionLayer(cfg, { async classifyDirect() { return null; }, async classifyRoute() { return null; } });
    const out = await H.handleHook(${JSON.stringify(ev({ hook_event_name: "Stop", last_assistant_message: "pronto" }))}, cfg, async () => layer); console.log(JSON.stringify(out));`;
  const run = (env) => spawnSync("node", ["--no-warnings", "--input-type=module", "-e", code.replace("pronto", `pronto ${Math.random()}`)], { encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(run({ JEV_ORCHESTRATED: "1" }).stdout.trim(), "null");
  assert.equal(D.listPending(s.stateDir, D.gitTop(r)).length, 0);
  assert.match(run({ JEV_ORCHESTRATED: "0" }).stdout, /"decision":"block"/, "fora do modo orquestrado o gate continua barrando");
});

test("CLI: ajuda, argumentos inválidos e identidade ausente nunca executam entrega nem registram evidência", () => {
  const r = repo();
  const second = mkdtempSync(join(tmpdir(), "jev-cli-other-worktree-"));
  execFileSync("git", ["-C", r, "worktree", "add", "-q", "-b", "other", second, "HEAD"]);
  const dir = mkdtempSync(join(tmpdir(), "jev-cli-safe-"));
  const cfg = join(dir, "c.json");
  const stateDir = join(dir, "state");
  writeFileSync(cfg, JSON.stringify({
    version: 1, allowActive: false, stateDir, guards: { loop: "off", stop: "active" },
    points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])), projects: {},
  }));
  const run = (cwd, ...a) => spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), ...a], {
    cwd, env: { ...process.env, CODEX_THREAD_ID: "", JEV_TASK_ID: "", PI_WORKSPACE_TASK_ID: "", JEV_DECISIONS_CONFIG: cfg }, encoding: "utf8",
  });

  for (const args of [["--help"], ["-h"], ["deliver", "--help"], ["deliver", "-h"], ["evidence", "--help"], ["diagnose", "--session", "fixture", "--help"], ["task", "--goal", "fixture", "--help"]]) {
    const result = run(r, ...args);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /jev-decide/);
  }
  assert.equal(existsSync(stateDir), false, "ajuda não cria nem altera o estado");

  for (const args of [["deliver", "--unknown"], ["deliver", "--repo"], ["evidence", "--cmd"], ["diagnose", "unexpected"], ["deliver", "unexpected"], ["evidence", "unexpected"], ["task", "--goal", "fixture", "--accept", "criterion", "--unknown"], ["task", "--goal", "fixture", "unexpected"], ["task", "--new", "--session", "fixture"]]) {
    assert.equal(run(r, ...args).status, 2, args.join(" "));
  }
  for (const args of [["diagnose", "--session", "--help"], ["diagnose", "--bogus", "--help"], ["deliver", "--repo", "--help"]]) {
    assert.equal(run(r, ...args).status, 2, args.join(" "));
  }
  assert.equal(run(r, "deliver", "--session", "missing").status, 2, "sessão inexistente é recusada");
  assert.equal(run(r, "diagnose", "--session", "missing", "--repo", r).status, 2, "diagnóstico sem demanda é recusado sem invocar o avaliador");
  assert.equal(existsSync(stateDir), false, "argumentos/sessões inválidos não gravam estado");

  assert.equal(run(r, "task", "--session", "bound", "--goal", "demanda correta", "--accept", "critério").status, 0);
  const wrongTreeDelivery = run(second, "deliver", "--session", "bound", "--repo", second);
  assert.equal(wrongTreeDelivery.status, 2, wrongTreeDelivery.stderr);
  const wrongTreeEvidence = run(second, "evidence", "--session", "bound", "--cmd", "node --test", "--repo", second);
  assert.equal(wrongTreeEvidence.status, 2, wrongTreeEvidence.stderr);
  assert.equal(T.loadState(stateDir, "bound", D.gitTop(second)).registeredAt, undefined, "a demanda não atravessa a worktree");
  assert.equal(T.loadState(stateDir, "bound", D.gitTop(r)).evidence.length, 0, "nenhuma evidência foi transferida ou registrada");
});

test("sem a biblioteca do Pi (JEV indisponível), `jev-decide deliver` não quebra: vale o piso determinístico e nunca aceita sem evidência", () => {
  const r = repo({ "app/a.py": "x = 1\n" });
  put(r, "app/a.py", "x = 2\n");
  const dir = mkdtempSync(join(tmpdir(), "jev-nopi-"));
  const cfg = join(dir, "c.json");
  writeFileSync(cfg, JSON.stringify({ version: 1, stateDir: join(dir, "st"), guards: { loop: "off", stop: "active" }, points: Object.fromEntries(L.POINTS.map((p) => [p, { mode: "off" }])), profiles: { standard: { requireCriteria: true } }, projects: { [r]: { profile: "standard" } } }));
  const cli = (...a) => spawnSync("node", ["--no-warnings", join(here, "..", "jev", "jev-decide.ts"), ...a], { cwd: r, env: { ...process.env, NODE_TEST_CONTEXT: undefined, JEV_DECISIONS_CONFIG: cfg, JEV_PI_PKG: join(dir, "nao-existe") }, encoding: "utf8" });
  assert.equal(cli("task", "--session", "np", "--goal", "g", "--accept", "a").status, 0);
  const d = cli("deliver", "--session", "np", "--repo", r);
  assert.equal(d.status, 1, d.stdout + d.stderr);
  assert.equal(JSON.parse(d.stdout).verdict, "incomplete");
});

test("blocking review cannot issue an acceptance receipt even with exit zero", () => {
  const r = repo();
  put(r, "app/a.py", "x = 2\n");
  const s = setup();
  const result = receipt(s, r, D.collectChanges(r), { result: "Confirmed security bug at app/a.py:1\nREVIEW_RESULT: FAIL\n" });
  assert.equal(result.ok, false);
  assert.match(result.reason, /achados bloqueantes/);
});


test("untracked directory symlinks bind receipts to their actual target", () => {
  const r = repo();
  symlinkSync("app", join(r, "new-link"));
  const before = D.collectChanges(r).diffHash;
  unlinkSync(join(r, "new-link"));
  symlinkSync("other", join(r, "new-link"));
  assert.notEqual(D.collectChanges(r).diffHash, before);
});


test("excerpt limits never hide a security-sensitive file from the deterministic gate", async () => {
  const r = repo({"app/a.py":"x = 1\n", "b/permissions.py":"allow = False\n", "z/ordinary.py":"x = 1\n"});
  put(r,"app/a.py","x = 2\n"); put(r,"b/permissions.py","allow = True\n"); put(r,"z/ordinary.py","x = 2\n");
  const changes = D.collectChanges(r,{maxFiles:1});
  assert.equal(changes.files.length,3);
  assert.ok(changes.files.find(f=>f.file==='b/permissions.py').omitted);
  const s = setup();
  const result = await evaluate(new L.DecisionLayer(s.config,deps()),input(),changes,ctx(s,r));
  assert.equal(result.verdict,'review_required');
});

test('large diffs bind evidence to changes beyond the context budget', () => {
  const r = repo({'a-big.txt':'x'.repeat(2_100_000)+'\n','z-tail.txt':'old\n'});
  put(r,'a-big.txt','y'.repeat(2_100_000)+'\n'); put(r,'z-tail.txt','one\n');
  const before = D.collectChanges(r).diffHash;
  put(r,'z-tail.txt','two\n');
  assert.notEqual(D.collectChanges(r).diffHash,before);
});
test('untracked content beyond the first two hundred files invalidates old evidence', () => {
  const r = repo();
  for(let i=0;i<201;i++) put(r,`u${String(i).padStart(3,'0')}.txt`,'a\n');
  const before = D.collectChanges(r,{maxFiles:0}).diffHash;
  put(r,'u200.txt','b\n');
  assert.notEqual(D.collectChanges(r,{maxFiles:0}).diffHash,before);
});

test('an inconclusive review never issues an approval receipt', () => {
  const r = repo(); put(r,'app/a.py','x = 2\n'); const s = setup();
  const result = receipt(s,r,D.collectChanges(r),{result:'I could not finish reading all relevant files.'});
  assert.equal(result.ok,false);
  assert.match(result.reason,/inconclusiva/);
});

test("artefatos untracked do pi-lens não entram no diff do gate", () => {
  const r = repo(); put(r, "app/a.py", "x = 2\n"); put(r, ".pi-lens-probe-home/log.txt", "noise\n");
  const c = D.collectChanges(r);
  assert.ok(!c.files.some((f) => f.file.startsWith(".pi-lens")));
  assert.ok(c.files.some((f) => f.file === "app/a.py"));
});

test("o hash do diff não muda quando o pi-lens grava logs não versionados durante o julgamento", () => {
  const r = repo({ "app/a.py": "x = 1\n" }); put(r, "app/a.py", "x = 2\n");
  const h1 = D.collectChanges(r).diffHash;
  put(r, ".pi-lens-probe-home/latency.log", "a\n"); put(r, ".pi-lens/x.json", "{}\n");
  put(r, ".pi-lens-probe-home/latency.log", "a\nb\n");
  assert.equal(D.collectChanges(r).diffHash, h1);
  put(r, "app/a.py", "x = 3\n");
  assert.notEqual(D.collectChanges(r).diffHash, h1, "alteração legítima continua mudando o hash");
});

test("artefato de runtime VERSIONADO nunca é ocultado: aparece no diff e o diagnóstico indica a migração", async () => {
  const r = repo({ "app/a.py": "x = 1\n", ".pi-lens-probe-home/latency.log": "a\n" });
  put(r, "app/a.py", "x = 2\n"); put(r, ".pi-lens-probe-home/latency.log", "a\nb\n");
  const c = D.collectChanges(r);
  assert.ok(c.files.some((f) => f.file === ".pi-lens-probe-home/latency.log"), "versionado continua visível ao gate");
  const s = setup({ mode: "active" });
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect() { return ans("complete"); } });
  const res = await evaluate(layer, input({ acceptance: ["Feature coberta"] }), c, ctx(s, r));
  assert.ok(res.advisories.some((m) => /artefatos de runtime versionados/.test(m) && /git rm -r --cached/.test(m)), res.advisories.join("|"));
});

// ---- F5: ledger por critério e regressões do Completion Judge -------------------------------------------------------
const LEDGER_FIELDS = ["criterionId", "criterion", "rationale", "evidenceConsidered", "evidenceMissing", "presented", "omitted", "diffHash", "reviewReceipt", "judgeVersion", "inputHash", "decisionId", "origin", "result", "judgeStatus", "attempts"];
const ledger = (s) => events(s.stateDir).filter((e) => e.event === "completion_evidence");

test("ledger por critério: campos rastreáveis, sem segredo, e muitos critérios não são agregados em silêncio", async () => {
  const files = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`src/m${i}.js`, "base\n"]));
  const r = repo(files);
  for (let i = 0; i < 6; i++) put(r, `src/m${i}.js`, `base\nfeature ${i}\n`);
  const s = setup({ mode: "active" });
  const secret = "gh" + "p_abcdefghijklmnopqrstuvwxyz0123456789";
  const criteria = Array.from({ length: 30 }, (_, i) => (i === 0 ? `Feature 0 usa ${secret}` : `Feature ${i % 6} coberta, critério ${i}`));
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, st) { return ans(/critério 7\b/.test(st.criterion) ? "unverified" : "complete"); } });
  const res = await evaluate(layer, input({ acceptance: criteria }), D.collectChanges(r), ctx(s, r));
  assert.equal(res.criterionDiagnostics.length, 30);
  const byResult = (x) => res.criterionDiagnostics.filter((d) => d.result === x).length;
  assert.equal(byResult("UNVERIFIED"), 1, "o critério não verificado aparece individualmente");
  assert.notEqual(res.verdict, "accept", "o agregado não esconde critério UNVERIFIED");
  const evs = ledger(s);
  assert.equal(evs.length, 30);
  for (const f of LEDGER_FIELDS) assert.ok(f in evs[0], `campo ${f} no ledger`);
  assert.equal(evs[0].judgeVersion, L.QUESTION_VERSIONS.completion_judge);
  assert.match(evs[0].inputHash, /^[0-9a-f]{16}$/);
  assert.ok(["jev", "deterministic-floor", "unverified-floor"].includes(evs[0].origin));
  assert.doesNotMatch(JSON.stringify(events(s.stateDir)), new RegExp(secret), "o ledger não persiste o segredo do critério");
});

test("paginação consumida: evidência só suficiente na 3ª página é alcançada, e o ledger registra as rodadas", async () => {
  const files = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`src/z${String(i).padStart(2, "0")}.js`, "base\n"]));
  const r = repo(files);
  for (let i = 0; i < 40; i++) put(r, `src/z${String(i).padStart(2, "0")}.js`, `base\nzebra rule ${i}\n`);
  const s = setup({ mode: "active" });
  const sizes = [];
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, st) { sizes.push(st.changes.length); return ans(st.changes.length >= 9 ? "complete" : "unverified"); } });
  const res = await evaluate(layer, input({ acceptance: ["Regra zebra aplicada em todos os módulos"] }), D.collectChanges(r), ctx(s, r));
  assert.equal(res.criterionDiagnostics[0].result, "MET");
  assert.deepEqual(sizes, [3, 6, 9], "cada rodada mostra páginas novas, acumulando as anteriores");
  assert.equal(ledger(s).at(-1).attempts, 3);
});

test("critério não atendido, sem evidência suficiente e evidência conflitante nunca viram accept", async () => {
  const r = repo(); put(r, "app/a.py", "x = 2\n");
  const changes = D.collectChanges(r);
  const s = setup({ mode: "active" });
  const mixed = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect(qs, st) { return ans(/ausente/.test(st.criterion) ? "incomplete" : "complete"); } });
  const a = await evaluate(mixed, input({ acceptance: ["Comportamento presente", "Comportamento ausente"] }), changes, ctx(s, r));
  assert.deepEqual(a.criterionDiagnostics.map((d) => d.result), ["MET", "NOT_MET"]);
  assert.equal(a.verdict, "incomplete");
  const none = await evaluate(mixed, input({ acceptance: ["Comportamento presente"], evidence: [] }), changes, ctx(s, r));
  assert.equal(none.criterionDiagnostics[0].result, "UNVERIFIED");
  assert.equal(ledger(s).at(-1).origin, "unverified-floor");
  const failing = await evaluate(mixed, input({ acceptance: ["Comportamento presente"], latestFailed: true }), changes, ctx(s, r));
  assert.equal(failing.criterionDiagnostics[0].result, "UNVERIFIED", "juiz diz complete, mas a última verificação falhou");
  assert.notEqual(failing.verdict, "accept");
});

test("avaliação interrompida pelo orçamento de julgamentos deixa o restante UNVERIFIED, com status registrado", async () => {
  const r = repo(); put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  const layer = new L.DecisionLayer(s.config, deps({ complete: "complete" }));
  process.env.JEV_JUDGE_BUDGET = "2";
  try {
    const res = await evaluate(layer, input({ acceptance: ["um critério", "dois critério", "três critério", "quatro critério"] }), D.collectChanges(r), ctx(s, r));
    assert.deepEqual(res.criterionDiagnostics.map((d) => d.result), ["MET", "MET", "UNVERIFIED", "UNVERIFIED"]);
    assert.equal(res.criterionDiagnostics[2].judge.status, "budget");
    assert.notEqual(res.verdict, "accept");
  } finally { delete process.env.JEV_JUDGE_BUDGET; }
});

test("reavaliação após correção: novo diff gera nova decisão e o ledger guarda as duas", async () => {
  const r = repo(); put(r, "app/a.py", "x = 2\n");
  const s = setup({ mode: "active" });
  let ready = false;
  const layer = new L.DecisionLayer(s.config, { ...deps(), async classifyDirect() { return ans(ready ? "complete" : "unverified"); } });
  const first = await evaluate(layer, input({ acceptance: ["Feature pronta"] }), D.collectChanges(r), ctx(s, r));
  assert.equal(first.criterionDiagnostics[0].result, "UNVERIFIED");
  assert.notEqual(first.verdict, "accept");
  ready = true; put(r, "app/a.py", "x = 3  # feature pronta\n");
  const second = await evaluate(layer, input({ acceptance: ["Feature pronta"] }), D.collectChanges(r), ctx(s, r));
  assert.equal(second.criterionDiagnostics[0].result, "MET");
  const evs = ledger(s);
  assert.notEqual(evs.at(-1).diffHash, evs[0].diffHash);
  assert.equal(evs.at(-1).criterionId, evs[0].criterionId);
});
