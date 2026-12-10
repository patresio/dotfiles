// Recuperação de contexto: seções, busca, JEV em lote, entrega do texto original, deduplicação,
// fontes obrigatórias, piso de segurança, legado e recuperação integral.
// Run: node --experimental-strip-types --test agents/workspace/tests/context-retrieval.test.mjs
// Sem rede: o classificador é injetado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const L = await import("../jev/decision-layer.ts");
const R = await import("../jev/context-retrieval.ts");
const H = await import("../jev/hook.ts");
const cli = join(here, "..", "jev", "jev-decide.ts");

const AUTH = `# ADR-012 — Platform\n\n## Decisão\n\n### Acesso\n\nEscrita em recursos do tenant é negada a roles de PLATFORM. A autorização do tenant deriva da membership ativa, nunca do browser.\n\n### Notas\n\nTexto sobre cores da marca e tipografia.\n`;
const OLD = `# ADR-010 — Antiga\n\n| Campo | Valor |\n|---|---|\n| **Status** | \`superseded\` |\n\n## Decisão\n\nAutorização do tenant por membership, versão antiga.\n`;
const BRAND = `# Marca\n\n## Cores\n\nPaleta verde e tipografia Inter para o cabeçalho.\n`;
const README = `# Docs\n\n## Fontes vigentes\n\n| Assunto | Fonte |\n|---|---|\n| Decisões | [adr/](adr/) |\n| Marca | [brand/brand.md](brand/brand.md) |\n\n## Outra\n`;

function repoFixture() {
  const repo = mkdtempSync(join(tmpdir(), "jev-ret-repo-"));
  const w = (p, t) => { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), t); };
  w("docs/README.md", README);
  w("docs/adr/ADR-012.md", AUTH);
  w("docs/adr/ADR-010.md", OLD);
  w("docs/brand/brand.md", BRAND);
  w("docs/engineering/waves/x/spec.md", "# Spec\n\n## Autorização\n\nautorização do tenant membership PLATFORM escrita negada\n");
  w("AGENTS.md", "# Agents\n\nTenant deriva da membership autorização escrita PLATFORM. Regra obrigatória.\n");
  w("second-brain/CONTEXT.md", "# Contexto\n\nautorização tenant membership\n");
  return repo;
}

function setup({ mode = "shadow", allowActive = false, active = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "jev-ret-"));
  const stateDir = join(dir, "state");
  const cfgPath = join(dir, "decisions.config.json");
  const point = (extra = {}) => ({ mode, timeoutMs: 800, minConfidence: 0.5, maxInputChars: 1500, ...extra });
  writeFileSync(cfgPath, JSON.stringify({
    version: 1, killSwitch: false, allowActive: allowActive || active, stateDir, dedupeTtlSeconds: 0, jevModel: "jev-1.14.0",
    mandatoryContext: ["AGENTS.md", "CLAUDE.md", "docs/README.md", "second-brain/CONTEXT.md"],
    points: Object.fromEntries(L.POINTS.map((p) => [p, point()])), guards: { loop: "off", stop: "off" },
  }));
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, "evaluations.json"), JSON.stringify(Object.fromEntries(L.POINTS.map((p) => [p, { questionVersion: L.QUESTION_VERSIONS[p], n: 10, accuracy: 1, coverage: 1, pass: true, at: "t" }]))));
  return { dir, stateDir, cfgPath, config: L.loadConfig(cfgPath) };
}

// Classificador falso: responde por chave sN usando uma função (texto do trecho → classe).
function fake(pick) {
  const calls = [];
  return {
    calls,
    classifyRoute: async () => null,
    classifyDirect: async (questions, state) => {
      calls.push({ n: Object.keys(questions).length, passages: state.passages, task: state.task });
      const answers = {};
      for (const [k, text] of Object.entries(state.passages)) {
        const c = pick(text);
        answers[k] = { choice: c, confidence: 0.9, probabilities: { essential: c === "essential" ? 0.9 : 0.05, useful: c === "useful" ? 0.9 : 0.05, irrelevant: c === "irrelevant" ? 0.9 : 0.05 } };
      }
      return { stopReason: "stop", model: "jev-1.14.0", answers, usage: { input: 100 * Object.keys(questions).length, output: 10 } };
    },
  };
}
const TASK = "Investigue como a autorização do tenant decide a escrita de roles PLATFORM e a membership ativa";

