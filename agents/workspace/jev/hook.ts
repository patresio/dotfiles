// Adaptador de hooks único para Claude Code, Codex e Grok.
//
// Os três runtimes mandam, no stdin, os campos no estilo Claude (hook_event_name, session_id,
// prompt, tool_name, tool_input, stop_hook_active...). O Grok manda também camelCase.
// Verificado empiricamente (Grok 1.0.100): ver agents/workspace/jev/README.md.
// Saída: hookSpecificOutput.additionalContext (consultivo) ou {decision:"block"} no Stop.
// O adaptador nunca executa ferramenta e nunca bloqueia prompt nem ferramenta.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { EventLog, killed, readLocalProjects, sanitize, sha256, type Config } from "./core.ts";
import { blockMessage, changesFromState, collectChanges, deliveryInput, evaluateDelivery, gitTop, clearPending, listPending, pendingText, recordPending, type Changes, type DeliveryResult } from "./delivery.ts";
import { LIMITS, currentSession, filePathOf, isEvidenceCommand, loadState, setCurrentSession, mayBlockStop, observe, preCheck, saveState, toolKind, wantsRepeat, type TaskState } from "./taskstate.ts";

export type Agent = "claude" | "codex" | "grok" | "pi";
export type Normalized = {
  agent: Agent;
  event: "SessionStart" | "UserPromptSubmit" | "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "Stop" | "Other";
  sessionId: string;
  cwd: string;
  prompt: string;
  tool: string;
  toolInput: any;
  toolResponse: unknown;
  toolUseId: string;
  error: string;
  stopHookActive: boolean;
  lastMessage: string;
  source: string; // SessionStart: startup | resume | clear | compact
};

const json = (v: unknown) => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};

export function normalize(raw: any): Normalized {
  const agent: Agent = raw?.runtime === "pi" ? "pi" : process.env.GROK_HOOK_EVENT || raw?.hookEventName ? "grok" : raw?.turn_id !== undefined ? "codex" : "claude";
  const ev = String(raw?.hook_event_name ?? "");
  const event = (["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse", "PostToolUseFailure", "Stop"].includes(ev) ? ev : "Other") as Normalized["event"];
  return {
    agent,
    event,
    sessionId: String(raw?.session_id ?? raw?.sessionId ?? "anon"),
    cwd: String(raw?.cwd ?? process.cwd()),
    prompt: String(raw?.prompt ?? "").trim(),
    tool: String(raw?.tool_name ?? raw?.toolName ?? ""),
    toolInput: json(raw?.tool_input ?? raw?.toolInput ?? {}),
    toolResponse: raw?.tool_response ?? raw?.toolResult,
    toolUseId: String(raw?.tool_use_id ?? raw?.toolUseId ?? ""),
    error: String(raw?.error ?? ""),
    source: String(raw?.source ?? ""),
    stopHookActive: raw?.stop_hook_active === true || raw?.stopHookActive === true,
    lastMessage: String(raw?.last_assistant_message ?? raw?.lastAssistantMessage ?? ""),
  };
}

// Grok também lê .claude/settings.json: o mesmo evento pode chegar duas vezes.
function seenRecently(stateDir: string, key: string, ttlMs = 30_000): boolean {
  try {
    const dir = join(stateDir, "seen");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const f = join(dir, sha256(key).slice(0, 24));
    if (existsSync(f) && Date.now() - statSync(f).mtimeMs < ttlMs) return true;
    writeFileSync(f, "");
    utimesSync(f, new Date(), new Date());
  } catch {
    // sem dedupe: o layer ainda deduplica as chamadas ao JEV
  }
  return false;
}

