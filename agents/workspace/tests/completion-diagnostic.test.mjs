import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { diagnoseCompletion } = await import("../jev/completion-diagnostic.ts");
const { DecisionLayer } = await import("../jev/decision-layer.ts");

function setup(classify, mode = "shadow") {
  const stateDir = mkdtempSync(join(tmpdir(), "jev-completion-diagnostic-"));
  const point = { mode, timeoutMs: 700, minConfidence: 0.5, maxInputChars: 4000 };
  const config = {
    stateDir, jevModel: "jev-latest", killSwitch: false, allowActive: false,
    points: { completion_judge: point },
  };
  return { stateDir, layer: new DecisionLayer(config, { classifyDirect: classify, classifyRoute: async () => null }) };
}

function answers(questions) {
  return Object.fromEntries(Object.keys(questions).map((key) => {
    const choice = key === "q" ? "incomplete" : key === "criterion_2" ? "missing_evidence" : "satisfied";
    return [key, {
    choice,
    confidence: 0.91,
    probabilities: { [choice]: 0.91 },
  }];
  }));
}

const input = (criteria = ["teste passa", "documentação atualizada"]) => ({
  goal: "entrega rastreável",
  acceptance: criteria,
  scope: ["src/"],
  evidence: ["node --test -> ok (2 pass)"],
  staleEvidence: false,
  latestFailed: false,
  changes: [
    { file: "src/a.ts", added: 3, removed: 1, excerpt: "validação concluída" },
    { file: "src/b.ts", added: 2, removed: 0, excerpt: "token=" + "gh" + "p_abcdefghijklmnopqrstuvwxyz012345" },
  ],
});