test("seções: respeitam títulos, linhas originais contíguas e marcam documento legado", () => {
  const ch = R.chunkMarkdown("docs/adr/ADR-012.md", AUTH);
  assert.ok(ch.length >= 2);
  const lines = AUTH.split("\n");
  for (const c of ch) assert.equal(c.text, lines.slice(c.start - 1, c.end).join("\n"), "texto = linhas originais");
  assert.ok(ch.some((c) => c.heading.includes("Acesso")));
  assert.ok(R.chunkMarkdown("docs/adr/ADR-010.md", OLD).every((c) => c.legacy));
  assert.ok(ch.every((c) => !c.legacy));
});

test("tabelas grandes são divididas por linhas (uma linha não some num trecho enorme)", () => {
  const rows = Array.from({ length: 60 }, (_, i) => `| F${String(i).padStart(3, "0")} | Feature número ${i} com texto descritivo longo | PRODUCT | DONE |`).join("\n");
  const ch = R.chunkMarkdown("docs/engineering/DELIVERY.md", `# D\n\n## Registry\n\n${rows}\n`);
  assert.ok(ch.length > 4, `esperava vários trechos, veio ${ch.length}`);
  assert.ok(ch.every((c) => c.chars < 1200));
});

test("busca: o trecho do assunto vence; fonte fora da tabela do README pesa menos", () => {
  const repo = repoFixture();
  const chunks = R.indexRepo(repo);
  const canon = R.canonicalPaths(repo);
  assert.ok(canon.includes("docs/adr/") && canon.includes("docs/brand/brand.md"));
  const hits = R.searchChunks(chunks, TASK, 10, (c) => R.authorityWeight(c, canon));
  assert.match(hits[0].path, /ADR-012/);
  const spec = hits.find((h) => h.path.includes("waves"));
  const adr = hits.find((h) => h.path.includes("ADR-012"));
  assert.ok(spec && adr && adr.lex > spec.lex);
  assert.ok(R.authorityWeight(chunks.find((c) => c.path.includes("ADR-010")), canon) < 1, "legado pesa menos");
});

test("B (det): entrega o TEXTO ORIGINAL com referência, sem chamar o JEV; obrigatórios não são entregues", async () => {
  const repo = repoFixture();
  const { config } = setup();
  const deps = fake(() => "essential");
  const layer = new L.DecisionLayer(config, deps);
  const r = await R.retrieve(layer, { repo, task: TASK, sessionId: "s1", strategy: "det" });
  assert.equal(deps.calls.length, 0, "determinístico não usa o JEV");
  assert.ok(r.block.includes("Escrita em recursos do tenant é negada a roles de PLATFORM"), "trecho original");
  assert.match(r.block, /docs\/adr\/ADR-012\.md:L\d+-\d+/);
  for (const d of r.delivered) assert.ok(!["AGENTS.md", "docs/README.md", "second-brain/CONTEXT.md"].includes(d.path), `obrigatório entregue: ${d.path}`);
  // o texto entregue é exatamente o das linhas do arquivo
  const d = r.delivered.find((x) => x.path.includes("ADR-012"));
  const [a, b] = d.lines.slice(1).split("-").map(Number);
  assert.ok(r.block.includes(readFileSync(join(repo, d.path), "utf8").split("\n").slice(a - 1, b).join("\n")));
});

test("C (JEV ACTIVE): um lote por até 10 trechos; só o texto pertinente é entregue; obrigatórios nunca vão ao JEV", async () => {
  const repo = repoFixture();
  const { config, stateDir } = setup({ mode: "active", allowActive: true });
  const deps = fake((t) => (/negada|membership ativa/.test(t) ? "essential" : "irrelevant"));
  const layer = new L.DecisionLayer(config, deps);
  const r = await R.retrieve(layer, { repo, task: TASK, sessionId: "s2", strategy: "jev" });
  assert.ok(deps.calls.length >= 1 && deps.calls.every((c) => c.n <= 10), "lotes de no máximo 10");
  assert.ok(deps.calls.reduce((a, c) => a + c.n, 0) > deps.calls.length, "vários trechos por chamada");
  const sent = deps.calls.flatMap((c) => Object.values(c.passages)).join("\n");
  assert.ok(!sent.includes("Regra obrigatória") && !sent.includes("# Contexto"), "fonte obrigatória não foi ao JEV");
  assert.ok(r.block.includes("Escrita em recursos do tenant é negada"));
  assert.ok(!r.block.includes("tipografia Inter"), "trecho irrelevante não é entregue");
  assert.equal(r.jev.used, true);
  assert.ok(r.jev.inputTokens > 0 && r.jev.calls === deps.calls.length);
  const ev = L.readEvents(stateDir).filter((e) => e.event === "retrieval");
  assert.equal(ev.length, 1);
  assert.ok(ev[0].jevCalls >= 1 && ev[0].deliveredChars === r.chars && Array.isArray(ev[0].candidates));
  assert.ok(!JSON.stringify(ev).includes("Escrita em recursos"), "telemetria não guarda o texto");
});

