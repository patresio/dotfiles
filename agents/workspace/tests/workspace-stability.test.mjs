// WS-001: regressões locais; sem modelos, rede ou arquivos de autenticação.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, readFileSync, existsSync, realpathSync, chmodSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));

test("delegação aguarda cwd da worktree mesmo quando o shell já aparece livre", () => {
  const dir = mkdtempSync(join(tmpdir(), "ws001-herdr-"));
  const bin = join(dir, "herdr");
  writeFileSync(bin, `#!/usr/bin/env node
const fs = require('node:fs');
const a = process.argv.slice(2), kind = a.slice(0, 2).join(' ');
let result;
switch (kind) {
  case 'worktree list': result = {source:{repo_root:process.env.WS_REPO,repo_name:'demo'},worktrees:[]}; break;
  case 'workspace list': result = {workspaces:[{focused:true,workspace_id:'home'}]}; break;
  case 'worktree create': result = {workspace:{workspace_id:'new'}}; break;
  case 'pane list': result = {panes:[{pane_id:'p1'}]}; break;
  case 'pane get': {
    const file = process.env.WS_COUNTER;
    const n = (fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8')) : 0) + 1;
    fs.writeFileSync(file, String(n));
    result = {pane:{agent:null,cwd:n < 5 ? '/startup/plugin' : process.env.HERDR_DELEGATE_ROOT+'/demo/feat/x'}};
    break;
  }
  case 'pane process-info': result = {process_info:{foreground_process_group_id:10,shell_pid:10}}; break;
  default: process.exit(7);
}
console.log(JSON.stringify({result}));
`);
  chmodSync(bin, 0o755);
  const result = spawnSync("bash", [join(root, "scripts/herdr-delegate"), "--repo", dir, "--branch", "feat/x", "--create", "--prepare-only"], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WS_REPO: dir, WS_COUNTER: join(dir, "counter"), HERDR_DELEGATE_ROOT: join(dir, "wt") },
    encoding: "utf8", timeout: 15000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, "prepared");
  assert.ok(Number(readFileSync(join(dir, "counter"), "utf8")) >= 5);
});

test("wrappers usam o checkout de origem mesmo com outro HOME; --pi-only preserva Codex", () => {
  const home = mkdtempSync(join(tmpdir(), "ws001-home-"));
  const env = { ...process.env, HOME: home, TEAM_DELEGATE_ACTIVE: "", JEV_DECISIONS_CONFIG: join(home, "missing.json") };
  const status = JSON.parse(execFileSync("bash", [join(root, "agents/workspace/bin/jev-decide"), "status"], { env, encoding: "utf8" }));
  assert.equal(status.killed, true);
  mkdirSync(join(home, ".codex"));
  const codex = join(home, ".codex/AGENTS.md");
  writeFileSync(codex, "sessão ativa\n");
  const plan = JSON.parse(execFileSync("bash", [join(root, "agents/workspace/bin/workspace-install"), "--pi-only"], { env, encoding: "utf8" }));
  assert.ok(plan.entries.length);
  assert.ok(plan.entries.every((entry) => entry.target.startsWith(join(home, ".pi/agent") + "/")));
  assert.equal(readFileSync(codex, "utf8"), "sessão ativa\n");
  assert.equal(existsSync(join(home, ".pi/agent/settings.json")), false, "plano não ativa configurações");
  assert.equal(existsSync(join(home, ".pi/agent/auth.json")), false);
});

test("scanner detecta credencial sintética em nome com espaços sem imprimir seu valor", () => {
  const repo = mkdtempSync(join(tmpdir(), "ws001-scan-"));
  mkdirSync(join(repo, "tests"));
  copyFileSync(join(root, "tests/test-no-tracked-secrets.sh"), join(repo, "tests/test-no-tracked-secrets.sh"));
  execFileSync("git", ["init", "-q", repo]);
  const value = "ghp_" + "a".repeat(32);
  writeFileSync(join(repo, "fixture with spaces.txt"), value);
  execFileSync("git", ["-C", repo, "add", "."]);
  const result = spawnSync("bash", [join(repo, "tests/test-no-tracked-secrets.sh")], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.ok(result.stdout.includes("fixture with spaces.txt"));
  assert.ok(!result.stdout.includes(value));
  writeFileSync(join(repo, "fixture with spaces.txt"), "placeholder\n");
  assert.equal(spawnSync("bash", [join(repo, "tests/test-no-tracked-secrets.sh")]).status, 0);
});
