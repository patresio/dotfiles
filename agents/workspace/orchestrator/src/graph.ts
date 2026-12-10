// Grafo LangGraph da demanda. Fase de entrega: register -> route -> execute -> verify -> judge -> (execute | review | commit).
// Fase de integração (só com --publish): commit -> judge -> push -> pr -> ci -> merge -> confirm -> learn -> finalize.
// O grafo COORDENA e APLICA: julgamento, recibo, pendência e regras de merge são componentes existentes ou funções puras
// (jev-decide task/evidence/deliver, team-delegate, publish.ts); nada é "recomendado ao agente".
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Adapters, Evidence, RunInfo, Verdict } from "./adapters.ts";
import type { Policy } from "./policy.ts";
import { ciPolicy, loadProject, protectedBranches, type PublishPolicy } from "./project.ts";
import { branchFor, ciVerdict, commitMessage, mergeGate, stagingCheck } from "./publish.ts";

export type Status = "running" | "accepted" | "merged" | "pending" | "closed" | "aborted" | "waiting_ci" | "awaiting_approval" | "awaiting_owner";
export const PARKED: Status[] = ["waiting_ci", "awaiting_approval", "awaiting_owner"];

const last = <T,>(_: T, b: T) => b;
const cat = <T,>(a: T[], b: T[]) => a.concat(b);
const ch = <T,>(d: () => T) => Annotation<T>({ reducer: last, default: d });

export const State = Annotation.Root({
  runId: ch(() => ""), repo: ch(() => ""), goal: ch(() => ""), accept: ch<string[]>(() => []), scope: ch<string[]>(() => []),
  verifyCmds: ch<string[]>(() => []), baseSha: ch(() => ""), startedAt: ch(() => 0),
  kind: ch<"code" | "docs">(() => "code"), publish: ch(() => false), fresh: ch(() => false), phase: ch(() => ""),
  // controle
  status: ch<Status>(() => "running"), stopReason: ch(() => ""), abortRequested: ch(() => false), routedTask: ch(() => ""), selectedSkill: ch(() => ""), skillDecisionId: ch(() => ""),
  execRuns: ch(() => 0), reviewRuns: ch(() => 0), costUsd: ch(() => 0), reverifyRuns: ch(() => 0), validationRetries: ch(() => 0),
  costUnknown: ch(() => false),
  // ciclo de entrega
  reviewFindings: ch(() => ""), evidence: ch<Evidence[]>(() => []), verdict: ch<Verdict | null>(() => null), receipt: ch(() => ""),
  // publicação (política congelada no registro: a retomada não muda de regra no meio)
  pub: ch<PublishPolicy | null>(() => null), projectId: ch(() => ""), stage: ch<"exec" | "committed">(() => "exec"),
  branch: ch(() => ""), commitSha: ch(() => ""), pushed: ch(() => false), prNumber: ch(() => 0), prUrl: ch(() => ""),
  ciState: ch(() => ""), ciFixRuns: ch(() => 0), ciFailure: ch(() => ""), approvedSha: ch(() => ""), mergedSha: ch(() => ""),
  // decisão do proprietário
  ownerQuestion: ch(() => ""), ownerAnswer: ch(() => ""),
  followUps: ch<Array<{ kind: string; goal: string; scope: string[] }>>(() => []),
  history: Annotation<Array<{ step: string; at: string; detail: string }>>({ reducer: cat, default: () => [] }),
});
export type S = typeof State.State;

export const sessionOf = (runId: string) => `orch-${runId}`;
const info = (s: S): RunInfo => ({ runId: s.runId, sessionId: sessionOf(s.runId), repo: s.repo, goal: s.goal, accept: s.accept, scope: s.scope, verify: s.verifyCmds, baseSha: s.baseSha || undefined, selectedSkill: s.selectedSkill || undefined });
const now = () => new Date().toISOString();
const h = (step: string, detail: string) => ({ history: [{ step, at: now(), detail }] });
const fin = (status: Status, stopReason: string, step: string) => ({ status, stopReason, ...h(step, `${status}: ${stopReason}`) });

export type Deps = { adapters: Adapters; policy: Policy; stateDir: string; crashAt?: string };

