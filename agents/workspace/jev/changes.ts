// O que mudou de verdade: a árvore de trabalho inteira (rastreados e novos, respeitando o .gitignore) como objeto do Git.
// Comparar duas árvores ignora o que já estava sujo antes do pedido e continua valendo se o agente fizer commit.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

const LIMIT = 24_000;
// Conteúdo destes nunca sai da máquina; o nome continua contando para decidir a revisão de segurança.
const SECRET = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|p12|pfx)|id_(rsa|ed25519)[^/]*|[^/]*(secret|credential)s?[^/]*\.(json|ya?ml|toml|env|txt))$/i;

// Rastros das próprias ferramentas de verificação não são mudança do projeto.
const ARTIFACTS = [".playwright-cli", ".pi-lens", ".pi-lens-probe-home", ".story-frames", "test-results", "playwright-report", "coverage", "__pycache__", "node_modules"];

const git = (cwd: string, args: string[], env?: NodeJS.ProcessEnv) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 32_000_000, stdio: ["ignore", "pipe", "ignore"], env: env ?? process.env });

/** "" fora de um repositório Git. */
export function tree(cwd: string): string {
  const scratch = mkdtempSync(join(tmpdir(), "jev-index-"));
  try {
    const index = resolve(cwd, git(cwd, ["rev-parse", "--git-path", "index"]).trim());
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, "index") };
    // O horário do índice tem de ser preservado: com horário novo o Git confia no stat e deixa de ver uma edição
    // de mesmo tamanho feita no mesmo instante.
    if (existsSync(index)) cpSync(index, env.GIT_INDEX_FILE, { preserveTimestamps: true });
    git(cwd, ["add", "-A", "--", ":(top)", ...ARTIFACTS.map((d) => `:(top,exclude,glob)**/${d}/**`)], env);
    return git(cwd, ["write-tree"], env).trim();
  } catch { return ""; } finally { rmSync(scratch, { recursive: true, force: true }); }
}

export type Changes = { files: string[]; diff: string; truncated: boolean };
const pack = (files: string[], text: string): Changes => ({ files, diff: text.slice(0, LIMIT), truncated: text.length > LIMIT });

export function between(cwd: string, base: string, now: string): Changes {
  const files = git(cwd, ["diff", "--no-renames", "--name-only", "-z", base, now]).split("\0").filter(Boolean);
  const visible = files.filter((f) => !SECRET.test(f));
  return pack(files, visible.length ? git(cwd, ["diff", "--no-renames", base, now, "--", ...visible.map((f) => `:(top,literal)${f}`)]) : "");
}

/** Fora do Git: o conteúdo atual dos arquivos editados. */
export function edited(cwd: string, paths: string[]): Changes {
  const body = paths.filter((p) => !SECRET.test(p)).map((p) => {
    try { return `+++ ${p}\n${readFileSync(isAbsolute(p) ? p : join(cwd, p), "utf8")}`; } catch { return ""; }
  }).join("\n");
  return pack(paths, body);
}

const MAIN_BRANCHES = ["main", "master", "develop", "trunk"];

/** De onde a branch atual saiu: entre as principais (locais e de origin), a base mais próxima do HEAD.
 * null quando o HEAD é uma branch principal, quando já está contido numa delas (nada exclusivo) ou sem candidatas.
 * Trabalho já commitado numa worktree de delegação não aparece no diff contra o HEAD; contra a base, aparece. */
export function branchBase(cwd: string): string | null {
  let head = "", current = "";
  try { head = git(cwd, ["rev-parse", "HEAD"]).trim(); current = git(cwd, ["rev-parse", "--abbrev-ref", "HEAD"]).trim(); } catch { return null; }
  let originHead = "";
  try { originHead = git(cwd, ["rev-parse", "--abbrev-ref", "origin/HEAD"]).trim(); } catch { /* sem remoto */ }
  const short = (ref: string) => ref.replace(/^origin\//, "");
  if (MAIN_BRANCHES.includes(current) || (originHead && short(originHead) === current)) return null;
  const refs = [...new Set([originHead, ...MAIN_BRANCHES.flatMap((b) => [b, `origin/${b}`])].filter(Boolean))];
  let best: { base: string; distance: number } | null = null;
  for (const ref of refs) {
    if (short(ref) === current) continue;
    let base = "";
    try { base = git(cwd, ["merge-base", "HEAD", ref]).trim(); } catch { continue; }
    if (!base) continue;
    if (base === head) return null;
    const distance = Number(git(cwd, ["rev-list", "--count", `${base}..HEAD`]).trim());
    if (Number.isFinite(distance) && (!best || distance < best.distance)) best = { base, distance };
  }
  return best?.base ?? null;
}

/** O que esta branch entrega: da base da branch até a árvore atual (commitado e não commitado juntos).
 * Sem base distinta (branch principal ou nada commitado na branch), o que difere do HEAD. */
export function defaultDiff(cwd: string): string {
  const now = tree(cwd);
  if (!now) return "";
  const from = branchBase(cwd) ?? "HEAD";
  try { return between(cwd, from, now).diff; } catch { return ""; }
}
