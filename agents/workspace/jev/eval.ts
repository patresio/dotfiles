// Avaliação local com exemplos rotulados (jev-decide eval). Alimenta o gate de ACTIVE:
// um ponto só aplica decisões se a avaliação da versão corrente da pergunta passou.
// Mede o valor EFETIVO (resposta do JEV + piso determinístico), que é o que ACTIVE aplicaria.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { CONTRACTS, applyFloor, decideContract } from "./contracts.ts";
import {
  DecisionLayer, EVAL_MIN, decideDocRelevanceMany, QUESTION_VERSIONS, decideRoute, readEvaluations, realDeps,
  type Config, type Evaluation, type PointId,
} from "./decision-layer.ts";
import { discoverSkills } from "./shared.ts";
import { catalogHash } from "./decision-layer.ts";

const here = dirname(fileURLToPath(import.meta.url));
export const LABELED = join(here, "evals", "labeled.json");

export async function runEval(config: Config, only?: string, deps?: any) {
  const sets = JSON.parse(readFileSync(LABELED, "utf8")) as Record<string, any[]>;
  // Camada isolada em SHADOW: não polui a telemetria de produção e mede sem aplicar.
  const evalDir = join(config.stateDir, "eval");
  const cfg: Config = {
    ...config,
    stateDir: evalDir,
    killSwitch: false,
    dedupeTtlSeconds: 0,
    points: Object.fromEntries(Object.entries(config.points).map(([k, v]) => [k, { ...v, mode: "shadow" }])) as Config["points"],
  };
  const layer = new DecisionLayer(cfg, deps ?? (await realDeps()));
  const skills = discoverSkills((process.env.JEV_CONSULT_SKILL_DIRS ?? join(process.env.HOME ?? "", ".claude/skills")).split(":"), 48);
  const result: Record<string, any> = {};

  for (const [id, items] of Object.entries(sets)) {
    if (only && only !== id) continue;
    let covered = 0;
    let correct = 0;
    const misses: any[] = [];
    // doc_relevance é avaliado como na produção: os trechos de uma mesma tarefa vão juntos, em lote.
    const rel = new Map<any, any>();
    if (id === "doc_relevance") {
      const byTask = new Map<string, any[]>();
      for (const it of items) byTask.set(it.task, [...(byTask.get(it.task) ?? []), it]);
      for (const group of byTask.values()) {
        const ds = await decideDocRelevanceMany(layer, group[0].task, group.map((g) => ({ path: `${g.path} › ${g.heading}`, excerpt: g.excerpt })));
        group.forEach((g, i) => rel.set(g, ds[i]));
      }
    }
    for (const it of items) {
      let got: string | null = null;
      let expected: string | null;
      let status = "ok";
      if (id === "task_classification" || id === "skill_selection") {
        const r = await decideRoute(layer, it.prompt, skills);
        const d = id === "task_classification" ? r.task : r.skill;
        status = d.status;
        got = d.answer === null ? null : id === "task_classification" ? (d.answer as any).task : (d.answer as any).skill ?? "none";
        expected = id === "task_classification" ? it.task : (it.skill ?? "none");
        // Skill: null/"none" sem resposta confiante também conta como acerto do "não usar".
        if (id === "skill_selection" && expected === "none" && (d.status === "low_confidence" || got === "none")) {
          covered += 1;
          correct += 1;
          continue;
        }
      } else if (id === "doc_relevance") {
        const d = rel.get(it);
        status = d.status;
        got = d.status === "ok" || d.status === "mandatory" ? (d.answer as string) : null;
        expected = it.expected;
      } else {
        const d = await decideContract(layer, id, it);
        status = d.status;
        got = d.status === "ok" || d.status === "mandatory" ? (d.status === "mandatory" ? d.effective : applyFloor(CONTRACTS[id], it, d.answer as string)) : null;
        expected = it.expected;
      }
      if (status === "ok" || status === "mandatory") {
        covered += 1;
        if (got === expected) correct += 1;
        else misses.push({ input: it.prompt ?? it.request ?? it.file ?? it.command ?? it.title ?? it.heading ?? JSON.stringify(it.files ?? it.criteria), expected, got });
      } else {
        misses.push({ input: it.prompt ?? it.request ?? it.file ?? it.command ?? it.title ?? "…", expected, got: `(${status})` });
      }
    }
    const n = items.length;
    const accuracy = covered ? correct / covered : 0;
    const coverage = covered / n;
    const ev: Evaluation = {
      questionVersion: QUESTION_VERSIONS[id as PointId],
      n, accuracy: +accuracy.toFixed(3), coverage: +coverage.toFixed(3),
      pass: n >= EVAL_MIN.n && accuracy >= EVAL_MIN.accuracy && coverage >= EVAL_MIN.coverage,
      at: new Date().toISOString(),
      ...(id === "skill_selection" ? { catalog: catalogHash() } : {}),
    };
    result[id] = { ...ev, correct, covered, misses };
  }
  if (!deps || process.env.JEV_EVAL_WRITE === "1") {
    // Grava só o veredito (sem os erros) na área principal, que o gate lê.
    const current = readEvaluations(config.stateDir);
    for (const [id, r] of Object.entries(result)) {
      const { misses: _m, correct: _c, covered: _v, ...ev } = r;
      current[id] = ev;
    }
    mkdirSync(config.stateDir, { recursive: true, mode: 0o700 });
    writeFileSync(join(config.stateDir, "evaluations.json"), JSON.stringify(current, null, 1));
  }
  return { minimums: EVAL_MIN, result };
}