export function buildGraph(d: Deps) {
  const { adapters: A, policy: P } = d;
  const dir = join(d.stateDir, "orchestrator");
  const sleep = A.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // Telemetria da orquestração (efeitos colaterais reais), separada da telemetria de decisão do JEV.
  const emit = (runId: string, kind: string, data: Record<string, unknown> = {}) => {
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      appendFileSync(join(dir, "events.jsonl"), JSON.stringify({ ts: now(), runId, kind, ...data }) + "\n");
    } catch {
      // telemetria nunca derruba o fluxo
    }
  };
  const guardCrash = (node: string) => {
    if (d.crashAt === node) process.kill(process.pid, "SIGKILL");
  };
  const overBudget = (s: S) => s.costUsd >= P.totalBudgetUsd;
  const overDeadline = (s: S) => Date.now() - s.startedAt > P.wallClockSec * 1000;
  const F = () => {
    if (!A.forge) throw new Error("forge ausente: publicação indisponível");
    return A.forge;
  };
  const policyOf = (s: S): PublishPolicy => {
    if (!s.pub) throw new Error("sem política de publicação");
    return s.pub;
  };

  // ---------- entrada ----------
  // Reentrada: uma execução estacionada (CI, aprovação, decisão do proprietário) volta a "running" e segue para a fase guardada.
  const dispatch = async (s: S) => (PARKED.includes(s.status) ? { status: "running" as Status, stopReason: "" } : {});
  const afterDispatch = (s: S): string => (s.abortRequested ? "finalize" : s.phase && ["ci", "merge", "execute"].includes(s.phase) ? s.phase : "register");

  const register = async (s: S) => {
    guardCrash("register");
    const st = await A.jev.status(s.repo);
    if (!st.projectMatched) return fin("aborted", "repositório não habilitado (jev-decide enroll DIR)", "register");
    if (!s.accept.length) return fin("aborted", "sem critérios de aceite: a demanda precisa de pelo menos um", "register");
    let pub: PublishPolicy | null = null;
    let projectId = "";
    if (s.publish) {
      const proj = loadProject(s.repo);
      if (!proj?.publish) return fin("aborted", "--publish sem política de publicação no overlay privado do projeto", "register");
      if (!A.forge) return fin("aborted", "publicação indisponível neste executor (sem forge)", "register");
      pub = proj.publish;
      projectId = proj.id;
      const slug = await A.forge.slugOf(s.repo, pub.remote ?? "origin");
      if (slug !== pub.repo) return fin("aborted", `identidade do remoto (${slug ?? "desconhecida"}) difere da política do projeto`, "register");
      // alterações prévias do usuário nunca entram numa demanda: o trabalho começa numa worktree limpa
      if ((await A.forge.changed(s.repo)).length) return fin("aborted", "worktree com alterações prévias: use uma worktree limpa para publicar", "register");
    }
    // Demanda nova nasce de uma branch nova na base ATUALIZADA do remoto (política "fetch e base em upstream/develop").
    let freshBranch = "";
    if (s.fresh && pub && A.forge) {
      freshBranch = branchFor(pub, s.kind === "docs" ? "docs" : "implementation", s.goal, s.runId);
      await A.forge.freshBranch(s.repo, pub.baseRemote ?? pub.remote ?? "origin", pub.base, freshBranch);
      emit(s.runId, "side_effect", { op: "git.fresh-branch", branch: freshBranch });
    }
    const r = await A.jev.register(info(s));
    emit(s.runId, "side_effect", { op: "jev.task" });
    return { baseSha: r.baseSha ?? "", ...(freshBranch ? { branch: freshBranch } : {}), startedAt: s.startedAt || Date.now(), pub, projectId, ...h("register", `base ${String(r.baseSha ?? "").slice(0, 8)}; ${s.accept.length} critério(s)${pub ? `; publicação -> ${pub.prRepo ?? pub.repo}:${pub.base}` : ""}`) };
  };
  const afterRegister = (s: S) => (s.status === "running" ? "route" : "finalize");

  const route = async (s: S) => {
    guardCrash("route");
    const r = await A.jev.route(s.goal, s.repo);
    const selectedSkill = r.ok && r.skillApplied === true ? (r.skill ?? "") : "";
    emit(s.runId, "side_effect", { op: "jev.route", task: r.task, skill: selectedSkill || null, skillDecisionId: r.skillDecisionId ?? null });
    // Pesquisa/revisão pura não produz entrega de código. Documentação (kind docs) é entrega e nunca é encerrada aqui.
    if (s.kind === "code" && (r.task === "research" || r.task === "review")) return { routedTask: r.task, ...fin("closed", `JEV classificou como ${r.task}: não há entrega de código a avaliar`, "route") };
    return { selectedSkill, skillDecisionId: selectedSkill ? (r.skillDecisionId ?? "") : "", routedTask: s.kind === "docs" ? "docs" : (r.task ?? ""), ...h("route", `JEV: ${r.task ?? "sem classificação"} -> executor Pi (agent-lean/DEV)`) };
  };
  const afterRoute = (s: S) => (s.status === "running" ? "execute" : "finalize");

  // ---------- entrega ----------
  const execute = async (s: S) => {
    guardCrash("execute");
    if (s.abortRequested) return {};
    const attempt = s.execRuns;
    const fix = (s.verdict && s.verdict.verdict !== "accept") || !!s.ciFailure;
    const failed = s.evidence.filter((e) => !e.ok).map((e) => `${e.command} -> ${e.summary || "falhou"}`);
    const docs = s.kind === "docs";
    const prompt = [
      `Você é o executor de uma demanda orquestrada. Trabalhe no diretório atual; siga o AGENTS.md/CLAUDE.md do projeto.`,
      `Objetivo: ${s.goal}`,
      `Critérios de aceite (todos obrigatórios):\n${s.accept.map((a, i) => `${i + 1}. ${a}`).join("\n")}`,
      s.scope.length ? `Escopo (altere só isto): ${s.scope.join(", ")}` : "",
      s.verifyCmds.length ? `Verificações que o orquestrador vai rodar: ${s.verifyCmds.join(" ; ")}` : "",
      docs ? `Esta é uma demanda de DOCUMENTAÇÃO (Spec-Driven Development). Siga a skill global \`sdd\`: cada informação tem um dono só; separe fato comprovado (com fonte: arquivo, teste ou configuração), decisão aprovada, proposta e pendência; não invente. Decisão arquitetural relevante vira ADR (contexto, alternativas, decisão, consequências) com Status: Proposta. A verificação (\`jev-run docs-check\`) é executada pelo orquestrador depois de você: não rode nem pergunte sobre ferramentas. DECISAO_PENDENTE é só para decisão de NEGÓCIO ou ARQUITETURA que apenas o proprietário pode tomar (nunca dúvida de ferramenta, caminho ou formato: resolva sozinho pelo repositório); nesse caso NÃO a invente e termine a resposta com uma linha exata \`DECISAO_PENDENTE: <pergunta objetiva>\`.` : "",
      `Regras: não faça commit, push, reset nem checkout; ${docs ? "valide com a verificação indicada" : "escreva ou atualize os testes dos critérios"}; não declare ter revisado nada; responda com um resumo curto.`,
      s.reviewFindings ? `Achados da revisão independente (corrija e preserve os testes):\n${s.reviewFindings}` : "",
      s.ownerAnswer ? `\nDecisão do proprietário (use como definitiva): ${s.ownerAnswer}` : "",
      fix && !s.ciFailure ? `\nA tentativa anterior foi RECUSADA pelo gate de entrega.\nMotivos: ${s.verdict!.reasons.join("; ") || "(sem motivo textual)"}${failed.length ? `\nVerificações que falharam: ${failed.join(" | ")}` : ""}\nCorrija apenas o que falta.` : "",
      s.ciFailure ? `\nO CI do PR FALHOU. Log resumido do que falhou (corrija a causa, sem mexer em testes para forçar passagem):\n${s.ciFailure}` : "",
    ].filter(Boolean).join("\n\n");
    const r = await A.executor.run({ run: info(s), prompt, attempt, policy: P });
    emit(s.runId, "side_effect", { op: "executor.run", attempt, selectedSkill: s.selectedSkill || null, skillVisibilityApplied: r.skillVisibilityApplied === true, ok: r.ok, costUsd: r.costUsd, costKnown: r.costUsd !== null, tokenUsage: r.tokenUsage ?? null, turns: r.turns, subtype: r.subtype, ms: r.ms });
    const costUnknown = s.costUnknown || r.costUsd === null;
    const costUsd = r.costUsd === null ? s.costUsd : +(s.costUsd + r.costUsd).toFixed(4);
    const costLabel = r.costUsd === null ? "custo não informado" : `US$ ${r.costUsd.toFixed(3)}`;
    const base = { execRuns: s.execRuns + 1, costUsd, costUnknown, stage: "exec" as const, ciFailure: "", reviewFindings: "", evidence: [] as Evidence[], ...h("execute", `tentativa ${attempt + 1}/${P.maxExecutorRuns}: ${r.ok ? "ok" : r.subtype}, ${r.turns} turnos, ${costLabel}${fix ? " (correção)" : ""}`) };
    if (r.ownerQuestion && !s.ownerAnswer) return { ...base, ownerQuestion: r.ownerQuestion, status: "awaiting_owner" as Status, phase: "execute", stopReason: r.ownerQuestion };
    return base;
  };
  const afterExecute = (s: S) => (s.status === "awaiting_owner" ? "park" : "verify");

  const verify = async (s: S) => {
    guardCrash("verify");
    if (s.abortRequested) return {};
    // Preserve successful evidence and run only commands that never produced
    // evidence. Revalidating the entire list could repeat side-effecting checks.
    const ev: Evidence[] = [...s.evidence.filter((e) => e.ok || e.exit !== null)];
    for (const c of s.verifyCmds.filter((command) => !ev.some((e) => e.command === command))) {
      const e = await A.jev.evidence(info(s), c, P.verifyTimeoutSec);
      emit(s.runId, "side_effect", { op: "jev.evidence", command: c, ok: e.ok });
      ev.push(e);
    }
    return { evidence: ev, ...h("verify", ev.length ? ev.map((e) => `${e.ok ? "ok" : "FALHOU"} ${e.command}`).join(" | ") : "sem comandos de verificação") };
  };

  const judge = async (s: S) => {
    guardCrash("judge");
    if (s.abortRequested) return {};
    const v = await A.jev.deliver(info(s), P.judgeTimeoutSec);
    emit(s.runId, "side_effect", { op: "jev.deliver", verdict: v?.verdict ?? null, stage: s.stage });
    if (!v) return { verdict: null, ...h("judge", "deliver sem resposta") };
    // The local verification plan is mandatory even when deliver still sees an earlier successful command.
    const failed = s.evidence.filter(e => !e.ok).map(e => e.command);
    const missing = s.verifyCmds.filter(c => !s.evidence.some(e => e.command === c));
    if (failed.length || missing.length) {
      const reason = `verificações obrigatórias sem aprovação: ${[...new Set([...failed, ...missing])].join("; ")}`;
      return { verdict: { ...v, verdict: "incomplete" as const, exitCode: 1, reasons: [reason, ...v.reasons] }, ...h("judge", `incomplete: ${reason}`) };
    }
    // Demanda sem nenhuma alteração não é entrega: o gate não tem o que avaliar, mas o grafo não trata isso como aceite.
    if (v.verdict === "accept" && v.changes.files === 0 && s.stage === "exec") {
      const nv = { ...v, verdict: "incomplete" as const, exitCode: 1, reasons: ["nenhuma alteração foi produzida no repositório (nada a entregar para os critérios)", ...v.reasons] };
      return { verdict: nv, ...h("judge", `incomplete: ${nv.reasons[0]}`) };
    }
    return { verdict: v, ...h("judge", `${v.verdict}${v.reasons.length ? `: ${v.reasons.join("; ").slice(0, 160)}` : ""}`) };
  };

  const review = async (s: S) => {
    guardCrash("review");
    if (s.abortRequested) return {};
    if (await A.jev.reviewCovers(info(s))) return { receipt: "existente", reviewRuns: s.reviewRuns + 1, ...h("review", "recibo já cobre o diff: revisão não repetida") };
    const r = await A.reviewer.review({ run: info(s), headChanged: s.stage === "committed", timeoutSec: P.reviewTimeoutSec });
    emit(s.runId, "side_effect", { op: "reviewer.review", ok: r.ok, receipt: r.receipt, exit: r.exit, committed: s.stage === "committed" });
    if (!r.ok) {
      const findings = r.findings ?? "";
      if (findings && s.stage !== "committed" && s.execRuns < P.maxExecutorRuns && !overBudget(s) && !overDeadline(s)) {
        return { reviewRuns: s.reviewRuns + 1, receipt: "", reviewFindings: findings, verdict: { ...s.verdict!, verdict: "incomplete" as const, exitCode: 1, reasons: ["achados bloqueantes da revisão independente"] }, ...h("review", "achados bloqueantes: correção obrigatória") };
      }
      return { reviewRuns: s.reviewRuns + 1, ...fin("pending", findings ? "revisão com achados bloqueantes sem tentativas disponíveis" : "revisão não concluída com resultado PASS comprovado", "review") };
    }
    return { reviewRuns: s.reviewRuns + 1, receipt: r.receipt ?? "", ...h("review", `${r.ok ? "concluída" : "falhou"} (exit ${r.exit}); recibo ${r.receipt ?? "nenhum"}`) };
  };

  // Roteamento após o julgamento. Todos os limites vêm da política; o que não cabe nela termina PENDENTE.
  const afterJudge = (s: S): string => {
    if (s.abortRequested || !s.verdict) return "finalize";
    if (overBudget(s) || overDeadline(s)) return "finalize";
    const v = s.verdict.verdict;
    if (s.costUnknown && v !== "review_required") return "finalize";
    if (v === "accept") return s.publish ? (s.stage === "committed" ? "push" : "commit") : "finalize";
    if (v === "incomplete") {
      // Uma falha/ausência de evidência é problema da validação, não da implementação.
      // Reexecutar o agente não muda o comando de verificação e pode repetir efeitos.
      const judgeReason = s.verdict.reasons.join(" ");
      const refusedByJudge = /(?:unrecognized|not recognized|não reconhecido|nao reconhecido|invalid verification|comando recusado)/i.test(judgeReason);
      const judgeEvidenceIssue = /(?:evidence|evidência|verification|verificação)/i.test(judgeReason)
        && /(?:missing|ausente|invalid|inválid|falhou|failed|recusad|not recognized|não reconhecido)/i.test(judgeReason);
      const failedEvidence = s.evidence.filter((e) => !e.ok);
      const missingEvidence = s.verifyCmds.filter((c) => !s.evidence.some((e) => e.command === c && e.exit !== null));
      const refusedEvidence = failedEvidence.some((e) => /unrecognized|not recognized|não reconhecido|nao reconhecido|invalid verification/i.test(`${e.command} ${e.summary}`));
      if (refusedByJudge || refusedEvidence) return "finalize";
      // A valid test report with failing assertions is implementation feedback,
      // not missing evidence. Let the executor correct the reported gap.
      const failedAssertions = failedEvidence.some((e) => /\b(?:fail(?:ed)?\s+\d+|\d+\s+fail(?:ed)?)\b/i.test(e.summary));
      if (failedAssertions) return s.execRuns < P.maxExecutorRuns ? "execute" : "finalize";
      const unrecordedEvidence = failedEvidence.some((e) => e.exit === null);
      if (unrecordedEvidence || missingEvidence.length) return s.validationRetries < 1 ? "revalidate" : "finalize";
      // A failed command may have partially run or failed for an environment
      // reason. Repeating it blindly is unsafe; only an actually absent record
      // can be retried, and verify() will run only that missing command.
      if (failedEvidence.length || judgeEvidenceIssue) return "finalize";
      // após o commit, "incompleto" costuma ser evidência de outro hash: revalida uma vez antes de desistir
      if (s.stage === "committed") {
        // o recibo anterior cobria o diff da árvore de trabalho; o commit muda a base de comparação: revisa de novo (--base)
        if (s.verdict.review?.required && !s.verdict.review.satisfied && s.reviewRuns < P.maxReviewRuns) return "review";
        return s.reverifyRuns < 1 ? "reverify" : "finalize";
      }
      return s.execRuns < P.maxExecutorRuns ? "execute" : "finalize";
    }
    return s.reviewRuns < P.maxReviewRuns ? "review" : "finalize";
  };
  // Uma única recuperação de falha transitória/registro ausente; comando recusado não é repetido.
  const revalidate = async (s: S) => ({ validationRetries: s.validationRetries + 1, ...h("revalidate", "tentativa 2/2 de evidência; implementação preservada") });
  const reverify = async (s: S) => ({ evidence: [] as Evidence[], reverifyRuns: s.reverifyRuns + 1, ...h("reverify", "evidência refeita sobre o conteúdo commitado") });

  // ---------- integração ----------
  const commit = async (s: S) => {
    guardCrash("commit");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "commit");
    const pol = policyOf(s);
    const f = F();
    const head = await f.head(s.repo);
    const files = await f.changed(s.repo);
    if (!files.length) {
      // idempotência: já commitado por esta execução (queda entre o commit e o registro no checkpoint)
      if (await f.hasRunCommit(s.repo, s.baseSha || "HEAD", s.runId)) return { commitSha: head, branch: await f.branch(s.repo), stage: "committed" as const, ...h("commit", `já commitado (${head.slice(0, 8)}); reaproveitado`) };
      return fin("pending", "nada a commitar: o diff não está na árvore de trabalho", "commit");
    }
    const sc = stagingCheck(files, s.scope);
    if (!sc.ok) return fin("pending", sc.reasons.join("; "), "commit");
    let branch = await f.branch(s.repo);
    if (protectedBranches(pol).includes(branch) || branch === "HEAD") {
      branch = branchFor(pol, s.routedTask, s.goal, s.runId);
      await f.switchNew(s.repo, branch);
    }
    const { sha } = await f.commit(s.repo, { message: commitMessage(s.goal, s.runId, s.routedTask), paths: files });
    emit(s.runId, "side_effect", { op: "git.commit", sha, branch, files: files.length });
    return { commitSha: sha, branch, stage: "committed" as const, ciState: "", ...h("commit", `${sha.slice(0, 8)} em ${branch} (${files.length} arquivo(s))`) };
  };

  const push = async (s: S) => {
    guardCrash("push");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "push");
    const pol = policyOf(s);
    const f = F();
    const remote = pol.remote ?? "origin";
    if ((await f.slugOf(s.repo, remote)) !== pol.repo) return fin("pending", "identidade do remoto difere da política: push recusado", "push");
    if (protectedBranches(pol).includes(s.branch)) return fin("pending", `push recusado: branch protegida (${s.branch})`, "push");
    const head = await f.head(s.repo);
    if ((await f.changed(s.repo)).length) return fin("pending", "árvore mudou após o commit: push recusado", "push");
    if (head !== s.commitSha) return fin("pending", "HEAD mudou depois da validação: push recusado", "push");
    if ((await f.remoteSha(s.repo, remote, s.branch)) === head) return { pushed: true, ...h("push", "remoto já está no SHA: nada a enviar") };
    const r = await f.push(s.repo, remote, s.branch);
    emit(s.runId, "side_effect", { op: "git.push", ok: r.ok, branch: s.branch });
    return r.ok ? { pushed: true, ...h("push", `${s.branch} -> ${remote}`) } : fin("pending", `push recusado pelo remoto: ${r.error}`, "push");
  };
  const afterPush = (s: S) => (s.status === "running" ? "pr" : "finalize");

  const pr = async (s: S) => {
    guardCrash("pr");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "pr");
    const pol = policyOf(s);
    const f = F();
    const prRepo = pol.prRepo ?? pol.repo;
    const existing = await f.findPr(prRepo, s.branch);
    if (existing && existing.state !== "CLOSED") return { prNumber: existing.number, prUrl: existing.url, ...h("pr", `reutilizado #${existing.number} (${existing.state})`) };
    const owner = pol.repo.split("/")[0];
    const head = prRepo === pol.repo ? s.branch : `${owner}:${s.branch}`;
    const body = [`## Objetivo\n${s.goal}`, `## Critérios\n${s.accept.map((a) => `- ${a}`).join("\n")}`, `## Verificação\n${s.evidence.map((e) => `- ${e.ok ? "ok" : "falhou"}: \`${e.command}\``).join("\n") || "- (sem comandos)"}`, `Veredito do gate: \`${s.verdict?.verdict ?? "?"}\` (${s.verdict?.diffClass ?? "?"})${s.verdict?.review?.by ? `; revisão independente: ${s.verdict.review.by}` : ""}`, `Execução: \`${s.runId}\``].join("\n\n");
    const created = await f.createPr(prRepo, { base: pol.base, head, title: s.goal.slice(0, 70), body });
    emit(s.runId, "side_effect", { op: "gh.pr.create", number: created.number });
    return { prNumber: created.number, prUrl: created.url, ...h("pr", `criado #${created.number}`) };
  };

  // Acompanhamento de CI: determinístico, sem modelo. Espera até waitSec e, se ainda pendente, ESTACIONA a execução (retomável por tick/resume).
  const ci = async (s: S) => {
    guardCrash("ci");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "ci");
    const pol = policyOf(s);
    const f = F();
    const prRepo = pol.prRepo ?? pol.repo;
    const cp = ciPolicy(pol);
    const t0 = Date.now();
    let v = ciVerdict(await f.checks(prRepo, s.prNumber), s.commitSha, pol.requiredChecks ?? []);
    while (v.state === "pending" && Date.now() - t0 < cp.waitSec * 1000) {
      await sleep(cp.pollSec * 1000);
      v = ciVerdict(await f.checks(prRepo, s.prNumber), s.commitSha, pol.requiredChecks ?? []);
    }
    emit(s.runId, "side_effect", { op: "gh.checks", state: v.state, reasons: v.reasons });
    if (v.state === "success") return { ciState: "success", ...h("ci", "checks verdes no SHA validado") };
    if (v.state === "pending") return { ciState: "pending", status: "waiting_ci" as Status, phase: "ci", stopReason: v.reasons.join("; "), ...h("ci", `pendente após ${cp.waitSec}s: ${v.reasons.join("; ")}; execução estacionada`) };
    if (s.ciFixRuns >= cp.maxFixRuns || overBudget(s) || overDeadline(s)) return { ciState: "failure", ...fin("pending", `CI falhou (${v.reasons.join("; ")}) e o limite de correções (${cp.maxFixRuns}) foi atingido`, "ci") };
    const log = await f.failedLog(prRepo, s.prNumber);
    return { ciState: "failure", ciFailure: `${v.reasons.join("; ")}\n${log}`.slice(0, 6000), ciFixRuns: s.ciFixRuns + 1, verdict: null, pushed: false, stage: "exec" as const, reverifyRuns: 0, ...h("ci", `FALHOU: ${v.reasons.join("; ")} -> correção ${s.ciFixRuns + 1}/${cp.maxFixRuns}`) };
  };
  const afterCi = (s: S): string => {
    if (s.status === "waiting_ci") return "park";
    if (s.status !== "running") return "finalize";
    return s.ciState === "success" ? "merge" : "execute";
  };

  const merge = async (s: S) => {
    guardCrash("merge");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "merge");
    const pol = policyOf(s);
    const f = F();
    const prRepo = pol.prRepo ?? pol.repo;
    const prf = await f.findPr(prRepo, s.branch);
    // Reconciliation must identify this exact PR before accepting an already merged result.
    if (!prf || prf.number !== s.prNumber || prf.headRepo !== pol.repo || prf.headRef !== s.branch || prf.baseRef !== pol.base || prf.headSha !== s.commitSha) {
      return fin("pending", "merge bloqueado: identidade ou SHA do PR divergiu", "merge");
    }
    if ((await f.changed(s.repo)).length || await f.head(s.repo) !== s.commitSha) return fin("pending", "árvore ou HEAD mudou após a validação", "merge");
    // idempotência: já integrado (queda entre o merge e o registro)
    if (prf?.state === "MERGED") return { mergedSha: prf.mergeCommit ?? "", ...h("merge", `PR #${prf.number} já estava integrado`) };
    const v = ciVerdict(await f.checks(prRepo, s.prNumber), s.commitSha, pol.requiredChecks ?? []);
    const dv = await A.jev.deliver(info(s), P.judgeTimeoutSec);
    const decision = mergeGate(pol, {
      localSlug: await f.slugOf(s.repo, pol.remote ?? "origin"), localBranch: await f.branch(s.repo), localHead: await f.head(s.repo), pr: prf, ci: v,
      deliver: dv ? { verdict: dv.verdict, reviewRequired: dv.review.required, reviewSatisfied: dv.review.satisfied } : null,
      approvedSha: s.approvedSha || null, mergeRequested: true,
    });
    emit(s.runId, "side_effect", { op: "merge.gate", action: decision.action, reasons: decision.reasons });
    if (decision.action === "blocked") return fin("pending", `merge bloqueado: ${decision.reasons.join("; ")}`, "merge");
    if (decision.action === "needs_approval") return { status: "awaiting_approval" as Status, phase: "merge", stopReason: decision.reasons.join("; "), ...h("merge", `aguardando aprovação: ${decision.reasons.join("; ")}`) };
    const m = pol.merge ?? {};
    const r = await f.merge(prRepo, s.prNumber, { method: m.method ?? "squash", sha: s.commitSha, deleteBranch: !!m.deleteBranch });
    emit(s.runId, "side_effect", { op: "gh.pr.merge", ok: r.ok });
    if (!r.ok) return fin("pending", `merge recusado pelo GitHub: ${r.error}`, "merge");
    return { ...h("merge", `PR #${s.prNumber} integrado em ${pol.base}`) };
  };
  const afterMerge = (s: S) => (s.status === "awaiting_approval" ? "park" : s.status !== "running" ? "finalize" : "confirm");

  const confirm = async (s: S) => {
    guardCrash("confirm");
    if (s.abortRequested) return fin("aborted", "abortada pelo usuário", "confirm");
    const pol = policyOf(s);
    const prf = await F().findPr(pol.prRepo ?? pol.repo, s.branch);
    if (prf?.state !== "MERGED" || !prf.mergeCommit || prf.number !== s.prNumber || prf.headRepo !== pol.repo || prf.headRef !== s.branch || prf.baseRef !== pol.base || prf.headSha !== s.commitSha) return fin("pending", "integração não confirmada para a identidade e SHA validados", "confirm");
    return { mergedSha: prf.mergeCommit ?? s.mergedSha, ...h("confirm", `PR #${prf.number} integrado (${(prf.mergeCommit ?? "").slice(0, 8)})`) };
  };
  const afterConfirm = (s: S) => (s.status === "running" ? "learn" : "finalize");

  // Encerramento: registra o aprendizado SANITIZADO (sem código, sem nomes) e agenda o handoff do Second Brain, se a política o prevê.
  const learn = async (s: S) => {
    guardCrash("learn");
    const proj = loadProject(s.repo);
    const rec = { runId: s.runId, at: now(), kind: s.kind, task: s.routedTask, verdict: s.verdict?.verdict, diffClass: s.verdict?.diffClass, reasons: s.verdict?.reasons ?? [], execRuns: s.execRuns, reviewRuns: s.reviewRuns, ciFixRuns: s.ciFixRuns, costUsd: s.costUsd, costKnown: !s.costUnknown, files: s.verdict?.changes.files, reviewBy: s.verdict?.review?.by ?? null };
    try {
      mkdirSync(join(dir, "lessons"), { recursive: true, mode: 0o700 });
      writeFileSync(join(dir, "lessons", `${s.runId}.json`), JSON.stringify(rec, null, 1));
      appendFileSync(join(dir, "eval-candidates.jsonl"), JSON.stringify(rec) + "\n");
    } catch {
      // nunca derruba o fluxo
    }
    const sb = proj?.secondBrain;
    const followUps = sb && s.kind === "code" && s.mergedSha ? [{ kind: "handoff", goal: `Atualizar o Second Brain (${sb.handoff ?? "HANDOFF.md"}) com a integração confirmada: ${s.goal.slice(0, 80)}`, scope: [`${sb.dir ?? "second-brain"}/`] }] : [];
    return { followUps, ...h("learn", `registro sanitizado gravado${followUps.length ? "; handoff do Second Brain agendado" : ""}`) };
  };

  const park = async (s: S) => {
    emit(s.runId, "park", { status: s.status, phase: s.phase, reason: s.stopReason });
    return h("park", `${s.status}: ${s.stopReason}`.slice(0, 300));
  };

  const finalize = async (s: S) => {
    guardCrash("finalize");
    let v = s.verdict;
    if ((s.status === "running" && !v) || s.abortRequested) v = await A.jev.deliver(info(s), P.judgeTimeoutSec);
    const files = v?.changes.files ?? 0;
    let status: Status;
    let reason = s.stopReason;
    if (s.abortRequested) { status = "aborted"; reason = reason || "abortada pelo usuário"; }
    else if (s.status === "closed" || s.status === "aborted" || s.status === "pending") { status = s.status; }
    else if (s.publish && s.mergedSha !== "" && s.status === "running") { status = "merged"; reason = ""; }
    else if (s.publish && s.status === "running" && !s.mergedSha && v?.verdict === "accept") { status = "pending"; reason = reason || "integração não concluída"; }
    else if (v?.verdict === "accept" && files > 0) { status = "accepted"; reason = ""; }
    else {
      status = "pending";
      const failedEvidence = s.evidence.filter((e) => !e.ok).map((e) => e.command);
      const missingEvidence = s.verifyCmds.filter((c) => !s.evidence.some((e) => e.command === c));
      reason = reason || (failedEvidence.length || missingEvidence.length
        ? `validação pendente; evidência ausente ou recusada: ${[...new Set([...failedEvidence, ...missingEvidence])].join("; ")}`
        : s.costUnknown ? "custo do executor indisponível; nenhuma nova tentativa automática foi iniciada" : overBudget(s) ? "orçamento esgotado" : overDeadline(s) ? "prazo esgotado" : v?.verdict === "review_required" ? "revisão independente sem recibo válido" : s.execRuns >= P.maxExecutorRuns ? "tentativas do executor esgotadas" : "entrega não aceita");
    }
    emit(s.runId, "final", { status, reason, verdict: v?.verdict ?? null, execRuns: s.execRuns, reviewRuns: s.reviewRuns, costUsd: s.costUsd, costKnown: !s.costUnknown, pr: s.prNumber || null });
    return { status, stopReason: reason, verdict: v, phase: "", ...h("finalize", `${status}${reason ? `: ${reason}` : ""}`) };
  };

  return new StateGraph(State)
    .addNode("dispatch", dispatch).addNode("register", register).addNode("route", route).addNode("execute", execute)
    .addNode("verify", verify).addNode("judge", judge).addNode("review", review).addNode("reverify", reverify).addNode("revalidate", revalidate)
    .addNode("commit", commit).addNode("push", push).addNode("pr", pr).addNode("ci", ci).addNode("merge", merge)
    .addNode("confirm", confirm).addNode("learn", learn).addNode("park", park).addNode("finalize", finalize)
    .addEdge(START, "dispatch")
    .addConditionalEdges("dispatch", afterDispatch, ["register", "ci", "merge", "execute", "finalize"])
    .addConditionalEdges("register", afterRegister, ["route", "finalize"])
    .addConditionalEdges("route", afterRoute, ["execute", "finalize"])
    .addConditionalEdges("execute", afterExecute, ["verify", "park"])
    .addEdge("verify", "judge")
    .addConditionalEdges("judge", afterJudge, ["execute", "review", "reverify", "revalidate", "commit", "push", "finalize"])
    .addConditionalEdges("review", (s: S) => s.status === "pending" ? "finalize" : s.reviewFindings ? "execute" : "judge", ["finalize", "execute", "judge"])
    .addEdge("reverify", "verify")
    .addEdge("revalidate", "verify")
    .addConditionalEdges("commit", (s: S) => (s.status === "running" ? "judge" : "finalize"), ["judge", "finalize"])
    .addConditionalEdges("push", afterPush, ["pr", "finalize"])
    .addEdge("pr", "ci")
    .addConditionalEdges("ci", afterCi, ["merge", "execute", "park", "finalize"])
    .addConditionalEdges("merge", afterMerge, ["confirm", "park", "finalize"])
    .addConditionalEdges("confirm", afterConfirm, ["learn", "finalize"])
    .addEdge("learn", "finalize")
    .addEdge("park", END)
    .addEdge("finalize", END);
}
