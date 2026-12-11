// Triagem DETERMINÍSTICA de eventos do GitHub. Sem modelo, sem rede: recebe o payload, devolve uma decisão estruturada.
// Garantias:
//  - conteúdo de Issue/comentário/PR é DADO não confiável: nunca vira instrução nem comando; só o que é estrutural (números, SHA, ref, login,
//    rótulo) alimenta a decisão, e o texto segue em `untrusted` marcado para o agente tratar como dado;
//  - sem duplicidade: a mesma entrega (X-GitHub-Delivery) e a mesma chave semântica (evento+número+SHA) só processam uma vez;
//  - sem laço: eventos do próprio bot ou com o marcador `<!-- docflow:bot -->` são ignorados; cada PR tem teto de rodadas de correção;
//  - privilégio mínimo: o evento só PEDE uma ação; quem executa age com as permissões do próprio fluxo (nenhum merge sai daqui).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const BOT_MARKER = "<!-- docflow:bot -->";
export const FINDINGS_MARKER = /<!--\s*docflow:findings\s+sha=([0-9a-f]{7,40})\s*-->/i;
const DOC_BRANCH = /^docflow\/([A-Za-z][A-Za-z0-9]*-\d+)(?:[/-]|$)/;
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];

export type Cfg = { botLogins: string[]; reviewerLogins: string[]; trustedLogins?: string[]; maxRounds?: number };
export type PrRecord = { docId: string; headSha?: string; reviewedSha?: string; findingsSha?: string; findingsHash?: string; status: "open" | "in_review" | "changes_requested" | "approved" | "merged" | "suspended" | "closed"; round: number };
export type FlowState = { seen: Record<string, number>; prs: Record<string, PrRecord>; issues?: Record<string, { bodyHash: string }> };
export type GhEvent = { name: string; deliveryId?: string; payload: any };

export type Decision =
  | { action: "ignore"; reason: string }
  | { action: "draft_spec"; issue: number; title: string; untrusted: { text: string } }
  | { action: "review"; pr: number; docId: string; sha: string; reason: string }
  | { action: "return_findings"; pr: number; docId: string; sha: string; round: number; untrusted?: { text: string } }
  | { action: "fix_ci"; pr: number; docId: string; sha: string }
  | { action: "ready_to_queue"; pr: number; docId: string; sha: string }
  | { action: "suspend"; pr: number; docId: string; reason: string }
  | { action: "integrated"; pr: number; docId: string; mergedSha: string };

export const emptyState = (): FlowState => ({ seen: {}, prs: {} });

export function loadFlowState(file: string): FlowState {
  try { return { ...emptyState(), ...JSON.parse(readFileSync(file, "utf8")) }; } catch { return emptyState(); }
}
export function saveFlowState(file: string, s: FlowState): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 1), { mode: 0o600 });
  renameSync(tmp, file);
}

const isBot = (login: string | undefined, type: string | undefined, cfg: Cfg) => type === "Bot" || /\[bot\]$/.test(login ?? "") || cfg.botLogins.includes(login ?? "");
const trusted = (assoc: string | undefined, login: string | undefined, cfg: Cfg) => TRUSTED.includes(assoc ?? "") || (cfg.trustedLogins ?? []).includes(login ?? "");
const hash = (s: string) => { let h = 5381; for (const c of s) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(16); };
const clip = (s: unknown, n = 4000) => String(s ?? "").slice(0, n);

