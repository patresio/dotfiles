// Estado persistente da tarefa + prevenção de loops.
//
// Determinístico: repetição exata de investigação/comando, ciclo de edição no mesmo arquivo,
// falta de progresso, conclusão sem evidência. O JEV só entra para equivalência SEMÂNTICA
// de estratégias de correção (contrato fix_equivalence), nunca para decidir permissão.
//
// Anti-ciclo de hooks: o hook nunca executa ferramenta, só devolve texto; cada sinal tem
// cooldown; o total de intervenções por tarefa é limitado; o Stop só barra no máximo
// MAX_STOP_BLOCKS vezes e nunca quando stop_hook_active=true.
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { sanitize } from "./core.ts";
import type { RemoteFact } from "./obligations.ts";

export const LIMITS = {
  repeatInvestigation: 3, // mesma investigação exata N vezes
  repeatFailure: 3, // mesmo comando falhando N vezes
  fixLoopEdits: 4, // edições no mesmo arquivo sem evidência verde
  noProgressCalls: 25, // chamadas sem edição nova nem evidência
  cooldownCalls: 10, // mesmo sinal só reaparece após N chamadas
  maxInterventions: 8, // total de textos injetados por tarefa
  maxStopBlocks: 2, // continuações forçadas por tarefa
  maxFixAttempts: 5, // tentativas automáticas de correção
  denyInvestigation: 5, // mesma investigação, no mesmo estado, a partir da N-ésima chamada: negada no PreToolUse
  denyIdenticalFailure: 3, // mesma falha normalizada (comando + saída) N vezes seguidas, mesmo com edições no intervalo: a próxima tentativa é negada
  denyIdleFailure: 2, // mesmo comando que já falhou N vezes sem edição no intervalo: a próxima tentativa é negada
  maxReviewRuns: 3, // revisões externas (team-delegate review) por tarefa: no limite, avisa e manda reportar a pendência
  maxDeliveryDenials: 2, // negações do gate de push/PR por sessão; depois falha aberto e a entrega fica registrada como pendente (só push comum; publicação protegida nunca falha aberto)
  maxDenials: 3, // teto de negações por tarefa; depois disso o guard falha aberto (nunca prende o agente)
};

// Override numérico para experimentos controlados (ex.: JEV_LIMITS='{"denyInvestigation":2}'). Ignora o inválido.
try {
  for (const [k, v] of Object.entries(JSON.parse(process.env.JEV_LIMITS ?? "{}"))) if (k in LIMITS && Number.isFinite(v as number)) (LIMITS as any)[k] = v;
} catch {
  // JSON inválido: mantém os limites padrão
}

