// Fluxo automático do Pi com Pi simulado e Git real; sem modelo e sem rede.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { between, tree } from "../jev/changes.ts";
import { assess, evaluate } from "../jev/judge.ts";
import pipeline, { MAX_FIXES, needs, touchesUi, triage, verdictLine } from "../jev/pipeline.ts";

delete process.env.JEV_PIPELINE;
const pass = "ok\nREVIEW_RESULT: PASS", fail = "achado X\nREVIEW_RESULT: FAIL";

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "pipe-"));
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "a.js"), "0"); git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "b");
  return dir;
}

function setup({ stages = () => pass, met = () => 0.9, risk = 0.01, harm = 0.9, clarify = false, gap, failure } = {}) {
  const dir = repo(), on = {}, said = [], sent = [], ran = [], diffs = [];
  const ctx = { cwd: dir, hasUI: true, ui: { setStatus() {} } };
  pipeline({ on: (e, h) => (on[e] = h), sendMessage: (m) => said.push(m.content), sendUserMessage: (t) => sent.push(t) }, {
    harm: async () => harm,
    triage: async () => (clarify ? "detalhar" : "seguir"),
    assess: async (_r, diff) => { diffs.push(diff); const n = diffs.length; return { met: met(n), risk, ...(gap ? { gap: gap(n) } : {}), ...(failure ? { failure: failure(n) } : {}) }; },
    runStage: async (stage, _p, _c, signal) => { ran.push(stage.id); return stages(stage.id, ran.length, dir, signal); },
  });
  let n = 0;
  const settle = async () => { on.agent_settled({}, ctx); for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
  const turn = async (file = "a.js", content) => {
    on.agent_start({});
    if (file) writeFileSync(join(dir, file), content ?? String(++n));
    on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "feito" }], stopReason: "stop" }] });
    await settle();
  };
  return { on, dir, said, sent, ran, diffs, turn, input: (text = "faça X") => on.input({ text, source: "interactive" }, ctx) };
}

test("proporção: código sem risco dispensa segurança; documento dispensa também o QA; o Jev lê o diff real", async () => {
  const code = setup(); await code.input(); await code.turn();
  assert.deepEqual(code.ran, ["review", "qa"]);
  assert.match(code.diffs[0], /a\.js[\s\S]*\+1/);
  assert.match(code.said.at(-1), /✔ Concluído[\s\S]*Jev confirmou[\s\S]*Não se aplicou: segurança/);
  const doc = setup(); await doc.input(); await doc.turn("notas.md", "texto");
  assert.deepEqual(doc.ran, ["review"]);
});

test("mudança sensível sempre passa por segurança, mesmo com o Jev achando que não há risco", async () => {
  const s = setup({ risk: 0 }); await s.input(); await s.turn("a.js", "if (user.role) db.query('SELECT * FROM t')");
  assert.deepEqual(s.ran, ["review", "sec", "qa"]);
  const files = (f) => ({ files: [f], diff: "", truncated: false });
  assert.equal(needs("x", files("src/auth/session.ts"), 0).sec, true);
  assert.equal(needs("x", files("a.js"), null).sec, true, "sem Jev, revisa");
  assert.equal(needs("x", files(".env"), 0).sec, true);
});

test("toda mudança de tela passa pelo unslop; reprovação volta; código sem tela não passa", async () => {
  const s = setup(); await s.input(); await s.turn("tela.css", ".a{color:red}");
  assert.deepEqual(s.ran, ["review", "ui", "qa"]);
  assert.match(s.said.at(-1), /tela/);
  const bad = setup({ stages: (id) => (id === "ui" ? fail : pass) }); await bad.input(); await bad.turn("Card.tsx", "x");
  assert.match(bad.sent[0], /Tela \(unslop\) reprovou/);
  assert.ok(!bad.ran.includes("qa"));
  const ui = (f, diff = "") => touchesUi({ files: [f], diff, truncated: false });
  assert.ok(ui("src/view.ts", "+el.innerHTML = html") && ui("app/page.blade.php"));
  assert.ok(!ui("src/api.ts", "+return 1") && !ui("src/Card.test.tsx") && !ui("README.md", "<div>"));
});

