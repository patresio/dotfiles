// Utilitários de teste do JEV determinístico (substitui a antiga camada de decisão por modelo).
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { EventLog, loadConfig } from "../jev/core.ts";

export { loadConfig };
// Compatível com o antigo `new DecisionLayer(config, deps)`: o gate não consulta mais modelo; `deps` é ignorado.
export class DecisionLayer extends EventLog {}
export const POINTS = [];
export const QUESTION_VERSIONS = {};
export const readEvents = (stateDir) => {
  const f = join(stateDir, "events.jsonl");
  return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
};
