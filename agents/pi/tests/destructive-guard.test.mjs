// Run: node --test agents/pi/tests/destructive-guard.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: destructiveGuard, destructiveReason, splitCommands } = await import(
  "../extensions/destructive-guard.ts"
);

const CWD = "/data/pessoais/ingressos";
const risky = (cmd, cwd = CWD) => destructiveReason(cmd, cwd);

test("the commands from the 2026-11-26 incident need approval", () => {
  assert.match(risky("sudo rm -rf /backup/workingtrees 2>&1 | tail -1"), /sudo/);
  assert.match(risky("rm -rf /backup/workingtrees/ingressos 2>&1"), /fora da pasta/);
  assert.match(risky("git push -q origin --delete develop fix/ci-api-serial"), /apaga branch remota/);
  assert.match(risky("git branch -D develop 2>&1 | tail -1"), /branch -D/);
  assert.match(risky("git worktree remove /backup/workingtrees/ingressos/develop -f"), /--force/);
});

test("a cd before rm does not make an outside path safe", () => {
  assert.match(risky("cd /backup/workingtrees && rm -rf ingressos"), /fora da pasta/);
  assert.match(risky("cd .. && rm -rf ingressos"), /fora da pasta/);
});

test("hidden behind a harmless command it is still caught", () => {
  assert.match(risky("ls; rm -rf ~/projects"), /fora da pasta/);
  assert.match(risky("echo ok && git reset --hard origin/main"), /reset --hard/);
  assert.match(risky("FOO=1 git clean -fdx"), /clean -f/);
  assert.match(risky("git -C /data/x push --force origin main"), /forçado/);
  assert.match(risky("git push origin :old-branch"), /apaga branch remota/);
  assert.match(risky("git push origin +main"), /apaga branch remota|forçado/);
});

test("deleting the project folder itself or using a bare glob needs approval", () => {
  assert.match(risky("rm -rf ."), /fora da pasta/);
  assert.match(risky("rm -rf *"), /curinga/);
  assert.match(risky("rm -rf $HOME/.cache"), /fora da pasta/);
});

test("everyday commands pass", () => {
  for (const cmd of [
    "rm -rf node_modules dist .next",
    "rm -rf ./apps/web/.turbo",
    "rm -rf /tmp/fq-smoke",
    "rm file.txt /etc/hosts.bak",
    "git push -u origin feat/x",
    "git branch -d feat/merged",
    "git worktree remove /backup/workingtrees/ingressos/feat-x",
    "git reset --soft HEAD~1",
    "git status --short; git log --oneline | head -3",
    "echo 'sudo rm -rf / is just text'",
    "docker compose up -d",
  ]) {
    assert.equal(risky(cmd), null, cmd);
  }
});

test("quotes keep separators inside one word", () => {
  assert.deepEqual(splitCommands("git commit -m 'a; b && c'"), [["git", "commit", "-m", "a; b && c"]]);
});

function hook() {
  let handler;
  destructiveGuard({ on: (name, fn) => { if (name === "tool_call") handler = fn; } });
  return handler;
}

test("without a UI the call is blocked", async () => {
  const handler = hook();
  const result = await handler(
    { toolName: "bash", input: { command: "sudo rm -rf /backup/workingtrees" } },
    { hasUI: false, cwd: CWD },
  );
  assert.equal(result.block, true);
  assert.match(result.reason, /destructive-guard/);
});

test("with a UI the user decides", async () => {
  const handler = hook();
  const event = { toolName: "bash", input: { command: "git push origin --delete develop" } };
  const yes = await handler(event, { hasUI: true, cwd: CWD, ui: { confirm: async () => true } });
  assert.equal(yes, undefined);
  const no = await handler(event, { hasUI: true, cwd: CWD, ui: { confirm: async () => false } });
  assert.equal(no.block, true);
});

test("other tools and PI_DESTRUCTIVE_GUARD=off are left alone", async () => {
  const handler = hook();
  assert.equal(await handler({ toolName: "read", input: { path: "/etc/passwd" } }, { hasUI: false, cwd: CWD }), undefined);
  process.env.PI_DESTRUCTIVE_GUARD = "off";
  try {
    assert.equal(
      await handler({ toolName: "bash", input: { command: "sudo true" } }, { hasUI: false, cwd: CWD }),
      undefined,
    );
  } finally {
    delete process.env.PI_DESTRUCTIVE_GUARD;
  }
});