test("diff que não faz o pedido volta antes dos revisores; há limite e o relatório diz motivo e próximo passo", async () => {
  const gaps = ["missing_work", "unverified", "failing_checks", "missing_work"];
  const s = setup({ met: () => 0.02, gap: (n) => gaps[n - 1] }); await s.input();
  for (let i = 0; i <= MAX_FIXES; i++) await s.turn();
  assert.deepEqual([s.sent.length, s.ran.length], [MAX_FIXES, 0]);
  const report = s.said.at(-1);
  assert.match(report, /^⚠ Não aprovado: limite de 3 correções\./);
  assert.match(report, /Motivo: Jev: falta parte do que foi pedido · nota 0\.02/);
  assert.match(report, /Evidência: 1 arquivo\(s\) alterado\(s\) \(a\.js\)/);
  assert.match(report, /Revisões: não rodaram/);
  assert.match(report, /Próximo passo: completar a parte do pedido que falta/);
  assert.ok(report.split("\n").length <= 6, "relatório curto");
  const same = setup({ stages: () => fail }); await same.input(); await same.turn(); await same.turn(null);
  assert.match(same.said.at(-1), /não trouxe mudança nem evidência nova[\s\S]*achado X/);
});

test("Jev em dúvida ou fora do ar não interrompe e não é dado como validação", async () => {
  for (const [value, why] of [[0.45, /em dúvida/], [null, /indisponível/]]) {
    const s = setup({ met: () => value }); await s.input(); await s.turn();
    assert.equal(s.sent.length, 0);
    assert.match(s.said.at(-1), /⚠ Concluído sem validação do Jev/);
    assert.match(s.said.at(-1), why);
    assert.ok(!/✔ Concluído/.test(s.said.at(-1)));
  }
});

test("revisor ou QA mudando arquivos reavalia o diff final", async () => {
  const s = setup({ stages: (id, _n, dir) => { if (id === "qa") writeFileSync(join(dir, "a.test.js"), "t"); return pass; } });
  await s.input(); await s.turn();
  assert.deepEqual(s.ran, ["review", "qa", "review"]);
  assert.match(s.diffs.at(-1), /a\.test\.js/);
});

test("mensagem nova interrompe mas a mudança continua pendente e é verificada depois", async () => {
  let first = true;
  const s = setup({ stages: (_id, _n, _d, signal) => { if (!first) return pass; first = false; return new Promise((r) => signal.addEventListener("abort", () => r(""))); } });
  await s.input("corrija A"); await s.turn();
  await s.input("o que é isso?"); await s.turn(null);
  assert.match(s.diffs.at(-1), /\+1/, "a mudança anterior segue no diff");
  assert.match(s.said.join("\n"), /pendente/);
  assert.match(s.said.at(-1), /✔ Concluído/);
  await s.input("e agora?"); await s.turn(null);
  assert.equal(s.ran.filter((x) => x === "qa").length, 1, "depois de concluída não repete");
});

test("sujeira anterior ao pedido não entra; commit do agente entra; segredo não vai no diff", () => {
  const dir = repo(); writeFileSync(join(dir, "antigo.js"), "velho");
  const base = tree(dir);
  writeFileSync(join(dir, "novo.js"), "novo"); writeFileSync(join(dir, ".env"), "SEGREDO=valor");
  execFileSync("git", ["-C", dir, "add", "-A"]); execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "c"]);
  const c = between(dir, base, tree(dir));
  assert.deepEqual(c.files.sort(), [".env", "novo.js"]);
  assert.ok(!/SEGREDO=valor|antigo/.test(c.diff));
});

test("artefatos das ferramentas de verificação não contam como mudança", () => {
  const dir = repo(), base = tree(dir);
  for (const d of [".playwright-cli", "src/__pycache__"]) { mkdirSync(join(dir, d), { recursive: true }); writeFileSync(join(dir, d, "x"), "1"); }
  assert.equal(tree(dir), base);
});

test("reprovação sem dano concreto vira aviso; com dano, ou sem Jev, volta para correção", async () => {
  const nit = "detalhe\nRESUMO: prefira method=post\nREVIEW_RESULT: FAIL";
  const soft = setup({ harm: 0.18, stages: (id) => (id === "review" ? nit : pass) }); await soft.input(); await soft.turn();
  assert.equal(soft.sent.length, 0);
  assert.match(soft.said.at(-1), /✔ Concluído[\s\S]*Avisos[\s\S]*Review: prefira method=post/);
  for (const harm of [0.9, null]) {
    const hard = setup({ harm, stages: (id) => (id === "review" ? nit : pass) }); await hard.input(); await hard.turn();
    assert.match(hard.sent[0], /Review reprovou[\s\S]*não faça: explique/);
    assert.ok(!hard.ran.includes("qa"), "o QA só roda depois de quem lê aprovar");
  }
});

test("quem só lê roda em paralelo e reprovações vão juntas numa única correção", async () => {
  let open = 0, peak = 0;
  const s = setup({ stages: async (id) => { peak = Math.max(peak, ++open); await new Promise((r) => setImmediate(r)); open--; return fail; } });
  await s.input(); await s.turn("tela.css", "a{}");
  assert.equal(peak, 2);
  assert.equal(s.sent.length, 1);
  assert.match(s.sent[0], /Review e Tela \(unslop\) reprovou/);
});

