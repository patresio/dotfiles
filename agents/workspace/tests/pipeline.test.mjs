// Fluxo automático do Pi com Pi simulado e Git real; sem modelo e sem rede.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import pipeline, { MAX_FIXES, triage, verdictLine } from "../jev/pipeline.ts";

delete process.env.JEV_PIPELINE;
const pass = "ok\nREVIEW_RESULT: PASS", fail = "achado X\nREVIEW_RESULT: FAIL";

function setup({ stages = () => pass, verdict = "ACCEPT", clarify = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "pipe-"));
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "a"), "0"); git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "b");
  const on = {}, said = [], sent = [], ran = [];
  const ctx = { cwd: dir, hasUI: true, ui: { setStatus() {} } };
  pipeline({ on: (e, h) => (on[e] = h), sendMessage: (m) => said.push(m.content), sendUserMessage: (t) => sent.push(t) }, {
    triage: async () => (clarify ? "detalhar" : "seguir"),
    runStage: async (stage) => { ran.push(stage.id); return stages(stage.id, ran.length); },
    judge: async () => ({ verdict, reason: "r", findings: verdict === "CONTINUE" ? ["ajuste"] : [], nextAction: "", evaluated: true }),
  });
  let n = 0;
  const turn = async (write = true) => {
    if (write) writeFileSync(join(dir, "a"), String(++n));
    on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "feito" }], stopReason: "stop" }] });
    on.agent_settled({}, ctx);
    for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r));
  };
  return { on, ctx, said, sent, ran, turn, input: (text = "faça X") => on.input({ text, source: "interactive" }, ctx) };
}

test("mudança passa por review, segurança, QA e Jev sem comando algum", async () => {
  const s = setup(); await s.input(); await s.turn();
  assert.deepEqual(s.ran, ["review", "sec", "qa"]);
  assert.match(s.said.at(-1), /Concluído/);
  assert.equal(s.sent.length, 0);
});

test("reprovação volta para correção e recomeça na review; há limite", async () => {
  const s = setup({ stages: (id, n) => (n === 2 ? fail : pass) }); await s.input(); await s.turn();
  assert.deepEqual(s.ran, ["review", "sec"]);
  assert.match(s.sent[0], /Segurança reprovou[\s\S]*achado X/);
  await s.turn();
  assert.deepEqual(s.ran.slice(2), ["review", "sec", "qa"]);
  const stuck = setup({ stages: () => fail }); await stuck.input();
  for (let i = 0; i <= MAX_FIXES; i++) await stuck.turn();
  assert.equal(stuck.sent.length, MAX_FIXES);
  assert.match(stuck.said.at(-1), /Parei/);
});

test("Jev pode devolver; sem mudança, pergunta ou comando não dispara nada", async () => {
  const s = setup({ verdict: "CONTINUE" }); await s.input(); await s.turn();
  assert.match(s.sent[0], /Jev reprovou[\s\S]*ajuste/);
  await s.turn(false);
  assert.match(s.said.at(-1), /não alterou nada/);
  const q = setup(); await q.input("como funciona?"); await q.turn(false);
  await q.input("/model"); await q.input("!ls");
  assert.deepEqual(q.ran, []);
});

test("dúvida só do Jev não bloqueia, mas é dita", async () => {
  const s = setup({ verdict: "ESCALATE" }); await s.input(); await s.turn();
  assert.match(s.said.at(-1), /Concluído[\s\S]*Jev não avaliou/);
  assert.equal(s.sent.length, 0);
});

test("estágio sem veredito não aprova; pedido vago orienta a perguntar", async () => {
  const s = setup({ stages: () => "" }); await s.input(); await s.turn();
  assert.match(s.said.at(-1), /sem veredito/);
  const vague = setup({ clarify: true }); await vague.input("faça um sistema");
  assert.match(vague.on.before_agent_start({ messageType: "user" }).message.content, /perguntas essenciais/);
});

test("triagem só pede detalhe com confiança; veredito é a última linha marcada", async () => {
  const answer = (choice, confidence) => async () => Response.json({ answers: { next: { choice, confidence } } });
  assert.equal(await triage("x", undefined, { apiKey: "k", fetch: answer("clarify", 0.9) }), "detalhar");
  assert.equal(await triage("x", undefined, { apiKey: "k", fetch: answer("clarify", 0.4) }), "seguir");
  assert.equal(await triage("x", undefined, { apiKey: "" }), "seguir");
  assert.equal(verdictLine("REVIEW_RESULT: PASS\n...\nREVIEW_RESULT: FAIL"), "FAIL");
  assert.equal(verdictLine("ok\nVERDICT: APPROVED\n"), "PASS");
  assert.equal(verdictLine("**VERDICT: CHANGES_REQUIRED**"), "FAIL");
  assert.equal(verdictLine("sem marca"), undefined);
});
