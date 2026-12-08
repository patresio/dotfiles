// Avaliação de entrega: critérios de aceite + diff sanitizado + evidências -> veredito estruturado -> ação aplicada.
//
// Reaproveita os contratos existentes (nenhum contrato novo): completion_judge (conclusão), diff_triage (classe de risco
// da mudança), scope_guard (escopo). O que o JEV decide só ESCALA; o determinístico é o piso:
//  - sem evidência verde posterior à última edição (ou a última verificação falhou) => nunca "complete";
//  - mudança crítica (segurança/autorização/tenant/schema) exige revisão independente registrada para ESTE diff,
//    qualquer que seja a resposta do JEV;
//  - escopo é só aviso (bloquear é permissão, não decisão probabilística).
// Consumo: o hook Stop barra a conclusão (decision:block) e `jev-decide deliver` devolve o veredito como código de saída.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { decideContract, diffFloor } from "./contracts.ts";
import { sanitize, type Decision, type DecisionLayer } from "./decision-layer.ts";
import { findReceipts } from "./receipts.ts";
import { completionInput, type TaskState } from "./taskstate.ts";

export type Verdict = "accept" | "incomplete" | "review_required";
export const EXIT_CODE: Record<Verdict, number> = { accept: 0, incomplete: 1, review_required: 2 };

export type Change = { file: string; added: number; removed: number; test: boolean; excerpt?: string; omitted?: string };
export type Changes = { files: Change[]; added: number; removed: number; diffHash: string; base: string };

const TEST_FILE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[jt]sx?$|\.test\.mjs$|(^|\/)test_[^/]+\.py$|_test\.py$|(^|\/)test-[^/]+\.sh$/;
// Conteúdo nunca sai destes arquivos (só caminho e contagem): segredos, credenciais, dados e dumps (podem conter dados pessoais, inclusive de menores).
const NO_CONTENT = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|p12|pfx|crt)|id_rsa[^/]*|[^/]*(secret|credential|token)[^/]*)$|\.(csv|tsv|xlsx?|sql|dump|jsonl?|ndjson|parquet|sqlite3?|db|log|lock|svg|png|jpe?g|webp|pdf)$|(^|\/)(fixtures?|seeds?|dumps?|data|samples?|uploads?)\//i;

// Raiz canônica do repositório (realpath do toplevel); sem git, o próprio diretório.
export function gitTop(dir: string): string {
  try {
    return execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim() || dir;
  } catch {
    return dir;
  }
}

const git = (root: string, args: string[], max = 8_000_000) =>
  execFileSync("git", ["-C", root, ...args], { timeout: 8000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: max });

function spreadIndexes(length: number, limit: number): Set<number> {
  if (length === 0 || limit <= 0) return new Set();
  if (length <= limit) return new Set(Array.from({ length }, (_, i) => i));
  if (limit <= 1) return new Set([length - 1]);
  return new Set(Array.from({ length: limit }, (_, i) => Math.round(i * (length - 1) / (limit - 1))));
}