// Pedido explícito do usuário para repetir/insistir: o guard não interfere naquele turno.
export const EXPLICIT_REPEAT = /\b(repita|repetir|repete|repetindo|de novo|novamente|outra vez|em loop|em la[cç]o|a cada \d+|retente|tente de novo|monitore|acompanhe|poll(ing)?|repeat|again|retry)\b|\b(\d+|uma|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s*(x|vezes?|times)\b|mais (uma|duas|tr[eê]s)\b/i;
export const wantsRepeat = (prompt: string) => EXPLICIT_REPEAT.test(prompt);

export type Signal = {
  kind: "repeat_investigation" | "repeat_failure" | "fix_loop" | "no_progress" | "fix_attempt_limit" | "review_loop";
  message: string;
  key?: string;
};

export type TaskState = {
  sessionId: string;
  repository?: string;
  registeredAt?: string;
  createdAt: string;
  goal: string;
  constraints: string[];
  acceptance: string[];
  scope: string[];
  toolCalls: number;
  editSeq: number;
  evidenceSeq: number; // editSeq no momento da última evidência verde
  evidence: Array<{ at: string; command: string; ok: boolean; seq: number; summary?: string; diffHash?: string;
    /** Identidade da verificação (hash do comando normalizado): uma nova execução verde da mesma identidade supera a falha. */
    verification?: string;
    /** Critérios (1-based) a que a verificação se refere. Ausente = legado/geral: vale para todos os critérios locais. */
    criteria?: number[];
    exit?: number | string;
    /** Comando composto que falhou: o shell não diz qual parte falhou, então só a falha é registrada, nunca um sucesso. */
    compound?: boolean }>;
  /** Fatos remotos observados por `jev-decide verify-remote`; a única prova aceita de push, merge e baseline. */
  remoteFacts?: RemoteFact[];
  /** Comandos de verificação compostos que passaram: não atribuíveis, não contam como evidência. */
  unattributed?: number;
  investigations: Record<string, number>;
  failures: Record<string, number>;
  editsByFile: Record<string, { n: number; lastDigest: string[] }>;
  linesAdded: number;
  linesRemoved: number;
  triaged: string[];
  skillsLoaded: string[];
  memoryDone: boolean;
  /** Aviso decidido no UserPromptSubmit e ainda não entregue (runtime que só injeta depois de uma ferramenta). */
  pendingAdvisory?: string;
  lastProgressCall: number;
  lastSignalCall: Record<string, number>;
  interventions: number;
  stopBlocks: number;
  fixAttempts: number;
  /** O último prompt pediu repetição explícita: sinais e negações de repetição ficam suspensos. */
  allowRepeat: boolean;
  denials: number;
  crgUses?: number;
  /** Assinatura da árvore git na última chamada de shell: mudança = edição feita por script/CLI. */
  treeSig?: string;
  /** Skill selecionada pelo JEV (ACTIVE) e ainda não carregada neste turno; o portão nega UMA chamada de investigação. */
  pendingSkill?: string;
  skillGateDenied?: boolean;
  /** HEAD no início da demanda: o gate de entrega mede o diff desde aqui (inclui o que já foi commitado). */
  baseSha?: string;
  deliveryDenials?: number;
  reviewRuns?: number;
  lastFailEdit: Record<string, number>;
  /** Falhas consecutivas com a mesma impressão normalizada (comando + saída), por comando. */
  failFp: Record<string, { fp: string; n: number }>;
  idleFailures: Record<string, number>;
};

const sha = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

export const newState = (sessionId: string): TaskState => ({
  sessionId, createdAt: new Date().toISOString(), goal: "", constraints: [], acceptance: [], scope: [],
  toolCalls: 0, editSeq: 0, evidenceSeq: -1, evidence: [], investigations: {}, failures: {}, editsByFile: {}, linesAdded: 0, linesRemoved: 0, triaged: [], skillsLoaded: [], memoryDone: false,
  lastProgressCall: 0, lastSignalCall: {}, interventions: 0, stopBlocks: 0, fixAttempts: 0,
  allowRepeat: false, denials: 0, lastFailEdit: {}, idleFailures: {}, failFp: {},
});

const canonical = (repo: string) => { try { return realpathSync(repo); } catch { return resolve(repo); } };
const identityHash = (id: string, repo?: string) => createHash("sha256").update(JSON.stringify([repo ? canonical(repo) : null, id])).digest("hex");
const file = (stateDir: string, id: string, repo?: string) => join(stateDir, "tasks", `${identityHash(id, repo)}.json`);

// O argumento opcional mantém leitura de ferramentas antigas. Produção sempre passa a worktree.
// Estado legado sem dono nunca é importado automaticamente para uma worktree.
export function loadState(stateDir: string, sessionId: string, repo?: string): TaskState {
  const repository = repo ? canonical(repo) : undefined;
  const empty = () => ({ ...newState(sessionId), ...(repository ? { repository } : {}) });
  try {
    const value = JSON.parse(readFileSync(file(stateDir, sessionId, repository), "utf8"));
    if (value.sessionId === sessionId && value.repository === repository) return { ...empty(), ...value };
  } catch { /* arquivo novo ou inválido */ }
  if (repository) return empty();
  // Compatibilidade de inspeção: só um resultado inequívoco pode ser retornado.
  try {
    const values = readdirSync(join(stateDir, "tasks")).filter((f) => f.endsWith(".json")).flatMap((f) => {
      try { const v = JSON.parse(readFileSync(join(stateDir, "tasks", f), "utf8")); return v.sessionId === sessionId ? [v] : []; }
      catch { return []; }
    });
    if (values.length === 1) return { ...newState(sessionId), ...values[0] };
  } catch { /* nenhum estado */ }
  return empty();
}

export function saveState(stateDir: string, s: TaskState): boolean {
  try {
    mkdirSync(join(stateDir, "tasks"), { recursive: true, mode: 0o700 });
    const f = file(stateDir, s.sessionId, s.repository);
    const tmp = `${f}.${process.pid}.${randomUUID()}.tmp`;
    writeFileSync(tmp, JSON.stringify(s, null, 1), { mode: 0o600 });
    renameSync(tmp, f);
    return true;
  } catch { return false; } // falha de persistência não suprime uma negação já decidida pelo hook
}

// Normaliza nomes de ferramenta dos três runtimes.
export type ToolKind = "shell" | "read" | "search" | "edit" | "other";
export function toolKind(name: string): ToolKind {
  const n = name.toLowerCase();
  if (/^(bash|shell|run_terminal_command|exec_command|local_shell)$/.test(n)) return "shell";
  if (/^(read|read_file|view_file|open_file)$/.test(n)) return "read";
  if (/^(grep|glob|grep_search|file_search|search|list_dir|ls)$/.test(n)) return "search";
  if (/^(edit|write|multiedit|notebookedit|edit_file|write_file|apply_patch|str_replace|create_file)$/.test(n)) return "edit";
  return "other";
}

const EVIDENCE_CMD = /\b(pytest|vitest|jest|node --test|jev-run docs-check|npm (run )?(test|lint|typecheck|build)|pnpm (run )?(test|lint|typecheck|build)|make (test|lint|build|check)|tsc|ruff|mypy|eslint|go test|cargo test)\b/;
const READONLY_CMD = /^(rg|grep|git (log|grep|diff|show|status|blame)|ls|cat|head|tail|find|code-review-graph|wc)\b/;

export const isEvidenceCommand = (c: string) => EVIDENCE_CMD.test(c);

/**
 * Comando simples: um único processo cujo exit code é o da verificação. Aceita o prefixo `cd DIR &&` (se o cd falha, nada
 * roda e o código reflete isso) e redirecionamentos `2>&1`. Qualquer lista (`;`, `&&`, `||`, `&`), pipeline, subshell,
 * substituição ou quebra de linha fora de aspas torna o código de saída do shell inatribuível a uma verificação.
 * Não é um parser de shell: na dúvida, é composto.
 */
export function isSimpleCommand(command: string): boolean {
  let c = command.trim();
  for (let i = 0; i < 3; i += 1) {
    const m = c.match(/^cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|()`$<>]+)\s*&&\s*/);
    if (!m) break;
    c = c.slice(m[0].length);
  }
  c = c.replace(/(^|\s)\d*>&\d+(?=\s|$)/g, " ");
  let quote = "";
  for (let i = 0; i < c.length; i += 1) {
    const ch = c[i];
    if (quote) {
      if (ch === "\\" && quote === '"') i += 1;
      else if (ch === quote) quote = "";
      else if (quote === '"' && (ch === "`" || (ch === "$" && c[i + 1] === "("))) return false;
      continue;
    }
    if (ch === "\\") { i += 1; continue; }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (";&|\n`()".includes(ch) || (ch === "$" && c[i + 1] === "(")) return false;
  }
  return !quote && c.length > 0;
}

/**
 * Identidade da verificação = o que é verificado, não como o runner foi invocado: `python3 -m pytest X`, `uvx pytest X` e
 * `uv run pytest X` são a mesma verificação. Só o launcher é removido (uvx, npx, uv run, python -m); ambiente (`env`, variáveis), diretório, alvo e argumentos ficam, porque mudam o resultado.
 */
export function normalizeVerification(command: string): string {
  let c = command.trim().replace(/\s+/g, " ");
  for (let i = 0; i < 4; i += 1) {
    const next = c
      .replace(/^(?:uvx|npx|pnpm exec|poetry run|pipx run) /, "")
      .replace(/^uv run (?:--with \S+ )*/, "")
      .replace(/^python3? -m /, "");
    if (next === c) break;
    c = next;
  }
  return c;
}
export const verificationId = (command: string) => sha(normalizeVerification(command));

// Resultado curto de um comando de verificação (contagem de testes, última linha útil); nunca a saída inteira.
export function evidenceSummary(response: unknown): string {
  const text = typeof response === "string" ? response : JSON.stringify(response ?? "");
  const lines = text.replace(/\\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.filter((l) => /(\d+\s+(passed|failed|pass|fail|tests?)\b|(# |ℹ )(pass|fail) \d+|\bTests?:|\bok\b|\berror\b)/i.test(l)).slice(-3).join(" | ");
  return sanitize(hit, 120, "tail");
}


/** Impressão da falha sem o que muda sozinho (números, horários, hashes, posições linha:coluna): a mesma causa gera a mesma impressão. */
export function failureFingerprint(cmd: string, response: unknown): string {
  const text = typeof response === "string" ? response : response == null ? "" : JSON.stringify(response);
  if (!text.trim()) return `nofp:${randomUUID()}`; // sem saída não há como afirmar "mesma causa": nunca conta como repetição
  const lines = text.replace(/\\n/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);
  const signal = lines.filter((l) => /error|warn|fail|✖|✗|problem|unexpected|cannot|not found|expected/i.test(l));
  const body = (signal.length ? signal : lines).slice(-12).join("\n").toLowerCase()
    .replace(/\b\d{4}-\d{2}-\d{2}[t ][\d:.]+z?\b/g, "~").replace(/\b[0-9a-f]{7,64}\b/g, "~").replace(/:\d+(:\d+)?/g, ":~").replace(/\d+/g, "~");
  return sha(`${cmd.replace(/\s+/g, " ")}\0${body}`).slice(0, 16);
}

export type Observed = { tool: string; input: any; failed?: boolean; response?: unknown; criteria?: number[]; exit?: number | string };

export function filePathOf(input: any): string {
  return String(input?.file_path ?? input?.path ?? input?.filePath ?? input?.target_file ?? input?.targetFile ?? "");
}

// Resumo curto da alteração (para equivalência semântica); sanitizado e truncado.
export function editDigest(input: any): string {
  const body = input?.new_string ?? input?.content ?? input?.newString ?? input?.patch ?? "";
  return sanitize(String(body), 160, "head");
}

// Mesma chamada no mesmo estado do código (sem edição entre elas): só então a repetição é ociosa.
export const investigationKey = (s: TaskState, kind: string, tool: string, input: unknown) => sha(`${kind}|${tool}|${JSON.stringify(input)}|e${s.editSeq}`);

// Resultado do PreToolUse: negar só repetição ociosa, com teto de negações e isenção por pedido do usuário.
export type PreCheck = { deny: string; kind: "repeat_investigation" | "idle_failure" | "identical_failure" } | null;
export function preCheck(s: TaskState, o: { tool: string; input: any }): PreCheck {
  if (s.allowRepeat || s.denials >= LIMITS.maxDenials) return null;
  const kind = toolKind(o.tool);
  const cmd = String(o.input?.command ?? "").trim();
  const tail = "Alternativas: (1) use o resultado que já está no contexto; (2) mude de método (code-review-graph, outro escopo, outra hipótese); (3) sem caminho novo, encerre reportando o bloqueio e o que foi tentado. Se a repetição for desejada, o usuário precisa pedir.";
  if (kind === "read" || kind === "search" || (kind === "shell" && READONLY_CMD.test(cmd))) {
    const n = s.investigations[investigationKey(s, kind, o.tool, o.input)] ?? 0;
    if (n >= LIMITS.denyInvestigation - 1) return { kind: "repeat_investigation", deny: `Guard de loop: esta investigação idêntica já rodou ${n}x sem nenhuma edição no intervalo; o resultado não muda. ${tail}` };
  }
  if (kind === "shell" && isEvidenceCommand(cmd)) {
    const h = sha(cmd);
    if ((s.failFp?.[h]?.n ?? 0) >= LIMITS.denyIdenticalFailure) {
      return { kind: "identical_failure", deny: `Guard de loop: este comando falhou ${s.failFp[h].n}x com a mesma causa, apesar das edições feitas no intervalo. Pare de repetir a verificação: formule outra hipótese (skill diagnosing-bugs), corrija a causa de fato ou registre o bloqueio. ${tail}` };
    }
    if ((s.idleFailures[h] ?? 0) >= LIMITS.denyIdleFailure && s.lastFailEdit[h] === s.editSeq) {
      return { kind: "idle_failure", deny: `Guard de loop: este comando já falhou ${s.idleFailures[h]}x sem nenhuma edição entre as tentativas. Repeti-lo não traz informação nova. Diagnostique a causa (skill diagnosing-bugs) e altere algo antes de rodar de novo. ${tail}` };
    }
  }
  return null;
}

export function observe(s: TaskState, o: Observed): Signal[] {
  s.toolCalls += 1;
  const kind = toolKind(o.tool);
  const out: Signal[] = [];
  const emit = (sig: Signal) => {
    if (s.allowRepeat && (sig.kind === "repeat_investigation" || sig.kind === "repeat_failure")) return;
    const last = s.lastSignalCall[sig.kind + (sig.key ?? "")] ?? -Infinity;
    if (s.toolCalls - last < LIMITS.cooldownCalls || s.interventions >= LIMITS.maxInterventions) return;
    s.lastSignalCall[sig.kind + (sig.key ?? "")] = s.toolCalls;
    s.interventions += 1;
    out.push(sig);
  };

  if (kind === "read" || kind === "search" || (kind === "shell" && READONLY_CMD.test(String(o.input?.command ?? "").trim()))) {
    const key = investigationKey(s, kind, o.tool, o.input);
    s.investigations[key] = (s.investigations[key] ?? 0) + 1;
    if (s.investigations[key] === LIMITS.repeatInvestigation) {
      emit({ kind: "repeat_investigation", key, message: `Investigação idêntica repetida ${LIMITS.repeatInvestigation}x (${o.tool}). O resultado não mudou: use o que já foi obtido ou mude de método (code-review-graph, outro escopo).` });
    }
  }

  if (kind === "shell") {
    const cmd = String(o.input?.command ?? "").trim();
    if (/^(?:\S*\/)?team-delegate\s+(codex|grok)\s+review\b/.test(cmd)) {
      s.reviewRuns = (s.reviewRuns ?? 0) + 1;
      if (s.reviewRuns === LIMITS.maxReviewRuns) emit({ kind: "review_loop", message: `${LIMITS.maxReviewRuns} revisões externas nesta tarefa. Não abra outra rodada: corrija o que for confirmado ou reporte a entrega como pendente (review_required) com o que a revisão encontrou.` });
    }
    if (isEvidenceCommand(cmd) && !isSimpleCommand(cmd) && !o.failed) {
      // Sucesso de uma lista/pipeline não prova que cada verificação passou: nada é registrado como evidência.
      s.unattributed = (s.unattributed ?? 0) + 1;
    } else if (isEvidenceCommand(cmd)) {
      const compound = !isSimpleCommand(cmd);
      const verification = verificationId(cmd);
      const criteria = o.criteria?.length ? [...new Set(o.criteria)].sort((a, b) => a - b) : undefined;
      const extra = { verification, ...(criteria ? { criteria } : {}), ...(compound ? { compound: true } : {}), ...(o.exit !== undefined ? { exit: o.exit } : {}) };
      if (o.failed) {
        s.failures[sha(cmd)] = (s.failures[sha(cmd)] ?? 0) + 1;
        const h = sha(cmd);
        s.idleFailures[h] = s.lastFailEdit[h] === s.editSeq ? (s.idleFailures[h] ?? 1) + 1 : 1;
        s.lastFailEdit[h] = s.editSeq;
        const fp = failureFingerprint(cmd, o.response);
        s.failFp ??= {};
        s.failFp[h] = { fp, n: s.failFp[h]?.fp === fp ? s.failFp[h].n + 1 : 1 };
        s.fixAttempts += 1;
        s.evidence.push({ at: new Date().toISOString(), command: sanitize(cmd, 120, "head"), ok: false, seq: s.editSeq, summary: evidenceSummary(o.response), ...extra });
        if (s.failures[sha(cmd)] === LIMITS.repeatFailure) {
          emit({ kind: "repeat_failure", key: sha(cmd), message: `O mesmo comando falhou ${LIMITS.repeatFailure}x. Pare de repetir a mesma correção: diagnostique a causa (skill diagnosing-bugs) antes de nova tentativa.` });
        }
        if (s.fixAttempts === LIMITS.maxFixAttempts) {
          emit({ kind: "fix_attempt_limit", message: `${LIMITS.maxFixAttempts} tentativas de correção sem validação verde. Limite atingido: reporte o bloqueio e as evidências em vez de continuar tentando.` });
        }
      } else {
        s.evidence.push({ at: new Date().toISOString(), command: sanitize(cmd, 120, "head"), ok: true, seq: s.editSeq, summary: evidenceSummary(o.response), ...extra });
        s.evidenceSeq = s.editSeq;
        s.fixAttempts = 0;
        s.idleFailures[sha(cmd)] = 0;
        if (s.failFp) delete s.failFp[sha(cmd)];
        s.lastProgressCall = s.toolCalls;
        for (const f of Object.values(s.editsByFile)) f.n = 0;
      }
    }
  }

  if (kind === "edit") {
    const f = filePathOf(o.input);
    s.editSeq += 1;
    const e = (s.editsByFile[f] ??= { n: 0, lastDigest: [] });
    e.n += 1;
    e.lastDigest = [...e.lastDigest, editDigest(o.input)].slice(-3);
    const nl = (v: unknown) => (typeof v === "string" && v ? v.split("\n").length : 0);
    s.linesAdded += nl(o.input?.new_string ?? o.input?.content ?? o.input?.newString);
    s.linesRemoved += nl(o.input?.old_string ?? o.input?.oldString);
    s.lastProgressCall = s.toolCalls;
    if (e.n === LIMITS.fixLoopEdits) {
      emit({ kind: "fix_loop", key: f, message: `${LIMITS.fixLoopEdits} edições em ${f.split("/").slice(-2).join("/")} sem validação verde no intervalo. Rode a verificação afetada antes de editar de novo.` });
    }
  }

  if (s.toolCalls - s.lastProgressCall === LIMITS.noProgressCalls) {
    emit({ kind: "no_progress", message: `${LIMITS.noProgressCalls} chamadas sem edição nova nem evidência. Declare o que falta ou mude de estratégia.` });
  }
  return out;
}

/**
 * Falhas não resolvidas, escopadas. Uma verificação vinculada a critérios (`--criterion`) só bloqueia esses critérios e só
 * deixa de bloquear quando a MESMA identidade de verificação passa depois. Falha sem vínculo mantém a regra legada: bloqueia
 * tudo quando é o registro mais recente. O histórico nunca é apagado.
 */
export function failureScope(s: TaskState): { global: boolean; criteria: number[] } {
  const lastIndexOk = new Map<string, number>();
  // A identidade é recalculada do comando registrado: registros gravados antes de uma mudança da normalização continuam comparáveis.
  // Comando salvo truncado (120) não é recalculável sem colidir com outro de mesmo prefixo: usa o hash gravado (falha fechado).
  const identity = (e: TaskState["evidence"][number]) => e.command && e.command.length < 120 ? verificationId(e.command) : e.verification;
  s.evidence.forEach((e, i) => { const id = identity(e); if (e.ok && id) lastIndexOk.set(id, i); });
  const criteria = new Set<number>();
  s.evidence.forEach((e, i) => {
    if (e.ok || !e.criteria?.length || e.seq !== s.editSeq) return; // só falha do estado atual; falha antiga é histórico
    const id = identity(e);
    if (id && (lastIndexOk.get(id) ?? -1) > i) return;
    e.criteria.forEach((c) => criteria.add(c));
  });
  const last = s.evidence[s.evidence.length - 1];
  return { global: !!last && !last.ok && !last.criteria?.length, criteria: [...criteria].sort((a, b) => a - b) };
}

// Entrada do gate de entrega (deriva do estado, sem texto livre).
export function completionInput(s: TaskState) {
  const scope = failureScope(s);
  return {
    goal: s.goal,
    criteria: s.acceptance,
    evidence: s.evidence.filter((e) => e.ok).slice(-12).map((e) => `${e.command} -> ok${e.summary ? ` (${e.summary})` : ""}`),
    staleEvidence: s.editSeq > 0 && s.evidenceSeq < s.editSeq,
    // Falha geral mais recente: evidência verde anterior não vale (determinístico). Falhas vinculadas a critério ficam em failedCriteria.
    latestFailed: scope.global,
    failedCriteria: scope.criteria,
  };
}

export function mayBlockStop(s: TaskState, stopHookActive: boolean): boolean {
  return !stopHookActive && s.stopBlocks < LIMITS.maxStopBlocks && s.interventions < LIMITS.maxInterventions;
}

// Sem identidade explícita, só uma sessão inequívoca pode ser escolhida.
// Marcadores antigos de "última sessão" não são reutilizados silenciosamente.
const currentDir = (stateDir: string, repo: string) => join(stateDir, "current", identityHash("worktree", repo));
export function setCurrentSession(stateDir: string, repo: string, sessionId: string, agent: string): void {
  try {
  const dir = currentDir(stateDir, repo);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = join(dir, `${identityHash(sessionId)}.json`);
  const tmp = `${f}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify({ sessionId, agent, repo: canonical(repo), at: new Date().toISOString() }), { mode: 0o600 });
  renameSync(tmp, f);
  } catch { /* ponteiro é conveniência; identidade explícita continua disponível */ }
}
export function currentSession(stateDir: string, repo: string): string | null {
  try {
    const dir = currentDir(stateDir, repo);
    const ids = new Set(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")).sessionId));
    return ids.size === 1 ? [...ids][0] as string : null;
  } catch { return null; }
}