/** Decide sobre um evento e devolve o novo estado. Puro: quem chama persiste. */
export function triage(ev: GhEvent, state: FlowState, cfg: Cfg): { decision: Decision; state: FlowState } {
  const st: FlowState = { seen: { ...state.seen }, prs: { ...state.prs }, issues: { ...(state.issues ?? {}) } };
  const ignore = (reason: string) => ({ decision: { action: "ignore", reason } as Decision, state: st });
  const p = ev.payload ?? {};
  const sender = p.sender?.login as string | undefined;
  const senderIsReviewer = cfg.reviewerLogins.includes(sender ?? "");

  // 1. Laços: nada que o próprio fluxo escreve volta como gatilho (exceto o parecer do revisor independente, tratado abaixo).
  const text = String(p.comment?.body ?? p.review?.body ?? p.issue?.body ?? p.pull_request?.body ?? "");
  // Ciclo de vida do PR e do CI vem naturalmente de bots (o worker abre o PR, o CI conclui) e não escreve nada que volte como gatilho:
  // a proteção ali é a deduplicação por SHA. O laço real nasce de texto escrito pelo fluxo (Issue, comentário, review).
  const lifecycle = ["pull_request", "check_suite", "workflow_run", "check_run"].includes(ev.name);
  if (!lifecycle && text.includes(BOT_MARKER) && !FINDINGS_MARKER.test(text)) return ignore("conteúdo do próprio fluxo (marcador docflow:bot)");
  if (!lifecycle && isBot(sender, p.sender?.type, cfg) && !senderIsReviewer) return ignore("evento gerado por bot do fluxo");

  // 2. Duplicidade: entrega repetida (retry do webhook) ou o mesmo fato semântico.
  const pr = p.pull_request ?? (p.issue?.pull_request ? p.issue : null);
  const ci = p.check_suite ?? p.workflow_run ?? p.check_run;
  const num: number | undefined = pr?.number ?? p.issue?.number ?? p.number ?? ci?.pull_requests?.[0]?.number;
  const sha: string | undefined = p.pull_request?.head?.sha ?? p.review?.commit_id ?? p.check_suite?.head_sha ?? p.workflow_run?.head_sha ?? p.check_run?.head_sha;
  // Duplicata de verdade = mesma entrega, ou o MESMO fato: mesmo evento/ação/SHA e o mesmo identificador de estado (review, comentário, execução
  // de CI com sua tentativa e conclusão). Falha seguida de sucesso no mesmo SHA, ou nova tentativa, são estados diferentes e passam.
  const fact = [p.review?.id, p.review?.state, p.comment?.id, ci?.id, ci?.run_attempt, ci?.conclusion, p.label?.name, ev.name === "issues" ? hash(`${p.issue?.title ?? ""}\n${p.issue?.body ?? ""}`) : undefined].filter((x) => x != null).join("/");
  const keys = [ev.deliveryId ? `d:${ev.deliveryId}` : "", `${ev.name}:${p.action ?? ""}:${num ?? ""}:${sha ?? ""}:${fact}`].filter(Boolean);
  if (keys.some((k) => st.seen[k])) return ignore("evento já processado");
  const mark = () => keys.forEach((k) => (st.seen[k] = Date.now()));
  const done = (decision: Decision) => (mark(), { decision, state: st });

  // 3. Issues: só RASCUNHAM especificação. Nunca executam nada.
  if (ev.name === "issues") {
    const i = p.issue ?? {};
    const labeled = p.action === "labeled" && p.label?.name === "docflow:spec";
    if (!(["opened", "edited"].includes(p.action) && trusted(i.author_association, i.user?.login, cfg)) && !labeled) return ignore("Issue fora do gatilho de especificação (autor não confiável e sem rótulo docflow:spec)");
    if (i.pull_request) return ignore("é um PR, não uma Issue");
    // Edição só reabre a especificação se o texto mudou de verdade (título/corpo); rótulos, atribuições e reações não contam.
    const bodyHash = hash(`${i.title ?? ""}\n${i.body ?? ""}`);
    if (p.action === "edited" && st.issues?.[String(i.number)]?.bodyHash === bodyHash) return ignore("edição sem mudança de conteúdo");
    st.issues = { ...(st.issues ?? {}), [String(i.number)]: { bodyHash } };
    return done({ action: "draft_spec", issue: i.number, title: clip(i.title, 200), untrusted: { text: clip(i.body) } });
  }

  // 4. Daqui em diante só PRs do fluxo (branch docflow/<ID>…) cujo documento já está registrado.
  const headRef: string | undefined = p.pull_request?.head?.ref ?? p.workflow_run?.head_branch ?? p.check_suite?.head_branch;
  const known = num != null ? st.prs[String(num)] : undefined;
  const docId = known?.docId ?? DOC_BRANCH.exec(headRef ?? "")?.[1];
  if (num == null || !docId) return ignore("evento não pertence a um PR do fluxo");
  const rec: PrRecord = known ?? { docId, status: "open", round: 0 };
  const max = cfg.maxRounds ?? 3;
  const save = (patch: Partial<PrRecord>) => { st.prs[String(num)] = { ...rec, ...patch }; };

  if (ev.name === "pull_request") {
    const pp = p.pull_request;
    if (p.action === "closed") {
      if (pp.merged) { save({ status: "merged", headSha: pp.head.sha }); return done({ action: "integrated", pr: num, docId, mergedSha: String(pp.merge_commit_sha ?? "") }); }
      save({ status: "closed" });
      return done({ action: "ignore", reason: "PR fechado sem merge: a obrigação continua aberta" });
    }
    if (["opened", "reopened", "ready_for_review"].includes(p.action) && !pp.draft) {
      save({ headSha: pp.head.sha, status: "in_review" });
      return done({ action: "review", pr: num, docId, sha: pp.head.sha, reason: "PR criado" });
    }
    if (p.action === "synchronize") {
      // Revalidar só com correção nova: um SHA diferente do que recebeu os achados.
      if (rec.status === "changes_requested") {
        if (pp.head.sha === rec.findingsSha) return ignore("sem correção nova desde os achados");
        save({ headSha: pp.head.sha, status: "in_review", reviewedSha: undefined });
        return done({ action: "review", pr: num, docId, sha: pp.head.sha, reason: "correção nova após achados" });
      }
      if (rec.status === "suspended") return ignore("tarefa suspensa: aguarda o proprietário");
      if (pp.head.sha === rec.reviewedSha) return ignore("SHA já revisado");
      save({ headSha: pp.head.sha, status: "in_review" });
      return done({ action: "review", pr: num, docId, sha: pp.head.sha, reason: "PR atualizado" });
    }
    return ignore(`pull_request.${p.action} sem ação`);
  }

  if (ev.name === "pull_request_review") {
    const r = p.review ?? {};
    const m = FINDINGS_MARKER.exec(String(r.body ?? ""));
    if (!senderIsReviewer) return ignore("parecer de quem não é revisor registrado");
    // O SHA do parecer é o `commit_id` que o GitHub registra (exato); o marcador do texto só pode confirmá-lo, nunca substituí-lo, e nada casa por prefixo.
    const rsha: string | undefined = r.commit_id;
    const current: string | undefined = p.pull_request?.head?.sha ?? rec.headSha;
    if (!rsha || !current || rsha !== current) return ignore("parecer sobre SHA que não é o candidato atual");
    if (m && !rsha.toLowerCase().startsWith(m[1].toLowerCase())) return ignore("marcador do parecer não confere com o commit revisado");
    if (r.state === "approved") { save({ status: "approved", reviewedSha: rsha }); return done({ action: "ready_to_queue", pr: num, docId, sha: rsha }); }
    if (r.state === "changes_requested" || m) {
      const h = hash(String(r.body ?? ""));
      if (rec.findingsHash === h && rec.findingsSha === rsha) return ignore("mesmos achados sobre o mesmo SHA");
      if (rec.round >= max) { save({ status: "suspended" }); return done({ action: "suspend", pr: num, docId, reason: `${max} rodadas de correção sem aprovação: decisão do proprietário` }); }
      save({ status: "changes_requested", findingsSha: rsha, findingsHash: h, reviewedSha: rsha, round: rec.round + 1 });
      return done({ action: "return_findings", pr: num, docId, sha: rsha, round: rec.round + 1, untrusted: { text: clip(r.body) } });
    }
    return ignore("parecer sem veredito");
  }

  if (ev.name === "check_suite" || ev.name === "workflow_run" || ev.name === "check_run") {
    const c = p.check_suite ?? p.workflow_run ?? p.check_run ?? {};
    if (p.action !== "completed") return ignore("CI ainda em andamento");
    if (c.conclusion === "failure" || c.conclusion === "timed_out") {
      if (rec.round >= max) { save({ status: "suspended" }); return done({ action: "suspend", pr: num, docId, reason: `CI falhando após ${max} rodadas` }); }
      save({ round: rec.round + 1 });
      return done({ action: "fix_ci", pr: num, docId, sha: c.head_sha });
    }
    return ignore(`CI ${c.conclusion ?? "sem conclusão"}`);
  }

  return ignore(`evento ${ev.name} sem tratamento`);
}

/** Wrapper de arquivo: lê estado, decide, grava. A gravação acontece SEMPRE (inclusive para ignorar) só quando algo mudou. */
export function handleEvent(file: string, ev: GhEvent, cfg: Cfg): Decision {
  const s = loadFlowState(file);
  const r = triage(ev, s, cfg);
  if (JSON.stringify(r.state) !== JSON.stringify(s) || !existsSync(file)) saveFlowState(file, r.state);
  return r.decision;
}
