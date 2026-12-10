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
import { QUESTION_VERSIONS, sanitize, validateChoice, type Decision, type DecisionLayer } from "./decision-layer.ts";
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
// Estados em que o classificador não produziu resposta utilizável: mais contexto não muda o resultado.
const JUDGE_DOWN = new Set(["timeout", "error", "invalid", "off", "killed"]);
const ledgerPath = (file: string) => NO_CONTENT.test(file) ? "[caminho sensível omitido]" : sanitize(file, 120, "head");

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
  deliveryAccepted: boolean;
  deferred: string[];
  nextActions: NextAction[];
  review: { required: boolean; satisfied: boolean; by?: string; receipt?: string };
  scope: { outOfScope: string[]; source: "jev" | "deterministic" };
  decisions: Record<string, { id: string; mode: string; status: string; answer: unknown; effective: unknown; appliedFromJev: boolean }>;
  changes: { files: number; added: number; removed: number; diffHash: string; base: string };
};

const brief = (d: Decision<any>) => ({ id: d.decisionId, mode: d.mode, status: d.status, answer: d.answer, effective: d.effective, appliedFromJev: d.appliedFromJev });

const CODE_FILE = /\.(py|[cm]?[jt]sx?|go|rs|java|rb|php|sh|bash|zsh|kt|swift|cs|c|cc|cpp|h)$/;
export const CRITICAL = new Set(["security_sensitive", "schema_change"]);

const WORDS = (s: string) => [...new Set((s.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? []).filter((w) => !["the", "and", "for", "with", "from", "that", "this", "uma", "para", "com", "dos", "das", "que", "por", "como"].includes(w)))];
const MAX_ROUNDS = Math.max(1, Math.min(6, Number(process.env.JEV_JUDGE_MAX_ROUNDS) || 4));
const judgeBudget = () => Math.max(1, Number(process.env.JEV_JUDGE_BUDGET) || 60);

