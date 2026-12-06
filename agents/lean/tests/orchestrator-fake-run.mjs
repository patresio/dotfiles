// Auxiliar dos testes: roda o jev-run com adaptadores FALSOS em um processo próprio (para matar com SIGKILL e retomar em outro).
// Contadores de efeitos colaterais em arquivo, para provar que nós concluídos não se repetem entre processos.
import { appendFileSync, readFileSync } from "node:fs";
const { main } = await import("../orchestrator/src/cli.ts");
const [stateDir, counters, scenario, ...args] = process.argv.slice(2);
const bump = (k) => appendFileSync(counters, k + "\n");
const verdict = (v, reasons = [], files = 1) => ({ verdict: v, exitCode: v === "accept" ? 0 : v === "incomplete" ? 1 : 2, reasons, advisories: [], diffClass: "routine", review: { required: false, satisfied: true }, changes: { files, added: 1, removed: 0, diffHash: "h", base: "HEAD" } });
const n = (k) => readFileSync(counters, "utf8").split("\n").filter((x) => x === k).length;
const adapters = {
  jev: {
    status: async () => ({ projectMatched: true, requireCriteria: true }),
    register: async () => (bump("register"), { baseSha: "abc" }),
    route: async () => (bump("route"), { ok: true, task: "implementation" }),
    evidence: async (_r, c) => (bump("verify"), { command: c, ok: true, exit: 0, summary: "1 pass" }),
    deliver: async () => (bump("deliver"), scenario === "ok" ? verdict("accept") : verdict("incomplete", ["critério 2 sem cobertura"])),
    reviewCovers: async () => false,
  },
  executor: { run: async () => (bump("execute"), { ok: true, costUsd: 0.1, turns: 3, subtype: "success", summary: "feito", timedOut: false, ms: 5 }) },
  reviewer: { review: async () => (bump("review"), { ok: true, receipt: "r", exit: 0, timedOut: false, head: "" }) },
};
process.exit(await main(args, { stateDir, adapters }));
