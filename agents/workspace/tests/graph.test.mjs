// Ciclo de execução/correção com agentes simulados e Git real; sem modelo e sem rede.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { evaluate } from "../jev/judge.ts";
import { execute } from "../orchestrator/src/graph.ts";

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "graph-"));
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "value"), "0\n"); git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "base");
  return dir;
}
const task = (dir, extra = {}) => ({ repo: dir, request: "ajustar o valor para 2", accept: [], verify: ["grep -q 2 value"], docs: [], reviewer: "codex", maxAttempts: 3, ...extra });
// implement grava o próximo valor da lista; evaluate é o JEV real sem chave nem rede quando não há veredito fixo.
function agents(dir, values, { verdict = "ACCEPT", reviewText = "" } = {}) {
  const calls = { prompts: [], evaluations: [], reviews: 0 };
  return { calls,
    implement: async (_repo, prompt) => { calls.prompts.push(prompt); const v = values.shift(); if (v !== undefined) writeFileSync(join(dir, "value"), `${v}\n`); return { ok: true, report: `valor ${v}` }; },
    review: async () => { calls.reviews++; return reviewText; },
    evaluate: async (input) => {
      calls.evaluations.push(input);
      if (input.checks.some((c) => c.exit !== 0) || /REVIEW_RESULT: FAIL/.test(input.review)) return evaluate(input, { apiKey: "" });
      return { verdict, reason: "r", findings: verdict === "CONTINUE" ? ["ajuste"] : [], nextAction: "n", evaluated: true };
    },
  };
}

test("teste falhando gera correção com os achados e termina em done", async () => {
  const dir = repo(), a = agents(dir, [1, 2]);
  const r = await execute(task(dir), a);
  assert.deepEqual([r.status, r.attempts, r.decision.verdict], ["done", 2, "ACCEPT"]);
  assert.match(a.calls.prompts[1], /verificação falhou: grep -q 2 value saiu 1/);
  assert.equal(readFileSync(join(dir, "value"), "utf8"), "2\n");
});

test("sem mudança material não reavalia: escala", async () => {
  const dir = repo(), a = agents(dir, [1, 1]);
  const r = await execute(task(dir), a);
  assert.deepEqual([r.status, r.attempts, a.calls.evaluations.length], ["escalated", 2, 1]);
  assert.match(r.decision.reason, /não alterou nada/);
});

test("tentativas esgotadas e ESCALATE voltam ao modelo principal", async () => {
  const dir = repo();
  const spent = await execute(task(dir, { maxAttempts: 2 }), agents(dir, [1, 3]));
  assert.deepEqual([spent.status, spent.attempts, spent.decision.verdict], ["escalated", 2, "ESCALATE"]);
  const other = repo();
  const unsure = await execute(task(other), agents(other, [2], { verdict: "ESCALATE" }));
  assert.deepEqual([unsure.status, unsure.attempts], ["escalated", 1]);
});

test("área sensível exige revisão; FAIL vira correção e revisão ausente escala", async () => {
  const request = "corrigir a autorização por tenant";
  const dir = repo(), a = agents(dir, [2, "2 "], { reviewText: "achado\nREVIEW_RESULT: FAIL" });
  const failed = await execute(task(dir, { request, maxAttempts: 2 }), a);
  assert.deepEqual([failed.status, a.calls.reviews], ["escalated", 2]);
  assert.match(a.calls.prompts[1], /revisão reprovou/);
  const other = repo();
  const missing = await execute(task(other, { request }), agents(other, [2], { reviewText: "" }));
  assert.match(missing.decision.reason, /revisão independente/);
});

test("cancelamento do usuário encerra sem verificar nem avaliar", async () => {
  const dir = repo(), a = agents(dir, [1]), cancel = new AbortController();
  const implement = a.implement;
  a.implement = async (...x) => { const done = await implement(...x); cancel.abort(); return done; };
  const r = await execute(task(dir), a, cancel.signal);
  assert.deepEqual([r.status, a.calls.evaluations.length], ["cancelled", 0]);
});

test("jev-run start exige verificação e respeita a trava de escritor", async () => {
  const bin = fileURLToPath(new URL("../bin/jev-run", import.meta.url));
  const dir = repo(), locks = mkdtempSync(join(tmpdir(), "locks-"));
  const env = { ...process.env, WORKSPACE_LOCK_DIR: locks };
  assert.equal(spawnSync(bin, ["start", "--repo", dir, "--goal", "x"], { env }).status, 64);
  const { acquire } = await import("../jev/worktree-lock.ts");
  assert.ok(acquire({ worktree: dir, owner: "outro", env, probe: () => null }).ok);
  const busy = spawnSync(bin, ["start", "--repo", dir, "--goal", "x", "--verify", "true"], { env, encoding: "utf8" });
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /ocupada/);
});
