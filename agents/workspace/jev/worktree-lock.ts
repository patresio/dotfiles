// Exclusão mútua determinística de escritores por worktree no fluxo gerenciado de delegação.
// Um lock é um diretório criado com mkdir (atômico) em <state>/worktree-locks/<sha256(caminho canônico)>,
// com owner.json. Leitura nunca trava; escrita é exclusiva. Lock órfão é recuperado com rename atômico.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";

export interface LockRecord { worktree: string; owner: string; kind: string; pid: number; acquiredAt: number; mode: "write" }
export type AgentProbe = () => { names: Set<string>; cwds: Set<string> } | null;
export type Acquire = { ok: true; recovered?: LockRecord; held?: boolean } | { ok: false; holder: LockRecord | null; reason: string };

export const GRACE_MS = 180_000;
// Sem Herdr para confirmar o worker, o pid da sessão que reservou não prova que o worker vive: limite de segurança.
export const UNKNOWN_TTL_MS = 30 * 60_000;
const INIT_MS = 10_000;

export function lockRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.WORKSPACE_LOCK_DIR ?? join(env.XDG_STATE_HOME ?? join(homedir(), ".local/state"), "agent-workspace/worktree-locks");
}

export function canonical(path: string): string {
  try { return realpathSync(path); } catch { return resolve(path); }
}

const dirFor = (worktree: string, env?: NodeJS.ProcessEnv) => join(lockRoot(env), createHash("sha256").update(canonical(worktree)).digest("hex").slice(0, 24));

function pidAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (e: any) { return e?.code === "EPERM"; }
}

export function herdrProbe(env: NodeJS.ProcessEnv = process.env): AgentProbe {
  return () => {
    try {
      const raw = env.WORKSPACE_LOCK_AGENTS ?? execFileSync("herdr", ["agent", "list"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
      const agents = JSON.parse(raw)?.result?.agents;
      if (!Array.isArray(agents)) return null;
      return { names: new Set(agents.map((a: any) => String(a.name ?? a.agent_name ?? ""))), cwds: new Set(agents.map((a: any) => canonical(String(a.cwd ?? "")))) };
    } catch { return null; }
  };
}

function read(dir: string): LockRecord | null | "initializing" {
  try { return JSON.parse(readFileSync(join(dir, "owner.json"), "utf8")); } catch {
    try { return Date.now() - statSync(dir).mtimeMs < INIT_MS ? "initializing" : null; } catch { return null; }
  }
}

/** Órfão: o agente dono sumiu do Herdr (após a carência de inicialização) ou, sem Herdr, o processo que reservou morreu ou passaram 30 min (UNKNOWN_TTL_MS). */
export function isStale(rec: LockRecord, probe: AgentProbe, now = Date.now()): boolean {
  const live = probe();
  if (live) {
    // O dono é o worker pelo nome (o mesmo critério que o herdr-delegate usa); outro agente na pasta não prolonga o lock.
    const present = live.names.has(rec.owner);
    return !present && now - rec.acquiredAt > GRACE_MS;
  }
  return !pidAlive(rec.pid) || now - rec.acquiredAt > UNKNOWN_TTL_MS;
}

export function acquire(o: { worktree: string; owner: string; kind?: string; pid?: number; probe?: AgentProbe; env?: NodeJS.ProcessEnv; mode?: "read" | "write"; reentrant?: boolean }): Acquire {
  if (o.mode === "read") return { ok: true };
  const env = o.env ?? process.env, probe = o.probe ?? herdrProbe(env), dir = dirFor(o.worktree, env);
  mkdirSync(lockRoot(env), { recursive: true, mode: 0o700 });
  const record: LockRecord = { worktree: canonical(o.worktree), owner: o.owner, kind: o.kind ?? "pi", pid: o.pid ?? process.pid, acquiredAt: Date.now(), mode: "write" };
  let recovered: LockRecord | undefined;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      mkdirSync(dir, { mode: 0o700 });
      writeFileSync(join(dir, "owner.json"), JSON.stringify(record), { mode: 0o600 });
      return recovered ? { ok: true, recovered } : { ok: true };
    } catch (e: any) {
      if (e?.code !== "EEXIST") throw e;
    }
    const holder = read(dir);
    if (holder === "initializing") return { ok: false, holder: null, reason: "lock em inicialização por outro processo" };
    if (holder && holder.owner === o.owner && o.reentrant) return { ok: true, held: true };
    if (holder && !isStale(holder, probe)) return { ok: false, holder, reason: `worktree ocupada por ${holder.owner} (${holder.kind}, pid ${holder.pid})` };
    // Órfão (ou owner.json ilegível): só um concorrente vence o rename.
    try { renameSync(dir, `${dir}.stale-${randomUUID()}`); recovered = holder ?? undefined; } catch { /* outro recuperou */ }
  }
  return { ok: false, holder: null, reason: "não foi possível adquirir o lock (corrida persistente)" };
}