// Diff da árvore de trabalho contra `base` (padrão HEAD; use a branch base para entregas já commitadas).
export function collectChanges(root: string, opts: { base?: string; maxFiles?: number; excerptChars?: number } = {}): Changes {
  const maxFiles = opts.maxFiles ?? 20;
  const excerptChars = opts.excerptChars ?? 500;
  // Base do diff: HEAD, ou o ancestral comum com `opts.base` (inclui o que já foi commitado desde então). O rótulo é "HEAD"
  // quando coincide com o HEAD, senão o SHA do ancestral: o mesmo rótulo identifica o diff nos recibos de revisão.
  const headSha = git(root, ["rev-parse", "HEAD"]).trim();
  const mergeBase = opts.base ? git(root, ["merge-base", opts.base, "HEAD"]).trim() : headSha;
  const rangeBase = mergeBase === headSha ? "HEAD" : mergeBase;
  const base = rangeBase;
  const tracked = git(root, ["diff", "--numstat", rangeBase]).split("\n").filter(Boolean).map((l) => {
    const [a, r, ...f] = l.split("\t");
    return { file: f.join("\t"), added: a === "-" ? 0 : Number(a), removed: r === "-" ? 0 : Number(r) };
  });
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]).split("\n").filter(Boolean).map((file) => {
    let added = 0;
    try {
      added = git(root, ["--no-pager", "diff", "--no-index", "--numstat", "/dev/null", file]).split("\t")[0] as any;
    } catch (e: any) {
      added = String(e?.stdout ?? "").split("\t")[0] as any; // --no-index sai com 1 quando há diferença
    }
    return { file, added: Number(added) || 0, removed: 0 };
  });
  const all = [...tracked, ...untracked];
  // Metadados de todos os arquivos alimentam o piso determinístico. Trechos são amostrados
  // ao longo do diff (incluindo o fim), para não favorecer alfabeticamente os primeiros 20.
  const excerptIndexes = spreadIndexes(all.length, maxFiles);
  const files: Change[] = all.map((c, index) => {
    const test = TEST_FILE.test(c.file);
    if (NO_CONTENT.test(c.file)) return { ...c, test, omitted: "conteúdo omitido (segredo, dado ou binário)" };
    if (!excerptIndexes.has(index)) return { ...c, test, omitted: "conteúdo omitido (amostra distribuída; metadados preservados)" };
    let raw = "";
    try {
      raw = untracked.some((u) => u.file === c.file)
        ? git(root, ["--no-pager", "diff", "--no-index", "-U0", "/dev/null", c.file])
        : git(root, ["diff", "-U0", rangeBase, "--", c.file]);
    } catch (e: any) {
      raw = String(e?.stdout ?? "");
    }
    const added = raw.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1)).join("\n");
    return { ...c, test, excerpt: sanitize(added, excerptChars, "head") };
  });
  const diffHash = createHash("sha256").update(JSON.stringify(all)).update(git(root, ["diff", rangeBase])).update(untrackedContent(root, untracked.map((u) => u.file))).digest("hex").slice(0, 16);
  return { files, added: all.reduce((n, c) => n + c.added, 0), removed: all.reduce((n, c) => n + c.removed, 0), diffHash, base };
}

function untrackedContent(root: string, files: string[]): string {
  const h = createHash("sha1");
  for (const f of files) {
    try {
      if (lstatSync(join(root, f)).isSymbolicLink()) h.update(f).update(readlinkSync(join(root, f)));
      else h.update(f).update(execFileSync("git", ["-C", root, "hash-object", "--", f], { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] }));
    } catch {
      h.update(f);
    }
  }
  return h.digest("hex");
}

// Sem git (ou git indisponível): usa os arquivos das edições registradas no estado da sessão, sem trechos do diff.
// Mantém o gate de evidência e a classe de risco por caminho; só perde o conteúdo que iria ao JEV.
export function changesFromState(s: TaskState, root: string): Changes {
  const files = Object.keys(s.editsByFile).map((f) => (f.startsWith(root + "/") ? f.slice(root.length + 1) : f));
  const list: Change[] = files.map((file) => ({ file, added: 0, removed: 0, test: TEST_FILE.test(file) }));
  return { files: list, added: s.linesAdded, removed: s.linesRemoved, diffHash: createHash("sha256").update(files.sort().join("|") + `|${s.editSeq}`).digest("hex").slice(0, 16), base: "state" };
}

export type DeliveryInput = { goal: string; acceptance: string[]; scope: string[]; evidence: string[]; staleEvidence: boolean; latestFailed: boolean; /** diff em que a última evidência verde foi registrada (se conhecido) */ evidenceDiffHash?: string };
// Contexto do gate: onde ficam os recibos de revisão e qual repositório está sendo avaliado.
export type DeliveryCtx = { stateDir: string; root: string; requireCriteria?: boolean };

export type DeliveryResult = {
  verdict: Verdict;
  exitCode: number;
  reasons: string[];
  advisories: string[];
  diffClass: string;
  completion: string;
  review: { required: boolean; satisfied: boolean; by?: string; receipt?: string };
  scope: { outOfScope: string[]; source: "jev" | "deterministic" };
  decisions: Record<string, { id: string; mode: string; status: string; answer: unknown; effective: unknown; appliedFromJev: boolean }>;
  changes: { files: number; added: number; removed: number; diffHash: string; base: string };
};

const brief = (d: Decision<any>) => ({ id: d.decisionId, mode: d.mode, status: d.status, answer: d.answer, effective: d.effective, appliedFromJev: d.appliedFromJev });

const CODE_FILE = /\.(py|[cm]?[jt]sx?|go|rs|java|rb|php|sh|bash|zsh|kt|swift|cs|c|cc|cpp|h)$/;
export const CRITICAL = new Set(["security_sensitive", "schema_change"]);

