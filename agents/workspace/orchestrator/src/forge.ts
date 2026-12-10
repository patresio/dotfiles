// Forge: git local + GitHub (gh). Todas as operações de publicação passam por aqui; o grafo só conhece esta interface.
// Cada operação é consultável e idempotente: o grafo pergunta o estado real antes de agir e reconcilia após interrupções.
import { run } from "./adapters.ts";
import { lstatSync } from "node:fs";
import { join } from "node:path";

export type PrFacts = {
  number: number; url: string; state: "OPEN" | "MERGED" | "CLOSED"; headSha: string; headRef: string; baseRef: string;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN"; mergeCommit?: string; headRepo?: string;
};
export type CheckFacts = { headSha: string; checks: Array<{ name: string; state: "success" | "failure" | "pending" | "skipped" }> };

export type Forge = {
  slugOf(repo: string, remote: string): Promise<string | null>;
  branch(repo: string): Promise<string>;
  head(repo: string): Promise<string>;
  /** arquivos alterados (staged, não staged e novos) relativos à raiz */
  changed(repo: string): Promise<string[]>;
  switchNew(repo: string, branch: string): Promise<void>;
  /** branch nova a partir da base ATUALIZADA do remoto (fetch + switch -c); exige árvore limpa */
  freshBranch(repo: string, remote: string, base: string, branch: string): Promise<{ sha: string }>;
  commit(repo: string, a: { message: string; paths: string[] }): Promise<{ sha: string }>;
  hasRunCommit(repo: string, base: string, runId: string): Promise<boolean>;
  remoteSha(repo: string, remote: string, branch: string): Promise<string | null>;
  push(repo: string, remote: string, branch: string): Promise<{ ok: boolean; error?: string }>;
  findPr(prRepo: string, headRef: string): Promise<PrFacts | null>;
  createPr(prRepo: string, a: { base: string; head: string; title: string; body: string }): Promise<PrFacts>;
  checks(prRepo: string, pr: number): Promise<CheckFacts>;
  failedLog(prRepo: string, pr: number): Promise<string>;
  merge(prRepo: string, pr: number, a: { method: string; sha: string; deleteBranch: boolean }): Promise<{ ok: boolean; error?: string }>;
};

const SENSITIVE = /(^|\/)(\.env(\..*)?|id_rsa|id_ed25519|.*\.pem|.*\.key|credentials(\.json)?|.*\.p12)$/i;
export const isSensitivePath = (p: string) => SENSITIVE.test(p);

const git = async (repo: string, args: string[], t = 60_000) => run("git", ["-C", repo, ...args], { timeoutMs: t });
const gh = async (args: string[], t = 60_000) => run("gh", args, { timeoutMs: t });
const j = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