// Artefatos que o próprio critério nomeia (caminho ou identificador de contrato). Existem no repositório mesmo sem fazer parte
// do diff: um critério sobre contratos já preparados não pode depender de eles terem sido alterados nesta mudança.
const ARTIFACT_PATH = /(?:^|[\s`"'(])((?:[\w.-]+\/)+[\w.-]+\.[A-Za-z0-9]{1,5})(?=$|[\s`"'),;:])/g;
const ARTIFACT_ID = /\b(?:TC|PLAN|ADR|PRD|RFC|SPEC)-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g;
export function referencedArtifacts(root: string, criterion: string, max = 8): string[] {
  const paths = [...criterion.matchAll(ARTIFACT_PATH)].map((m) => m[1]);
  const ids = [...new Set((criterion.match(ARTIFACT_ID) ?? []).map((x) => x.toLowerCase()))];
  if (!paths.length && !ids.length) return [];
  let tracked: string[] = [];
  try { tracked = git(root, ["ls-files"]).split("\n").filter(Boolean); } catch { return []; }
  const hit = tracked.filter((f) => !NO_CONTENT.test(f) && (paths.some((p) => f === p || f.endsWith(`/${p}`)) || ids.some((id) => f.toLowerCase().includes(id))));
  return hit.sort().slice(0, max);
}

export function retrieveCriterionEvidence(root: string, changes: Changes, criterion: string, exclude: string[] = [], limit = 3) {
  if (changes.base === "state") {
    return { files: [] as Array<{ file: string; added: number; removed: number; test: boolean; addedLines: string; lines: string }>, selected: [] as string[], matched: 0, omitted: changes.files.filter((f) => !NO_CONTENT.test(f.file)).map((f) => f.file) };
  }
  const terms = WORDS(criterion);
  const selected = new Set(exclude);
  const candidates = changes.files.filter((f) => !f.omitted?.includes("segredo") && !NO_CONTENT.test(f.file) && !selected.has(f.file));
  const ranked = candidates.map((f) => {
    let raw = "";
    try {
      try { git(root, ["ls-files", "--error-unmatch", f.file]); raw = git(root, ["diff", "-U2", changes.base, "--", f.file]).slice(0, 12000); }
      catch { raw = git(root, ["--no-pager", "diff", "--no-index", "-U2", "/dev/null", f.file]).slice(0, 12000); }
    } catch (e: any) { raw = String(e?.stdout ?? "").slice(0, 12000); }
    const lines = raw.split("\n");
    const score = terms.reduce((n, w) => n + ((f.file.toLowerCase().includes(w) ? 4 : 0) + (raw.toLowerCase().includes(w) ? 1 : 0)), 0) + (f.test && /test|valid|verif|pass/i.test(criterion) ? 5 : 0);
    const relevant = lines.filter((l) => /^[+\- ]/.test(l) && !/^(\+\+\+|---)/.test(l));
    const excerpt = sanitize(relevant.join("\n"), 300, "both");
    return { file: f.file, added: f.added, removed: f.removed, test: f.test, addedLines: excerpt, lines: relevant.slice(0, 1).map((l) => l.match(/@@.*\+(\d+)/)?.[1]).filter(Boolean).join(","), score };
  }).sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  // Todo arquivo cujo CAMINHO casa com termos do critério entra na 1ª página (até 8): quatro contratos relevantes não cabem em 3.
  const pathHits = ranked.filter((f) => terms.some((w) => f.file.toLowerCase().includes(w))).length;
  const take = Math.max(limit, Math.min(8, pathHits));
  // Artefatos nomeados pelo critério e fora do diff entram primeiro, com o conteúdo atual (não alterado) do arquivo.
  const present = new Set([...exclude, ...changes.files.map((f) => f.file)]);
  const referenced = referencedArtifacts(root, criterion).filter((f) => !present.has(f)).map((file) => {
    let text = "";
    try { text = readFileSync(join(root, file), "utf8").slice(0, 4000); } catch { /* arquivo removido do working tree */ }
    return { file, added: 0, removed: 0, test: false, addedLines: sanitize(text, 300, "head"), lines: "referenced" };
  });
  const files = [...referenced, ...ranked.slice(0, take).map(({ score, ...f }) => f)];
  return { files, selected: [...referenced.map((f) => f.file), ...ranked.slice(0, take).map((f) => f.file)], matched: ranked.filter((f) => f.score > 0).length, omitted: [...ranked.slice(take).map((f) => f.file), ...changes.files.filter((f) => NO_CONTENT.test(f.file)).map((f) => f.file)] };
}

export function deliveryInput(s: TaskState): DeliveryInput {
  const lastOk = [...s.evidence].reverse().find((e) => e.ok);
  const c = completionInput(s);
  const compatible = lastOk?.diffHash ? s.evidence.filter((e) => e.ok && e.diffHash === lastOk.diffHash).slice(-8) : [];
  const evidence = compatible.map((e) => `${e.command} -> ok${e.summary ? ` (${e.summary})` : ""}`);
  return { goal: c.goal, acceptance: c.criteria, scope: s.scope, evidence, staleEvidence: c.staleEvidence || (!!lastOk && !lastOk.diffHash), latestFailed: c.latestFailed, evidenceDiffHash: lastOk?.diffHash,
    failedCriteria: c.failedCriteria, demandId: s.sessionId, remoteFacts: s.remoteFacts ?? [] };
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
  const staleEvidence = input.staleEvidence || (!!input.evidence.length && input.evidenceDiffHash !== changes.diffHash);

  // 2) Conclusão: critérios x diff sanitizado x evidências.
  const currentEvidence = staleEvidence ? [] : input.evidence;
  const validReview = findReceipts(ctx.stateDir, { repo: ctx.root, base: changes.base, diffHash: changes.diffHash })[0];
  // Piso determinístico (o mesmo de antes do julgamento por critério): sem julgamento JEV aplicado (off, shadow, timeout, erro,
  // baixa confiança) vale a evidência verde ligada a este diff. O JEV em ACTIVE só pode acrescentar um veto ("incomplete") ou pedir mais contexto.
  const globalFloorOk = !staleEvidence && !input.latestFailed && currentEvidence.length > 0;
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
  const completionDecisions: Decision<string>[] = [];
  const rawAnswers: string[] = []; // resposta bruta do JEV por critério (observabilidade em SHADOW); o veredito usa só o efetivo
  let diffChangedDuringEvaluation = false;
  let judgeCalls = 0;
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
      rawAnswers.push(allMet ? "complete" : "unverified");
      layer.emit({ event: "completion_evidence", criterionId: id, criterion: sanitize(criterion, 240, "both"), rationale: sanitize(detail, 400, "both"), origin: "typed-fact", diffHash: changes.diffHash, result, judgeStatus: "deterministic", phases: obligation.phases });
      continue;
    }
    const criterionFloorOk = floorOk && !(input.failedCriteria ?? []).includes(index + 1);
    const retrieved = retrieveCriterionEvidence(ctx.root, changes, criterion);
    const presented = new Set<string>();
    const presentedEvidence = new Set<string>();
    let presentedReview: string | undefined;
    const state = {
      goal: sanitize(input.goal, 250, "both"), criteria: [sanitize(criterion, 350, "both")], criterion: sanitize(criterion, 350, "both"),
      diffHash: changes.diffHash,
      evidence: currentEvidence.slice(-4).map((e) => sanitize(e, 100, "head")),
      review: validReview ? { agent: sanitize(validReview.agent, 40, "head"), receiptId: sanitize(validReview.id, 48, "head"), repo: sanitize(ctx.root, 300, "head"), base: sanitize(changes.base, 80, "head"), diffHash: changes.diffHash, result: "PASS" } : undefined,
      omitted: [...retrieved.omitted, ...changes.files.filter((f) => NO_CONTENT.test(f.file) || f.omitted?.includes("segredo")).map((f) => f.file)].slice(0, 4).map(ledgerPath),
    };
    const q = { type: "choice", instructions: "Assess only this acceptance criterion against the current diff and matching passing evidence. If context is not enough, choose unverified; missing context is not proof of failure.", criteria: { complete: "MET: the current diff and/or matching evidence demonstrably satisfy the criterion.", incomplete: "NOT_MET: available current-diff evidence demonstrates the criterion is not satisfied.", unverified: "UNVERIFIED: available context cannot establish either result." } };
    let chosen: "complete" | "incomplete" | "unverified" = "unverified";
    let confidence = 0;
    let status = "unverified";
    let answer: unknown = null;
    let decisionId = "";
    let appliedFromJev = false;
    let criterionAttempts = 0;
    let judgeStatus = "none";
    let judgeReason = "";
    // Páginas de evidência são consumidas pelo julgador: cada rodada traz arquivos ainda não apresentados (até MAX_ROUNDS),
    // enquanto o critério seguir não verificado, houver fonte omitida e o JEV estiver respondendo.
    let seen = [...retrieved.selected];
    let accumulated = [...retrieved.files];
    for (let attempt = 0; attempt < MAX_ROUNDS; attempt++) {
      const recovery = attempt === 0 ? retrieved : retrieveCriterionEvidence(ctx.root, changes, criterion, seen);
      if (attempt > 0) {
        if (!recovery.files.length) break; // nada novo para mostrar: repetir a pergunta não ajuda
        seen = [...new Set([...seen, ...recovery.selected])];
        accumulated = [...accumulated, ...recovery.files];
      }
      const attemptFiles = attempt === 0 ? recovery.files : accumulated;
      if (judgeCalls >= judgeBudget()) { judgeStatus = "budget"; judgeReason = "orçamento de julgamentos da entrega esgotado"; retrieved.omitted = [...new Set([...retrieved.omitted, ...attemptFiles.map((f) => f.file)])]; chosen = "unverified"; break; }
      if (changes.base === "state") {
        retrieved.omitted = recovery.omitted;
        chosen = "unverified";
        break;
      }
      if (changes.base !== "state" && collectChanges(ctx.root, { base: changes.base, maxFiles: 0 }).diffHash !== changes.diffHash) {
        diffChangedDuringEvaluation = true;
        retrieved.omitted = [...new Set([...recovery.omitted, ...attemptFiles.map((f) => f.file)])];
        chosen = "unverified";
        break;
      }
      const attemptState: any = { ...state, changes: attemptFiles, recoveryAttempt: attempt };
      const maxInput = layer.config.points.completion_judge.maxInputChars;
      const pruned: string[] = [];
      while (JSON.stringify(attemptState).length > maxInput && attemptState.changes.length) pruned.push(attemptState.changes.pop().file);
      while (JSON.stringify(attemptState).length > maxInput && attemptState.evidence.length) attemptState.evidence.pop();
      retrieved.omitted = [...new Set([...recovery.omitted, ...pruned])];
      for (const f of attemptState.changes) presented.add(`${f.file}${f.lines ? `:${f.lines}` : ""}`);
      if (JSON.stringify(attemptState).length > maxInput) {
        retrieved.omitted = [...new Set([...retrieved.omitted, ...attemptFiles.map((f) => f.file)])];
        chosen = "unverified";
        break;
      }
      const result = await layer.decide<string>({
        point: "completion_judge", inputKey: JSON.stringify(attemptState), inputChars: JSON.stringify(attemptState).length,
        obtain: () => layer.deps.classifyDirect({ q }, attemptState, { timeoutMs: layer.config.points.completion_judge.timeoutMs, model: layer.config.jevModel }),
        validate: (raw) => validateChoice(raw, "q", ["complete", "incomplete", "unverified"]), deterministic: criterionFloorOk ? "complete" : "unverified", effect: "criterion-diagnostic",
        meta: { contract: "Completion Judge v2", criterionId: id, diffHash: changes.diffHash, recoveryAttempt: attempt },
      });
      criterionAttempts += 1;
      judgeCalls += 1;
      judgeStatus = result.status;
      judgeReason = sanitize(result.reason ?? "", 120, "head");
      if (!["off", "killed", "mandatory"].includes(result.status)) {
        for (const f of attemptState.changes) presented.add(`${ledgerPath(f.file)}${f.lines ? `:${f.lines}` : ""}`);
        for (const e of attemptState.evidence) presentedEvidence.add(`test/evidence#${createHash("sha256").update(e).digest("hex").slice(0, 10)} (${changes.diffHash})`);
        if (attemptState.review) presentedReview = `independent-review: ${attemptState.review.agent}/${attemptState.review.receiptId} (${changes.diffHash})`;
      }
      chosen = result.effective as typeof chosen; confidence = result.confidence ?? 0; status = result.status; answer = result.answer; decisionId = result.decisionId; appliedFromJev = result.appliedFromJev;
      completionDecisions.push(result);
      if (chosen === "complete" || attempt === MAX_ROUNDS - 1 || !retrieved.omitted.length || diffChangedDuringEvaluation || JUDGE_DOWN.has(result.status)) break;
    }
    // NOT_MET só é afirmado quando todo o conjunto pertinente foi examinado; com fontes omitidas vira UNVERIFIED.
    if (chosen === "incomplete" && retrieved.omitted.length) chosen = "unverified";
    // Piso determinístico: sem evidência verde vinculada ao diff atual (ausente, antiga ou com falha) nenhum critério é MET.
    if (!criterionFloorOk && chosen === "complete") chosen = "unverified";
    rawAnswers.push(answer === "complete" || answer === "incomplete" || answer === "unverified" ? answer : chosen);
    const mapped = chosen === "complete" ? "MET" : chosen === "incomplete" ? "NOT_MET" : "UNVERIFIED";
    const safeExamined = [...new Set([...presented, ...presentedEvidence, ...(presentedReview ? [presentedReview] : [])])];
    const justification = mapped === "MET" ? (appliedFromJev ? "O julgador encontrou suporte no contexto do diff atual e/ou evidência compatível." : `Sem julgamento JEV aplicado (${judgeStatus}); vale o piso determinístico: evidência verde vinculada ao diff atual.`)
      : mapped === "NOT_MET" ? "O contexto do diff atual demonstra que este critério não foi satisfeito."
      : criterionFloorOk ? "Contexto insuficiente para determinar o atendimento; ausência de evidência não foi tratada como falha."
      : "Sem evidência verde vinculada ao diff atual; o critério não pode ser verificado.";
    const missing = mapped !== "UNVERIFIED" ? undefined
      : retrieved.omitted.length ? `Fontes omitidas ou não recuperadas dentro do limite: ${retrieved.omitted.slice(0, 8).map(ledgerPath).join(", ")}` : "Evidência verificável e compatível com este diff.";
    // Entrada reproduzível da avaliação: mesmo fingerprint = mesmos insumos. O modelo é não determinístico; os insumos não precisam ser.
    const evalFingerprint = createHash("sha256").update(JSON.stringify([criterion, changes.diffHash, [...currentEvidence].map((e) => String(e).split(" -> ")[0]).sort(), [...safeExamined].sort(), QUESTION_VERSIONS.completion_judge, layer.config.jevModel, validReview?.id ?? null])).digest("hex").slice(0, 16);
    criterionDiagnostics.push({ id, criterion, result: mapped, examined: safeExamined, justification, ...(missing ? { missing } : {}), judge: { status: judgeStatus, ...(judgeReason ? { reason: judgeReason } : {}) }, fingerprint: evalFingerprint });
    const omittedFiles = [...new Set([...retrieved.omitted, ...changes.files.filter((f) => NO_CONTENT.test(f.file) || f.omitted?.includes("segredo")).map((f) => f.file)])];
    const inputHash = createHash("sha256").update(JSON.stringify([criterion, changes.diffHash, currentEvidence.length, safeExamined])).digest("hex").slice(0, 16);
    layer.emit({ event: "completion_evidence", criterionId: id, criterion: sanitize(criterion, 240, "both"), rationale: sanitize(justification, 400, "both"),
      evidenceConsidered: currentEvidence.slice(-8).map((e) => `evidence#${createHash("sha256").update(String(e).split(" -> ")[0]).digest("hex").slice(0, 10)}`), evidenceMissing: missing ? sanitize(missing, 300, "both") : null,
      judgeVersion: QUESTION_VERSIONS.completion_judge, inputHash, decisionId: decisionId || null, confidence: confidence || null, appliedFromJev,
      origin: mapped === "UNVERIFIED" && !criterionFloorOk ? "unverified-floor" : appliedFromJev ? "jev" : criterionFloorOk ? "deterministic-floor" : "unverified-floor", reviewReceipt: validReview?.id ?? null, diffHash: changes.diffHash, presented: safeExamined.map((x) => sanitize(x, 180, "head")), omitted: omittedFiles.slice(0, 100).map((file) => ({ file: ledgerPath(file), reason: NO_CONTENT.test(file) ? "conteúdo sensível/dado/binário" : changes.base === "state" ? "hash de estado não vincula o conteúdo deste arquivo" : "fora dos lotes limitados recuperados" })), omittedCount: omittedFiles.length, omittedTruncated: omittedFiles.length > 100, attempts: criterionAttempts, judgeStatus, result: mapped });
  }
  let aggregate = !currentEvidence.length || staleEvidence || input.latestFailed ? "unverified" : criterionDiagnostics.some((d) => d.result === "NOT_MET") ? "incomplete" : criterionDiagnostics.some((d) => d.result === "UNVERIFIED") ? "unverified" : "complete";
  const completion = completionDecisions[completionDecisions.length - 1] ?? await decideContract(layer, "completion_judge", {
    goal: input.goal, criteria: [], evidence: currentEvidence, staleEvidence, latestFailed: input.latestFailed, changes: [],
  });
  completion.answer = !floorOk ? "unverified" : rawAnswers.includes("incomplete") ? "incomplete" : rawAnswers.includes("unverified") ? "unverified" : "complete";
  completion.effective = aggregate;
  completion.appliedFromJev = completionDecisions.some((d) => d.appliedFromJev);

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
    else if (staleEvidence) reasons.push(input.evidenceDiffHash === undefined ? "a evidência não possui vínculo com o hash do diff atual" : "a evidência é anterior à última alteração do diff ou pertence a outro hash");
    if (input.latestFailed) reasons.push("a verificação mais recente falhou");
    if (input.failedCriteria?.length) reasons.push(`verificação vinculada falhou para o(s) critério(s) ${input.failedCriteria.join(", ")}; a mesma verificação precisa passar de novo`);
    if (criterionDiagnostics.some((d) => d.result === "NOT_MET") && completionDecisions.some((d) => d.appliedFromJev)) reasons.push("critério de aceite não atendido: " + criterionDiagnostics.filter((d) => d.result === "NOT_MET").map((d) => d.id).join(", "));
    if (criterionDiagnostics.some((d) => d.result === "UNVERIFIED")) reasons.push("critério de aceite sem verificação suficiente: " + criterionDiagnostics.filter((d) => d.result === "UNVERIFIED").map((d) => d.id).join(", "));
  }
  // Fato de estado Git pendente nunca é dispensado por "sem diff": a demanda pode ter só critérios de publicação/integração.
  if (noChange) {
    const typedUnmet = criterionDiagnostics.filter((d) => (d.result === "UNVERIFIED" || d.result === "DEFERRED") && d.judge?.status === "deterministic").map((d) => d.id);
    if (typedUnmet.length) reasons.push("critério de aceite sem verificação suficiente: " + typedUnmet.join(", "));
  }
  // Critérios de aceite são obrigatórios para mudança de código quando a política exige (perfil padrão): sem eles não há
  // o que verificar, e o JEV não pode inventar a cobertura.
  const codeChange = changes.files.some((f) => !f.test && CODE_FILE.test(f.file));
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
    completion.answer = aggregate;
    completion.effective = aggregate;
    layer.emit({ event: "completion_invalidated", diffHash: changes.diffHash, reason: "working_diff_changed_during_evaluation", criteria: criterionDiagnostics.map((d) => d.id) });
    if (!noChange && !reasons.some((x) => x.includes("mudou durante a avaliação"))) reasons.push("o diff mudou durante a avaliação; critérios permanecem UNVERIFIED");
  }
  const incomplete = reasons.length > 0;
  const needsReview = !noChange && CRITICAL.has(diffClass);
  // Revisão só vale com recibo emitido por team-delegate para ESTE diff (repositório, base e conteúdo); autodeclaração não conta.
  const valid = needsReview && !diffChangedDuringEvaluation ? validReview : undefined;
  const review = { required: needsReview, satisfied: !needsReview || !!valid, ...(valid ? { by: valid.agent, receipt: valid.id } : {}) };
  const reviewMissing = needsReview && !valid;
  if (reviewMissing) {
    reasons.push(`mudança ${diffClass === "security_sensitive" ? "de segurança/autorização/tenant" : "de schema/migration"} exige revisão independente com origem comprovada (recibo do team-delegate para este diff)`);
  }
  if (!noChange && diffClass === "needs_tests" && !changes.files.some((f) => f.test)) advisories.push("código alterado sem arquivo de teste na mudança");
  // Artefatos de runtime versionados mudam durante o julgamento e instabilizam o hash das evidências. Nunca são ocultados: o diagnóstico aponta a migração.
  const trackedArtifacts = changes.files.filter((f) => TOOL_ARTIFACTS.test(f.file)).map((f) => f.file);
  if (trackedArtifacts.length) advisories.push(`artefatos de runtime versionados no diff (${trackedArtifacts.slice(0, 3).join(", ")}${trackedArtifacts.length > 3 ? "…" : ""}): rode \`git rm -r --cached .pi-lens-probe-home\` e mantenha \`.pi-lens*/\` no .gitignore; os logs vão para PI_LENS_HOME`);
  if (outOfScope.length) advisories.push(`${scopeFromJev ? "fora do escopo (JEV)" : "fora do escopo declarado"}: ${outOfScope.slice(0, 5).join(", ")}${outOfScope.length > 5 ? "…" : ""}`);

  const verdict: Verdict = incomplete ? "incomplete" : reviewMissing ? "review_required" : "accept";
  const deferred = criterionDiagnostics.filter((d) => d.result === "DEFERRED").map((d) => d.id);
  const result: DeliveryResult = {
    verdict, exitCode: EXIT_CODE[verdict], reasons, advisories, diffClass, completion: completion.effective as string, criterionDiagnostics,
    phase, deliveryAccepted: phase === "final" && verdict === "accept" && !deferred.length, deferred,
    nextActions: planNextActions(input.demandId ?? "", obligations, phase === "publish" && verdict === "accept" || obligations.some((o) => o.predicates.some((p) => p.phase !== "LOCAL_VALIDATION" && p.met))),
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
