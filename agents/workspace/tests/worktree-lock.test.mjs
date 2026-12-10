import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { acquire, release, list, gc, isStale, canonical, GRACE_MS, UNKNOWN_TTL_MS, herdrProbe } from "../jev/worktree-lock.ts";

const mk = () => { const d = mkdtempSync(join(tmpdir(), "wl-")); const wt = join(d, "wt"); mkdirSync(wt); return { env: { ...process.env, WORKSPACE_LOCK_DIR: join(d, "locks") }, wt }; };
const agents = (names, cwds = []) => () => ({ names: new Set(names), cwds: new Set(cwds) });
const none = () => null;

test("dois escritores na mesma worktree: o segundo é recusado; o mesmo nome vivo também, salvo reentrância explícita", () => {
  const { env, wt } = mk();
  assert.equal(acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) }).ok, true);
  const second = acquire({ worktree: wt, owner: "b", env, probe: agents(["a"]) });
  assert.equal(second.ok, false); assert.equal(second.holder.owner, "a");
  assert.equal(acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) }).ok, false, "mesmo nome com worker vivo não reentra por padrão");
  assert.equal(acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]), reentrant: true }).held, true);
});

test("caminhos equivalentes (symlink/relativo) compartilham o mesmo lock", async () => {
  const { env, wt } = mk();
  const { symlinkSync } = await import("node:fs");
  const link = wt + "-link"; symlinkSync(wt, link);
  assert.equal(acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) }).ok, true);
  assert.equal(acquire({ worktree: link, owner: "b", env, probe: agents(["a"]) }).ok, false);
});

test("modo leitura nunca trava nem é bloqueado", () => {
  const { env, wt } = mk();
  acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) });
  assert.equal(acquire({ worktree: wt, owner: "r", env, mode: "read" }).ok, true);
  assert.equal(list(env, agents(["a"])).length, 1);
});

test("lock órfão: dono sumiu do Herdr após a carência é recuperado; antes da carência, não", () => {
  const { env, wt } = mk();
  acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) });
  assert.equal(acquire({ worktree: wt, owner: "b", env, probe: agents([]) }).ok, false, "dentro da carência de inicialização");
  const rec = list(env, agents(["a"]))[0];
  assert.equal(isStale(rec, agents([]), rec.acquiredAt + GRACE_MS + 1), true);
  assert.equal(isStale(rec, agents([]), rec.acquiredAt + 1000), false);
  assert.equal(isStale(rec, agents(["a"]), rec.acquiredAt + GRACE_MS * 5), false, "dono vivo nunca é órfão");
});

test("sem Herdr, órfão = processo que reservou morreu", () => {
  const { env, wt } = mk();
  const dead = spawnSync("true"); // pid terminado
  acquire({ worktree: wt, owner: "a", env, probe: none, pid: dead.pid });
  const r = acquire({ worktree: wt, owner: "b", env, probe: none });
  assert.equal(r.ok, true); assert.equal(r.recovered.owner, "a");
});

test("corrida: N aquisições simultâneas, exatamente uma vence", async () => {
  const { env, wt } = mk();
  const code = `import { acquire } from ${JSON.stringify(new URL("../jev/worktree-lock.ts", import.meta.url).href)};
const r = acquire({ worktree: process.argv[1], owner: process.argv[2], probe: () => ({ names: new Set(["x"]), cwds: new Set() }) }); process.stdout.write(r.ok ? "WIN" : "LOSE");`;
  const runs = await Promise.all(Array.from({ length: 12 }, (_, i) => new Promise((res) => {
    const c = spawnSync(process.execPath, ["--input-type=module", "-e", code, wt, `w${i}`], { env, encoding: "utf8" }); res(c.stdout);
  })));
  assert.equal(runs.filter((x) => x === "WIN").length, 1, runs.join());
});

