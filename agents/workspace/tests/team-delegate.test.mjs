// team-delegate com um Claude falso, dentro do bwrap real: parâmetros, máscara de segredos, ambiente, recursão e isolamento.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/team-delegate", import.meta.url));
const hasBwrap = spawnSync("bwrap", ["--dev-bind", "/", "/", "--", "true"]).status === 0;

function lab({ write = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "td-")), home = join(root, "home"), repo = join(root, "repo"), out = join(root, "out");
  for (const d of [join(home, ".claude"), join(home, ".codex"), repo, out]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".claude/.credentials.json"), "OWN-CLAUDE");
  writeFileSync(join(home, ".codex/auth.json"), "SECRET-CODEX");
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(repo, "a.js"), "1"); writeFileSync(join(repo, ".env"), "SECRET-ENV");
  writeFileSync(join(repo, ".gitignore"), ".env\n"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "b");
  const fake = join(root, "claude");
  writeFileSync(fake, `#!/usr/bin/env bash
printf '%s\\n' "$@" > "${out}/args"
cat > "${out}/stdin"
printf 'base=%s active=%s\\n' "\${ANTHROPIC_BASE_URL:-}" "\${TEAM_DELEGATE_ACTIVE:-}" > "${out}/env"
printf 'env=%s codex=%s own=%s\\n' "$(cat .env)" "$(cat "$HOME/.codex/auth.json")" "$(cat "$HOME/.claude/.credentials.json")" > "${out}/reads"
${write ? 'echo x > escrito.js' : ''}
printf 'achado nenhum\\nREVIEW_RESULT: PASS\\n'
`);
  chmodSync(fake, 0o755);
  const run = (args, env = {}) => spawnSync(bin, args, { cwd: repo, encoding: "utf8",
    env: { ...process.env, HOME: home, TMPDIR: root, TEAM_CLAUDE_BIN: fake, ANTHROPIC_BASE_URL: "http://9router.local", TEAM_DELEGATE_ACTIVE: "", ...env } });
  const read = (f) => readFileSync(join(out, f), "utf8");
  return { repo, run, read };
}

