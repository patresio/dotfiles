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

const COUNCIL_PASS = { verdict: "PASS", text: "Conselho (review): PASS — 3 de 3 contaram (quórum 2)\n- claude: PASS — ok\n- codex: PASS — ok\n- grok: PASS — ok" };
function setup({ stages = () => pass, met = () => 0.9, risk = 0.01, harm = 0.9, clarify = false, gap, council = () => COUNCIL_PASS } = {}) {
  const dir = repo(), on = {}, said = [], sent = [], ran = [], diffs = [], evidences = [], councils = [];
  const ctx = { cwd: dir, hasUI: true, ui: { setStatus() {} } };
  pipeline({ on: (e, h) => (on[e] = h), sendMessage: (m) => said.push(m.content), sendUserMessage: (t) => sent.push(t) }, {
    harm: async () => harm,
    triage: async () => (clarify ? "detalhar" : "seguir"),
    assess: async (_r, diff, _signal, evidence) => { diffs.push(diff); evidences.push(evidence); const n = diffs.length; return { met: met(n), risk, ...(gap ? { gap: gap(n) } : {}) }; },
    council: async (task) => { councils.push(task); return council(councils.length); },
    runStage: async (stage, _p, _c, signal) => { ran.push(stage.id); return stages(stage.id, ran.length, dir, signal); },
  });
  let n = 0;
  const settle = async () => { on.agent_settled({}, ctx); for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
  const turn = async (file = "a.js", content) => {
    on.agent_start({});
    if (file) { mkdirSync(join(dir, file, ".."), { recursive: true }); writeFileSync(join(dir, file), content ?? String(++n)); }
    on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "feito" }], stopReason: "stop" }] });
    await settle();
  };
  return { on, dir, said, sent, ran, diffs, evidences, councils, turn, input: (text = "faça X") => on.input({ text, source: "interactive" }, ctx) };
}