export function deliveryInput(s: TaskState): DeliveryInput {
  const lastOk = [...s.evidence].reverse().find((e) => e.ok);
  const c = completionInput(s);
  return { goal: c.goal, acceptance: c.criteria, scope: s.scope, evidence: c.evidence, staleEvidence: c.staleEvidence, latestFailed: c.latestFailed, evidenceDiffHash: lastOk?.diffHash };
}

export async function evaluateDelivery(layer: DecisionLayer, input: DeliveryInput, changes: Changes, ctx: DeliveryCtx): Promise<DeliveryResult> {
  const files = changes.files.map((f) => f.file);
  const reasons: string[] = [];
  const advisories: string[] = [];

  // 1) Classe de risco da mudança (JEV escala o piso determinístico; nunca rebaixa).
  const triage = await decideContract(layer, "diff_triage", { files, added: changes.added, removed: changes.removed });
  // Em SHADOW o efetivo já é o piso determinístico; em ACTIVE é max(JEV, piso).
  const diffClass = triage.effective as string;

  // Evidência obsoleta: registrada antes da última edição (contagem do hook) OU em outro diff (hash, vale mesmo para
  // alterações feitas fora do hook, p.ex. por script ou commit).
  const staleEvidence = input.staleEvidence || (input.evidenceDiffHash !== undefined && input.evidenceDiffHash !== changes.diffHash);

  // 2) Conclusão: critérios x diff sanitizado x evidências.
  const completion = await decideContract(layer, "completion_judge", {
    goal: input.goal, criteria: input.acceptance, evidence: input.evidence, staleEvidence, latestFailed: input.latestFailed,
    changes: changes.files.map((f) => ({ file: f.file, added: f.added, removed: f.removed, excerpt: f.excerpt })),
  });

  // 3) Escopo (apenas aviso).
  const scopeDecisions: Array<Decision<string>> = [];
  if (input.scope.length) {
    for (const f of files) scopeDecisions.push(await decideContract(layer, "scope_guard", { goal: input.goal, scope: input.scope, file: f }));
  }
  const outOfScope = scopeDecisions.map((d, i) => (d.effective === "out_of_scope" ? files[i] : null)).filter((x): x is string => !!x);
  const scopeFromJev = scopeDecisions.some((d) => d.appliedFromJev);

  // Veredito. Piso determinístico primeiro; o JEV só entra por cima.
  const noChange = changes.files.length === 0;
  if (!noChange) {
    if (!input.evidence.length) reasons.push("sem evidência de verificação (teste/lint/build) registrada");
    else if (staleEvidence) reasons.push("a evidência é anterior à última alteração do diff");
    if (input.latestFailed) reasons.push("a verificação mais recente falhou");
    if (completion.effective === "incomplete" && completion.appliedFromJev) reasons.push("algum critério de aceite não está coberto pela mudança nem pelas evidências (julgamento JEV)");
    if (completion.effective === "unverified" && !reasons.length) reasons.push("evidência ausente ou inválida para os critérios");
  }
  // Critérios de aceite são obrigatórios para mudança de código quando a política exige (perfil padrão): sem eles não há
  // o que verificar, e o JEV não pode inventar a cobertura.
  const codeChange = changes.files.some((f) => !f.test && CODE_FILE.test(f.file));
  if (!noChange && ctx.requireCriteria && codeChange && !input.acceptance.length) reasons.push("sem critérios de aceite declarados para mudança de código (jev-decide task --accept \"...\")");
  const incomplete = reasons.length > 0;

  const needsReview = !noChange && CRITICAL.has(diffClass);
  // Revisão só vale com recibo emitido por team-delegate para ESTE diff (repositório, base e conteúdo); autodeclaração não conta.
  const valid = needsReview ? findReceipts(ctx.stateDir, { repo: ctx.root, base: changes.base, diffHash: changes.diffHash })[0] : undefined;
  const review = { required: needsReview, satisfied: !needsReview || !!valid, ...(valid ? { by: valid.agent, receipt: valid.id } : {}) };
  const reviewMissing = needsReview && !valid;
  if (reviewMissing) {
    reasons.push(`mudança ${diffClass === "security_sensitive" ? "de segurança/autorização/tenant" : "de schema/migration"} exige revisão independente com origem comprovada (recibo do team-delegate para este diff)`);
  }
  if (!noChange && diffClass === "needs_tests" && !changes.files.some((f) => f.test)) advisories.push("código alterado sem arquivo de teste na mudança");
  if (outOfScope.length) advisories.push(`${scopeFromJev ? "fora do escopo (JEV)" : "fora do escopo declarado"}: ${outOfScope.slice(0, 5).join(", ")}${outOfScope.length > 5 ? "…" : ""}`);

  const verdict: Verdict = incomplete ? "incomplete" : reviewMissing ? "review_required" : "accept";
  const result: DeliveryResult = {
    verdict, exitCode: EXIT_CODE[verdict], reasons, advisories, diffClass, completion: completion.effective as string,
    review, scope: { outOfScope, source: scopeFromJev ? "jev" : "deterministic" },
    decisions: { diff_triage: brief(triage), completion_judge: brief(completion) },
    changes: { files: changes.files.length, added: changes.added, removed: changes.removed, diffHash: changes.diffHash, base: changes.base },
  };
  return result;
}