export function parseSlug(url: string): string | null {
  const m = /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

function toPr(x: any): PrFacts {
  return { number: x.number, url: x.url, state: x.state, headSha: x.headRefOid, headRef: x.headRefName, baseRef: x.baseRefName, mergeable: x.mergeable ?? "UNKNOWN", mergeCommit: x.mergeCommit?.oid, headRepo: x.headRepositoryOwner?.login && x.headRepository?.name ? `${x.headRepositoryOwner.login}/${x.headRepository.name}` : undefined };
}
const PR_FIELDS = "number,url,state,headRefOid,headRefName,baseRefName,mergeable,mergeCommit,headRepository,headRepositoryOwner";

export function realForge(): Forge {
  return {
    async slugOf(repo, remote) {
      const r = await git(repo, ["remote", "get-url", "--push", remote]);
      return r.code === 0 ? parseSlug(r.stdout) : null;
    },
    async branch(repo) {
      return (await git(repo, ["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
    },
    async head(repo) {
      return (await git(repo, ["rev-parse", "HEAD"])).stdout.trim();
    },
    async changed(repo) {
      const r = await git(repo, ["status", "--porcelain", "-z", "-uall"]);
      if (r.code !== 0) throw new Error("git status falhou: não foi possível confirmar a árvore de trabalho");
      const records = r.stdout.split("\0").filter(Boolean);
      const paths: string[] = [];
      for (let i = 0; i < records.length; i++) {
        const record = records[i];
        paths.push(record.slice(3));
        if (/[RC]/.test(record.slice(0, 2)) && records[i + 1]) paths.push(records[++i]);
      }
      return [...new Set(paths)];
    },
    async switchNew(repo, branch) {
      const r = await git(repo, ["switch", "-c", branch]);
      if (r.code !== 0) throw new Error(`git switch -c falhou: ${r.stderr.trim().slice(0, 160)}`);
    },
    async freshBranch(repo, remote, base, branch) {
      const current = await git(repo, ["branch", "--show-current"]);
      if (current.code === 0 && current.stdout.trim() === branch) {
        return { sha: (await git(repo, ["rev-parse", "HEAD"])).stdout.trim() };
      }
      const f = await git(repo, ["fetch", "-q", remote, base], 180_000);
      if (f.code !== 0) throw new Error(`git fetch falhou: ${f.stderr.trim().slice(0, 160)}`);
      const r = await git(repo, ["switch", "-c", branch, `${remote}/${base}`]);
      if (r.code !== 0) throw new Error(`git switch falhou: ${r.stderr.trim().slice(0, 160)}`);
      return { sha: (await git(repo, ["rev-parse", "HEAD"])).stdout.trim() };
    },
    async commit(repo, { message, paths }) {
      const indexed = await git(repo, ["ls-files", "--cached", "-z"]);
      if (indexed.code !== 0) throw new Error("não foi possível confirmar o índice antes do commit");
      const known = new Set(indexed.stdout.split("\0"));
      // A staged rename has already removed its source from the index; it is still checked for scope above.
      const stage = paths.filter((p) => {
        try { lstatSync(join(repo, p)); return true; }
        catch (e: any) { if (e.code === "ENOENT") return known.has(p); throw e; }
      });
      if (stage.length) {
        const add = await git(repo, ["add", "-A", "--", ...stage]);
        if (add.code !== 0) throw new Error(`git add falhou: ${add.stderr.trim().slice(0, 160)}`);
      }
      const c = await git(repo, ["commit", "-q", "-m", message], 300_000);
      if (c.code !== 0) throw new Error(`git commit falhou: ${(c.stderr || c.stdout).trim().slice(0, 300)}`);
      return { sha: (await git(repo, ["rev-parse", "HEAD"])).stdout.trim() };
    },
    async hasRunCommit(repo, base, runId) {
      const r = await git(repo, ["log", "--format=%B", `${base}..HEAD`]);
      return r.code === 0 && r.stdout.split("\n").some((line) => line === `Workspace-Run: ${runId}` || line === `Lean-Run: ${runId}`);
    },
    async remoteSha(repo, remote, branch) {
      const r = await git(repo, ["ls-remote", "--heads", remote, branch], 60_000);
      const line = r.stdout.split("\n").find((l) => l.endsWith(`refs/heads/${branch}`));
      return line ? line.split("\t")[0] : null;
    },
    async push(repo, remote, branch) {
      // nunca força: se o remoto divergiu, a operação falha e vira pendência
      const r = await git(repo, ["push", "-u", remote, branch], 180_000);
      return r.code === 0 ? { ok: true } : { ok: false, error: (r.stderr || r.stdout).trim().slice(0, 300) };
    },
    async findPr(prRepo, headRef) {
      const r = await gh(["pr", "list", "--repo", prRepo, "--head", headRef, "--state", "all", "--json", PR_FIELDS, "--limit", "5"]);
      const arr = j(r.stdout);
      if (!Array.isArray(arr) || !arr.length) return null;
      const open = arr.find((x) => x.state === "OPEN") ?? arr[0];
      return toPr(open);
    },
    async createPr(prRepo, { base, head, title, body }) {
      const r = await gh(["pr", "create", "--repo", prRepo, "--base", base, "--head", head, "--title", title, "--body", body]);
      if (r.code !== 0) throw new Error(`gh pr create falhou: ${(r.stderr || r.stdout).trim().slice(0, 300)}`);
      const url = r.stdout.trim().split("\n").pop()!;
      const v = await gh(["pr", "view", url, "--json", PR_FIELDS]);
      return toPr(j(v.stdout));
    },
    async checks(prRepo, pr) {
      const r = await gh(["pr", "view", String(pr), "--repo", prRepo, "--json", "headRefOid,statusCheckRollup"]);
      const d = j(r.stdout);
      const roll: any[] = d?.statusCheckRollup ?? [];
      const checks = roll.map((c) => {
        const name = c.name ?? c.context ?? "?";
        const status = c.status ?? (c.state ? "COMPLETED" : "");
        const concl = (c.conclusion ?? c.state ?? "").toString().toUpperCase();
        if (status !== "COMPLETED" && !c.state) return { name, state: "pending" as const };
        if (["SUCCESS", "NEUTRAL"].includes(concl)) return { name, state: "success" as const };
        if (concl === "SKIPPED") return { name, state: "skipped" as const };
        if (["PENDING", "EXPECTED", ""].includes(concl)) return { name, state: "pending" as const };
        return { name, state: "failure" as const };
      });
      return { headSha: d?.headRefOid ?? "", checks };
    },
    async failedLog(prRepo, pr) {
      const v = await gh(["pr", "checks", String(pr), "--repo", prRepo, "--json", "name,state,link"]);
      const failed = (j(v.stdout) ?? []).filter((c: any) => String(c.state).toUpperCase() === "FAILURE");
      const out: string[] = [];
      for (const c of failed.slice(0, 2)) {
        const id = /runs\/(\d+)/.exec(c.link ?? "")?.[1];
        if (!id) continue;
        const l = await gh(["run", "view", id, "--repo", prRepo, "--log-failed"], 90_000);
        out.push(`## ${c.name}\n${l.stdout.split("\n").slice(-60).join("\n")}`);
      }
      return out.join("\n").slice(0, 6000);
    },
    async merge(prRepo, pr, { method, sha, deleteBranch }) {
      // --match-head-commit: o GitHub recusa se a cabeça do PR não for exatamente o SHA validado
      const r = await gh(["pr", "merge", String(pr), "--repo", prRepo, `--${method}`, "--match-head-commit", sha, ...(deleteBranch ? ["--delete-branch"] : [])], 120_000);
      return r.code === 0 ? { ok: true } : { ok: false, error: (r.stderr || r.stdout).trim().slice(0, 300) };
    },
  };
}