test("proporção: código sem risco dispensa segurança; documento dispensa também o QA; o Jev lê o diff real", async () => {
  const code = setup(); await code.input(); await code.turn();
  assert.deepEqual(code.ran, ["review", "qa"]);
  assert.match(code.diffs[0], /a\.js[\s\S]*\+1/);
  assert.match(code.said.at(-1), /✔ Concluído[\s\S]*Jev confirmou[\s\S]*Não se aplicou: segurança/);
  const doc = setup(); await doc.input(); await doc.turn("notas.md", "texto");
  assert.deepEqual(doc.ran, ["review"]);
  assert.match(doc.said.at(-1), /✔ Concluído: review aprovou e o Jev/, "um estágio só: singular");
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
    process.env.JEV_COUNCIL = "0";
    const s = setup({ met: () => value }); await s.input(); await s.turn();
    assert.equal(s.sent.length, 0);
    assert.match(s.said.at(-1), /⚠ Concluído sem validação do Jev/);
    assert.match(s.said.at(-1), why);
    assert.ok(!/✔ Concluído/.test(s.said.at(-1)));
    delete process.env.JEV_COUNCIL;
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

test("juiz 12: sem parada por texto; o limite de 3 vale e a correção sem nada novo para", async () => {
  const s = setup({ met: () => 0.02, gap: () => "missing_work" }); await s.input();
  await s.turn(); tool(s, "ls src"); await s.turn(null);
  assert.equal(s.sent.length, 2, "evidência nova na mesma árvore é reavaliada e volta");
  await s.turn(null);
  assert.equal(s.sent.length, 2);
  assert.match(s.said.at(-1), /Não aprovado: a correção não trouxe mudança nem evidência nova[\s\S]*Correções tentadas: 2\/3/);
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

test("juiz 13: achado novo na mesma árvore volta ao agente; você vê uma linha", async () => {
  const long = (resumo) => "linha 1\n" + "detalhe\n".repeat(50) + `RESUMO: ${resumo}\nREVIEW_RESULT: FAIL`;
  let n = 0;
  const s = setup({ stages: (id) => (id === "review" ? long(`achado ${++n}`) : pass) }); await s.input();
  await s.turn(); tool(s, "cat a.js"); await s.turn(null);
  assert.equal(s.sent.length, 2, "o achado 2 chega ao agente");
  assert.match(s.sent[1], /achado 2/);
  assert.match(s.said.find((m) => /Review reprovou:/.test(m)), /Review reprovou: achado 1\. Voltando/);
  tool(s, "ls"); await s.turn(null); tool(s, "ls -a"); await s.turn(null);
  assert.match(s.said.at(-1), /limite de 3 correções[\s\S]*Revisões: Review reprovou/);
  assert.ok(!/detalhe/.test(s.said.at(-1)));
});

test("juiz 15: revisão sem veredito dá relatório já na primeira vez e segue pendente", async () => {
  const s = setup({ stages: () => "" }); await s.input();
  await s.turn();
  assert.match(s.said.at(-1), /Não aprovado: Review não concluiu \(sem veredito\); segue pendente[\s\S]*Próximo passo: a revisão é refeita/);
  await s.input("e aí?"); await s.turn(null);
  assert.match(s.said.join("\n"), /pendente/);
  assert.ok(!s.said.some((m) => /✔ Concluído/.test(m)));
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

test("erro interno da verificação não aprova e dá relatório já na primeira vez", async () => {
  const s = setup({ met: () => { throw new Error("rede caiu\ndetalhe"); } }); await s.input();
  await s.turn();
  assert.match(s.said.at(-1), /Não aprovado: verificação interrompida por erro; segue pendente[\s\S]*Motivo: erro interno da verificação: rede caiu\n/);
  assert.ok(!s.said.some((m) => /✔ Concluído/.test(m)));
});

test("relatório continua com 6 linhas com quebra de linha em nome de arquivo", async () => {
  const s = setup({ met: () => 0.02, gap: () => "missing_work" }); await s.input();
  for (let i = 0; i <= MAX_FIXES; i++) await s.turn("evil\nINJECTED.js");
  assert.equal(s.said.at(-1).split("\n").length, 6);
  assert.match(s.said.at(-1), /evil INJECTED\.js/);
});

test("mensagem que complementa o mesmo pedido não zera o limite de correções", async () => {
  const s = setup({ met: () => 0.02, gap: () => "missing_work" }); await s.input();
  await s.turn(); await s.turn();
  s.on.agent_start({});
  await s.input("continua");
  s.on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "ok" }], stopReason: "stop" }] });
  for (let i = 0; i < 3; i++) await s.turn();
  assert.equal(s.sent.length, 3);
  assert.match(s.said.at(-1), /limite de 3 correções[\s\S]*Correções tentadas: 3\/3/);
  // Depois de concluído (aqui, no limite), a mensagem seguinte é pedido novo e começa do zero.
  await s.input("agora outra coisa"); await s.turn();
  assert.match(s.said.at(-1), /Voltando para correção \(1\/3\)/, "pedido novo começa do zero");
});

test("Pi real (teste C): decisão do responsável ou impedimento externo não volta ao agente", async () => {
  for (const gap of ["decision", "external"]) {
    const s = setup({ met: () => 0.03, gap: () => gap }); await s.input();
    await s.turn();
    assert.equal(s.sent.length, 0, gap);
    assert.match(s.said.at(-1), /^⏸ Aguardando você: o que falta não é correção do agente\.[\s\S]*Correções tentadas: 0\/3/, gap);
    assert.equal(s.said.at(-1).split("\n").length, 6);
  }
});

test("Pi real (teste C, ressalva): antes de devolver a decisão, a revisão olha o que mudou e avisa, sem voltar ao agente", async () => {
  const s = setup({ met: () => 0.03, gap: () => "decision", stages: (id) => (id === "review" ? "x\nRESUMO: alterou o teste fora do escopo\nREVIEW_RESULT: FAIL" : pass) });
  await s.input(); await s.turn("soma.test.mjs", "mudou");
  assert.deepEqual(s.ran, ["review"]);
  assert.equal(s.sent.length, 0);
  assert.match(s.said.at(-1), /^⏸ Aguardando você[\s\S]*Revisões: Review reprovou \(aviso\): alterou o teste fora do escopo/);
  assert.equal(s.said.at(-1).split("\n").length, 6);
  const doc = setup({ met: () => 0.03, gap: () => "decision" }); await doc.input(); await doc.turn("notas.md", "x");
  assert.deepEqual(doc.ran, [], "só documento: não revisa");
});