// Texto que o agente recebe quando a conclusão é barrada (ação concreta, comando exato).
export function blockMessage(r: DeliveryResult, sessionId: string, n: number, max: number): string {
  const todo: string[] = [];
  if (r.reasons.some((x) => x.startsWith("sem critérios"))) todo.push('declare objetivo, critérios e escopo: jev-decide task --goal "..." --accept "critério 1;critério 2" --scope "caminhos"');
  if (r.reasons.some((x) => x.startsWith("algum critério"))) todo.push("confira cada critério de aceite declarado: implemente ou teste o que falta, ou declare explicitamente o que ficou de fora");
  if (r.reasons.some((x) => /^(sem evidência|a evidência|a verificação)/.test(x))) todo.push("rode a verificação afetada depois da última edição e reporte o resultado (ou declare o que não foi verificado)");
  if (r.review.required && !r.review.satisfied) todo.push(`rode a revisão independente sobre este diff: team-delegate <codex|grok> review ${r.changes.base === "HEAD" ? "--uncommitted" : `--base ${r.changes.base} (árvore limpa, tudo commitado)`} (o recibo é emitido sozinho; declarar a revisão não vale, e qualquer edição depois dela exige nova revisão). Se não puder, a entrega fica pendente (review_required)`);
  return `Conclusão barrada (${n}/${max}): ${r.reasons.join("; ")}. Faça: ${todo.join("; depois ")}.`;
}

// ---------- Entrega pendente: encerrar a sessão sem aceite não é aceitar ----------
export type Pending = { sessionId: string; repo: string; verdict: Verdict; reasons: string[]; at: string; diffHash: string; goal: string; via: string };
const pdir = (stateDir: string) => join(stateDir, "pending");
const pfile = (stateDir: string, repo: string, sessionId: string) => join(pdir(stateDir), `${createHash("sha256").update(JSON.stringify([repo, sessionId])).digest("hex")}.json`);

export function recordPending(stateDir: string, p: Pending): void {
  try {
  mkdirSync(pdir(stateDir), { recursive: true, mode: 0o700 });
  const dest = pfile(stateDir, p.repo, p.sessionId);
  const tmp = `${dest}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(p, null, 1), { mode: 0o600 });
  renameSync(tmp, dest);
  } catch { /* a falha do registro não suprime o veredito incompleto do gate */ }
}

function pendingEntries(stateDir: string): Array<{ path: string; value: Pending }> {
  try {
    return readdirSync(pdir(stateDir)).filter((f) => f.endsWith(".json")).flatMap((f) => {
      const path = join(pdir(stateDir), f);
      try { return [{ path, value: JSON.parse(readFileSync(path, "utf8")) as Pending }]; }
      catch { return []; } // um arquivo incompleto não esconde as demais pendências
    });
  } catch { return []; }
}
export function listPending(stateDir: string, repo?: string): Pending[] {
  return pendingEntries(stateDir).map((entry) => entry.value).filter((p) => !repo || p.repo === repo);
}

// Aceite de uma tarefa não aceita outra, mesmo que ambas observem o mesmo diff.
// O nome real do arquivo preserva compatibilidade com pendências legadas.
export function clearPending(stateDir: string, repo: string, sessionId: string, _diffHash: string): void {
  for (const { path, value: p } of pendingEntries(stateDir)) {
    if (p.repo === repo && p.sessionId === sessionId) rmSync(path, { force: true });
  }
}

export const pendingText = (ps: Pending[]) =>
  ps.map((p) => `- sessão ${p.sessionId.slice(0, 8)} (${p.at.slice(0, 16)}): ${p.verdict}${p.goal ? ` — ${p.goal.slice(0, 100)}` : ""}; ${p.reasons.slice(0, 3).join("; ")}`).join("\n");
