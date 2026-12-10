#!/usr/bin/env node
// Verificações somente leitura antes de publicar/entregar: árvore, upstream, worktrees, links quebrados, CI e segredos óbvios.
// Uso: preflight.mjs --repo DIR [--base REF]
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

const { values: a } = parseArgs({ options: { repo: { type: "string", default: process.cwd() }, base: { type: "string", default: "HEAD" } } });
const run = (cmd, ...args) => { try { return execFileSync(cmd, args, { cwd: a.repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }).trim(); } catch { return null; } };
const checks = [];
const add = (name, ok, detail) => checks.push({ name, ok, detail });

const status = run("git", "status", "--porcelain");
add("tree-clean", status === "", status ? `${status.split("\n").length} alteração(ões) não commitadas` : "limpa");
const branch = run("git", "rev-parse", "--abbrev-ref", "HEAD");
add("work-branch", !!branch && !["main", "develop", "staging"].includes(branch), branch ?? "?");
add("upstream", !!run("git", "rev-parse", "--abbrev-ref", "@{u}"), run("git", "rev-parse", "--abbrev-ref", "@{u}") ?? "sem upstream: o primeiro push precisa de -u");
const wt = (run("git", "worktree", "list", "--porcelain") ?? "").split("\n").filter((l) => l.startsWith("worktree ")).map((l) => l.slice(9));
add("worktrees", true, `${wt.length}: ${wt.join(", ")}`);
// Links do runtime que apontam para uma worktree que não é o checkout permanente (somem quando ela for removida).
const bin = join(homedir(), ".local/bin"); const stray = [];
if (existsSync(bin)) for (const e of readdirSync(bin)) { const p = join(bin, e); try { if (lstatSync(p).isSymbolicLink()) { const real = realpathSync(p); const top = wt.find((w) => real.startsWith(w + "/")); if (top && top !== wt[0]) stray.push(`${e} → ${top}`); } } catch { stray.push(`${e} quebrado`); } }
add("runtime-links", stray.length === 0, stray.length ? `apontam para worktree temporária ou quebrados: ${stray.slice(0, 6).join("; ")}` : "ok");
// Agentes Herdr cujo diretório já não existe (worktree removida com o pane ainda aberto). JEV_PREFLIGHT_HERDR_AGENTS permite fixture.
try {
  const raw = process.env.JEV_PREFLIGHT_HERDR_AGENTS ?? run("herdr", "agent", "list");
  const agents = raw ? (JSON.parse(raw)?.result?.agents ?? []) : [];
  const orphans = agents.filter((a) => a.cwd && !existsSync(a.cwd)).map((a) => `${a.pane_id}:${a.cwd}`);
  const byCwd = new Map(); for (const a of agents) if (a.cwd) byCwd.set(a.cwd, [...(byCwd.get(a.cwd) ?? []), a.pane_id]);
  const shared = [...byCwd].filter(([, panes]) => panes.length > 1).map(([cwd, panes]) => `${cwd}: ${panes.join("+")}`);
  add("herdr-worktree-exclusiva", shared.length === 0, shared.length ? `mais de um agente na mesma worktree (um escritor por worktree): ${shared.join("; ")}` : "ok");
  add("herdr-agentes", orphans.length === 0, orphans.length ? `agentes apontam para diretório removido (feche o pane antes de remover a worktree): ${orphans.join("; ")}` : "ok");
} catch { add("herdr-agentes", true, "herdr indisponível; ignorado"); }
// Artefatos de runtime (logs do pi-lens) versionados contaminam o diff do gate: migração = git rm --cached + .gitignore.
const trackedRuntime = (run("git", "ls-files", ".pi-lens", ".pi-lens-probe-home") ?? "").split("\n").filter(Boolean);
add("runtime-artifacts-tracked", trackedRuntime.length === 0, trackedRuntime.length ? `${trackedRuntime.length} arquivo(s) versionado(s) (ex.: ${trackedRuntime[0]}): git rm -r --cached .pi-lens .pi-lens-probe-home e adicione .pi-lens*/ ao .gitignore` : "ok");
// Locks de escritor por worktree (agents/workspace/bin/worktree-lock): órfãos são recuperáveis, os vivos mostram quem escreve onde.
try {
  const lockBin = join(dirname(fileURLToPath(import.meta.url)), "../../../workspace/bin/worktree-lock");
  const locks = existsSync(lockBin) ? JSON.parse(run(process.execPath, lockBin, "list") ?? "[]") : [];
  const stale = locks.filter((l) => l.stale).map((l) => `${l.owner}@${l.worktree}`);
  add("worktree-locks", stale.length === 0, stale.length ? `locks órfãos (rode worktree-lock gc): ${stale.join("; ")}` : `${locks.length} ativo(s)`);
} catch { add("worktree-locks", true, "indisponível; ignorado"); }
const ci = (run("git", "ls-files", ".github/workflows", ".gitlab-ci.yml", "Jenkinsfile") ?? "").split("\n").filter(Boolean);
add("ci-config", true, ci.length ? `${ci.length} arquivo(s)` : "nenhuma configuração de CI versionada");
const diffText = run("git", "diff", a.base) ?? "";
const secret = /(AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{32,}|(api[_-]?key|secret|token)\s*[=:]\s*['"][^'"\s]{16,})/i;
add("secrets-in-diff", !secret.test(diffText), secret.test(diffText) ? "padrão de credencial no diff (conteúdo não exibido)" : "nenhum padrão óbvio");
const pr = run("gh", "pr", "view", "--json", "number,state,statusCheckRollup");
if (pr) { try { const j = JSON.parse(pr); const failed = (j.statusCheckRollup ?? []).filter((c) => ["FAILURE", "ERROR"].includes(c.conclusion)).length; add("pr-checks", failed === 0, `PR #${j.number} ${j.state}; falhas: ${failed} (consulta única)`); } catch {} }
console.log(JSON.stringify({ ok: checks.every((c) => c.ok), checks }, null, 1));
