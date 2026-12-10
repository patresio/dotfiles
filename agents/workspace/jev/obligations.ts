// Obrigações por fase e fatos remotos tipados.
//
// Problema que resolve: o gate de push avaliava TODOS os critérios, inclusive os que só podem ser verdade depois da
// publicação (push confirmado, PR integrado, baseline oficial). Resultado: ciclo (aceite -> push -> merge -> aceite) e,
// pior, uma evidência verde genérica (teste local) "provava" fatos remotos.
//
// Modelo (estende o gate existente; não cria outro subsistema de evidência):
//   - cada critério tem predicados determinísticos de estado Git (commit, push, merge, baseline), cada um numa fase;
//   - fatos remotos só entram por `jev-decide verify-remote`, que observa o remoto e grava um fato amarrado ao candidato;
//   - fase `publish` (autorização de publicação) adia critérios com predicados de fases posteriores; fase `final` exige todos;
//   - o julgador semântico NUNCA é consultado para critério com predicado de estado Git: o fato é determinístico.
import { spawnSync } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";

import { signText } from "./receipts.ts";

export type Phase = "LOCAL_VALIDATION" | "PUBLICATION" | "INTEGRATION" | "POST_INTEGRATION";
export type Predicate = "commit" | "push" | "merge" | "baseline";
export const PREDICATE_PHASE: Record<Predicate, Phase> = { commit: "LOCAL_VALIDATION", push: "PUBLICATION", merge: "INTEGRATION", baseline: "POST_INTEGRATION" };
const PHASE_ORDER: Phase[] = ["LOCAL_VALIDATION", "PUBLICATION", "INTEGRATION", "POST_INTEGRATION"];
export type EvalPhase = "publish" | "final";

const TARGET = "(?:develop|main|master|staging|trunk)";
const PREDICATES: Array<[Predicate, RegExp]> = [
  ["commit", /\bcommits?\b/i],
  ["push", /\b(?:push(?:ed|es)?|empurr\w+|publish(?:ed)?|publicad[oa]s?)\b|\b(?:para|to|no|on)\s+(?:o\s+)?(?:origin|remot[eo])\b/i],
  ["merge", new RegExp(`\\b(?:pr|pull request)\\b[^.;]*\\b(?:merge\\w*|mescl\\w*|integra\\w*)\\b|\\b(?:merge\\w*|mescl\\w*|integra\\w*)\\b[^.;]*\\b${TARGET}\\b`, "i")],
  ["baseline", /\bbaseline\b|\bbase\s+oficial\b|\bnova\s+base\b/i],
];

/** Predicados de estado Git que o critério afirma. Determinístico: nenhum modelo decide isto. */
export function criterionPredicates(criterion: string): Predicate[] {
  return PREDICATES.filter(([, re]) => re.test(criterion)).map(([p]) => p);
}

export function criterionPhases(criterion: string): Phase[] {
  const phases = new Set<Phase>(criterionPredicates(criterion).map((p) => PREDICATE_PHASE[p]));
  return PHASE_ORDER.filter((p) => phases.has(p));
}

/** Verdadeiro quando o critério ainda depende de fato posterior à autorização de publicação (push, merge, baseline). */
export function dependsOnPublication(criterion: string): boolean {
  return criterionPredicates(criterion).some((p) => p !== "commit");
}

// ---------- Fatos remotos ----------
export type RemoteFact = {
  id: string;
  kind: "push" | "merge" | "baseline";
  at: string;
  producer: "jev-decide verify-remote";
  /** Demanda e repositório a que o fato pertence: nunca atravessa demandas. */
  demandId: string;
  repoIdentity: string;
  remote?: string;
  branch?: string;
  target?: string;
  /** Commit candidato (HEAD observado) a que o fato se refere. */
  candidate: string;
  remoteSha?: string;
  pr?: number;
  mergeSha?: string;
  observed: string;
  exit: 0;
  /** HMAC (chave dos recibos) do conteúdo do fato: fato sem assinatura válida não conta. */
  mac?: string;
};

const factPayload = (f: RemoteFact) => JSON.stringify([f.id, f.kind, f.at, f.producer, f.demandId, f.repoIdentity, f.remote ?? null, f.branch ?? null, f.target ?? null, f.candidate, f.remoteSha ?? null, f.pr ?? null, f.mergeSha ?? null, f.observed]);
export const signFact = (stateDir: string, f: RemoteFact): RemoteFact => ({ ...f, mac: signText(stateDir, factPayload(f)) });
export function factIsAuthentic(stateDir: string, f: RemoteFact): boolean {
  if (!f.mac) return false;
  const want = Buffer.from(signText(stateDir, factPayload(f))), got = Buffer.from(f.mac);
  return want.length === got.length && timingSafeEqual(want, got);
}