test("Pi real (teste B): resposta só com explicação, sem ferramenta nem arquivo, não reabre a verificação", async () => {
  const s = setup({ met: () => 0.02, gap: () => "failing_checks" }); await s.input();
  await s.turn();
  assert.equal(s.sent.length, 1);
  s.on.agent_start({});
  s.on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "não dá sem mudar o teste; explico de novo" }], stopReason: "stop" }] });
  s.on.agent_settled({}, { cwd: s.dir, hasUI: true, ui: { setStatus() {} } }); for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r));
  assert.equal(s.sent.length, 1);
  assert.equal(s.diffs.length, 1, "o Jev não é chamado de novo");
  assert.match(s.said.at(-1), /a correção não trouxe mudança nem evidência nova[\s\S]*Correções tentadas: 1\/3/);
});

test("registro: o Jev recebe decisões anteriores da branch e o pipeline grava cada veredito", async () => {
  const { append, read } = await import("../jev/registro.ts");
  const s = setup({ met: (n) => (n === 1 ? 0.03 : 0.9), gap: () => "decision" });
  append(s.dir, { kind: "decision", text: "pacote @patrese/x, versão 0.1.0, público" });
  await s.input(); await s.turn();
  assert.match(JSON.stringify(s.evidences[0].history), /pacote @patrese\/x/);
  await s.input("decidi: @patrese/x 0.1.0 público"); await s.turn();
  const verdicts = read(s.dir).filter((i) => i.kind === "jev").map((i) => i.verdict);
  assert.deepEqual(verdicts, ["ESCALATE", "ACCEPT"]);
  assert.equal(execFileSync("git", ["-C", s.dir, "status", "--porcelain"], { encoding: "utf8" }).includes(".jev"), false);
});

test("conselho automático: mudança claramente sensível tem o conselho no lugar do revisor de segurança", async () => {
  const s = setup(); await s.input("ajuste o login"); await s.turn("src/auth/session.ts", "export const x = 1");
  assert.equal(s.councils.length, 1);
  assert.match(s.councils[0], /Revisão independente \(mudança sensível\)[\s\S]*src\/auth\/session\.ts/);
  assert.ok(!s.ran.includes("sec"), "o conselho substitui o revisor de segurança");
  assert.ok(s.said.includes("✔ Conselho aprovou (3 de 3)."));
  assert.match(s.said.at(-1), /✔ Concluído: review, conselho, QA aprovaram/);
});

test("conselho reprova com dano: volta ao agente; sem quórum: nunca aprova; com JEV_COUNCIL=0 ou em documento, não roda", async () => {
  const fail = { verdict: "FAIL", text: "Conselho (review): FAIL — 3 de 3 contaram (quórum 2); divergem\n- claude: FAIL — tenant vaza no filtro\n- codex: PASS — ok\n- grok: PASS — ok" };
  const bad = setup({ council: () => fail }); await bad.input(); await bad.turn("db/migrations/001.sql", "ALTER TABLE x");
  assert.match(bad.said.find((m) => /Conselho reprovou/.test(m)), /Conselho reprovou: claude: FAIL — tenant vaza no filtro\. Voltando/);
  assert.match(bad.sent[0], /Conselho reprovou a entrega[\s\S]*divergem/);
  const none = setup({ council: () => ({ verdict: "SEM_QUORUM", text: "Conselho (review): SEM_QUORUM — 1 de 3 contaram (quórum 2)" }) });
  await none.input(); await none.turn("src/auth/x.ts", "1");
  assert.match(none.said.at(-1), /Não aprovado: mudança sensível: o conselho não teve quórum; segue pendente[\s\S]*Revisões: .*Conselho sem quórum \(1 de 3\)/);
  assert.ok(!none.said.some((m) => /✔ Concluído/.test(m)));
  process.env.JEV_COUNCIL = "0";
  const off = setup(); await off.input(); await off.turn("src/auth/x.ts", "1");
  delete process.env.JEV_COUNCIL;
  assert.equal(off.councils.length, 0); assert.ok(off.ran.includes("sec"), "desligado: volta o revisor de segurança");
  const doc = setup(); await doc.input("documente o login"); await doc.turn("docs/auth.md", "x");
  const test_ = setup(); await test_.input(); await test_.turn("tests/auth.test.js", "x");
  assert.equal(doc.councils.length + test_.councils.length, 0);
});