export function release(o: { worktree: string; owner: string; env?: NodeJS.ProcessEnv; force?: boolean }): boolean {
  const dir = dirFor(o.worktree, o.env), rec = read(dir);
  if (!rec || rec === "initializing") return false;
  if (rec.owner !== o.owner && !o.force) return false;
  try { renameSync(dir, `${dir}.released-${randomUUID()}`); } catch { return false; }
  return true;
}

export function list(env?: NodeJS.ProcessEnv, probe: AgentProbe = herdrProbe(env)): Array<LockRecord & { stale: boolean }> {
  const root = lockRoot(env);
  if (!existsSync(root)) return [];
  const out: Array<LockRecord & { stale: boolean }> = [];
  for (const name of readdirSync(root)) {
    if (name.includes(".stale-") || name.includes(".released-")) continue;
    const rec = read(join(root, name));
    if (rec && rec !== "initializing") out.push({ ...rec, stale: isStale(rec, probe) });
  }
  return out;
}

export function gc(env?: NodeJS.ProcessEnv, probe: AgentProbe = herdrProbe(env)): number {
  const root = lockRoot(env);
  let removed = 0;
  if (!existsSync(root)) return 0;
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    if (name.includes(".stale-") || name.includes(".released-")) { try { rmSync(p, { recursive: true, force: true }); } catch { /* ignore */ } continue; }
    const rec = read(p);
    if (rec && rec !== "initializing" && isStale(rec, probe)) { try { renameSync(p, `${p}.stale-${randomUUID()}`); removed++; } catch { /* ignore */ } }
  }
  return removed;
}

export interface DelegateCall { repo: string; branch: string; name: string; kind: string; create: boolean; prepareOnly: boolean }

/** Extrai uma chamada `herdr-delegate` de um comando bash; null se o comando não delega. */
export function parseDelegate(command: string, cwd: string): DelegateCall | null {
  const m = command.match(/(?:^|[;&|(]\s*|\s)herdr-delegate\s+([^;&|\n]*)/);
  if (!m) return null;
  const tokens = (m[1].match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((t) => t.replace(/^(["'])(.*)\1$/, "$2"));
  const opt: Record<string, string | boolean> = {};
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "--") break;
    if (["--create", "--wait", "--prepare-only"].includes(t)) opt[t.slice(2)] = true;
    else if (t.startsWith("--") && i + 1 < tokens.length) opt[t.slice(2)] = tokens[++i];
  }
  if (typeof opt.branch !== "string") return null;
  const kind = typeof opt.kind === "string" ? opt.kind : "pi";
  const branch = opt.branch;
  return { repo: resolve(cwd, typeof opt.repo === "string" ? opt.repo : "."), branch, kind, name: typeof opt.name === "string" ? opt.name : `${kind}-${branch.split("/").pop()}`, create: opt.create === true, prepareOnly: opt["prepare-only"] === true };
}

/** Caminho da worktree que o herdr-delegate vai usar: a existente da branch, ou a padrão de criação. */
export function worktreeFor(call: DelegateCall, env: NodeJS.ProcessEnv = process.env): string {
  try {
    const out = execFileSync("git", ["-C", call.repo, "worktree", "list", "--porcelain"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
    for (const block of out.split("\n\n")) {
      const path = block.match(/^worktree (.+)$/m)?.[1], br = block.match(/^branch refs\/heads\/(.+)$/m)?.[1];
      if (path && br === call.branch) return canonical(path);
    }
  } catch { /* cai no caminho padrão */ }
  return join(env.HERDR_DELEGATE_ROOT ?? "/backup/workingtrees", basename(call.repo), call.branch);
}