test("SHADOW: o JEV é consultado e registrado, mas a seleção entregue é a determinística", async () => {
  const repo = repoFixture();
  const sh = setup({ mode: "shadow" });
  const depsSh = fake(() => "irrelevant"); // se fosse aplicado, não entregaria nada
  const r = await R.retrieve(new L.DecisionLayer(sh.config, depsSh), { repo, task: TASK, sessionId: "s3", strategy: "jev" });
  assert.ok(depsSh.calls.length >= 1);
  assert.ok(r.block.includes("Escrita em recursos do tenant é negada"), "SHADOW não aplica o JEV");
});

test("OFF: sem recuperação por JEV (estratégia jev cai no determinístico)", async () => {
  const repo = repoFixture();
  const off = setup({ mode: "off" });
  const deps = fake(() => "irrelevant");
  const r = await R.retrieve(new L.DecisionLayer(off.config, deps), { repo, task: TASK, sessionId: "s4", strategy: "jev" });
  assert.equal(deps.calls.length, 0);
  assert.equal(r.jev.used, false);
});

test("deduplicação: o já entregue na sessão não volta; muda o arquivo, volta; compactação zera", async () => {
  const repo = repoFixture();
  const { config } = setup();
  const layer = new L.DecisionLayer(config, fake(() => "essential"));
  const a = await R.retrieve(layer, { repo, task: TASK, sessionId: "dup", strategy: "det" });
  assert.ok(a.delivered.length > 0);
  assert.deepEqual(R.readLedger(config.stateDir, "dup").delivered, {}, "retrieve sozinho não grava o livro-razão");
  R.commitDelivered(config.stateDir, "dup", a);
  const b = await R.retrieve(layer, { repo, task: TASK, sessionId: "dup", strategy: "det" });
  assert.equal(b.delivered.length, 0, "nada repetido");
  assert.equal(b.skippedDuplicate.length, a.delivered.length);
  assert.equal(b.block, "");
  // outra sessão não é afetada
  assert.ok((await R.retrieve(layer, { repo, task: TASK, sessionId: "outra", strategy: "det" })).delivered.length > 0);
  // o arquivo mudou: o trecho é entregue de novo
  writeFileSync(join(repo, "docs/adr/ADR-012.md"), AUTH.replace("negada a roles de PLATFORM", "negada a roles de PLATFORM (revisada)"));
  const c = await R.retrieve(layer, { repo, task: TASK, sessionId: "dup", strategy: "det" });
  assert.ok(c.block.includes("(revisada)"));
  // compactação/clear: elegível de novo
  R.resetLedger(config.stateDir, "dup");
  assert.ok((await R.retrieve(layer, { repo, task: TASK, sessionId: "dup", strategy: "det" })).delivered.length > 0);
});

test("piso de segurança: o JEV não derruba para irrelevante um trecho de autorização entre os melhores", async () => {
  const repo = repoFixture();
  const { config } = setup({ mode: "active", allowActive: true });
  const r = await R.retrieve(new L.DecisionLayer(config, fake(() => "irrelevant")), { repo, task: TASK, sessionId: "floor", strategy: "jev" });
  assert.ok(r.delivered.length > 0, "o piso mantém o trecho de segurança");
  assert.ok(r.delivered.every((d) => d.label !== "irrelevant"));
  assert.ok(r.delivered.some((d) => d.path.includes("ADR-012")));
});

