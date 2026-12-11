#!/usr/bin/env node
// Inventário somente leitura de worktrees/diretórios em uma raiz (padrão /backup/workingtrees). Nunca remove nada:
// aponta candidatos seguros à limpeza para decisão humana. Uso: worktree-inventory.mjs [--root DIR] [--json]
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { root: { type: "string", default: "/backup/workingtrees" }, json: { type: "boolean", default: false }, depth: { type: "string", default: "4" } } });
const run = (cwd, ...args) => { try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }).trim(); } catch { return null; } };
const sh = (cmd, ...args) => { try { return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }).trim(); } catch { return ""; } };

// Processos cujo cwd está dentro de uma pasta (via /proc, sem lsof).
const procs = [];
for (const pid of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) { try { procs.push({ pid, cwd: readlinkSync(`/proc/${pid}/cwd`) }); } catch { /* sem permissão */ } }
let herdr = [];
try { herdr = JSON.parse(sh("herdr", "agent", "list"))?.result?.agents ?? []; } catch { /* sem herdr */ }
let locks = [];
try { locks = JSON.parse(sh("worktree-lock", "list") || "[]"); } catch { /* sem lock */ }

// Candidatas: pastas com .git (arquivo ou diretório) até a profundidade pedida.
const found = [];
const walk = (dir, depth) => {
  if (existsSync(join(dir, ".git"))) { found.push(dir); return; }
  if (depth <= 0) return;
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) if (e.isDirectory() && !e.name.startsWith(".")) walk(join(dir, e.name), depth - 1);
};
const root = resolve(a.root);
const top = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(root, e.name));
for (const t of top) walk(t, Number(a.depth));
const gitless = [];
for (const t of top) { const hit = found.some((f) => f === t || f.startsWith(t + "/")); if (!hit) gitless.push(t); }

const size = (d) => { const o = sh("du", "-sk", d); return Number(o.split("\t")[0]) || 0; };
const rows = [];
for (const dir of found) {
  const common = run(dir, "rev-parse", "--git-common-dir");
  const isLinked = existsSync(join(dir, ".git")) && statSync(join(dir, ".git")).isFile();
  const repoTop = common ? resolve(dir, common).replace(/\/\.git$/, "") : null;
  const branch = run(dir, "symbolic-ref", "--quiet", "--short", "HEAD") ?? "(detached)";
  const head = run(dir, "rev-parse", "--short", "HEAD");
  const status = run(dir, "status", "--porcelain") ?? "";
  const dirty = status.split("\n").filter((l) => l && !l.startsWith("??")).length;
  const untracked = status.split("\n").filter((l) => l.startsWith("??")).length;
  // commits que nenhuma outra ref contém = trabalho exclusivo desta worktree
  const exclusive = head && branch !== "(detached)" ? Number(run(dir, "rev-list", "--count", "HEAD", "--not", "--exclude=refs/heads/" + branch, "--branches", "--remotes") ?? "0") : null;
  const inProcs = procs.filter((p) => p.cwd === dir || p.cwd.startsWith(dir + "/")).map((p) => p.pid);
  const agents = herdr.filter((g) => g.cwd && (g.cwd === dir || g.cwd.startsWith(dir + "/"))).map((g) => g.name ?? g.pane_id);
  const lock = locks.find((l) => l.worktree === dir);
  const registered = repoTop ? (run(repoTop, "worktree", "list", "--porcelain") ?? "").split("\n").includes(`worktree ${dir}`) : false;
  let cls;
  if (inProcs.length || agents.length || (lock && !lock.stale)) cls = "worktree ativa";
  else if (dirty || untracked || (exclusive ?? 1) > 0) cls = "trabalho não integrado";
  else if (!registered && isLinked) cls = "origem desconhecida (worktree não registrada)";
  else if (/homolog|demo|smoke|scratch|tmp/i.test(dir)) cls = "homologação descartável";
  else cls = "worktree histórica";
  const safe = !inProcs.length && !agents.length && !lock && !dirty && !untracked && exclusive === 0 && registered && ["homologação descartável", "worktree histórica"].includes(cls);
  rows.push({ path: dir, repo: repoTop, branch, head, linked: isLinked, registered, dirty, untracked, exclusiveCommits: exclusive, processes: inProcs.length, herdrAgents: agents, locked: !!lock, sizeKB: size(dir), classification: cls, safeToRemove: safe });
}
for (const d of gitless) {
  const empty = readdirSync(d).length === 0;
  rows.push({ path: d, repo: null, classification: empty ? "diretório vazio (sem origem)" : "diretório independente (não é git)", sizeKB: size(d), safeToRemove: false, note: empty ? "vazio: remoção manual após confirmar que não é ponto de montagem/reserva" : "não tocar" });
}
if (a.json) console.log(JSON.stringify(rows, null, 2));
else for (const r of rows) console.log(`${r.classification.padEnd(40)} ${String(r.branch ?? "-").padEnd(28)} dirty=${r.dirty ?? "-"} untracked=${r.untracked ?? "-"} exclusive=${r.exclusiveCommits ?? "-"} ${r.safeToRemove ? "[candidata segura]" : ""} ${r.path}`);