// Capacidades por runtime, conforme a documentação oficial e a execução real. Não simulamos o que o
// runtime não entrega.
//  injectPrompt: additionalContext do UserPromptSubmit chega ao modelo.
//  injectTool:   additionalContext do PostToolUse chega ao modelo (entrega adiada do aviso do prompt).
//  claude: tudo confirmado em execução real.
//  codex:  validado em execução real (trust oficial via TUI, hooks em ~/.codex/hooks.json).
//  grok:   doc oficial (10-hooks.md): stdout de UserPromptSubmit que permite o prompt é descartado.
//          PostToolUse entrega hookSpecificOutput.additionalContext; Stop pode bloquear.
// notice: o runtime documenta `systemMessage` na saída do Stop (aviso ao usuário); só o Claude foi confirmado.
export const CAPS: Record<Agent, { injectPrompt: boolean; injectTool: boolean; stopBlock: boolean; preDeny: boolean; notice: boolean; verified: string }> = {
  pi: { injectPrompt: true, injectTool: true, stopBlock: true, preDeny: true, notice: true, verified: "extensão do Pi; testes de contrato e RPC sem inferência" },
  claude: { injectPrompt: true, injectTool: true, stopBlock: true, preDeny: true, notice: true, verified: "execução real" },
  codex: { injectPrompt: true, injectTool: true, stopBlock: true, preDeny: true, notice: false, verified: "execução real (aviso entregue no prompt)" },
  grok: { injectPrompt: false, injectTool: true, stopBlock: true, preDeny: true, notice: false, verified: "doc oficial; entrega adiada ao 1º PostToolUse" },
};

const out = (event: string, text: string) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });

function repoRoot(cwd: string): string {
  let d = cwd;
  while (d !== "/" && !existsSync(join(d, ".git"))) d = join(d, "..");
  return d === "/" ? cwd : d;
}

