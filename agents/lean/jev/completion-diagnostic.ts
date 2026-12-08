// Diagnóstico manual do completion_judge. Não altera o gate nem grava conteúdo no estado/telemetria.
import { createHash } from "node:crypto";

import { CONTRACTS } from "./contracts.ts";
import { resolvePoint, sanitize, type DecisionLayer } from "./decision-layer.ts";

const PER_CALL = 9; // o lote inclui no máximo 9 critérios e, no primeiro, a pergunta geral
const CRITERION_LABELS = {
  satisfied: "A mudança e a evidência verde demonstram este critério.",
  partial: "Há implementação relacionada, mas uma parte do critério permanece sem cobertura.",
  missing_evidence: "A implementação pode existir, mas falta evidência de validação deste critério.",
  not_implemented: "A mudança apresentada não implementa este critério.",
  insufficient_context: "O contexto apresentado não permite confirmar nem negar este critério.",
};
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function omittedFileReferences(changes: Array<{ file: string; added: number; removed: number }>, presented: Array<{ file: string; added: number; removed: number }>) {
  const remaining = new Map<string, number>();
  const key = (file: string, added: number, removed: number) => `${file}\0${added}\0${removed}`;
  for (const item of presented) {
    const k = key(item.file, item.added, item.removed);
    remaining.set(k, (remaining.get(k) ?? 0) + 1);
  }
  return changes.flatMap((change, index) => {
    const safeFile = sanitize(change.file, 160, "both");
    const k = key(safeFile, change.added, change.removed);
    const count = remaining.get(k) ?? 0;
    if (count) {
      remaining.set(k, count - 1);
      return [];
    }
    return [{ id: `change-${index + 1}`, file: safeFile, added: change.added, removed: change.removed }];
  });
}

function choice(answer: any, allowed: string[]) {
  if (!answer || typeof answer.choice !== "string" || !allowed.includes(answer.choice)) return null;
  const confidence = answer.probabilities?.[answer.choice] ?? answer.confidence ?? answer.answer_confidence;
  return typeof confidence === "number" && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
    ? { value: answer.choice, confidence }
    : null;
}

