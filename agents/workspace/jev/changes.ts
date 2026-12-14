// O que mudou de verdade: a árvore de trabalho inteira (rastreados e novos, respeitando o .gitignore) como objeto do Git.
// Comparar duas árvores ignora o que já estava sujo antes do pedido e continua valendo se o agente fizer commit.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

const LIMIT = 24_000;
// Conteúdo destes nunca sai da máquina; o nome continua contando para decidir a revisão de segurança.
const SECRET = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|p12|pfx)|id_(rsa|ed25519)[^/]*|[^/]*(secret|credential)s?[^/]*\.(json|ya?ml|toml|env|txt))$/i;

const git = (cwd: string, args: string[], env?: NodeJS.ProcessEnv) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 32_000_000, stdio: ["ignore", "pipe", "ignore"], env: env ?? process.env });

/** "" fora de um repositório Git. */
export function tree(cwd: string): string {
  const scratch = mkdtempSync(join(tmpdir(), "jev-index-"));
  try {
    const index = resolve(cwd, git(cwd, ["rev-parse", "--git-path", "index"]).trim());
    const env = { ...process.env, GIT_INDEX_FILE: join(scratch, "index") };
    if (existsSync(index)) copyFileSync(index, env.GIT_INDEX_FILE);
    git(cwd, ["add", "-A"], env);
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
