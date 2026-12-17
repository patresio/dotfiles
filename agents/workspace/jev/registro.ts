// Registro da demanda: decisões do responsável, votos do conselho e vereditos do Jev, por branch, só acréscimo.
// Fica em <raiz do repositório>/.jev/registro.jsonl, fora do Git (exclusão local em .git/info/exclude, nunca no .gitignore
// do projeto). Não é banco de tarefas nem substitui o Second Brain: guarda o que o Jev e o conselho precisam entre sessões.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

export type Member = { agent: string; status: string; verdict?: string; summary: string };
export type Entry =
  | { kind: "decision"; text: string }
  | { kind: "council"; mode: string; verdict: string; members: Member[]; dir: string }
  | { kind: "jev"; source: "pipeline" | "jev-decide"; verdict: string; reason: string; met?: number | null };
export type Item = Entry & { at: string; branch: string };

const git = (cwd: string, args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const clip = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Raiz do repositório, branch atual (ou SHA curto, sem branch) e arquivo do registro; null fora do Git. */
export function location(cwd: string): { root: string; branch: string; file: string } | null {
  try {
    const root = git(cwd, ["rev-parse", "--show-toplevel"]);
    let branch = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]);
    if (branch === "HEAD") branch = `sha:${git(cwd, ["rev-parse", "--short", "HEAD"])}`;
    return { root, branch, file: join(root, ".jev", "registro.jsonl") };
  } catch { return null; }
}

/** `.jev/` fora do Git por exclusão local (vale para worktrees: usa o info/exclude comum). Idempotente. */
export function exclude(root: string): void {
  const raw = git(root, ["rev-parse", "--git-path", "info/exclude"]);
  const file = isAbsolute(raw) ? raw : resolve(root, raw);
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (current.split("\n").some((line) => line.trim() === ".jev/")) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${current && !current.endsWith("\n") ? "\n" : ""}.jev/\n`);
}

/** Acrescenta uma entrada para a branch atual. Nunca lança: o registro é conveniência, não pode derrubar quem chama. */
export function append(cwd: string, entry: Entry): Item | null {
  try {
    const where = location(cwd);
    if (!where) return null;
    exclude(where.root);
    mkdirSync(dirname(where.file), { recursive: true, mode: 0o700 });
    const item = { at: new Date().toISOString(), branch: where.branch, ...entry } as Item;
    appendFileSync(where.file, JSON.stringify(item) + "\n", { mode: 0o600 });
    return item;
  } catch { return null; }
}

/** Entradas da branch atual, em ordem; linhas inválidas são ignoradas. */
export function read(cwd: string): Item[] {
  const where = location(cwd);
  if (!where || !existsSync(where.file)) return [];
  const out: Item[] = [];
  for (const line of readFileSync(where.file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try { const item = JSON.parse(line); if (item?.branch === where.branch && typeof item.kind === "string") out.push(item); } catch { /* linha corrompida */ }
  }
  return out;
}

export type Summary = { branch: string; decisions: Array<{ at: string; text: string }>; council: Array<{ at: string; mode: string; verdict: string; members: Member[] }>; jev: Array<{ at: string; verdict: string; reason: string }> };

/** Resumo curto para o Jev e para você: últimas decisões, últimos conselhos e últimos vereditos, com data. */
export function summary(cwd: string, o: { decisions?: number; council?: number; jev?: number } = {}): Summary | null {
  const items = read(cwd), where = location(cwd);
  if (!where || !items.length) return null;
  const last = <T,>(list: T[], n: number) => list.slice(-n);
  return {
    branch: where.branch,
    decisions: last(items.filter((i) => i.kind === "decision"), o.decisions ?? 5).map((i: any) => ({ at: i.at, text: clip(i.text) })),
    council: last(items.filter((i) => i.kind === "council"), o.council ?? 2).map((i: any) => ({ at: i.at, mode: i.mode, verdict: i.verdict,
      members: i.members.map((m: Member) => ({ ...m, summary: clip(m.summary, 160) })) })),
    jev: last(items.filter((i) => i.kind === "jev"), o.jev ?? 3).map((i: any) => ({ at: i.at, verdict: i.verdict, reason: clip(i.reason, 160) })),
  };
}

/** Texto legível do resumo, para `jev-registro ver`. */
export function describe(s: Summary | null): string {
  if (!s) return "registro vazio nesta branch";
  const lines = [`Registro da branch ${s.branch}`];
  for (const d of s.decisions) lines.push(`decisão ${d.at.slice(0, 16)}: ${d.text}`);
  for (const c of s.council) lines.push(`conselho ${c.at.slice(0, 16)} (${c.mode}): ${c.verdict} · ${c.members.map((m) => `${m.agent} ${m.verdict ?? m.status}`).join(", ")}`);
  for (const j of s.jev) lines.push(`jev ${j.at.slice(0, 16)}: ${j.verdict} · ${j.reason}`);
  return lines.join("\n");
}