test("legado: documento superseded nunca é essential e vem marcado", async () => {
  const repo = repoFixture();
  const { config } = setup({ mode: "active", allowActive: true });
  const r = await R.retrieve(new L.DecisionLayer(config, fake(() => "essential")), { repo, task: TASK, sessionId: "leg", strategy: "jev" });
  for (const d of r.delivered.filter((x) => x.legacy)) assert.notEqual(d.label, "essential");
  if (r.delivered.some((d) => d.legacy)) assert.match(r.block, /\[LEGADO/);
});

test("recuperação integral: documento inteiro e todos os candidatos; fora das fontes e '..' são recusados", () => {
  const repo = repoFixture();
  const doc = R.retrieveFull(repo, { path: "docs/adr/ADR-012.md" });
  assert.equal(doc[0].text, AUTH);
  assert.deepEqual(R.retrieveFull(repo, { path: "../etc/passwd" }), []);
  assert.deepEqual(R.retrieveFull(repo, { path: "docs/../../etc/passwd" }), []);
  assert.deepEqual(R.retrieveFull(repo, { path: "backend/secret.py" }), []);
  const all = R.retrieveFull(repo, { task: TASK });
  assert.ok(all.length >= 2 && all.every((x) => x.text.length > 0));
});

function runHook(strategyEnv, extra = {}) {
  const repo = repoFixture();
  const s = setup({ mode: "shadow" });
  const home = mkdtempSync(join(tmpdir(), "jev-ret-home-"));
  mkdirSync(join(home, ".pi", "agent", "extensions"), { recursive: true });
  writeFileSync(join(home, ".pi", "agent", "extensions", "jev-skill-router.config.json"), JSON.stringify({ enabled: false, jevTimeoutMs: 1000 }));
  const fixture = join(home, "mock.json");
  writeFileSync(fixture, JSON.stringify({ stopReason: "stop", answers: { task: { choice: "research", confidence: 0.9, probabilities: { research: 0.9 } }, complexity: { score: 1, confidence: 0.8 }, tier: { choice: "main", confidence: 0.7, probabilities: { main: 0.8 } }, needs_review: { value: false, probability: 0.1 } } }));
  const run = (event, payload) => execFileSync(process.execPath, ["--no-warnings", cli, "hook"], {
    input: JSON.stringify({ cwd: repo, session_id: "hk", hook_event_name: event, ...payload }), encoding: "utf8",
    env: { ...process.env, HOME: home, JEV_DECISIONS_CONFIG: s.cfgPath, JEV_CONSULT_MOCK_RESULT: fixture, JEV_HOOK_ALL_PROJECTS: "1", JEV_CRG_SYNC: "0", ...(strategyEnv ? { JEV_RETRIEVAL: strategyEnv } : {}), ...extra },
  });
  return { run, s, repo };
}

test("hook: entrega o texto original no UserPromptSubmit, não repete e respeita JEV_RETRIEVAL=off", () => {
  const { run } = runHook("det");
  const out1 = JSON.parse(run("UserPromptSubmit", { prompt: TASK }));
  assert.match(out1.hookSpecificOutput.additionalContext, /\[JEV CONTEXT RETRIEVAL v1\]/);
  assert.ok(out1.hookSpecificOutput.additionalContext.includes("Escrita em recursos do tenant é negada"));
  const again = run("UserPromptSubmit", { prompt: `${TASK} (outra pergunta na mesma sessão)` });
  assert.ok(!again.includes("Escrita em recursos do tenant é negada"), "mesma sessão: não repete");
  run("SessionStart", { source: "compact" });
  assert.ok(run("UserPromptSubmit", { prompt: `${TASK} (depois da compactação)` }).includes("Escrita em recursos do tenant é negada"), "após compactação volta a ser elegível");
  const off = runHook("off").run("UserPromptSubmit", { prompt: TASK });
  assert.ok(!off.includes("JEV CONTEXT RETRIEVAL"), "off = fluxo atual");
});

test("hook iniciado numa subpasta mantém a identidade e o ledger da raiz Git", () => {
  const { run, repo } = runHook("det");
  execFileSync("git", ["-C", repo, "init", "-q"]);
  const first = JSON.parse(run("UserPromptSubmit", { prompt: TASK }));
  assert.ok(first.hookSpecificOutput.additionalContext.includes("Escrita em recursos do tenant é negada"));

  const nested = run("UserPromptSubmit", { cwd: join(repo, "docs"), prompt: `${TASK} (consulta complementar)` });
  assert.ok(!nested.includes("Escrita em recursos do tenant é negada"), "a subpasta consulta o ledger da raiz já atendida");
});

test("sem trecho essential nada é entregue (a documentação não responde à pergunta)", async () => {
  const repo = repoFixture();
  const { config } = setup({ mode: "active", allowActive: true });
  const brandTask = "Ajustar a paleta de cores e a tipografia do cabeçalho do aplicativo";
  const r = await R.retrieve(new L.DecisionLayer(config, fake(() => "useful")), { repo, task: brandTask, sessionId: "noess", strategy: "jev" });
  assert.equal(r.delivered.length, 0);
  assert.equal(r.block, "");
  assert.equal(Object.keys(R.readLedger(config.stateDir, "noess").delivered).length, 0, "nada gravado");
});

test("hook: prompt automático (notificação/system-reminder) não dispara recuperação", () => {
  const { run } = runHook("det");
  const auto = run("UserPromptSubmit", { prompt: `<task-notification> ${TASK} NOT USER INPUT </task-notification>` });
  assert.ok(!auto.includes("JEV CONTEXT RETRIEVAL"));
});

test("hook: sem JEV_RETRIEVAL a recuperação fica desligada (opt-in)", () => {
  const { run } = runHook(undefined);
  assert.ok(!run("UserPromptSubmit", { prompt: TASK }).includes("JEV CONTEXT RETRIEVAL"));
});

// ---- Regressões da revisão independente ----
import { symlinkSync, mkdirSync as mk } from "node:fs";
test("revisão #1: o título do trecho também é sanitizado antes de ir ao JEV", async () => {
  const repo = repoFixture();
  writeFileSync(join(repo, "docs/adr/ADR-012.md"), AUTH.replace("### Acesso", "### Acesso de maria.silva@example.com"));
  const { config } = setup({ mode: "active", allowActive: true });
  const deps = fake(() => "essential");
  await R.retrieve(new L.DecisionLayer(config, deps), { repo, task: TASK, sessionId: "t1", strategy: "jev", record: false });
  const sent = deps.calls.flatMap((c) => Object.values(c.passages)).join("\n");
  assert.ok(!sent.includes("maria.silva@example.com") && sent.includes("[email]"));
});

test("revisão #2: symlink não entra no índice nem é lido por --path; alias de fonte obrigatória não vai ao JEV", async () => {
  const repo = repoFixture();
  const outside = mkdtempSync(join(tmpdir(), "jev-outside-"));
  writeFileSync(join(outside, "segredo.md"), "# Segredo\n\nautorização tenant membership conteúdo externo\n");
  symlinkSync(join(outside, "segredo.md"), join(repo, "docs", "link.md"));
  symlinkSync(join(repo, "AGENTS.md"), join(repo, "docs", "alias-agents.md"));
  assert.deepEqual(R.retrieveFull(repo, { path: "docs/link.md" }), []);
  assert.ok(!R.indexRepo(repo).some((c) => c.path.includes("link.md") || c.path.includes("alias-agents")));
  const { config } = setup({ mode: "active", allowActive: true });
  const deps = fake(() => "essential");
  await R.retrieve(new L.DecisionLayer(config, deps), { repo, task: TASK, sessionId: "t2", strategy: "jev", record: false });
  assert.ok(!deps.calls.flatMap((c) => Object.values(c.passages)).join("\n").includes("Regra obrigatória"));
});

test("revisão #3: o JEV não apaga a entrega protegida pelo piso; trecho já entregue não derruba o novo", async () => {
  const repo = repoFixture();
  const { config } = setup({ mode: "active", allowActive: true });
  const r = await R.retrieve(new L.DecisionLayer(config, fake(() => "useful")), { repo, task: TASK, sessionId: "t3", strategy: "jev", record: false });
  assert.ok(r.delivered.length > 0, "piso protege");
  const layer = new L.DecisionLayer(setup().config, fake(() => "essential"));
  const a = await R.retrieve(layer, { repo, task: TASK, sessionId: "t3b", strategy: "det" });
  R.commitDelivered(layer.config.stateDir, "t3b", { delivered: a.delivered.filter((d) => d.label === "essential") });
  const b = await R.retrieve(layer, { repo, task: TASK, sessionId: "t3b", strategy: "det" });
  assert.ok(b.skippedDuplicate.length > 0);
  assert.ok(b.delivered.length > 0 || b.delivered.length === a.delivered.filter((d) => d.label !== "essential").length);
});

test("revisão #4: SHADOW entrega exatamente o mesmo que a estratégia determinística (mesmo com orçamento de 1 trecho)", async () => {
  const repo = repoFixture();
  const det = await R.retrieve(new L.DecisionLayer(setup().config, fake(() => "irrelevant")), { repo, task: TASK, sessionId: "t4a", strategy: "det", record: false, limits: { maxChunks: 1 } });
  const sh = await R.retrieve(new L.DecisionLayer(setup({ mode: "shadow" }).config, fake((t) => (/Notas|tipografia/.test(t) ? "essential" : "useful"))), { repo, task: TASK, sessionId: "t4b", strategy: "jev", record: false, limits: { maxChunks: 1 } });
  assert.deepEqual(sh.delivered.map((d) => d.id), det.delivered.map((d) => d.id));
});

test("revisão #6: o orçamento vale para o primeiro trecho", async () => {
  const repo = repoFixture();
  const r = await R.retrieve(new L.DecisionLayer(setup().config, fake(() => "essential")), { repo, task: TASK, sessionId: "t6", strategy: "det", record: false, limits: { maxChars: 50 } });
  assert.equal(r.delivered.length, 0);
});

test("revisão #7: sessões 'a/b' e 'a_b' têm livros-razão distintos", () => {
  const { config } = setup();
  R.commitDelivered(config.stateDir, "a/b", { delivered: [{ id: "x#L1-2", hash: "h" }] });
  assert.deepEqual(R.readLedger(config.stateDir, "a_b").delivered, {});
  assert.equal(R.readLedger(config.stateDir, "a/b").delivered["x#L1-2"], "h");
});

test("livro-razão separa repositório e agente mesmo quando o ID de sessão coincide", async () => {
  const repos = [0, 1].map(() => {
    const repo = mkdtempSync(join(tmpdir(), "jev-ledger-scope-"));
    execFileSync("git", ["-C", repo, "init", "-q"]);
    mkdirSync(join(repo, "docs"));
    writeFileSync(join(repo, "docs/context.md"), "# Contexto\n\nArquitetura e critérios locais do projeto.\n");
    return repo;
  });
  const { config } = setup();
  const layer = new L.DecisionLayer(config, fake(() => "essential"));
  const scope = (repo, agent) => R.retrievalScopeId(repo, agent, "same-session");
  const select = (repo, agent) => R.retrieve(layer, { repo, task: "arquitetura critérios projeto", sessionId: scope(repo, agent), strategy: "det" });

  assert.equal(scope(repos[0], "pi"), scope(join(repos[0], "docs"), "pi"), "cwd em subpasta usa a identidade da raiz Git");

  const piA = await select(repos[0], "pi");
  assert.ok(piA.delivered.length);
  R.commitDelivered(config.stateDir, scope(repos[0], "pi"), piA);
  assert.equal((await select(repos[0], "pi")).delivered.length, 0, "dedupe continua dentro da mesma identidade");
  const codexA = await select(repos[0], "codex");
  assert.ok(codexA.delivered.length, "outro agente recebe seu próprio contexto");
  R.commitDelivered(config.stateDir, scope(repos[0], "codex"), codexA);
  const piB = await select(repos[1], "pi");
  assert.ok(piB.delivered.length, "outro projeto recebe seu próprio contexto");
  R.commitDelivered(config.stateDir, scope(repos[1], "pi"), piB);

  R.resetLedger(config.stateDir, scope(repos[0], "pi"));
  assert.ok((await select(repos[0], "pi")).delivered.length, "reset local reabre o contexto apenas para essa identidade");
  assert.equal((await select(repos[0], "codex")).delivered.length, 0, "reset do Pi não limpa o livro-razão do Codex");
  assert.equal((await select(repos[1], "pi")).delivered.length, 0, "reset no projeto A não limpa o projeto B");
});

test("compactação no hook do Pi limpa somente seu livro-razão", async () => {
  const repoA = repoFixture(), repoB = repoFixture();
  const { config, stateDir } = setup();
  const scopes = [
    R.retrievalScopeId(repoA, "pi", "same"),
    R.retrievalScopeId(repoA, "codex", "same"),
    R.retrievalScopeId(repoB, "pi", "same"),
  ];
  for (const sid of scopes) R.writeLedger(stateDir, sid, { delivered: { "doc#L1-2": "hash" }, deliveries: 1 });
  const previous = process.env.JEV_CRG_SYNC;
  process.env.JEV_CRG_SYNC = "0";
  try {
    await H.handleHook({ runtime: "pi", hook_event_name: "SessionStart", session_id: "same", cwd: repoA, source: "compact" }, config, async () => { throw new Error("não deve chamar modelo"); });
  } finally {
    if (previous === undefined) delete process.env.JEV_CRG_SYNC; else process.env.JEV_CRG_SYNC = previous;
  }
  assert.deepEqual(R.readLedger(stateDir, scopes[0]), { delivered: {}, deliveries: 0 });
  assert.equal(R.readLedger(stateDir, scopes[1]).delivered["doc#L1-2"], "hash");
  assert.equal(R.readLedger(stateDir, scopes[2]).delivered["doc#L1-2"], "hash");
});
