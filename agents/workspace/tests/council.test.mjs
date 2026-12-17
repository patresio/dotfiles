// Conselho com um team-delegate falso: quórum, divergência, indisponíveis, sem quórum nunca aprova, arquivos e registro.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { read } from "../jev/registro.ts";
import { classify, decide, digest } from "../jev/council.ts";

const bin = fileURLToPath(new URL("../bin/team-council", import.meta.url));
function lab() {
  const dir = mkdtempSync(join(tmpdir(), "council-")), git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(dir, "a.js"), "1"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "b");
  const fake = join(dir, "..", `fake-delegate-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  writeFileSync(fake, `#!/usr/bin/env bash
agent="$1"; up=$(printf '%s' "$agent" | tr a-z A-Z)
code_var="FAKE_\${up}_CODE"; body_var="FAKE_\${up}_BODY"
printf '## team-delegate: %s/%s — x\\ncwd: . · duração: 1s\\nartefatos: /tmp/x\\n\\n%b\\n' "$agent" "$2" "\${!body_var:-sem achados\\nREVIEW_RESULT: PASS}"
printf '%s\\n' "$@" > "${dir}/../args-$agent"
exit "\${!code_var:-0}"
`);
  chmodSync(fake, 0o755);
  const run = (args, env = {}) => spawnSync(bin, args, { cwd: dir, encoding: "utf8", env: { ...process.env, TEAM_DELEGATE_BIN: fake, TEAM_DELEGATE_ACTIVE: "", ...env } });
  return { dir, run };
}

test("três aprovam: PASS, arquivos em .jev/council fora do Git e voto no registro", () => {
  const l = lab();
  const r = l.run(["review", "--uncommitted", "--task", "foco em segurança"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Conselho \(review\): PASS — 3 de 3 contaram \(quórum 2\)\n- claude: PASS — sem achados\n- codex: PASS[\s\S]*- grok: PASS[\s\S]*Respostas completas: \.jev\/council\//);
  const runs = readdirSync(join(l.dir, ".jev/council"));
  assert.equal(runs.length, 1);
  for (const f of ["claude.md", "codex.md", "grok.md", "resumo.md"]) assert.ok(existsSync(join(l.dir, ".jev/council", runs[0], f)), f);
  assert.equal(execFileSync("git", ["-C", l.dir, "status", "--porcelain"], { encoding: "utf8" }), "");
  const entry = read(l.dir).at(-1);
  assert.equal(entry.kind, "council"); assert.equal(entry.verdict, "PASS"); assert.equal(entry.members.length, 3);
  const args = readFileSync(join(l.dir, "..", "args-claude"), "utf8");
  assert.match(args, /^claude\nreview\n--cwd\n[\s\S]*--uncommitted\n--task\nfoco em segurança/);
});

test("um reprova: FAIL com divergência; o achado aparece em uma linha", () => {
  const l = lab();
  const r = l.run(["review", "--uncommitted"], { FAKE_CODEX_BODY: "detalhe\nRESUMO: rota sem autorização\nREVIEW_RESULT: FAIL" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL — 3 de 3 contaram \(quórum 2\); divergem[\s\S]*- codex: FAIL — rota sem autorização/);
});

test("fallback: membros indisponíveis contam como motivo; abaixo do quórum nunca aprova", () => {
  const l = lab();
  const one = l.run(["review", "--uncommitted"], { FAKE_GROK_CODE: "4" });
  assert.equal(one.status, 0, "2 de 3 bastam");
  assert.match(one.stdout, /PASS — 2 de 3[\s\S]*- grok: indisponível: sem login/);
  const two = l.run(["review", "--uncommitted"], { FAKE_GROK_CODE: "124", FAKE_CODEX_CODE: "1", FAKE_CODEX_BODY: "Error: usage limit reached (429)" });
  assert.equal(two.status, 7);
  assert.match(two.stdout, /SEM_QUORUM — 1 de 3[\s\S]*- codex: indisponível: cota[\s\S]*- grok: indisponível: tempo esgotado/);
  assert.equal(read(l.dir).at(-1).verdict, "SEM_QUORUM");
  const noVerdict = l.run(["review", "--uncommitted"], { FAKE_CLAUDE_BODY: "respondi sem veredito", FAKE_GROK_CODE: "5" });
  assert.equal(noVerdict.status, 7, "resposta sem veredito não conta no review");
});

test("investigate junta opiniões com quórum; uso, membros e recursão", () => {
  const l = lab();
  const r = l.run(["investigate", "--task", "qual a ordem certa?", "--members", "claude,codex"], { FAKE_CLAUDE_BODY: "M02 primeiro", FAKE_CODEX_BODY: "concordo, M02" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Conselho \(investigate\): OK — 2 de 2[\s\S]*- claude: respondeu — M02 primeiro/);
  assert.equal(l.run(["investigate"]).status, 2);
  assert.equal(l.run(["review", "--uncommitted", "--members", "claude,gemini"]).status, 2);
  assert.equal(l.run(["review", "--uncommitted", "--quorum", "4"]).status, 2);
  assert.equal(l.run(["review", "--uncommitted"], { TEAM_DELEGATE_ACTIVE: "codex/review" }).status, 3);
});

test("funções puras: classificação, resumo e quórum por fornecedor", () => {
  assert.equal(classify(6, ""), "descartado: violou o modo somente leitura");
  assert.equal(classify(1, "You've hit your usage limit"), "indisponível: cota");
  assert.deepEqual(digest("## h\ncwd\n\ncorpo\nREVIEW_RESULT: FAIL\n\n--- stderr (últimas 40 linhas) ---\nx"), { body: "corpo\nREVIEW_RESULT: FAIL", verdict: "FAIL", summary: "corpo" });
  const ok = (agent, verdict) => ({ agent, status: "ok", verdict, summary: "", code: 0, output: "" });
  assert.equal(decide("review", [ok("claude", "PASS")], 2).verdict, "SEM_QUORUM");
  assert.deepEqual(decide("review", [ok("claude", "PASS"), ok("codex", "FAIL")], 2), { verdict: "FAIL", answered: 2, diverge: true });
});

test("cadeia real: conselho → team-delegate → bwrap → CLIs (falsos) de Claude e Codex", { skip: spawnSync("bwrap", ["--dev-bind", "/", "/", "--", "true"]).status !== 0 && "bwrap indisponível" }, () => {
  const l = lab(), home = mkdtempSync(join(tmpdir(), "council-home-"));
  const cli = (name, body) => { const f = join(home, name); writeFileSync(f, `#!/usr/bin/env bash\n[ "$1" = login ] && exit 0\ncat > /dev/null\nprintf '${body}\\n'\n`); chmodSync(f, 0o755); return f; };
  const env = { HOME: home, TMPDIR: home, TEAM_DELEGATE_BIN: fileURLToPath(new URL("../bin/team-delegate", import.meta.url)),
    TEAM_CLAUDE_BIN: cli("claude", "RESUMO: claude vê risco baixo\\nREVIEW_RESULT: PASS"), TEAM_CODEX_BIN: cli("codex", "RESUMO: codex concorda\\nREVIEW_RESULT: PASS") };
  const r = l.run(["review", "--uncommitted", "--members", "claude,codex"], env);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PASS — 2 de 2[\s\S]*- claude: PASS — claude vê risco baixo\n- codex: PASS — codex concorda/);
});

test("resumo: RESUMO primeiro; sem ele, a linha Resultado ou a última, nunca o anúncio inicial", () => {
  const h = "## h\ncwd\n\n";
  assert.equal(digest(`${h}Vou listar o handoff primeiro.\nResultado: Brasília. · Arquivos: nenhum.`).summary, "Brasília. · Arquivos: nenhum.");
  assert.equal(digest(`${h}**Resultado:** A capital é Brasília.`).summary, "A capital é Brasília.");
  assert.equal(digest(`${h}Vou olhar.\nAchei.\nBrasília.`).summary, "Brasília.");
  assert.equal(digest(`${h}Vou olhar.\nRESUMO: **Brasília**\nREVIEW_RESULT: PASS`).summary, "Brasília");
});