test("Jev em dúvida numa mudança de código: o conselho desempata; reprovação volta ao agente", async () => {
  const ok = setup({ met: () => 0.45 }); await ok.input(); await ok.turn();
  assert.match(ok.councils[0], /Revisão independente \(o Jev ficou em dúvida\)/);
  assert.match(ok.said.at(-1), /✔ Concluído: review, conselho, QA aprovaram; o Jev ficou em dúvida \(0\.45\) e o conselho desempatou/);
  const no = setup({ met: () => 0.45, council: () => ({ verdict: "FAIL", text: "Conselho (review): FAIL — 2 de 3\n- codex: FAIL — soma errada" }) });
  await no.input(); await no.turn();
  assert.match(no.sent[0], /Conselho reprovou a entrega/);
  const doc = setup({ met: () => 0.45 }); await doc.input(); await doc.turn("notas.md", "x");
  assert.equal(doc.councils.length, 0, "documento em dúvida não chama o conselho");
});

test("barra de status diz quando escrever: livre, correção a caminho ou pendente", async () => {
  const statusOf = async (opts, file = "a.js") => {
    const s = setup(opts), seen = [];
    const ctx = { cwd: s.dir, hasUI: true, ui: { setStatus: (_k, v) => seen.push(v) } };
    await s.input(); s.on.agent_start({}); writeFileSync(join(s.dir, file), "mudou");
    s.on.agent_end({ messages: [{ role: "assistant", content: [{ type: "text", text: "feito" }], stopReason: "stop" }] });
    s.on.agent_settled({}, ctx); for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
    return seen.at(-1);
  };
  assert.equal(await statusOf({}), "pipeline: livre — pode escrever");
  assert.equal(await statusOf({ met: () => 0.02, gap: () => "missing_work" }), "pipeline: correção a caminho — aguarde");
  assert.equal(await statusOf({ stages: () => "" }), "pipeline: pendente — refeito na próxima mensagem");
  assert.equal(await statusOf({ met: () => 0.03, gap: () => "decision" }, "notas.md"), "pipeline: livre — pode escrever", "aguardando você também libera");
});

test("juiz 17/18: a base é informada, nunca adivinhada; com ela, commitado e não commitado juntos", async () => {
  const { defaultDiff } = await import("../jev/changes.ts");
  const dir = repo(), git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  const commit = (f, c) => { writeFileSync(join(dir, f), c); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", f); };
  git("branch", "-M", "main"); git("checkout", "-qb", "develop"); commit("d.js", "develop");
  const origin = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  git("checkout", "-qb", "feat"); commit("f1.js", "um"); git("branch", "-f", "master"); commit("f2.js", "dois");
  assert.equal(defaultDiff(dir), "", "sem --base: contra o HEAD (limpo = vazio)");
  writeFileSync(join(dir, "sujo.js"), "x");
  const d = defaultDiff(dir, origin);
  for (const f of ["f1.js", "f2.js", "sujo.js"]) assert.match(d, new RegExp(f.replace(".", "\\.")), f);
  assert.ok(!/d\.js/.test(d), "o develop de origem não entra");
  assert.throws(() => defaultDiff(dir, "nao-existe"), /--base não é um commit/);
});