test("perguntas, comandos, estágio sem veredito, pedido vago e triagem", async () => {
  const q = setup(); await q.input("como funciona?"); await q.turn(null); await q.input("/model"); await q.input("!ls");
  assert.deepEqual(q.ran, []);
  const mute = setup({ stages: () => "" }); await mute.input(); await mute.turn();
  assert.match(mute.said.at(-1), /sem veredito[\s\S]*pendente/);
  const vague = setup({ clarify: true }); await vague.input("faça um sistema");
  assert.match(vague.on.before_agent_start({ messageType: "user" }).message.content, /perguntas essenciais/);
  const answer = (body) => async () => Response.json({ answers: body });
  assert.equal(await triage("x", undefined, { apiKey: "k", fetch: answer({ next: { choice: "clarify", confidence: 0.9 } }) }), "detalhar");
  assert.equal(await triage("x", undefined, { apiKey: "" }), "seguir");
  assert.deepEqual(await assess("x", "d", { apiKey: "k", fetch: answer({ met: { noul: 0.9 }, risk: { noul: 0.1 } }) }), { met: 0.9, risk: 0.1 });
  assert.deepEqual(await assess("x", "d", { apiKey: "" }), { met: null, risk: null });
  assert.equal(verdictLine("REVIEW_RESULT: PASS\n...\nREVIEW_RESULT: FAIL"), "FAIL");
  assert.equal(verdictLine("ok\nVERDICT: APPROVED\n"), "PASS");
});

test("o veredito do jev-decide não aceita relato contra o diff", async () => {
  const fetch = (noul) => async () => Response.json({ answers: { verdict: { choice: "accept", confidence: 0.9 }, gap: { choice: "none" }, met: { noul } } });
  const input = { request: "somar", report: "somado", diff: "+a*b" };
  assert.equal((await evaluate(input, { apiKey: "k", fetch: fetch(0.01) })).verdict, "CONTINUE");
  assert.equal((await evaluate(input, { apiKey: "k", fetch: fetch(0.45) })).verdict, "ESCALATE");
  assert.equal((await evaluate(input, { apiKey: "k", fetch: fetch(0.95) })).verdict, "ACCEPT");
});

test("--pi-only respeita --activate em qualquer ordem", () => {
  const bin = fileURLToPath(new URL("../bin/workspace-install", import.meta.url));
  for (const args of [["--pi-only", "--activate"], ["--activate", "--pi-only"]]) {
    const r = spawnSync(bin, args, { encoding: "utf8", env: { ...process.env, HOME: mkdtempSync(join(tmpdir(), "home-")) } });
    assert.match(r.stderr, /--sessions-closed/, "sem a declaração, recusa ativar em vez de só mostrar o plano");
  }
});

 test("non-diff observation triggers evaluation once; unchanged evidence never loops", async () => {
  const s = setup(); await s.input("Read-only investigation; do not modify files");
  s.on.tool_result({toolName:"bash", input:{command:"rg callers"}, content:[{type:"text",text:"caller.ts:12; exit=0"}]});
  await s.turn(null);
  assert.equal(s.diffs.length, 1); assert.equal(s.diffs[0], "");
  assert.match(s.said.at(-1), /Concluído/);
  await s.turn(null); assert.equal(s.diffs.length, 1); assert.equal(s.sent.length, 0);
 });

const tool = (s, command, failed = false) => s.on.tool_result({ toolName: "bash", input: { command }, content: [{ type: "text", text: failed ? "Command exited with code 1" : "ok" }], isError: failed });

test("juiz 12: mudança nova é nova tentativa; mesma reprovação sobre a mesma árvore encerra", async () => {
  const s = setup({ met: () => 0.02, gap: () => "missing_work" }); await s.input();
  await s.turn(); await s.turn();
  assert.equal(s.sent.length, 2, "a.js mudou: segunda tentativa conta");
  tool(s, "ls src"); await s.turn(null);
  assert.equal(s.sent.length, 2);
  assert.match(s.said.at(-1), /Não aprovado: mesma reprovação repetida[\s\S]*Correções tentadas: 2\/3/);
});

test("falha observada aparece descrita para você e para o agente, sem decidir a nota", async () => {
  const s = setup({ met: () => 0.1, gap: () => "failing_checks" }); await s.input();
  tool(s, "npm test", true); await s.turn();
  assert.match(s.said.at(-1), /Jev reprovou: há verificação falhando · nota 0\.10/);
  assert.match(s.sent[0], /Ferramentas com falha nesta sessão: 1 ferramenta\(s\) com falha \(última: `npm test` saiu 1\)[\s\S]*sem pipe/);
  const ok = setup({ met: () => 0.9 }); await ok.input();
  tool(ok, "npm test", true); await ok.turn();
  assert.match(ok.said.at(-1), /✔ Concluído/, "o modelo decide; nenhuma regra local zera a nota");
});

