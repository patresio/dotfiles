// Avaliação de entrega: critérios de aceite + diff + evidências -> veredito estruturado. Determinística, sem modelo:
//  - sem evidência verde ligada ao diff atual (ou a última verificação falhou) => nenhum critério é MET;
//  - critério com fato Git (commit/push/merge/baseline) só vale com fato tipado e autêntico;
//  - mudança crítica (segurança/autorização/tenant/schema) exige revisão independente registrada para ESTE diff
//    (recibo emitido pelo team-delegate); autodeclaração não conta;
//  - escopo é só aviso.
// Consumo: o hook Stop barra a conclusão (decision:block) e `jev-decide deliver` devolve o veredito como código de saída.
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { diffFloor, inScope, sanitize, type EventLog } from "./core.ts";
import { evaluateObligations, factIsAuthentic, planNextActions, type EvalPhase, type NextAction, type Obligation, type Phase, type RemoteFact } from "./obligations.ts";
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
// Artefatos de ferramentas do próprio agente (logs do pi-lens) não são parte da entrega e não podem poluir o diff do gate.
const TOOL_ARTIFACTS = /^\.pi-lens(-probe-home)?\//;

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
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]).split("\n").filter((f) => f && !TOOL_ARTIFACTS.test(f)).map((file) => {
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
    if (!excerptIndexes.has(index)) return { ...c, test, omitted: "conteúdo omitido (amostra distribuída; recuperável por critério)" };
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

export type DeliveryInput = { goal: string; acceptance: string[]; scope: string[]; evidence: string[]; staleEvidence: boolean; latestFailed: boolean; /** diff em que a evidência foi registrada */ evidenceDiffHash?: string;
  /** Critérios (1-based) com verificação vinculada falhando no estado atual. */ failedCriteria?: number[];
  /** Identidade da demanda: fatos remotos de outra demanda nunca valem. */ demandId?: string; remoteFacts?: RemoteFact[] };
// Contexto do gate: onde ficam os recibos de revisão e qual repositório está sendo avaliado.
// phase "publish" = a autorização deste candidato para publicação (push/PR): critérios cujo fato é posterior à publicação ficam
// adiados, nunca descartados. phase "final" (padrão) = aceite da entrega: todos os critérios.
export type DeliveryCtx = { stateDir: string; root: string; requireCriteria?: boolean; phase?: EvalPhase; runGit?: (args: string[]) => string };

export type DeliveryResult = {
  verdict: Verdict;
  exitCode: number;
  reasons: string[];
  advisories: string[];
  diffClass: string;
  completion: string;
  criterionDiagnostics: Array<{ id: string; criterion: string; result: "MET" | "NOT_MET" | "UNVERIFIED" | "DEFERRED"; examined: string[]; justification: string; missing?: string; judge?: { status: string; reason?: string };
    phases?: Phase[]; obligations?: Array<{ predicate: string; phase: Phase; met: boolean; reason: string }>; fingerprint?: string }>;
  /** "publish": autorização de publicação do candidato (NÃO é aceite da entrega). "final": aceite da entrega. */
  phase: EvalPhase;
  /** Verdadeiro só no aceite final com todos os critérios obrigatórios satisfeitos. */
  /** Só faltam fatos remotos (push/merge/baseline): aguarda autorização de publicação; não pede continuação. */
  readyForPublication: boolean;
  deliveryAccepted: boolean;
  deferred: string[];
  nextActions: NextAction[];
  review: { required: boolean; satisfied: boolean; by?: string; receipt?: string };
  scope: { outOfScope: string[]; source: "deterministic" };
  decisions: Record<string, never>;
  changes: { files: number; added: number; removed: number; diffHash: string; base: string };
};

// Documentação: único tipo de arquivo dispensado de evidência de teste. Qualquer outra extensão (.vue, .svelte, .sql, .yml...) conta como código.
const DOC_FILE = /\.(md|mdx|markdown|txt|rst|adoc)$/i;
const CODE_FILE = /\.(py|[cm]?[jt]sx?|go|rs|java|rb|php|sh|bash|zsh|kt|swift|cs|c|cc|cpp|h)$/;
export const CRITICAL = new Set(["security_sensitive", "schema_change"]);

export function deliveryInput(s: TaskState): DeliveryInput {
  const lastOk = [...s.evidence].reverse().find((e) => e.ok);
  const c = completionInput(s);
  const compatible = lastOk?.diffHash ? s.evidence.filter((e) => e.ok && e.diffHash === lastOk.diffHash).slice(-8) : [];
  const evidence = compatible.map((e) => `${e.command} -> ok${e.summary ? ` (${e.summary})` : ""}`);
  return { goal: c.goal, acceptance: c.criteria, scope: s.scope, evidence, staleEvidence: c.staleEvidence || (!!lastOk && !lastOk.diffHash), latestFailed: c.latestFailed, evidenceDiffHash: lastOk?.diffHash,
    failedCriteria: c.failedCriteria, demandId: s.sessionId, remoteFacts: s.remoteFacts ?? [] };
}

export async function evaluateDelivery(layer: EventLog, input: DeliveryInput, changes: Changes, ctx: DeliveryCtx): Promise<DeliveryResult> {
  const files = changes.files.map((f) => f.file);
  const reasons: string[] = [];
  const advisories: string[] = [];

  // 1) Classe de risco da mudança (JEV escala o piso determinístico; nunca rebaixa).
  const diffClass = diffFloor(files) ?? "routine";

  // Evidência obsoleta: registrada antes da última edição (contagem do hook) OU em outro diff (hash, vale mesmo para
  // alterações feitas fora do hook, p.ex. por script ou commit).
  const staleEvidence = input.staleEvidence || (!!input.evidence.length && input.evidenceDiffHash !== changes.diffHash);

  // 2) Conclusão: critérios x diff sanitizado x evidências.
  const currentEvidence = staleEvidence ? [] : input.evidence;
  const validReview = findReceipts(ctx.stateDir, { repo: ctx.root, base: changes.base, diffHash: changes.diffHash })[0];
  // Piso determinístico (o mesmo de antes do julgamento por critério): sem julgamento JEV aplicado (off, shadow, timeout, erro,
  // baixa confiança) vale a evidência verde ligada a este diff. O JEV em ACTIVE só pode acrescentar um veto ("incomplete") ou pedir mais contexto.
  // Mudança só de documentação (nenhum arquivo de código) não exige evidência de teste; falha registrada ainda bloqueia.
  const docsOnly = changes.files.length > 0 && changes.files.every((f) => DOC_FILE.test(f.file));
  const globalFloorOk = !input.latestFailed && (docsOnly || (!staleEvidence && currentEvidence.length > 0));
  const floorOk = globalFloorOk;
  const phase: EvalPhase = ctx.phase ?? "final";
  const sh = ctx.runGit ?? ((args: string[]) => git(ctx.root, args));
  let head = "";
  try { head = sh(["rev-parse", "HEAD"]).trim(); } catch { /* sem git */ }
  let commitsAhead = 0;
  if (head && changes.base && !["HEAD", "state"].includes(changes.base)) { try { commitsAhead = Number(sh(["rev-list", "--count", `${changes.base}..HEAD`]).trim()) || 0; } catch { /* base desconhecida */ } }
  const factCtx = { demandId: input.demandId ?? "", head, facts: (input.remoteFacts ?? []).filter((f) => factIsAuthentic(ctx.stateDir, f)), commitsAhead };
  const obligations: Obligation[] = [];
  const criterionDiagnostics: DeliveryResult["criterionDiagnostics"] = [];
  let diffChangedDuringEvaluation = false;
  for (let index = 0; index < input.acceptance.length; index++) {
    const criterion = input.acceptance[index];
    const id = `c${index + 1}-${createHash("sha256").update(criterion).digest("hex").slice(0, 8)}`;
    // Critério com predicado de estado Git (commit/push/merge/baseline): resolvido por fato tipado, sem julgador e sem o piso de
    // evidência genérica. Teste local verde nunca prova push, merge ou baseline.
    const obligation = evaluateObligations(criterion, phase, factCtx);
    if (obligation.predicates.length) {
      obligations.push(obligation);
      // Critério misto (texto além do predicado Git): o fato prova só o predicado; o resto exige evidência verde atual e sem falha vinculada.
      const allMet = obligation.predicates.every((p) => p.met) && floorOk && !(input.failedCriteria ?? []).includes(index + 1);
      // Adia-se só a parte pós-publicação: predicados locais e a evidência local do critério precisam estar satisfeitos já na publicação.
      const localOk = obligation.predicates.filter((p) => p.phase === "LOCAL_VALIDATION").every((p) => p.met) && floorOk && !(input.failedCriteria ?? []).includes(index + 1);
      const result = obligation.deferred ? (localOk ? "DEFERRED" : "UNVERIFIED") : allMet ? "MET" : "UNVERIFIED";
      const detail = obligation.predicates.map((p) => `${p.predicate}: ${p.reason}`).join("; ");
      criterionDiagnostics.push({ id, criterion, result, examined: [], phases: obligation.phases,
        obligations: obligation.predicates.map((p) => ({ predicate: p.predicate, phase: p.phase, met: p.met, reason: p.reason })),
        justification: result === "MET" ? `Fatos verificados: ${detail}.` : result === "DEFERRED" ? `Adiado para depois da publicação (fase ${obligation.phases.at(-1)}); não é dispensado: ${detail}.` : `Fato obrigatório não verificado: ${detail}.`,
        ...(result === "UNVERIFIED" ? { missing: obligation.predicates.filter((p) => !p.met).map((p) => `${p.predicate}: ${p.reason}`).join("; ") || "evidência verde atual e sem falha vinculada para a parte não-Git do critério" } : {}), judge: { status: "deterministic" } });
      layer.emit({ event: "completion_evidence", criterionId: id, criterion: sanitize(criterion, 240, "both"), rationale: sanitize(detail, 400, "both"), origin: "typed-fact", diffHash: changes.diffHash, result, judgeStatus: "deterministic", phases: obligation.phases });
      continue;
    }
    const criterionFloorOk = floorOk && !(input.failedCriteria ?? []).includes(index + 1);
    const mapped = criterionFloorOk ? "MET" : "UNVERIFIED";
    const justification = criterionFloorOk ? "Evidência verde ligada ao diff atual e sem falha vinculada a este critério."
      : "Sem evidência verde vinculada ao diff atual (ausente, antiga ou com falha); o critério não pode ser verificado.";
    criterionDiagnostics.push({ id, criterion, result: mapped, examined: [], justification, ...(mapped === "UNVERIFIED" ? { missing: "Evidência verificável e compatível com este diff." } : {}), judge: { status: "floor" } });
    layer.emit({ event: "completion_evidence", criterionId: id, criterion: sanitize(criterion, 240, "both"), rationale: justification, origin: criterionFloorOk ? "deterministic-floor" : "unverified-floor", result: mapped, diffHash: changes.diffHash });
  }
  let aggregate = (!docsOnly && (!currentEvidence.length || staleEvidence)) || input.latestFailed ? "unverified" : criterionDiagnostics.some((d) => d.result === "NOT_MET") ? "incomplete" : criterionDiagnostics.some((d) => d.result === "UNVERIFIED") ? "unverified" : "complete";
  // 3) Escopo (apenas aviso).
  const outOfScope = input.scope.length ? files.filter((f) => !inScope(input.scope, f)) : [];

  // Veredito. Piso determinístico primeiro; o JEV só entra por cima.
  const noChange = changes.files.length === 0;
  if (!noChange) {
    if (docsOnly) { /* documentação: sem exigência de evidência de teste */ }
    else if (!input.evidence.length) reasons.push("sem evidência de verificação (teste/lint/build) registrada");
    else if (staleEvidence) reasons.push(input.evidenceDiffHash === undefined ? "a evidência não possui vínculo com o hash do diff atual" : "a evidência é anterior à última alteração do diff ou pertence a outro hash");
    if (input.latestFailed) reasons.push("a verificação mais recente falhou");
    if (input.failedCriteria?.length) reasons.push(`verificação vinculada falhou para o(s) critério(s) ${input.failedCriteria.join(", ")}; a mesma verificação precisa passar de novo`);
    if (criterionDiagnostics.some((d) => d.result === "UNVERIFIED")) reasons.push("critério de aceite sem verificação suficiente: " + criterionDiagnostics.filter((d) => d.result === "UNVERIFIED").map((d) => d.id).join(", "));
  }
  // Fato de estado Git pendente nunca é dispensado por "sem diff": a demanda pode ter só critérios de publicação/integração.
  if (noChange) {
    const typedUnmet = criterionDiagnostics.filter((d) => (d.result === "UNVERIFIED" || d.result === "DEFERRED") && d.judge?.status === "deterministic").map((d) => d.id);
    if (typedUnmet.length) reasons.push("critério de aceite sem verificação suficiente: " + typedUnmet.join(", "));
  }
  // Critérios de aceite são obrigatórios para mudança de código quando a política exige (perfil padrão): sem eles não há
  // o que verificar, e o JEV não pode inventar a cobertura.
  const codeChange = changes.files.some((f) => !f.test && !DOC_FILE.test(f.file));
  if (!noChange && ctx.requireCriteria && codeChange && !input.acceptance.length) reasons.push("sem critérios de aceite declarados para mudança de código (jev-decide task --accept \"...\")");
  if (changes.base !== "state" && collectChanges(ctx.root, { base: changes.base, maxFiles: 0 }).diffHash !== changes.diffHash) diffChangedDuringEvaluation = true;
  if (diffChangedDuringEvaluation) {
    for (const d of criterionDiagnostics) {
      if (d.result === "DEFERRED") continue;
      d.result = "UNVERIFIED";
      d.justification = "O diff mudou durante a avaliação; decisões e evidências recuperadas foram invalidadas.";
      d.missing = "Reavaliar o diff estável com evidências vinculadas ao novo hash.";
    }
    aggregate = "unverified";
    layer.emit({ event: "completion_invalidated", diffHash: changes.diffHash, reason: "working_diff_changed_during_evaluation", criteria: criterionDiagnostics.map((d) => d.id) });
    if (!noChange && !reasons.some((x) => x.includes("mudou durante a avaliação"))) reasons.push("o diff mudou durante a avaliação; critérios permanecem UNVERIFIED");
  }
  // Pronto para publicação: o que falta são apenas fatos remotos tipados (push/merge/baseline) e todo o resto, incluindo a validação
  // local, está satisfeito. Não é falha nem pedido de continuação: a entrega aguarda autorização explícita de publicação.
  const unmetDiags = criterionDiagnostics.filter((d) => d.result === "UNVERIFIED" || d.result === "DEFERRED");
  const remoteOnly = (d: (typeof criterionDiagnostics)[number]) => d.judge?.status === "deterministic" && !!d.obligations?.length && d.obligations.filter((o) => !o.met).every((o) => o.phase !== "LOCAL_VALIDATION");
  const needsReview = !noChange && CRITICAL.has(diffClass);
  // Revisão só vale com recibo emitido por team-delegate para ESTE diff (repositório, base e conteúdo); autodeclaração não conta.
  const valid = needsReview && !diffChangedDuringEvaluation ? validReview : undefined;
  const review = { required: needsReview, satisfied: !needsReview || !!valid, ...(valid ? { by: valid.agent, receipt: valid.id } : {}) };
  const reviewMissing = needsReview && !valid;
  const readyForPublication = phase === "final" && !diffChangedDuringEvaluation && !reviewMissing && unmetDiags.length > 0 && unmetDiags.every(remoteOnly)
    && reasons.every((r) => r.startsWith("critério de aceite sem verificação suficiente"));
  if (readyForPublication) {
    reasons.splice(0, reasons.length, `READY_FOR_PUBLICATION: validação local e revisão concluídas; faltam apenas fatos remotos (${unmetDiags.map((d) => d.id).join(", ")}). Aguarda autorização explícita de push/PR/merge; não é falha e a continuação automática não ajuda.`);
  }
  const incomplete = reasons.length > 0;
  if (reviewMissing) {
    reasons.push(`mudança ${diffClass === "security_sensitive" ? "de segurança/autorização/tenant" : "de schema/migration"} exige revisão independente com origem comprovada (recibo do team-delegate para este diff)`);
  }
  if (!noChange && diffClass === "needs_tests" && !changes.files.some((f) => f.test)) advisories.push("código alterado sem arquivo de teste na mudança");
  // Artefatos de runtime versionados mudam durante o julgamento e instabilizam o hash das evidências. Nunca são ocultados: o diagnóstico aponta a migração.
  const trackedArtifacts = changes.files.filter((f) => TOOL_ARTIFACTS.test(f.file)).map((f) => f.file);
  if (trackedArtifacts.length) advisories.push(`artefatos de runtime versionados no diff (${trackedArtifacts.slice(0, 3).join(", ")}${trackedArtifacts.length > 3 ? "…" : ""}): rode \`git rm -r --cached .pi-lens-probe-home\` e mantenha \`.pi-lens*/\` no .gitignore; os logs vão para PI_LENS_HOME`);
  if (outOfScope.length) advisories.push(`fora do escopo declarado: ${outOfScope.slice(0, 5).join(", ")}${outOfScope.length > 5 ? "…" : ""}`);

  const verdict: Verdict = incomplete ? "incomplete" : reviewMissing ? "review_required" : "accept";
  const deferred = criterionDiagnostics.filter((d) => d.result === "DEFERRED").map((d) => d.id);
  const result: DeliveryResult = {
    verdict, exitCode: EXIT_CODE[verdict], reasons, advisories, diffClass, completion: aggregate, criterionDiagnostics,
    phase, readyForPublication, deliveryAccepted: phase === "final" && verdict === "accept" && !deferred.length, deferred,
    nextActions: planNextActions(input.demandId ?? "", obligations, phase === "publish" && verdict === "accept" || obligations.some((o) => o.predicates.some((p) => p.phase !== "LOCAL_VALIDATION" && p.met))),
    review, scope: { outOfScope, source: "deterministic" },
    decisions: {},
    changes: { files: changes.files.length, added: changes.added, removed: changes.removed, diffHash: changes.diffHash, base: changes.base },
  };
  return result;
}

// Texto que o agente recebe quando a conclusão é barrada (ação concreta, comando exato).
export function blockMessage(r: DeliveryResult, sessionId: string, n: number, max: number): string {
  const todo: string[] = [];
  if (r.reasons.some((x) => x.startsWith("sem critérios"))) todo.push('declare objetivo, critérios e escopo: jev-decide task --goal "..." --accept "critério 1;critério 2" --scope "caminhos"');
  if (r.reasons.some((x) => x.startsWith("algum critério") || x.startsWith("critério de aceite não atendido"))) todo.push("confira cada critério de aceite declarado: implemente ou teste o que falta, ou declare explicitamente o que ficou de fora");
  if (r.reasons.some((x) => x.startsWith("critério de aceite sem verificação suficiente") || x.includes("critérios permanecem UNVERIFIED"))) todo.push("recupere ou registre evidência verificável para cada critério ainda UNVERIFIED (skill completion-judge: `node <skills>/completion-judge/scripts/judge-pack.mjs --repo . --criterion \"...\" --page 1`) e reexecute o gate");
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
