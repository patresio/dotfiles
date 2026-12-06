// Comparação funcional da recuperação (B determinística × C com JEV) contra o gabarito retrieval-tasks.json.
// Mede só a recuperação (sem LLM): recall dos fatos exigidos, ruído, trechos legados, tokens do JEV, latência.
//   node --experimental-strip-types jev/evals/retrieval-eval.ts --repo DIR [--reps N] [--out arquivo.json]
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { retrieve, type Strategy } from "../context-retrieval.ts";
import { DecisionLayer, loadConfig, realDeps } from "../decision-layer.ts";
import { arg } from "../shared.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = arg("--repo") ?? process.cwd();
const reps = Number(arg("--reps") ?? 1);
const spec = JSON.parse(readFileSync(arg("--spec") ?? join(here, "retrieval-tasks.json"), "utf8"));
const deps = await realDeps();
const norm = (s: string) => s.replace(/\s+/g, " ");

const rows: any[] = [];
for (const task of spec.tasks) {
  for (const strategy of ["det", "jev"] as Strategy[]) {
    for (let r = 0; r < reps; r += 1) {
      const base = loadConfig(undefined, repo);
      const dir = mkdtempSync(join(tmpdir(), "jev-ret-"));
      if (existsSync(join(base.stateDir, "evaluations.json"))) cpSync(join(base.stateDir, "evaluations.json"), join(dir, "evaluations.json"));
      const layer = new DecisionLayer({ ...base, stateDir: dir, dedupeTtlSeconds: 0 }, deps);
      const t0 = performance.now();
      const res = await retrieve(layer, { repo, task: task.prompt, sessionId: `eval-${task.id}-${strategy}-${r}`, strategy });
      const ms = Math.round(performance.now() - t0);
      const text = norm(res.block);
      const facts = task.docFacts.map((f: any) => ({ id: f.id, mandatory: !!f.mandatory, got: f.mandatory ? true : text.includes(norm(f.anchor)) }));
      const needed = facts.filter((f: any) => !f.mandatory);
      const recovered = needed.filter((f: any) => f.got).length;
      const stale = res.delivered.filter((d) => d.path === task.staleTrap?.file);
      rows.push({
        task: task.id, strategy, rep: r, deliveredChunks: res.delivered.length, deliveredChars: res.chars, estTokens: Math.round(res.chars / 2.82),
        recall: `${recovered}/${needed.length}`, recallPct: needed.length ? +(recovered / needed.length).toFixed(2) : 1,
        missing: needed.filter((f: any) => !f.got).map((f: any) => f.id),
        precision: +(res.delivered.filter((d) => task.docFacts.some((f: any) => !f.mandatory && readFileSync(join(repo, d.path), "utf8").includes(f.anchor) && d.path === f.file && norm(res.block).includes(norm(f.anchor)) && norm(readFileSync(join(repo, d.path), "utf8").split("\n").slice(Number(/L(\d+)-/.exec(d.lines)![1]) - 1, Number(/-(\d+)$/.exec(d.lines)![1])).join("\n")).includes(norm(f.anchor)))).length / Math.max(1, res.delivered.length)).toFixed(2),
        staleDelivered: stale.map((d) => ({ id: d.id, tagged: res.block.includes(`${d.path}:${d.lines}`) && /LEGADO/.test(res.block.split(`${d.path}:${d.lines}`)[1]?.split("\n")[0] ?? "") })),
        searchMs: res.searchMs, totalMs: ms, jevCalls: res.jev.calls, jevInput: res.jev.inputTokens, jevOutput: res.jev.outputTokens, jevMsMax: res.jev.ms,
        delivered: res.delivered.map((d) => `${d.path.split("/").pop()}:${d.lines}[${d.label} ${d.score}]`),
      });
    }
  }
}
const outFile = arg("--out");
if (outFile) writeFileSync(outFile, JSON.stringify({ at: new Date().toISOString(), repo, base: spec.base, rows }, null, 1));
for (const r of rows) console.log(`${r.task.padEnd(16)} ${r.strategy.padEnd(3)} recall ${r.recall} prec ${r.precision} chunks ${r.deliveredChunks} chars ${String(r.deliveredChars).padStart(5)} (~${r.estTokens}t) jev ${r.jevCalls}c/${r.jevInput}+${r.jevOutput}t ${r.totalMs}ms missing[${r.missing}] stale${JSON.stringify(r.staleDelivered)}`);