test("juiz 13: revisor reprova em uma linha; mesma árvore reprovada de novo encerra, árvore nova não", async () => {
  const long = (resumo) => "linha 1\n" + "detalhe\n".repeat(50) + `RESUMO: ${resumo}\nREVIEW_RESULT: FAIL`;
  let n = 0;
  const s = setup({ stages: (id) => (id === "review" ? long(`rota sem autorização ${++n}`) : pass) }); await s.input();
  await s.turn(); await s.turn();
  assert.equal(s.sent.length, 2, "RESUMO reescrito com árvore nova: nova tentativa");
  assert.match(s.said.find((m) => /Review reprovou:/.test(m)), /Review reprovou: rota sem autorização 1\. Voltando/);
  assert.match(s.sent[0], /detalhe\ndetalhe/);
  tool(s, "cat a.js"); await s.turn(null);
  assert.equal(s.sent.length, 2);
  assert.match(s.said.at(-1), /mesma reprovação repetida[\s\S]*Revisões: Review reprovou/);
  assert.ok(!/detalhe/.test(s.said.at(-1)));
});

test("juiz 15: revisão sem veredito duas vezes encerra com relatório", async () => {
  const s = setup({ stages: () => "" }); await s.input();
  await s.turn();
  assert.match(s.said.at(-1), /sem veredito[\s\S]*pendente/);
  tool(s, "ls"); await s.turn(null);
  assert.match(s.said.at(-1), /Não aprovado: revisão sem veredito repetida[\s\S]*Próximo passo: rodar de novo mais tarde/);
});

test("juiz 19: reavaliação mostra só o resultado final de cada estágio", async () => {
  let reviews = 0;
  const s = setup({ met: (n) => (n <= MAX_FIXES ? 0.02 : 0.9), gap: () => "missing_work", stages: (id, _n, dir) => {
    if (id === "qa") { writeFileSync(join(dir, "novo.js"), "x"); return pass; }
    return ++reviews === 1 ? pass : fail;
  } });
  await s.input();
  for (let i = 0; i <= MAX_FIXES; i++) await s.turn();
  const report = s.said.at(-1);
  assert.match(report, /limite de 3 correções[\s\S]*Revisões: Review reprovou · QA aprovou/);
  assert.ok(!/Review aprovou/.test(report), "a primeira passada do review não aparece junto com a segunda");
});

test("erro interno da verificação não aprova e, repetido, encerra com relatório", async () => {
  const s = setup({ met: () => { throw new Error("rede caiu\ndetalhe"); } }); await s.input();
  await s.turn();
  assert.match(s.said.at(-1), /Verificação interrompida por erro \(rede caiu\)\. Não aprovado/);
  await s.turn();
  assert.match(s.said.at(-1), /Não aprovado: a verificação falhou duas vezes[\s\S]*Motivo: erro interno da verificação: rede caiu[\s\S]*Próximo passo: rodar de novo/);
  assert.ok(!s.said.some((m) => /✔ Concluído/.test(m)));
});

test("juiz 17/18: diff padrão vem da base mais próxima, com commitado e não commitado juntos", async () => {
  const { defaultDiff, branchBase } = await import("../jev/changes.ts");
  const dir = repo(), git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  const commit = (f, c) => { writeFileSync(join(dir, f), c); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", f); };
  git("branch", "-M", "main");
  assert.equal(defaultDiff(dir), "", "main limpo: vazio");
  git("checkout", "-qb", "develop"); commit("d.js", "develop");
  git("checkout", "-q", "main"); commit("m.js", "main");
  assert.equal(branchBase(dir), null, "branch principal não tem base");
  assert.equal(defaultDiff(dir), "", "main limpo com develop divergente: vazio");
  git("checkout", "-q", "develop"); git("checkout", "-qb", "feat");
  assert.equal(defaultDiff(dir), "", "branch nova sem commit: vazio");
  commit("f.js", "feito");
  const d = defaultDiff(dir);
  assert.match(d, /f\.js[\s\S]*\+feito/);
  assert.ok(!/d\.js|m\.js/.test(d), "nem o develop nem o main entram na entrega do feat");
  writeFileSync(join(dir, "sujo.js"), "x");
  const both = defaultDiff(dir);
  assert.ok(/f\.js/.test(both) && /sujo\.js/.test(both), "commitado e não commitado juntos");
});
