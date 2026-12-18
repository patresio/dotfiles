import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { API_URL, buildRequest, evaluate, floor } from "../jev/judge.ts";

const bin = fileURLToPath(new URL("../bin/jev-decide", import.meta.url));
const base = { request: "adicionar o comando status", report: "comando status adicionado; npm test passou", checks: [{ command: "npm test", exit: 0 }] };
// Imita POST /v1/systemone: respostas por pergunta.
const model = (verdict, { gap = "none", confidence = 0.95, nouls = {} } = {}, seen = []) => async (url, init) => {
  seen.push({ url, init });
  return new Response(JSON.stringify({ model: "jev-1.14.0", answers: {
    verdict: { type: "choice", choice: verdict, confidence }, gap: { type: "choice", choice: gap, confidence },
    ...Object.fromEntries(Object.entries(nouls).map(([k, noul]) => [k, { type: "noul", noul }])),
  } }));
};
const run = (input, fetch) => evaluate(input, { apiKey: "k", fetch });

test("os três vereditos trazem motivo e próxima ação", async () => {
  for (const [choice, gap, verdict] of [["accept", "none", "ACCEPT"], ["continue", "missing_work", "CONTINUE"], ["escalate", "decision", "ESCALATE"]]) {
    const d = await run(base, model(choice, { gap }));
    assert.equal(d.verdict, verdict);
    assert.ok(d.reason && d.nextAction && d.evaluated);
  }
});

test("envia pedido, documentação, relatório, testes e revisão, sem segredos nem dados pessoais", async () => {
  const seen = [];
  await run({ ...base, docs: [{ name: "spec.md", text: "token=abc123 contato: pessoa@example.com" }], testOutput: "ok 3", review: "REVIEW_RESULT: PASS" }, model("accept", {}, seen));
  assert.equal(seen[0].url, API_URL);
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.model, "jev-latest");
  assert.equal(sent.state.original_request, base.request);
  assert.equal(sent.state.test_output, "ok 3");
  assert.equal(sent.state.review_findings, "REVIEW_RESULT: PASS");
  assert.doesNotMatch(seen[0].init.body, /abc123|pessoa@example\.com/);
  assert.match(sent.questions.verdict.criteria.accept, /lack of authorization/);
});

test("teste falhando ou revisão FAIL nunca viram ACCEPT", async () => {
  const failing = await run({ ...base, checks: [{ command: "npm test", exit: 1 }] }, model("accept"));
  assert.equal(failing.verdict, "CONTINUE");
  assert.match(failing.findings.join(), /npm test saiu 1/);
  assert.equal((await run({ ...base, review: "achado\nREVIEW_RESULT: FAIL" }, model("accept"))).verdict, "CONTINUE");
  assert.equal(floor({ ...base, review: "REVIEW_RESULT: FAIL\n...\nREVIEW_RESULT: PASS" }), null);
  const external = await run({ ...base, checks: [{ command: "npm test", exit: 1 }] }, model("escalate", { gap: "external" }));
  assert.equal(external.verdict, "ESCALATE", "falha por impedimento externo sobe para o modelo principal");
  assert.match(external.findings.join(), /npm test saiu 1/);
});

test("critério não demonstrado e confiança baixa não são aceitos", async () => {
  const unmet = await run({ ...base, criteria: ["mostra a versão", "sai com 0"] }, model("accept", { nouls: { c0: 0.9, c1: 0.1 } }));
  assert.equal(unmet.verdict, "CONTINUE");
  assert.match(unmet.findings.join(), /sai com 0/);
  const unsure = await run(base, model("accept", { confidence: 0.6 }));
  assert.equal(unsure.verdict, "ESCALATE", "incerteza é do modelo principal");
  assert.ok(buildRequest({ ...base, criteria: ["x"] }).questions.c0);
});

test("sem chave, sem rede ou com resposta inválida: escala sem avaliar, nunca aceita", async () => {
  const down = async () => { throw new TypeError("offline"); };
  const http = async () => new Response("no", { status: 401 });
  const junk = async () => new Response("{}");
  for (const fetch of [down, http, junk]) {
    const d = await run(base, fetch);
    assert.deepEqual([d.verdict, d.evaluated], ["ESCALATE", false]);
  }
  assert.equal((await evaluate(base, { apiKey: "", fetch: down })).verdict, "ESCALATE");
  assert.equal((await run({ ...base, checks: [{ command: "t", exit: 2 }] }, down)).verdict, "CONTINUE");
});

test("a mesma entrada não é avaliada de novo; uma mudança é", async () => {
  const cache = mkdtempSync(join(tmpdir(), "jev-cache-")), seen = [];
  const once = (input) => evaluate(input, { apiKey: "k", cache, fetch: model("accept", {}, seen) });
  assert.equal((await once(base)).cached, undefined);
  assert.equal((await once(base)).cached, true);
  await once({ ...base, report: "outro relatório" });
  assert.equal(seen.length, 2);
});

test("CLI: códigos de saída, hook antigo inerte e nenhum efeito no repositório", () => {
  const dir = mkdtempSync(join(tmpdir(), "jev-"));
  execFileSync("git", ["init", "-q", dir]);
  writeFileSync(join(dir, "report.md"), "feito");
  const env = { ...process.env, HOME: dir, TYPESAFE_API_KEY: "", XDG_STATE_HOME: join(dir, ".state") };
  const cli = (...args) => spawnSync(bin, args, { cwd: dir, env, encoding: "utf8", input: '{"hook_event_name":"Stop"}' });
  const hook = cli("hook");
  assert.deepEqual([hook.status, hook.stdout], [0, ""]);
  assert.equal(cli("evaluate", "--request", "x", "--report", "@report.md").status, 2);
  assert.equal(cli("evaluate", "--request", "x", "--report", "y", "--check", "npm test=1").status, 1);
  assert.equal(cli("evaluate", "--bogus", "x").status, 64);
  assert.equal(cli("deliver").status, 64);
  assert.equal(cli("evaluate", "--request", "x", "--report", "y", "--base", "nao-existe").status, 64);
  assert.equal(cli("evaluate", "--request", "x", "--report", "y", "--base", "HEAD", "--diff", "d").status, 64);
  const empty = JSON.parse(cli("evaluate", "--request", "x", "--report", "y").stdout);
  assert.ok(empty.findings.some((f) => /diff vazio contra o HEAD[\s\S]*--base/.test(f)));
  assert.equal(execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8" }).trim(), "?? report.md");
});