test("claude investigate: só leitura, sem MCP, sem hooks, sem base URL herdada, segredos mascarados", { skip: !hasBwrap && "bwrap indisponível" }, () => {
  const l = lab();
  const r = l.run(["claude", "investigate", "--task", "qual o risco?"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /team-delegate: claude\/investigate — ok[\s\S]*REVIEW_RESULT: PASS/);
  const args = l.read("args").split("\n");
  for (const a of ["-p", "--safe-mode", "--tools", "Read,Grep,Glob", "--disallowedTools", "mcp__*", "--max-turns"]) assert.ok(args.includes(a), a);
  assert.ok(!args.includes("Bash") && !l.read("args").includes("Edit"));
  assert.equal(l.read("env").trim(), "base= active=claude/investigate");
  assert.equal(l.read("reads").trim(), "env= codex= own=OWN-CLAUDE", "o .env e a credencial do Codex ficam vazios; a própria credencial, não");
  assert.match(l.read("stdin"), /Tarefa delegada \(claude \/ investigate\)[\s\S]*AGENTS\.md, CLAUDE\.md[\s\S]*qual o risco\?/);
});

test("claude review --uncommitted entrega o diff numa pasta liberada com --add-dir", { skip: !hasBwrap && "bwrap indisponível" }, () => {
  const l = lab();
  writeFileSync(join(l.repo, "a.js"), "2");
  const r = l.run(["claude", "review", "--uncommitted"]);
  assert.equal(r.status, 0, r.stderr);
  const args = l.read("args").split("\n"), dir = args[args.indexOf("--add-dir") + 1];
  assert.ok(dir && l.read("stdin").includes(join(dir, "changes.diff")));
});

test("claude: implement recusado, recursão recusada, escrita em modo leitura detectada", { skip: !hasBwrap && "bwrap indisponível" }, () => {
  const l = lab();
  assert.equal(l.run(["claude", "implement", "--task", "x"]).status, 2);
  assert.equal(l.run(["claude", "investigate", "--task", "x"], { TEAM_DELEGATE_ACTIVE: "codex/review" }).status, 3);
  const w = lab({ write: true }).run(["claude", "investigate", "--task", "x"]);
  assert.equal(w.status, 6);
  assert.match(w.stdout, /violação de isolamento|ÁRVORE ALTERADA/);
});

test("codex continua igual depois da máscara compartilhada: vê a própria credencial, não a do Claude", { skip: !hasBwrap && "bwrap indisponível" }, () => {
  const root = mkdtempSync(join(tmpdir(), "tdx-")), home = join(root, "home"), repo = join(root, "repo"), out = join(root, "out");
  for (const d of [join(home, ".claude"), join(home, ".codex"), repo, out]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, ".claude/.credentials.json"), "SECRET-CLAUDE"); writeFileSync(join(home, ".codex/auth.json"), "OWN-CODEX");
  execFileSync("git", ["-C", repo, "init", "-q"]);
  const fake = join(root, "codex");
  writeFileSync(fake, `#!/usr/bin/env bash
[ "$1" = login ] && exit 0
printf '%s\\n' "$@" > "${out}/args"
printf 'claude=%s own=%s\\n' "$(cat "$HOME/.claude/.credentials.json")" "$(cat "$HOME/.codex/auth.json")" > "${out}/reads"
cat > /dev/null; printf 'REVIEW_RESULT: PASS\\n'
`);
  chmodSync(fake, 0o755);
  const r = spawnSync(bin, ["codex", "investigate", "--task", "x"], { cwd: repo, encoding: "utf8",
    env: { ...process.env, HOME: home, TMPDIR: root, TEAM_CODEX_BIN: fake, TEAM_DELEGATE_ACTIVE: "" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(out, "reads"), "utf8").trim(), "claude= own=OWN-CODEX");
  const args = readFileSync(join(out, "args"), "utf8").split("\n");
  for (const a of ["exec", "-s", "read-only", "--disable", "multi_agent"]) assert.ok(args.includes(a), a);
});

test("índice: datas reescritas por outro git status não contam; mudança registrada (git add) conta", { skip: !hasBwrap && "bwrap indisponível" }, () => {
  const root = mkdtempSync(join(tmpdir(), "tdi-")), home = join(root, "home"), repo = join(root, "repo");
  for (const d of [join(home, ".claude"), repo]) mkdirSync(d, { recursive: true });
  const git = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "ignore" });
  git("init", "-q"); writeFileSync(join(repo, "a.js"), "1"); git("add", "."); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "b");
  const fake = (script) => { const f = join(root, `claude-${Math.random().toString(16).slice(2)}`); writeFileSync(f, `#!/usr/bin/env bash\ncat > /dev/null\n${script}\nprintf 'ok\\nREVIEW_RESULT: PASS\\n'\n`); chmodSync(f, 0o755); return f; };
  const run = (bin) => spawnSync(fileURLToPath(new URL("../bin/team-delegate", import.meta.url)), ["claude", "investigate", "--task", "x"],
    { cwd: repo, encoding: "utf8", env: { ...process.env, HOME: home, TMPDIR: root, TEAM_CLAUDE_BIN: bin, TEAM_DELEGATE_ACTIVE: "" } });
  const before = readFileSync(join(repo, ".git/index"));
  const stat = run(fake(`touch -d '2030-01-01' "${repo}/a.js"; GIT_OPTIONAL_LOCKS=1 git -C "${repo}" status --porcelain >/dev/null`));
  assert.ok(!readFileSync(join(repo, ".git/index")).equals(before), "pré-condição: o arquivo de índice foi reescrito");
  assert.equal(stat.status, 0, stat.stdout);
  assert.match(stat.stdout, /índice Git: inalterado/);
  const add = run(fake(`echo 2 > "${repo}/novo.js"; GIT_OPTIONAL_LOCKS=1 git -C "${repo}" add novo.js`));
  assert.equal(add.status, 6);
  assert.match(add.stdout, /índice Git: ALTERADO/);
});
