// Regras DETERMINÍSTICAS de publicação e integração (sem modelo). Funções puras: a mesma entrada dá sempre a mesma decisão.
import { isSensitivePath } from "./forge.ts";
import type { CheckFacts, PrFacts } from "./forge.ts";
import { protectedBranches, type PublishPolicy } from "./project.ts";

export const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "demanda";

export function branchFor(p: PublishPolicy, task: string, goal: string, runId: string): string {
  const prefixes = p.branchPrefixes?.length ? p.branchPrefixes : ["feat", "fix", "docs", "chore", "refactor", "test"];
  const want = task === "debugging" ? "fix" : task === "docs" ? "docs" : "feat";
  const prefix = prefixes.includes(want) ? want : prefixes[0];
  return `${prefix}/${slugify(goal)}-${runId.slice(-6)}`;
}

export function commitMessage(goal: string, runId: string, task: string): string {
  const type = task === "debugging" ? "fix" : task === "docs" ? "docs" : "feat";
  const subject = goal.replace(/\s+/g, " ").trim().slice(0, 68);
  return `${type}: ${subject}\n\nWorkspace-Run: ${runId}\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`;
}

/** Bloqueia o que não pode ser commitado: arquivo sensível ou fora do escopo declarado. */
export function stagingCheck(files: string[], scope: string[]): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const sens = files.filter(isSensitivePath);
  if (sens.length) reasons.push(`arquivo sensível no diff: ${sens.join(", ")}`);
  if (scope.length) {
    const out = files.filter((f) => !scope.some((s) => f === s || f.startsWith(s.endsWith("/") ? s : s + "/")));
    if (out.length) reasons.push(`alterações fora do escopo (${scope.join(", ")}): ${out.slice(0, 5).join(", ")}`);
  }
  return { ok: reasons.length === 0, reasons };
}

export type CiVerdict = { state: "success" | "failure" | "pending"; reasons: string[] };
export function ciVerdict(c: CheckFacts, localHead: string, required: string[]): CiVerdict {
  if (c.headSha !== localHead) return { state: "pending", reasons: [`checks do SHA ${c.headSha.slice(0, 8) || "?"}, esperado ${localHead.slice(0, 8)}`] };
  if (!c.checks.length) return { state: "pending", reasons: ["nenhum check registrado ainda"] };
  const failed = c.checks.filter((x) => x.state === "failure").map((x) => x.name);
  if (failed.length) return { state: "failure", reasons: [`falharam: ${failed.join(", ")}`] };
  const missing = required.filter((n) => !c.checks.some((x) => x.name === n));
  if (c.checks.some((x) => x.state === "pending") || missing.length) return { state: "pending", reasons: [...(missing.length ? [`checks exigidos ausentes: ${missing.join(", ")}`] : []), "checks em andamento"] };
  const notOk = required.filter((n) => c.checks.find((x) => x.name === n)?.state !== "success");
  if (notOk.length) return { state: "failure", reasons: [`checks exigidos sem sucesso: ${notOk.join(", ")}`] };
  return { state: "success", reasons: [] };
}

export type MergeFacts = {
  localSlug: string | null; localBranch: string; localHead: string; pr: PrFacts | null; ci: CiVerdict;
  /** o gate de entrega, reavaliado agora, sobre o conteúdo atual */
  deliver: { verdict: string; reviewSatisfied: boolean; reviewRequired: boolean } | null;
  approvedSha: string | null; mergeRequested: boolean;
};
export type MergeDecision = { action: "merge" | "needs_approval" | "blocked"; reasons: string[] };

export function mergeGate(p: PublishPolicy, f: MergeFacts): MergeDecision {
  const why: string[] = [];
  if (f.localSlug !== p.repo) why.push(`identidade do remoto (${f.localSlug ?? "desconhecida"}) difere da política`);
  if (protectedBranches(p).includes(f.localBranch)) why.push(`branch de origem protegida (${f.localBranch})`);
  if (!f.pr) why.push("PR inexistente");
  else {
    if (f.pr.headRepo !== p.repo) why.push("repositório de origem do PR difere da política");
    if (f.pr.state !== "OPEN") why.push(`PR em estado ${f.pr.state}`);
    if (f.pr.headRef !== f.localBranch) why.push("branch do PR difere da branch local");
    if (f.pr.baseRef !== p.base) why.push(`alvo do PR (${f.pr.baseRef}) difere do alvo da política (${p.base})`);
    if (f.pr.headSha !== f.localHead) why.push(`SHA do PR (${f.pr.headSha.slice(0, 8)}) difere do commit validado (${f.localHead.slice(0, 8)})`);
    if (f.pr.mergeable === "CONFLICTING") why.push("PR com conflitos");
    else if (f.pr.mergeable !== "MERGEABLE") why.push("mergeabilidade ainda desconhecida");
  }
  if (f.ci.state !== "success") why.push(`CI ${f.ci.state}${f.ci.reasons.length ? `: ${f.ci.reasons.join("; ")}` : ""}`);
  if (!f.deliver) why.push("gate de entrega sem resposta");
  else {
    if (f.deliver.verdict !== "accept") why.push(`gate de entrega: ${f.deliver.verdict}`);
    if (f.deliver.reviewRequired && !f.deliver.reviewSatisfied) why.push("revisão independente sem recibo para o conteúdo atual");
  }
  if (why.length) return { action: "blocked", reasons: why };
  // autorização: política do projeto. Alvo de aprovação (staging/main/produção) exige `jev-run approve` ligado ao SHA exato.
  if (["main", "master", "staging", "production", ...(p.approvalTargets ?? [])].includes(p.base)) return f.approvedSha === f.localHead ? { action: "merge", reasons: [] } : { action: "needs_approval", reasons: [`alvo ${p.base} exige aprovação humana do SHA ${f.localHead.slice(0, 8)}`] };
  const m = p.merge ?? {};
  if (m.auto !== true) return f.approvedSha === f.localHead ? { action: "merge", reasons: [] } : { action: "needs_approval", reasons: ["merge automático não autorizado pela política do projeto"] };
  if (!(m.targets ?? ["develop"]).includes(p.base)) return { action: "blocked", reasons: [`alvo ${p.base} fora de merge.targets`] };
  return { action: "merge", reasons: [] };
}