export async function diagnoseCompletion(layer: DecisionLayer, input: {
  goal: string;
  acceptance: string[];
  scope: string[];
  evidence: string[];
  staleEvidence: boolean;
  latestFailed: boolean;
  evidenceDiffHash?: string;
  diffHash?: string;
  requireCriteria?: boolean;
  changes: Array<{ file: string; added: number; removed: number; excerpt?: string }>;
}) {
  const point = resolvePoint(layer.config, "completion_judge");
  if (point.mode === "off") throw new Error("completion_judge está OFF; nenhum diagnóstico foi enviado ao modelo.");

  const contract = CONTRACTS.completion_judge;
  const state = contract.state({
    goal: input.goal, criteria: input.acceptance, evidence: input.evidence,
    staleEvidence: input.staleEvidence, latestFailed: input.latestFailed,
    evidenceDiffHash: input.evidenceDiffHash, diffHash: input.diffHash,
    changes: input.changes,
  }, point.maxInputChars);
  const criteria = (state.criteria ?? []) as string[];
  if (!input.acceptance.length) throw new Error("A demanda não tem critérios de aceite registrados.");

  const trace: Record<string, any> = {
    stateHash: hash(state),
    stateChars: JSON.stringify(state).length,
    goalPresented: (state as any).goal ?? null,
    goalCharsProvided: input.goal.length,
    goalTruncatedByContract: Boolean((state as any).context?.omitted?.goal),
    changedFileCount: (state as any).changedFileCount,
    filesPresented: (state as any).files ?? [],
    filesOmittedByContext: (state as any).context?.omitted?.files ?? input.changes.length,
    filesOmittedReferences: omittedFileReferences(input.changes, (state as any).files ?? []),
    excerptsPresented: (state as any).representativeDiff ?? [],
    excerptsOmittedByContext: (state as any).context?.omitted?.excerpts ?? 0,
    criteriaPresented: criteria,
    acceptanceCriteriaProvided: input.acceptance.length,
    acceptanceCriteriaOmittedByContract: Math.max(0, input.acceptance.length - criteria.length),
    evidencePresented: (state as any).evidence ?? [],
    evidenceItemsProvided: input.evidence.length,
    evidenceItemsOmittedByContract: (state as any).context?.omitted?.evidence ?? Math.max(0, input.evidence.length - ((state as any).evidence?.length ?? 0)),
    contextComplete: (state as any).context?.complete === true,
    contextOmissions: (state as any).context?.omitted ?? null,
    scopeNotSentToClassifier: { count: input.scope.length, fingerprint: hash(input.scope) },
    deterministicGate: {
      staleEvidence: input.staleEvidence,
      latestFailed: input.latestFailed,
      evidenceDiffHash: input.evidenceDiffHash ?? null,
      currentDiffHash: input.diffHash ?? null,
      evidenceStatus: (state as any).evidenceStatus,
      requireCriteria: input.requireCriteria ?? null,
    },
    classifier: { model: layer.config.jevModel, mode: point.mode, timeoutMs: point.timeoutMs },
    calls: 0,
    batches: [],
  };

  // Contexto truncado é um resultado diagnosticável, não um convite para inferir ausência
  // de implementação. Evidência ausente é enviada como estado determinístico para o avaliador
  // distinguir cobertura semântica de prova; o resultado efetivo continuará unverified.
  if ((state as any).context?.complete !== true) {
    return {
      overall: null,
      criteria: input.acceptance.map((criterion, index) => ({
        index: index + 1,
        criterion: sanitize(String(criterion), 200, "head"),
        result: "insufficient_context",
        status: "INSUFFICIENT_CONTEXT",
        confidence: null,
        reason: "o contexto enviado ao avaliador foi limitado pelo orçamento; não é possível concluir cobertura",
        missingEvidence: input.evidence.length ? [] : ["evidência de validação aprovada"],
        relevantFiles: [],
        availableFiles: trace.filesPresented.map((file: any) => file.file),
        evidenceReferences: trace.evidencePresented.map((summary: string, evidenceIndex: number) => ({ id: `evidence-${evidenceIndex + 1}`, summary })),
        nextAction: "reduza ou recupere o contexto pertinente por critério e repita o diagnóstico somente leitura",
      })),
      trace,
      note: "Diagnóstico manual e somente leitura. Contexto incompleto; nenhuma conclusão de implementação foi inferida.",
    };
  }
  if (!criteria.length) throw new Error("A demanda não tem critérios de aceite apresentados ao classificador.");

  const overallLabels = Object.keys(contract.criteria);
  const batches: Array<{ questionIds: string[]; questions: Record<string, unknown>; payloadHash: string }> = [];
  const criterionResults: Array<{ index: number; criterion: string; result: string; confidence: number | null }> = [];
  let overall: { result: string; confidence: number } | null = null;

  for (let start = 0; start < criteria.length; start += PER_CALL) {
    const questions: Record<string, unknown> = {};
    const batchCriteria = criteria.slice(start, start + PER_CALL);
    if (start === 0) {
      questions.q = { type: "choice", instructions: contract.instructions, criteria: contract.criteria };
    }
    for (let offset = 0; offset < batchCriteria.length; offset += 1) {
      const index = start + offset;
      questions[`criterion_${index + 1}`] = {
        type: "choice",
        instructions: `Avalie somente o critério ${index + 1} listado em state.criteria. Considere apenas a mudança e as evidências aprovadas fornecidas.`,
        criteria: CRITERION_LABELS,
      };
    }
    const questionIds = Object.keys(questions);
    batches.push({ questionIds, questions, payloadHash: hash({ questions, state }) });
    const raw: any = await layer.deps.classifyDirect(questions, state, { timeoutMs: point.timeoutMs, model: layer.config.jevModel });
    if (raw?.stopReason !== "stop" || !raw.answers) {
      throw new Error(`Diagnóstico sem resposta válida do classificador (stopReason=${String(raw?.stopReason ?? "ausente")}).`);
    }
    if (start === 0) {
      const parsed = choice(raw.answers.q, overallLabels);
      if (!parsed) throw new Error("O classificador não devolveu uma escolha geral válida.");
      overall = { result: parsed.value, confidence: parsed.confidence };
    }
    for (let offset = 0; offset < batchCriteria.length; offset += 1) {
      const index = start + offset;
      const parsed = choice(raw.answers[`criterion_${index + 1}`], Object.keys(CRITERION_LABELS));
      criterionResults.push({ index: index + 1, criterion: batchCriteria[offset], result: parsed?.value ?? "not_returned", confidence: parsed?.confidence ?? null });
    }
  }

  const reasons: Record<string, string> = {
    satisfied: "a mudança e as evidências apresentadas foram consideradas suficientes",
    partial: "o contexto demonstra cobertura parcial do critério",
    missing_evidence: "não foi apresentada evidência suficiente para confirmar o critério",
    not_implemented: "o contexto apresentado indica que o critério não foi implementado",
    insufficient_context: "o contexto apresentado não permite confirmar nem negar o critério",
  };
  const actions: Record<string, string> = {
    satisfied: "nenhuma ação de implementação indicada; confira as referências de contexto",
    partial: "complete a parte faltante do critério e valide-a",
    missing_evidence: "execute e registre a validação que demonstra este critério",
    not_implemented: "implemente o critério e acrescente a validação correspondente",
    insufficient_context: "carregue os documentos pertinentes ao critério e repita o diagnóstico",
    not_returned: "investigue a resposta incompleta do avaliador; não trate como aprovação",
  };
  const statusNames: Record<string, string> = {
    satisfied: "SATISFIED",
    partial: "PARTIAL",
    missing_evidence: "MISSING_EVIDENCE",
    not_implemented: "NOT_IMPLEMENTED",
    insufficient_context: "INSUFFICIENT_CONTEXT",
    not_returned: "EVALUATOR_ERROR",
  };
  const evidenceReferences = ((state as any).evidence ?? []).map((summary: string, index: number) => ({ id: `evidence-${index + 1}`, summary }));
  const contextFiles = ((state as any).files ?? []).map((file: any) => file.file);
  const evidenceValid = trace.deterministicGate.evidenceStatus === "present";
  const structuredCriteria = criterionResults.map((item) => {
    const missingCurrentEvidence = !evidenceValid;
    const status = item.result === "satisfied" && missingCurrentEvidence ? "MISSING_EVIDENCE" : statusNames[item.result] ?? "EVALUATOR_ERROR";
    return {
    ...item,
    semanticStatus: statusNames[item.result] ?? "EVALUATOR_ERROR",
    status,
    reason: missingCurrentEvidence && item.result === "satisfied"
      ? `cobertura semântica indicada, mas a evidência está ${trace.deterministicGate.evidenceStatus}`
      : reasons[item.result] ?? "o avaliador não devolveu um estado reconhecido",
    relevantFiles: [], // o classificador atual não devolve atribuições por arquivo
    availableFiles: item.result === "not_returned" ? [] : contextFiles,
    evidenceReferences: item.result === "not_returned" ? [] : evidenceReferences,
    missingEvidence: item.result === "not_returned"
      ? ["resposta estruturada ausente ou inválida para este critério"]
      : missingCurrentEvidence || ["missing_evidence", "insufficient_context"].includes(item.result)
        ? [trace.deterministicGate.evidenceStatus === "present" ? "evidência específica do critério não foi identificada" : `evidência de validação ${trace.deterministicGate.evidenceStatus}`]
        : [],
    nextAction: missingCurrentEvidence && item.result === "satisfied"
      ? "execute e registre novamente a validação sobre o diff atual antes de considerar o critério verificado"
      : actions[item.result] ?? actions.not_returned,
  };
  });
  trace.calls = batches.length;
  trace.batches = batches;
  const evaluatorIncomplete = criterionResults.some((item) => item.result === "not_returned");
  const criterionUnverified = criterionResults.some((item) => ["missing_evidence", "insufficient_context", "not_returned"].includes(item.result));
  const criterionGap = criterionResults.some((item) => ["partial", "not_implemented"].includes(item.result));
  const overallEffective = !evidenceValid || evaluatorIncomplete || criterionUnverified
    ? {
      ...overall,
      result: "unverified",
      semanticResult: overall?.result,
      reason: evaluatorIncomplete
        ? "um ou mais critérios não receberam resposta estruturada"
        : !evidenceValid ? `evidência determinística ${trace.deterministicGate.evidenceStatus}` : "um ou mais critérios têm evidência ausente ou contexto insuficiente",
    }
    : criterionGap
      ? { ...overall, result: "incomplete", semanticResult: overall?.result, reason: "um ou mais critérios foram classificados como parciais ou não implementados" }
      : overall;

  return {
    overall: overallEffective,
    criteria: structuredCriteria,
    trace,
    note: "Diagnóstico manual e somente leitura. Não altera o veredito, evidências, pendências ou estado da demanda.",
  };
}