// HEAD atual ("" se não for git): base do diff da demanda.
function headSha(root: string): string {
  try {
    return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { timeout: 2000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

// Comando que ENTREGA o trabalho (publica): push ou abertura de PR. Início de segmento do shell, não menção em texto.
const DELIVERY_CMD = /(?:^|[;&|\n]\s*)(?:\w+=\S+\s+|(?:command|builtin|exec|nohup|time|env|sudo)\s+(?:-\S+\s+(?:[^-\s;&|]\S*\s+)?)*)*(?:git(?:\s+-{1,2}[\w-]+(?:=\S+)?(?:\s+[^-\s;&|]\S*)?)*\s+push|gh\s+pr\s+(?:create|ready|merge))\b/;

// Publicação/integração protegida: merge de PR, push forçado ou para branch protegida (nomeada ou a atual quando não há destino).
// Para esses comandos o gate nega SEM limite: negações repetidas nunca viram autorização. O limite de 2 negações vale só para o
// push comum de branch de trabalho (falha aberta com pendência registrada), para não prender o desenvolvimento.
const PROTECTED_BRANCHES = ["main", "master", "develop", "staging", "production", "release"];
export function isProtectedPublication(cmd: string, root: string): boolean {
  if (/gh\s+pr\s+merge\b/.test(cmd)) return true;
  const push = /git(?:\s+-{1,2}[\w-]+(?:=\S+)?(?:\s+[^-\s;&|]\S*)?)*\s+push\b([^;&|\n]*)/.exec(cmd);
  if (!push) return false;
  const args = push[1].trim().split(/\s+/).filter(Boolean);
  if (args.some((a) => /^(--force|--force-with-lease|--mirror|--delete|--all|--branches|--prune|-f|-d)\b/.test(a) || /^\+/.test(a))) return true;
  const positional = args.filter((a) => !a.startsWith("-"));
  const refs = positional.slice(1).map((a) => a.replace(/^\+/, "").split(":").pop() as string);
  if (refs.some((r) => PROTECTED_BRANCHES.includes(r.replace(/^refs\/heads\//, "")))) return true;
  if (refs.length === 0) { // sem refspec explícito: vale a branch atual e o upstream dela
    const git = (...a: string[]) => { try { return execFileSync("git", ["-C", root, ...a], { timeout: 2000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
    const names = [git("rev-parse", "--abbrev-ref", "HEAD"), git("rev-parse", "--abbrev-ref", "@{u}").split("/").slice(1).join("/")];
    return names.some((nm) => PROTECTED_BRANCHES.includes(nm));
  }
  return false;
}

// Executor lançado pelo orquestrador (JEV_ORCHESTRATED=1): demanda e critérios já foram registrados pelo grafo.
const ORCHESTRATED = process.env.JEV_ORCHESTRATED === "1";

// Entrega governada: o gate de Stop e o de push/PR só atuam onde há política de entrega: execução orquestrada, demanda registrada
// explicitamente (jev-decide task / jev-run) ou repositório presente em ~/.config/jev/projects.json (também por suas worktrees).
// Repositório sem política = desenvolvimento direto; os guardas de repetição e destruição continuam valendo em todo lugar.
function governed(root: string, state: { registeredAt?: string }): boolean {
  if (ORCHESTRATED || process.env.JEV_TASK_ID || state.registeredAt) return true;
  const roots = new Set([root]);
  try {
    const common = execFileSync("git", ["-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 2000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (common.endsWith("/.git")) roots.add(common.slice(0, -5));
  } catch { /* sem git: só o próprio caminho */ }
  return Object.values<any>(readLocalProjects()).some((p) => (p.paths ?? []).some((x: string) => [...roots].some((r) => r === x || r.startsWith(x + "/"))));
}

// Assinatura barata da árvore de trabalho (arquivos rastreados e não rastreados, contagem de linhas). "" se não for git.
function treeSignature(root: string): string {
  try {
    const run = (args: string[]) => execFileSync("git", ["-C", root, ...args], { timeout: 2000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 4_000_000 });
    return sha256(run(["status", "--porcelain=v1", "-uall"]) + "\0" + run(["diff", "HEAD", "--shortstat"]));
  } catch {
    return "";
  }
}

function piTreeSignature(root: string, base?: string): string {
  try {
    return collectChanges(root, { base }).diffHash;
  } catch {
    return treeSignature(root); // new repository without HEAD, or no git
  }
}

export async function handleHook(raw: any, config: Config, getLayer: () => Promise<EventLog>): Promise<object | null> {
  const n = normalize(raw);
  if (process.env.JEV_TASK_ID && n.agent !== "pi" && !ORCHESTRATED) n.sessionId = process.env.JEV_TASK_ID; // demanda manual herdada pelo executor
  if (n.event === "Other" || killed(config)) return null;
  const root = repoRoot(n.cwd);
  const repoKey = gitTop(root);
  if (n.event !== "UserPromptSubmit" || n.prompt) {
    const key = `${sha256(repoKey)}|${n.agent}|${n.sessionId}|${n.event}|${n.toolUseId || sha256(n.prompt + n.lastMessage + JSON.stringify(n.toolInput)).slice(0, 16)}`;
    // O mesmo evento vindo de dois runtimes/configs (ex.: Grok lendo .claude) vale uma vez só.
    if (seenRecently(config.stateDir, key)) return null;
  }
  const state = loadState(config.stateDir, n.sessionId, repoKey);
  const layerFor = async () => {
    const l = await getLayer();
    l.sessionId = n.sessionId;
    l.agent = n.agent;
    return l;
  };
  const touch = () => {
    // Sessão ativa do repositório (jev-decide task/deliver sem --session) e HEAD de partida da demanda.
    setCurrentSession(config.stateDir, repoKey, n.sessionId, n.agent);
    if (!state.baseSha) state.baseSha = headSha(root) || undefined;
  };

  if (n.event === "SessionStart") {
    touch();
    // Pi can start with bash (including a same-size edit of existing WIP).
    // Capture the real diff before tools, not just status/line counts afterwards.
    if (n.agent === "pi") state.treeSig = piTreeSignature(root, state.baseSha);
    saveState(config.stateDir, state);
    // Entregas deste repositório que terminaram sem aceite: encerrar a sessão não as aceitou.
    const pend = listPending(config.stateDir, repoKey).filter((p) => p.sessionId !== n.sessionId);
    if (pend.length) {
      const text = `[ENTREGAS PENDENTES neste repositório: não aceitas pelo gate]\n${pendingText(pend)}\nResolva (jev-decide deliver) ou informe o usuário antes de dar o trabalho por entregue.`;
      const layer = await layerFor();
      layer.emit({ event: "injection", point: "SessionStart", chars: text.length, delivered: CAPS[n.agent].injectPrompt, pending: pend.length });
      if (CAPS[n.agent].injectPrompt) return out("SessionStart", text);
      if (CAPS[n.agent].injectTool) {
        state.pendingAdvisory = text;
        saveState(config.stateDir, state);
      }
    }
    return null;
  }

  if (n.event === "UserPromptSubmit") {
    // Pedido explícito de repetição vale só para este turno (determinístico, antes de qualquer outra coisa).
    state.allowRepeat = wantsRepeat(n.prompt);
    touch();
    saveState(config.stateDir, state);
    if (n.prompt.length < 16 || n.prompt.startsWith("/") || process.env.TEAM_DELEGATE_ACTIVE) return null;
    if (!state.goal) state.goal = sanitize(n.prompt, 300, "both");
    return null;
  }

  if (n.event === "PreToolUse") {
    // Procedimento de entrega: push/abertura de PR só com o gate de entrega aceitando (nega no máx. 2 vezes por sessão; depois
    // falha aberto e a entrega fica registrada como pendente). Só atua com stop ACTIVE e quando há trabalho da sessão ou pendência.
    if (!ORCHESTRATED && governed(root, state) && toolKind(n.tool) === "shell" && config.guards.stop === "active" && CAPS[n.agent].preDeny && DELIVERY_CMD.test(String(n.toolInput?.command ?? n.toolInput?.cmd ?? ""))
      && (state.editSeq > 0 || listPending(config.stateDir, repoKey).length || isProtectedPublication(String(n.toolInput?.command ?? n.toolInput?.cmd ?? ""), root))
      && ((state.deliveryDenials ?? 0) < LIMITS.maxDeliveryDenials || isProtectedPublication(String(n.toolInput?.command ?? n.toolInput?.cmd ?? ""), root))) {
      const layer = await layerFor();
      let verdictText = "";
      try {
        const changes = collectChanges(root, { base: state.baseSha });
        // Autorização de PUBLICAÇÃO deste candidato (fase publish): critérios cujo fato só existe depois do push (push confirmado, merge,
        // baseline) ficam adiados, não exigidos. Isto não é aceite da entrega: a pendência continua até o aceite final.
        const d = await evaluateDelivery(layer, deliveryInput(state), changes, { stateDir: config.stateDir, root: repoKey, requireCriteria: config.requireCriteria, phase: "publish" });
        layer.emit({ event: "delivery", phase: "publish", verdict: d.verdict, reasons: d.reasons, advisories: d.advisories, diffClass: d.diffClass, review: d.review, changes: d.changes, decisions: d.decisions, action: d.verdict === "accept" ? "allow" : "deny", via: "delivery-gate", deferred: d.deferred });
        if (d.verdict === "accept") { /* publicação autorizada; a entrega só é aceita pelo gate final */ }
        else {
          verdictText = blockMessage(d, n.sessionId, (state.deliveryDenials ?? 0) + 1, LIMITS.maxDeliveryDenials);
          recordPending(config.stateDir, { sessionId: n.sessionId, repo: repoKey, verdict: d.verdict, reasons: d.reasons, at: new Date().toISOString(), diffHash: d.changes.diffHash, goal: state.goal, via: "delivery-gate" });
        }
      } catch {
        // sem git ou falha na avaliação: push comum falha aberto; publicação protegida NUNCA (nega, sem aceite verificável)
        if (isProtectedPublication(String(n.toolInput?.command ?? n.toolInput?.cmd ?? ""), root)) verdictText = "a entrega não pôde ser avaliada; publicação ou integração protegida exige avaliação aceita.";
      }
      if (verdictText) {
        state.deliveryDenials = (state.deliveryDenials ?? 0) + 1;
        saveState(config.stateDir, state);
        layer.emit({ event: "guard", guard: "delivery", kind: "not_accepted", action: "deny", denials: state.deliveryDenials });
        return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `Entrega não aceita pelo gate: ${verdictText}` } };
      }
    }
    if (config.guards.loop === "off") return null;
    const hit = preCheck(state, { tool: n.tool, input: n.toolInput });
    if (!hit) return null;
    const layer = await layerFor();
    const action = config.guards.loop !== "active" ? "shadow" : !CAPS[n.agent].preDeny ? "unsupported-by-runtime" : "deny";
    layer.emit({ event: "guard", guard: "loop", kind: hit.kind, action, denials: state.denials, message: hit.deny });
    if (action !== "deny") return null;
    state.denials += 1;
    saveState(config.stateDir, state);
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `${hit.deny} (negação ${state.denials}/${LIMITS.maxDenials})` } };
  }

  if (n.event === "PostToolUse" || n.event === "PostToolUseFailure") {
    const kind = toolKind(n.tool);
    const failed = n.event === "PostToolUseFailure";
    const lines: string[] = [];
    const shellCmd = kind === "shell" ? String(n.toolInput?.command ?? n.toolInput?.cmd ?? "") : "";
    const needLayer = kind === "edit" || (kind === "shell" && failed);
    const layer = needLayer || config.guards.loop !== "off" || kind === "shell" ? await layerFor() : null;

    // Alteração feita por shell (python, sed, patch...) não passa por ferramenta de edição: detecta pela árvore git.
    if (kind === "shell") {
      const sig = n.agent === "pi" ? piTreeSignature(root, state.baseSha) : treeSignature(root);
      if (sig && state.treeSig !== undefined && sig !== state.treeSig) {
        state.editSeq += 1;
        state.lastProgressCall = state.toolCalls + 1;
      }
      if (sig) state.treeSig = sig;
    }
    const evidenceBefore = state.evidence.length;
    const signals = config.guards.loop === "off" ? [] : observe(state, { tool: n.tool, input: n.toolInput, failed, response: n.toolResponse ?? n.error });
    // Evidência verde fica amarrada ao diff em que foi produzida (vale também para mudanças feitas fora do hook).
    const last = state.evidence[state.evidence.length - 1];
    if (kind === "shell" && last && !last.diffHash && isEvidenceCommand(shellCmd) && state.evidence.length > evidenceBefore) {
      try {
        last.diffHash = collectChanges(root, { base: state.baseSha }).diffHash;
      } catch {
        // sem git: vale a contagem de edições
      }
    }
    if (layer) {
      for (const sg of signals) {
        layer.emit({ event: "guard", guard: "loop", kind: sg.kind, action: config.guards.loop === "active" ? "injected" : "shadow", message: sg.message });
        if (config.guards.loop === "active") lines.push(sg.message);
      }
    }

    let deferred = false;
    if (state.pendingAdvisory && CAPS[n.agent].injectTool && !failed) {
      lines.unshift(state.pendingAdvisory);
      state.pendingAdvisory = undefined;
      deferred = true;
    }
    saveState(config.stateDir, state);
    if (!lines.length) return null;
    const lay = layer ?? (await layerFor());
    lay.emit({ event: "injection", point: "PostToolUse", chars: lines.join("\n").length, delivered: CAPS[n.agent].injectTool, ...(deferred ? { deferred: true } : {}), ...(CAPS[n.agent].injectTool ? {} : { reason: "runtime não entrega additionalContext" }) });
    if (!CAPS[n.agent].injectTool) return null;
    return out("PostToolUse", lines.join("\n"));
  }

  if (n.event === "Stop") {
    // Execução orquestrada (jev-run): o grafo é quem avalia a entrega e decide corrigir/revisar/encerrar; o Stop do executor não barra.
    if (state.editSeq === 0 || ORCHESTRATED || !governed(root, state)) return null;
    const layer = await layerFor();
    // Avaliação de entrega: critérios + diff sanitizado + evidências -> veredito (delivery.ts). O veredito é aplicado aqui.
    let delivery: DeliveryResult | null = null;
    let changes: Changes;
    try {
      changes = collectChanges(root, { base: state.baseSha });
    } catch {
      changes = changesFromState(state, root); // sem git: caminhos das edições registradas, sem trechos
    }
    try {
      delivery = await evaluateDelivery(layer, deliveryInput(state), changes, { stateDir: config.stateDir, root: repoKey, requireCriteria: config.requireCriteria });
    } catch {
      delivery = null; // falha inesperada na avaliação: o fluxo segue (falha aberta)
    }
    // READY_FOR_PUBLICATION: só faltam fatos remotos. Bloquear o Stop não os produz (precisam de autorização de publicação):
    // a entrega fica pendente, registrada, e a sessão pode encerrar sem forçar nova continuação.
    const bad = !!delivery && delivery.verdict !== "accept" && !delivery.readyForPublication;
    const mode = config.guards.stop;
    let action = "allow";
    if (bad) action = mode !== "active" ? "shadow" : !CAPS[n.agent].stopBlock ? "unsupported-by-runtime" : mayBlockStop(state, n.stopHookActive) ? "block" : "limit-reached";
    if (delivery) {
      layer.emit({ event: "delivery", verdict: delivery.verdict, reasons: delivery.reasons, advisories: delivery.advisories, diffClass: delivery.diffClass, review: delivery.review, changes: delivery.changes, decisions: delivery.decisions, action, stopBlocks: state.stopBlocks });
      layer.emit({ event: "guard", guard: "stop", kind: delivery.verdict, action, stopBlocks: state.stopBlocks, stopHookActive: n.stopHookActive });
    }
    if (action === "block" && delivery) {
      state.stopBlocks += 1;
      saveState(config.stateDir, state);
      return { decision: "block", reason: blockMessage(delivery, n.sessionId, state.stopBlocks, LIMITS.maxStopBlocks) };
    }
    // A sessão termina aqui (sem bloqueio): entrega sem aceite fica REGISTRADA como pendente, nunca como aceita.
    if (delivery && delivery.verdict !== "accept") {
      recordPending(config.stateDir, { sessionId: n.sessionId, repo: repoKey, verdict: delivery.verdict, reasons: delivery.reasons, at: new Date().toISOString(), diffHash: delivery.changes.diffHash, goal: state.goal, via: delivery.readyForPublication ? "stop:ready_for_publication" : `stop:${action}` });
      layer.emit({ event: "delivery_pending", verdict: delivery.verdict, reasons: delivery.reasons, action, repo: sha256(repoKey).slice(0, 12) });
      saveState(config.stateDir, state);
      const text = `ENTREGA PENDENTE (${delivery.verdict}): ${delivery.reasons.join("; ")}. Encerrar a sessão não aceita a entrega; ela segue registrada como pendente neste repositório.`;
      return CAPS[n.agent].notice ? { systemMessage: text } : null;
    }
    if (delivery) {
      // Aceita: limpa pendências do mesmo diff e abre a próxima demanda (objetivo, critérios e escopo novos).
      clearPending(config.stateDir, repoKey, n.sessionId, delivery.changes.diffHash);
      // Pi rotates demand IDs explicitly. Keep its accepted task immutable for
      // resume/close checks; clearing criteria here would invalidate that receipt.
      if (n.agent !== "pi") {
        state.goal = "";
        state.acceptance = [];
        state.scope = [];
        state.baseSha = headSha(root) || undefined;
      }
      state.stopBlocks = 0;
    }
    saveState(config.stateDir, state);
    return null;
  }
  return null;
}

