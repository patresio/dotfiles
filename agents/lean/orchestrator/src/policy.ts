// Política explícita do orquestrador: orçamento, tentativas e timeouts. Nada aqui é implícito; tudo é sobrescrevível
// por --policy arquivo.json (merge raso por seção) e validado (valor fora do intervalo é erro, não é ignorado).
export type Policy = {
  /** execuções do executor por demanda: 1ª tentativa + correções */
  maxExecutorRuns: number;
  /** revisões independentes por demanda */
  maxReviewRuns: number;
  executor: {
    /** timeout do processo do executor (s) */
    timeoutSec: number;
    /** limite de turnos por tentativa (índice = tentativa; a última vale para as seguintes) */
    maxTurnsByAttempt: number[];
    /** teto de gasto por chamada ao executor (USD), repassado a `claude --max-budget-usd` */
    maxBudgetUsd: number;
    permissionMode: "acceptEdits" | "default";
  };
  verifyTimeoutSec: number;
  judgeTimeoutSec: number;
  reviewTimeoutSec: number;
  /** teto de gasto acumulado do executor na demanda (USD) */
  totalBudgetUsd: number;
  /** prazo total da demanda (s), medido a partir do start */
  wallClockSec: number;
  /** teto de super-passos do LangGraph (rede de segurança contra ciclo) */
  recursionLimit: number;
};

export const DEFAULT_POLICY: Policy = {
  maxExecutorRuns: 3,
  maxReviewRuns: 2,
  executor: { timeoutSec: 600, maxTurnsByAttempt: [25], maxBudgetUsd: 0.6, permissionMode: "acceptEdits" },
  verifyTimeoutSec: 300,
  judgeTimeoutSec: 120,
  reviewTimeoutSec: 480,
  totalBudgetUsd: 2.0,
  wallClockSec: 2400,
  recursionLimit: 40,
};

const RANGES: Record<string, [number, number]> = {
  maxExecutorRuns: [1, 6], maxReviewRuns: [0, 4], "executor.timeoutSec": [5, 3600], "executor.maxBudgetUsd": [0.01, 10],
  verifyTimeoutSec: [1, 1800], judgeTimeoutSec: [5, 600], reviewTimeoutSec: [10, 1800], totalBudgetUsd: [0.01, 50], wallClockSec: [30, 14400], recursionLimit: [10, 200],
};

export function mergePolicy(over: any = {}): Policy {
  const p: any = JSON.parse(JSON.stringify(DEFAULT_POLICY));
  for (const [k, v] of Object.entries(over ?? {})) {
    if (!(k in p)) throw new Error(`política: chave desconhecida "${k}"`);
    if (k === "executor") {
      for (const [ek, ev] of Object.entries(v as any)) {
        if (!(ek in p.executor)) throw new Error(`política: executor.${ek} desconhecida`);
        p.executor[ek] = ev;
      }
    } else p[k] = v;
  }
  const num = (path: string, v: unknown) => {
    const [lo, hi] = RANGES[path];
    if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi) throw new Error(`política: ${path}=${String(v)} fora de [${lo}, ${hi}]`);
  };
  for (const k of Object.keys(RANGES)) num(k, k.includes(".") ? p[k.split(".")[0]][k.split(".")[1]] : p[k]);
  if (!Array.isArray(p.executor.maxTurnsByAttempt) || !p.executor.maxTurnsByAttempt.length || p.executor.maxTurnsByAttempt.some((n: unknown) => !Number.isInteger(n) || (n as number) < 1 || (n as number) > 200)) {
    throw new Error("política: executor.maxTurnsByAttempt deve ser uma lista de inteiros em [1, 200]");
  }
  if (!["acceptEdits", "default"].includes(p.executor.permissionMode)) throw new Error("política: executor.permissionMode inválido");
  return p as Policy;
}

export const turnsFor = (p: Policy, attempt: number) => p.executor.maxTurnsByAttempt[Math.min(attempt, p.executor.maxTurnsByAttempt.length - 1)];