test("release só pelo dono (ou --force), gc remove órfãos e restos", () => {
  const { env, wt } = mk();
  acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) });
  assert.equal(release({ worktree: wt, owner: "b", env }), false);
  assert.equal(release({ worktree: wt, owner: "a", env }), true);
  assert.equal(acquire({ worktree: wt, owner: "b", env, probe: agents(["b"]) }).ok, true);
  const rec = list(env, agents(["b"]))[0];
  assert.equal(gc(env, agents([])), 0, "dentro da carência não remove");
  assert.ok(readdirSync(env.WORKSPACE_LOCK_DIR).length >= 1);
  assert.equal(rec.owner, "b");
});

test("CLI: acquire/recusa (exit 3)/release", () => {
  const { env, wt } = mk();
  const bin = new URL("../bin/worktree-lock", import.meta.url).pathname;
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { env: { ...env, WORKSPACE_LOCK_AGENTS: JSON.stringify({ result: { agents: [{ name: "a", cwd: wt }] } }) }, encoding: "utf8" });
  assert.equal(run("acquire", "--worktree", wt, "--owner", "a").status, 0);
  assert.equal(run("acquire", "--worktree", wt, "--owner", "b").status, 3);
  assert.equal(run("release", "--worktree", wt, "--owner", "a").status, 0);
  assert.equal(run("acquire", "--worktree", wt, "--owner", "b").status, 0);
});

test("sem Herdr, sessão viva não segura o lock para sempre: expira em UNKNOWN_TTL_MS", () => {
  const { env, wt } = mk();
  acquire({ worktree: wt, owner: "a", env, probe: none });
  const rec = list(env, none)[0];
  assert.equal(isStale(rec, none, rec.acquiredAt + 1000), false);
  assert.equal(isStale(rec, none, rec.acquiredAt + UNKNOWN_TTL_MS + 1), true);
});

test("outro agente na mesma pasta não prolonga o lock de um dono que sumiu", () => {
  const { env, wt } = mk();
  acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) });
  const rec = list(env, agents(["a"]))[0];
  assert.equal(isStale(rec, agents(["outro"], [wt]), rec.acquiredAt + GRACE_MS + 1), true);
});

test("worktree ainda inexistente e a mesma depois de criada compartilham a chave (ancestral por symlink)", async () => {
  const { symlinkSync, mkdirSync: mk } = await import("node:fs");
  const { env, wt } = mk2();
  const real = join(wt, "real"); mk(real);
  const link = join(wt, "link"); symlinkSync(real, link);
  const future = join(link, "repo/feat-x");
  assert.equal(acquire({ worktree: future, owner: "a", env, probe: agents(["a"]) }).ok, true);
  mk(join(real, "repo/feat-x"), { recursive: true });
  assert.equal(canonical(future), canonical(join(real, "repo/feat-x")));
  assert.equal(acquire({ worktree: join(real, "repo/feat-x"), owner: "b", env, probe: agents(["a"]) }).ok, false, "mesmo lock depois de criada");
});
function mk2() { const d = mkdtempSync(join(tmpdir(), "wl-")); return { env: { ...process.env, WORKSPACE_LOCK_DIR: join(d, "locks") }, wt: d }; }

test("sonda do Herdr: worker done não segura a worktree; idle/working continuam donos", () => {
  const { env, wt } = mk();
  const fixture = (status) => JSON.stringify({ result: { agents: [{ name: "a", cwd: wt, agent_status: status }] } });
  acquire({ worktree: wt, owner: "a", env, probe: agents(["a"]) });
  const rec = list(env, agents(["a"]))[0];
  const probeFor = (status) => herdrProbe({ ...env, WORKSPACE_LOCK_AGENTS: fixture(status) });
  const later = rec.acquiredAt + GRACE_MS + 1;
  assert.equal(isStale(rec, probeFor("working"), later), false);
  assert.equal(isStale(rec, probeFor("idle"), later), false);
  assert.equal(isStale(rec, probeFor("blocked"), later), false);
  assert.equal(isStale(rec, probeFor("done"), later), true, "concluído libera após a carência");
});