export type Runner = (cmd: string, args: string[], cwd: string) => { status: number | null; stdout: string; stderr: string };
export const defaultRunner: Runner = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 60_000, maxBuffer: 4_000_000 });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
};

const git = (run: Runner, root: string, args: string[]) => run("git", ["-C", root, ...args], root);
const factId = (parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12);

function identity(run: Runner, root: string, remote: string): string | undefined {
  const r = git(run, root, ["remote", "get-url", remote]);
  return r.status === 0 ? r.stdout.trim().replace(/\.git$/, "").replace(/^git@([^:]+):/, "https://$1/") : undefined;
}

/** "owner/repo" de uma URL de remoto GitHub (ssh ou https); undefined se não for reconhecível. */
export function repoSlug(url: string | undefined): string | undefined {
  const m = url?.match(/github\.com[:/]+([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
  return m?.[1];
}

/**
 * Remoto OFICIAL de integração: `upstream` quando existe (origin é o fork de publicação), senão `origin`.
 * Merge e baseline só valem no oficial; push em origin nunca prova integração.
 */
export function authoritativeRemote(run: Runner, root: string): string {
  return git(run, root, ["remote", "get-url", "upstream"]).status === 0 ? "upstream" : "origin";
}
function guardOfficial(run: Runner, root: string, remote: string): string | undefined {
  const official = authoritativeRemote(run, root);
  return remote !== official ? `o remoto ${remote} não é o oficial de integração (${official}); push/merge em fork não prova integração` : undefined;
}

export type VerifyResult = { ok: true; fact: RemoteFact } | { ok: false; reason: string };

export function verifyPush(run: Runner, root: string, demandId: string, o: { remote?: string; branch: string }): VerifyResult {
  const remote = o.remote ?? "origin";
  const repoIdentity = identity(run, root, remote);
  if (!repoIdentity) return { ok: false, reason: `remoto ${remote} inexistente` };
  const head = git(run, root, ["rev-parse", "HEAD"]).stdout.trim();
  const ls = git(run, root, ["ls-remote", "--heads", remote, `refs/heads/${o.branch}`]);
  if (ls.status !== 0) return { ok: false, reason: `ls-remote falhou: ${ls.stderr.trim().slice(0, 120)}` };
  const remoteSha = ls.stdout.split(/\s+/)[0] ?? "";
  if (!remoteSha) return { ok: false, reason: `branch ${o.branch} inexistente no remoto` };
  if (remoteSha !== head) return { ok: false, reason: `o remoto ${o.branch} está em ${remoteSha.slice(0, 10)}, o candidato é ${head.slice(0, 10)}` };
  return { ok: true, fact: { id: factId(["push", demandId, repoIdentity, o.branch, head]), kind: "push", at: new Date().toISOString(), producer: "jev-decide verify-remote", demandId, repoIdentity, remote, branch: o.branch, candidate: head, remoteSha, observed: `git ls-remote ${remote} refs/heads/${o.branch} = ${remoteSha}`, exit: 0 } };
}

export function verifyMerge(run: Runner, root: string, demandId: string, o: { pr: number; target: string; remote?: string; pushed: RemoteFact[] }): VerifyResult {
  const remote = o.remote ?? authoritativeRemote(run, root);
  const wrong = guardOfficial(run, root, remote);
  if (wrong) return { ok: false, reason: wrong };
  const repoIdentity = identity(run, root, remote);
  const remoteUrl = git(run, root, ["remote", "get-url", remote]).stdout.trim();
  const githubSlug = repoSlug(remoteUrl);
  const slug = githubSlug ?? remoteUrl; // remoto não-GitHub só existe em fixtures; o gh real exige owner/repo
  if (!repoIdentity || !slug) return { ok: false, reason: "remoto oficial inexistente" };
  const view = run("gh", ["pr", "view", String(o.pr), "--repo", slug, "--json", "state,baseRefName,headRefOid,mergeCommit,url"], root);
  if (view.status !== 0) return { ok: false, reason: `gh pr view falhou: ${view.stderr.trim().slice(0, 120)}` };
  let pr: any;
  try { pr = JSON.parse(view.stdout); } catch { return { ok: false, reason: "resposta do gh ilegível" }; }
  if (pr.state !== "MERGED") return { ok: false, reason: `PR ${o.pr} está ${pr.state}, não MERGED` };
  if (pr.baseRefName !== o.target) return { ok: false, reason: `PR ${o.pr} integrou em ${pr.baseRefName}, esperado ${o.target}` };
  if (githubSlug && !String(pr.url ?? "").toLowerCase().startsWith(`https://github.com/${githubSlug.toLowerCase()}/pull/`)) return { ok: false, reason: `a URL do PR (${pr.url ?? "ausente"}) não pertence a github.com/${githubSlug}` };
  // O push foi no fork de publicação (origin); o PR integra no oficial. A ligação é o commit candidato, não o repositório.
  const pushed = o.pushed.find((f) => f.kind === "push" && f.demandId === demandId && f.candidate === pr.headRefOid);
  if (!pushed) return { ok: false, reason: "o PR não é do candidato publicado desta demanda (nenhum fato de push com este commit)" };
  const mergeSha = pr.mergeCommit?.oid;
  return { ok: true, fact: { id: factId(["merge", demandId, o.pr, pr.headRefOid, mergeSha]), kind: "merge", at: new Date().toISOString(), producer: "jev-decide verify-remote", demandId, repoIdentity, target: o.target, candidate: pr.headRefOid, pr: o.pr, ...(mergeSha ? { mergeSha } : {}), observed: `gh pr view ${o.pr}: MERGED into ${pr.baseRefName} (${pr.url ?? ""})`, exit: 0 } };
}

export function verifyBaseline(run: Runner, root: string, demandId: string, o: { target: string; remote?: string; merged: RemoteFact[] }): VerifyResult {
  const remote = o.remote ?? authoritativeRemote(run, root);
  const wrong = guardOfficial(run, root, remote);
  if (wrong) return { ok: false, reason: wrong };
  const repoIdentity = identity(run, root, remote);
  if (!repoIdentity) return { ok: false, reason: "remoto inexistente" };
  const merge = o.merged.find((f) => f.kind === "merge" && f.demandId === demandId && f.repoIdentity === repoIdentity && f.target === o.target);
  if (!merge) return { ok: false, reason: `sem fato de merge verificado para ${o.target} nesta demanda` };
  const fetch = git(run, root, ["fetch", "--quiet", remote, `refs/heads/${o.target}:refs/remotes/${remote}/${o.target}`]);
  if (fetch.status !== 0) return { ok: false, reason: `fetch de ${o.target} falhou: ${fetch.stderr.trim().slice(0, 120)}` };
  const tip = git(run, root, ["rev-parse", `refs/remotes/${remote}/${o.target}`]).stdout.trim();
  const needle = merge.mergeSha ?? merge.candidate;
  const contains = git(run, root, ["merge-base", "--is-ancestor", needle, tip]);
  if (contains.status !== 0) return { ok: false, reason: `${o.target} oficial (${tip.slice(0, 10)}) não contém ${needle.slice(0, 10)}` };
  return { ok: true, fact: { id: factId(["baseline", demandId, o.target, tip, needle]), kind: "baseline", at: new Date().toISOString(), producer: "jev-decide verify-remote", demandId, repoIdentity, target: o.target, candidate: merge.candidate, remoteSha: tip, ...(merge.mergeSha ? { mergeSha: merge.mergeSha } : {}), observed: `${remote}/${o.target} = ${tip} contém ${needle}`, exit: 0 } };
}

// ---------- Avaliação determinística de predicados ----------
export type PredicateStatus = { predicate: Predicate; phase: Phase; met: boolean; reason: string };

export type FactContext = { /** texto do critério: destino nomeado (remoto, branch) restringe quais fatos valem */ criterion?: string; demandId: string; head: string; facts: RemoteFact[]; commitsAhead: number };

/** Um predicado só vale com fato tipado do mesmo candidato; evidência genérica nunca o satisfaz. */
export function predicateStatus(p: Predicate, ctx: FactContext): PredicateStatus {
  const phase = PREDICATE_PHASE[p];
  // Só vale fato do candidato ATUAL: novo commit invalida push, merge e baseline anteriores (falha fechado).
  const mine = ctx.facts.filter((f) => f.demandId === ctx.demandId && f.candidate === ctx.head);
  const targets = [...(ctx.criterion ?? "").matchAll(new RegExp(`\\b${TARGET}\\b`, "gi"))].map((m) => m[0].toLowerCase());
  const onTarget = (f: RemoteFact) => !targets.length || (!!f.target && targets.includes(f.target.toLowerCase()));
  const merged = mine.filter((f) => f.kind === "merge" && onTarget(f));
  const done = (met: boolean, reason: string): PredicateStatus => ({ predicate: p, phase, met, reason });
  if (p === "commit") return done(ctx.commitsAhead > 0, ctx.commitsAhead > 0 ? `${ctx.commitsAhead} commit(s) além da base` : "nenhum commit além da base da demanda");
  if (p === "push") {
    const named = ctx.criterion?.match(/\b(origin|upstream)\b/i)?.[1]?.toLowerCase();
    const f = mine.find((x) => x.kind === "push" && (!named || x.remote === named));
    return done(!!f, f ? `push do candidato ${ctx.head.slice(0, 10)} verificado no remoto` : "sem fato de push verificado para o commit candidato atual");
  }
  if (p === "merge") return done(merged.length > 0, merged.length ? `PR ${merged[0].pr} integrado em ${merged[0].target}` : "sem fato de merge verificado (jev-decide verify-remote --kind merge)");
  const b = mine.find((x) => x.kind === "baseline" && onTarget(x) && merged.some((m) => m.target === x.target && m.candidate === x.candidate));
  return done(!!b, b ? `${b.target} oficial contém a entrega (${b.remoteSha?.slice(0, 10)})` : "sem fato de baseline oficial verificado (jev-decide verify-remote --kind baseline)");
}

export type Obligation = { criterion: string; phases: Phase[]; predicates: PredicateStatus[]; deferred: boolean };

export function evaluateObligations(criterion: string, phase: EvalPhase, ctx: FactContext): Obligation {
  const predicates = criterionPredicates(criterion).map((p) => predicateStatus(p, { ...ctx, criterion }));
  // Na autorização de publicação só pesam os predicados locais; os posteriores ficam adiados, nunca descartados.
  const deferred = phase === "publish" && predicates.some((s) => s.phase !== "LOCAL_VALIDATION");
  return { criterion, phases: criterionPhases(criterion), predicates, deferred };
}

// ---------- Próxima ação executável ----------
export type NextAction = {
  demandId: string;
  criterion: string;
  action: "verify_locally" | "publish" | "verify_remote_push" | "integrate_pr" | "verify_remote_merge" | "verify_remote_baseline" | "review";
  phase: Phase;
  expected: string;
  dependsOn: string[];
  eligible: boolean;
};

const ACTION: Record<Predicate, { action: NextAction["action"]; expected: string }> = {
  commit: { action: "verify_locally", expected: "commit local do candidato" },
  push: { action: "verify_remote_push", expected: "fato de push verificado (jev-decide verify-remote --kind push)" },
  merge: { action: "verify_remote_merge", expected: "fato de merge verificado (jev-decide verify-remote --kind merge --pr N --target B)" },
  baseline: { action: "verify_remote_baseline", expected: "fato de baseline oficial verificado (jev-decide verify-remote --kind baseline --target B)" },
};

/** Ações que podem produzir nova evidência, na ordem do ciclo de vida. Fase posterior só é elegível quando a anterior está satisfeita. */
export function planNextActions(demandId: string, obligations: Obligation[], publicationAuthorized: boolean): NextAction[] {
  const out: NextAction[] = [];
  // A ordem vale para a demanda inteira: baseline depende de merge, que depende de push, mesmo em critérios diferentes.
  const unmet = obligations.flatMap((o) => o.predicates.filter((s) => !s.met));
  for (const o of obligations) {
    for (const s of o.predicates) {
      if (s.met) continue;
      const prior = [...new Set(unmet.filter((x) => PHASE_ORDER.indexOf(x.phase) < PHASE_ORDER.indexOf(s.phase)).map((x) => x.predicate))];
      const gates = s.phase === "LOCAL_VALIDATION" ? [] : publicationAuthorized ? [] : ["publication_authorization"];
      out.push({ demandId, criterion: o.criterion, ...ACTION[s.predicate], phase: s.phase, dependsOn: [...prior, ...gates], eligible: !prior.length && !gates.length });
    }
  }
  return out;
}