test("diagnóstico usa o payload sanitizado do contrato e retorna resultado por critério sem persistir estado", async () => {
  const calls = [];
  const { stateDir, layer } = setup(async (questions, state) => {
    calls.push({ questions, state });
    return { stopReason: "stop", answers: answers(questions) };
  });
  const diagnosticInput = input();
  diagnosticInput.scope = ["/private/workspace/secret-project/src"];
  const result = await diagnoseCompletion(layer, diagnosticInput);

  assert.equal(calls.length, 1);
  assert.deepEqual(result.criteria.map((x) => x.result), ["satisfied", "missing_evidence"]);
  assert.deepEqual(result.criteria.map((x) => x.status), ["SATISFIED", "MISSING_EVIDENCE"]);
  assert.deepEqual(result.criteria[0].relevantFiles, [], "o CLI não inventa atribuição por arquivo que o classificador não devolve");
  assert.deepEqual(result.criteria[0].availableFiles, ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(result.criteria[1].evidenceReferences.map((x) => x.id), ["evidence-1"]);
  assert.match(result.criteria[1].nextAction, /registre a validação/);
  assert.equal(result.overall.result, "unverified");
  assert.equal(result.overall.semanticResult, "incomplete");
  assert.equal(result.trace.stateHash, createHash("sha256").update(JSON.stringify(calls[0].state)).digest("hex"));
  assert.equal(result.trace.batches[0].payloadHash, createHash("sha256").update(JSON.stringify(calls[0])).digest("hex"));
  assert.deepEqual(result.trace.criteriaPresented, ["teste passa", "documentação atualizada"]);
  assert.deepEqual(result.trace.scopeNotSentToClassifier, {
    count: 1,
    fingerprint: createHash("sha256").update(JSON.stringify(diagnosticInput.scope)).digest("hex"),
  });
  assert.ok(!JSON.stringify(result.trace).includes("secret-project"), "o trace não expõe caminhos do escopo");
  assert.equal(result.trace.deterministicGate.staleEvidence, false);
  assert.equal(result.trace.acceptanceCriteriaOmittedByContract, 0);
  assert.deepEqual(result.trace.filesPresented.map((x) => x.file), ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(result.trace.excerptsPresented.map((x) => x.file), ["src/a.ts", "src/b.ts"]);
  assert.ok(!JSON.stringify(calls[0].state).includes("gh" + "p_"), "o trecho é redigido antes de sair");
  assert.deepEqual(readdirSync(stateDir), [], "o diagnóstico não grava telemetria, evidência nem estado");
});

test("mais de nove critérios são divididos em lotes limitados e o veredito geral é pedido uma vez", async () => {
  const calls = [];
  const { layer } = setup(async (questions, state) => {
    calls.push({ questions, state });
    return { stopReason: "stop", answers: answers(questions) };
  });
  const result = await diagnoseCompletion(layer, input(Array.from({ length: 10 }, (_, i) => `critério ${i + 1}`)));

  assert.equal(calls.length, 2);
  assert.equal(result.trace.calls, 2);
  assert.equal(result.criteria.length, 10);
  assert.ok(calls[0].questions.q, "o julgamento geral é incluído no primeiro lote");
  assert.ok(!calls[1].questions.q, "não duplica o julgamento geral");
  assert.equal(Object.keys(calls[0].questions).length, 10);
  assert.equal(Object.keys(calls[1].questions).length, 1);
});

test("diagnóstico OFF ou resposta inválida falha sem aceitar por inferência", async () => {
  let calls = 0;
  const off = setup(async () => { calls += 1; return null; }, "off");
  await assert.rejects(diagnoseCompletion(off.layer, input()), /está OFF/);
  assert.equal(calls, 0);

  const invalid = setup(async () => ({ stopReason: "error", answers: {} }));
  await assert.rejects(diagnoseCompletion(invalid.layer, input()), /sem resposta válida/);
});

test("orçamento de contexto é respeitado e omissão resulta em INSUFFICIENT_CONTEXT sem chamada ao modelo", async () => {
  let calls = 0;
  const { layer } = setup(async () => { calls += 1; return null; });
  const large = input(["critério relacionado a um documento de operação"]);
  large.changes = Array.from({ length: 200 }, (_, i) => ({ file: `docs/reference-${i}.md`, added: 2, removed: 0, excerpt: `conteúdo de referência ${i}` }));
  const result = await diagnoseCompletion(layer, large);

  assert.equal(result.criteria[0].status, "INSUFFICIENT_CONTEXT");
  assert.equal(result.overall, null);
  assert.equal(calls, 0);
  assert.ok(result.trace.stateChars <= 4000);
  assert.ok(result.trace.filesOmittedByContext > 0 || result.trace.excerptsOmittedByContext > 0);
  assert.equal(result.trace.filesOmittedReferences.length, result.trace.filesOmittedByContext);
  assert.ok(result.trace.filesOmittedReferences.every((file) => /^change-\d+$/.test(file.id) && typeof file.file === "string"));
  assert.equal(result.trace.contextComplete, false);
});

test("evidência stale ou falha impede resultado efetivo complete e aparece no estado enviado", async () => {
  let sentState;
  const { layer } = setup(async (questions, state) => {
    sentState = state;
    return { stopReason: "stop", answers: {
      q: { choice: "complete", confidence: 0.91 },
      criterion_1: { choice: "satisfied", confidence: 0.91 },
    } };
  });
  const result = await diagnoseCompletion(layer, {
    ...input(["comportamento implementado"]),
    latestFailed: true,
    evidenceDiffHash: "diff-old",
    diffHash: "diff-current",
  });

  assert.equal(sentState.evidenceStatus, "failed");
  assert.equal(result.overall.result, "unverified");
  assert.equal(result.overall.semanticResult, "complete");
  assert.equal(result.criteria[0].semanticStatus, "SATISFIED");
  assert.equal(result.criteria[0].status, "MISSING_EVIDENCE");
  assert.match(result.criteria[0].nextAction, /diff atual/);
});

test("sem evidência, diagnóstico avalia cobertura semântica mas retorna MISSING_EVIDENCE", async () => {
  let calls = 0;
  const { layer } = setup(async (questions, state) => {
    calls += 1;
    assert.equal(state.evidenceStatus, "missing");
    return { stopReason: "stop", answers: {
      q: { choice: "complete", confidence: 0.92 },
      criterion_1: { choice: "satisfied", confidence: 0.92 },
    } };
  });
  const result = await diagnoseCompletion(layer, { ...input(["critério"]), evidence: [] });
  assert.equal(calls, 1);
  assert.equal(result.criteria[0].semanticStatus, "SATISFIED");
  assert.equal(result.criteria[0].status, "MISSING_EVIDENCE");
  assert.equal(result.overall.result, "unverified");
  assert.match(result.criteria[0].nextAction, /execute e registre/);
});

test("resposta geral complete não sobrepõe critério sem resposta estruturada", async () => {
  const { layer } = setup(async () => ({ stopReason: "stop", answers: {
    q: { choice: "complete", confidence: 0.92 },
    criterion_1: { choice: "satisfied", confidence: 0.92 },
  } }));
  const result = await diagnoseCompletion(layer, input(["um", "dois"]));

  assert.equal(result.overall.semanticResult, "complete");
  assert.equal(result.overall.result, "unverified");
  assert.equal(result.criteria[0].status, "SATISFIED");
  assert.equal(result.criteria[1].status, "EVALUATOR_ERROR");
  assert.deepEqual(result.criteria[1].missingEvidence, ["resposta estruturada ausente ou inválida para este critério"]);
});

test("resposta geral complete não sobrepõe critério parcial ou não implementado", async () => {
  for (const criterionResult of ["partial", "not_implemented"]) {
    const { layer } = setup(async () => ({ stopReason: "stop", answers: {
      q: { choice: "complete", confidence: 0.92 },
      criterion_1: { choice: criterionResult, confidence: 0.92 },
    } }));
    const result = await diagnoseCompletion(layer, input(["critério"]));
    assert.equal(result.criteria[0].status, criterionResult === "partial" ? "PARTIAL" : "NOT_IMPLEMENTED");
    assert.equal(result.overall.result, "incomplete");
    assert.equal(result.overall.semanticResult, "complete");
  }
});
