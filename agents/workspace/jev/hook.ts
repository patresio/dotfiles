// Adaptador de hooks único para Claude Code, Codex e Grok.
//
// Os três runtimes mandam, no stdin, os campos no estilo Claude (hook_event_name, session_id,
// prompt, tool_name, tool_input, stop_hook_active...). O Grok manda também camelCase.
// Verificado empiricamente (Grok 1.0.100): ver agents/workspace/jev/README.md.
// Saída: hookSpecificOutput.additionalContext (consultivo) ou {decision:"block"} no Stop.
// O adaptador nunca executa ferramenta e nunca bloqueia prompt nem ferramenta.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

import { decideContract } from "./contracts.ts";
import {
  DecisionLayer, decideRoute, killed, resolvePoint, sanitize, sha256,
  type Config, type Decision,
} from "./decision-layer.ts";
import { commitDelivered, resetLedger, retrieve, retrievalScopeId, type Strategy } from "./context-retrieval.ts";
import { clampSensitive, describePlan, planOrchestration, triage, type ComplexitySource } from "./orchestration.ts";
import { blockMessage, changesFromState, collectChanges, deliveryInput, evaluateDelivery, gitTop, clearPending, listPending, pendingText, recordPending, type Changes, type DeliveryResult } from "./delivery.ts";
import { discoverSkills } from "./shared.ts";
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
  pi: { injectPrompt: true, injectTool: true, stopBlock: true, preDeny: true, notice: true, verified: "extensão agent-lean; testes de contrato e RPC sem inferência" },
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

function memoryEntries(root: string, mandatory: string[]) {
  const dir = join(root, "second-brain");
  if (!existsSync(dir)) return [];
  const skip = new Set(mandatory.map((m) => m.replace(/^second-brain\//, "")));
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && !skip.has(f))
    .slice(0, 8)
    .map((f) => {
      const text = readFileSync(join(dir, f), "utf8");
      const title = /^#\s+(.+)$/m.exec(text)?.[1] ?? f;
      return { path: `second-brain/${f}`, title, summary: text.replace(/^#.*$/m, "").replace(/\s+/g, " ").trim().slice(0, 500) };
    });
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
const DELIVERY_CMD = /(?:^|[;&|\n]\s*)(?:\w+=\S+\s+)*(?:git\s+(?:-C\s+\S+\s+)?push|gh\s+pr\s+(?:create|ready))\b/;

// Executor lançado pelo orquestrador (JEV_ORCHESTRATED=1): demanda e critérios já foram registrados pelo grafo.
const ORCHESTRATED = process.env.JEV_ORCHESTRATED === "1";

const applied = (d: Decision<any>) => d.appliedFromJev;
// Em ACTIVE o valor efetivo (resposta do JEV ou piso determinístico) é o que o fluxo usa.
const acts = (d: Decision<any>) => d.mode === "active";

// Nome da skill que a chamada carrega (ou ""): Skill tool, leitura do SKILL.md ou cat/sed/head dele no shell.
function skillLoadedBy(n: Normalized): string {
  const cmd = toolKind(n.tool) === "shell" ? String(n.toolInput?.command ?? n.toolInput?.cmd ?? "") : "";
  if (/^(Skill|skill|use_skill|load_skill)$/.test(n.tool)) return String(n.toolInput?.skill ?? n.toolInput?.name ?? "");
  return /\/skills\/([^/]+)\/SKILL\.md$/.exec(filePathOf(n.toolInput))?.[1]
    ?? (cmd && /\b(cat|sed|head|tail|bat|less|nl)\b/.test(cmd) ? /\/skills\/([^/\s'"]+)\/SKILL\.md/.exec(cmd)?.[1] : undefined) ?? "";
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

export async function handleHook(raw: any, config: Config, getLayer: () => Promise<DecisionLayer>): Promise<object | null> {
  const n = normalize(raw);
  if (process.env.JEV_TASK_ID && n.agent !== "pi" && !ORCHESTRATED) n.sessionId = process.env.JEV_TASK_ID; // demanda manual herdada pelo executor
  if (n.event === "Other" || killed(config)) return null;
  const root = repoRoot(n.cwd);
  const repoKey = gitTop(root);
  // repoKey é a raiz Git canônica; cwd em uma subpasta compartilha o mesmo ledger.
  const retrievalSession = retrievalScopeId(repoKey, n.agent, n.sessionId);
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
  // Recuperação de contexto (trechos originais da documentação): OPT-IN. A medição A/B/C (evals/) não mostrou economia
  // sobre o fluxo atual, então o padrão é desligado. JEV_RETRIEVAL=det (preferível: sem JEV, mesma correção) ou =jev.
  const retrievalStrategy = (): Strategy | null => {
    const env = process.env.JEV_RETRIEVAL;
    if (resolvePoint(config, "doc_relevance").mode === "off") return null;
    return env === "det" || env === "jev" ? env : null;
  };
  const anyOn = (ids: string[]) => ids.some((id) => resolvePoint(config, id as any).mode !== "off");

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
    // Compactação ou /clear removem do contexto o que já foi entregue: os trechos voltam a ser elegíveis.
    if (n.source === "compact" || n.source === "clear") resetLedger(config.stateDir, retrievalSession);
    // Skills versionadas do projeto (.agents/skills) visíveis ao Claude/Grok em qualquer worktree:
    // symlinks em .claude/skills (diretório ignorado pelo git), só para o que ainda não existe.
    try {
      const src = join(root, ".agents", "skills");
      if (existsSync(src)) {
        const dst = join(root, ".claude", "skills");
        mkdirSync(dst, { recursive: true });
        for (const name of readdirSync(src)) {
          if (!existsSync(join(src, name, "SKILL.md")) || existsSync(join(dst, name))) continue;
          symlinkSync(join("..", "..", ".agents", "skills", name), join(dst, name));
        }
      }
    } catch {
      // sem link: Codex e Grok leem .agents/skills diretamente
    }
    // Grafo pronto antes da 1ª pergunta estrutural (manutenção, não ferramenta do agente): em segundo plano,
    // sem esperar, falha silenciosa. Desligue com JEV_CRG_SYNC=0.
    if (process.env.JEV_CRG_SYNC !== "0" && !process.env.JEV_DECISIONS_CONFIG) {
      try {
        const sync = join(process.env.HOME ?? "", "dotfiles/agents/workspace/bin/crg-sync");
        if (existsSync(sync)) spawn(sync, ["--repo", root, "--quiet"], { detached: true, stdio: "ignore" }).unref();
      } catch {
        // sem sync: o procedimento da skill roda o crg-sync de qualquer forma
      }
    }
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
    const ids = ["task_classification", "skill_selection", "agent_router", "complexity_judge", "model_router", "reasoning_router", "memory_retrieval"];
    if (!anyOn(ids)) {
      saveState(config.stateDir, state);
      // Sem classificador do JEV ligado, o planejador determinístico ainda orienta a orquestração.
      if (ORCHESTRATED) return null;
      const plan = planOrchestration({ prompt: n.prompt, scope: state.scope, herdr: !!process.env.HERDR_ENV });
      return plan.mode === "orchestrate" && CAPS[n.agent].injectPrompt ? out("UserPromptSubmit", `[ORQUESTRACAO AUTOMATICA]\n${describePlan(plan)}`) : null;
    }
    const layer = await layerFor();
    const skills = discoverSkills((process.env.JEV_CONSULT_SKILL_DIRS ?? join(process.env.HOME ?? "", ".claude/skills")).split(":"), 48);
    const req = { request: n.prompt };
    const cxTier = triage(n.prompt, state.scope);
    const pending: Array<Promise<any>> = [
      decideRoute(layer, n.prompt, skills),
      decideContract(layer, "agent_router", req),
      // Híbrido: o juiz só é consultado quando o determinístico não decide (ambíguo); claro = sem chamada de modelo.
      cxTier.tier === "ambiguous" ? decideContract(layer, "complexity_judge", req) : Promise.resolve(null),
      decideContract(layer, "model_router", req),
      decideContract(layer, "reasoning_router", req),
    ];
    const mem = !state.memoryDone ? memoryEntries(root, config.mandatoryContext) : [];
    const memP = Promise.all(mem.map((m) => decideContract(layer, "memory_retrieval", { task: n.prompt, title: m.title, summary: m.summary }).then((d) => ({ m, d }))));
    const strategy = retrievalStrategy();
    // Prompt automático (notificação de tarefa, lembrete do sistema, comando) não é pergunta do usuário: sem recuperação.
    const automated = /^\s*(<system-reminder|<task-notification|<command-|\[SYSTEM NOTIFICATION)|NOT USER INPUT/.test(n.prompt);
    const retP = strategy && !automated && n.prompt.length >= 40
      ? retrieve(layer, { repo: root, task: n.prompt, sessionId: retrievalSession, strategy }).catch(() => null)
      : Promise.resolve(null);
    const [route, agent, cx, , , mems, ret] = await Promise.all([...pending, memP, retP]);
    state.memoryDone = true;
    state.pendingSkill = applied(route.skill) && route.skill.effective?.skill ? String(route.skill.effective.skill) : undefined;
    state.skillGateDenied = false;
    saveState(config.stateDir, state);

    const lines: string[] = [];
    if (applied(route.task) && route.task.effective) {
      const t = route.task.effective;
      lines.push(`task=${t.task} tier=${t.tier} review_recommended=${t.reviewRecommended}`);
    }
    if (applied(route.skill) && route.skill.effective?.skill) lines.push(`skill_suggested=${route.skill.effective.skill}`);
    // Demanda de trabalho sem objetivo/critérios/escopo registrados: o agente registra (nada manual para o usuário).
    // O gate de entrega usa estes critérios; sem eles, mudança de código não é aceita (perfil padrão).
    if (!ORCHESTRATED && applied(route.task) && route.task.effective && !["research", "review"].includes(route.task.effective.task) && !state.acceptance.length) {
      lines.push('registre_demanda: antes de editar, rode uma vez `jev-decide task --goal "<objetivo>" --accept "<critério 1>;<critério 2>" --scope "<caminhos>"` (critérios verificáveis, escopo = caminhos/pastas que pretende alterar). A entrega é avaliada contra isto.');
    }
    if (applied(agent) && agent.effective !== "claude_direct") lines.push(`agent_suggested=${agent.effective} (via team-delegate; você decide)`);
    // Fonte da complexidade: determinístico (claro), juiz (ambíguo e aplicado) ou fallback rastreável.
    const cxJudge = cx && applied(cx) ? clampSensitive(String(cx.effective), cxTier.sensitive) : undefined;
    const cxLabel = cxJudge ?? (cxTier.tier === "complex" ? "complex" : cxTier.tier === "simple" ? "simple" : cxTier.sensitive || cxTier.signals >= 2 ? "normal" : "simple");
    const cxSource: ComplexitySource = cxJudge ? "judge" : cxTier.tier === "ambiguous" ? "fallback" : "deterministic";
    layer.emit({ event: "orchestration_route", agent: n.agent, complexity: cxLabel, source: cxSource, tier: cxTier.tier, sensitive: cxTier.sensitive, judgeStatus: cx?.status ?? null, latencyMs: cx?.latencyMs ?? null });
    // Em SHADOW/OFF nada é injetado: só a decisão aplicada do juiz vira linha; a rota fica no ledger e no plano.
    if (cxJudge) lines.push(`complexity=${cxLabel} [${cxSource}]${["complex", "very_complex"].includes(cxLabel) ? " (planeje antes de editar)" : ""}`);
    // Orquestração automática: planejador determinístico (sem modelo) decide se o agente `orchestrator` entra.
    if (!ORCHESTRATED && !["research", "review"].includes(String(route.task.effective?.task ?? ""))) {
      const plan = planOrchestration({
        task: applied(route.task) ? route.task.effective?.task : undefined,
        complexity: cxLabel, complexitySource: cxSource,
        prompt: n.prompt, scope: state.scope, herdr: !!process.env.HERDR_ENV,
      });
      if (plan.mode === "orchestrate") lines.push(describePlan(plan));
    }
    const rel = (mems as Array<{ m: any; d: Decision<string> }>).filter((x) => x.d.effective === "relevant" && x.d.appliedFromJev);
    if (rel.length) lines.push(`memory_relevant: ${rel.map((x) => x.m.path).join(", ")} (leia só se necessário)`);
    // Tarefa mecânica não recebe documentação (determinístico a partir da classificação ACTIVE).
    const mechanical = applied(route.task) && route.task.effective?.task === "mechanical";
    const retrieved = ret && !mechanical && ret.block ? ret.block : "";
    if (retrieved && ret) commitDelivered(config.stateDir, retrievalSession, ret); // só conta como entregue o que vai ao agente
    if (retrieved) {
      const i = lines.findIndex((l) => l.startsWith("memory_relevant:"));
      if (i >= 0) lines.splice(i, 1); // o conteúdo já está no bloco: ponteiro redundante
    }
    if (!lines.length && !retrieved) return null;
    const advisory = [
      ...(lines.length ? ["[JEV DECISION ADVISORY v2]", ...lines, "Recomendação probabilística, nunca permissão. Regras do projeto, permissões e testes prevalecem. Não troque de modelo por causa deste aviso."] : []),
      ...(retrieved ? [retrieved] : []),
    ].join("\n\n");
    if (!CAPS[n.agent].injectPrompt) {
      // Runtime não entrega o contexto do prompt: decisão registrada e entrega adiada ao 1º PostToolUse.
      layer.emit({ event: "injection", point: "UserPromptSubmit", chars: advisory.length, delivered: false, deferred: CAPS[n.agent].injectTool, reason: "runtime descarta additionalContext do UserPromptSubmit" });
      if (CAPS[n.agent].injectTool) {
        state.pendingAdvisory = advisory;
        saveState(config.stateDir, state);
      }
      return null;
    }
    layer.emit({ event: "injection", point: "UserPromptSubmit", chars: advisory.length, delivered: true });
    return out("UserPromptSubmit", advisory);
  }

  if (n.event === "PreToolUse") {
    // Portão de skill (decisão ACTIVE do JEV): nega UMA chamada de investigação até a skill selecionada ser carregada.
    if (state.pendingSkill && !state.skillGateDenied && CAPS[n.agent].preDeny && resolvePoint(config, "skill_selection").mode === "active"
      && ["read", "search", "shell"].includes(toolKind(n.tool)) && !skillLoadedBy(n) && !/^(mcp__)?code-review-graph__/.test(n.tool)) {
      const layer = await layerFor();
      state.skillGateDenied = true;
      saveState(config.stateDir, state);
      layer.emit({ event: "guard", guard: "skill_gate", kind: "skill_not_loaded", action: "deny", skill: state.pendingSkill });
      return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `Skill selecionada para esta tarefa e ainda não carregada: ${state.pendingSkill}. Carregue-a agora (ferramenta Skill ou leia o SKILL.md dela) e siga o procedimento; se ela não se aplica, diga por quê e repita a chamada. Esta barreira só atua uma vez.` } };
    }
    // Procedimento de entrega: push/abertura de PR só com o gate de entrega aceitando (nega no máx. 2 vezes por sessão; depois
    // falha aberto e a entrega fica registrada como pendente). Só atua com stop ACTIVE e quando há trabalho da sessão ou pendência.
    if (!ORCHESTRATED && toolKind(n.tool) === "shell" && config.guards.stop === "active" && CAPS[n.agent].preDeny && DELIVERY_CMD.test(String(n.toolInput?.command ?? n.toolInput?.cmd ?? ""))
      && (state.editSeq > 0 || listPending(config.stateDir, repoKey).length) && (state.deliveryDenials ?? 0) < LIMITS.maxDeliveryDenials) {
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
        // sem git ou falha na avaliação: o gate falha aberto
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
    const needLayer = kind === "edit" || (kind === "shell" && failed);
    const layer = needLayer || config.guards.loop !== "off" || kind === "shell" || /^(mcp__)?code-review-graph__/.test(n.tool) || /skill/i.test(n.tool) ? await layerFor() : null;

    // Linhagem de skill: carregamento (Skill tool ou leitura do SKILL.md).
    const shellCmd = kind === "shell" ? String(n.toolInput?.command ?? n.toolInput?.cmd ?? "") : "";
    const skillName = skillLoadedBy(n);
    if (skillName && layer) {
      layer.emit({ event: "skill_loaded", skill: skillName, via: n.tool, tool: n.tool });
      state.skillsLoaded.push(skillName);
      if (state.pendingSkill === skillName) state.pendingSkill = undefined;
    }
    // Execução do procedimento do grafo: registra só o tipo de uso, nunca o conteúdo.
    // Só conta quando o comando EXECUTA a ferramenta (início de um segmento do shell), não quando apenas a menciona.
    const MCP_CRG = /^(mcp__)?code-review-graph__/;
    const shellCrg = shellCmd.split(/&&|\|\||[;|\n]/).map((seg) => seg.trim().replace(/^(\w+=\S+\s+)+/, "")).map((seg) => /^(?:\S*\/)?(crg-sync|code-review-graph)(?:\s+(\w[\w-]*))?/.exec(seg)).find(Boolean);
    const crgVia = MCP_CRG.test(n.tool) ? "mcp" : shellCrg ? "cli" : "";
    if (crgVia && layer) {
      const sub = crgVia === "mcp" ? n.tool.replace(MCP_CRG, "") : shellCrg![1] === "crg-sync" ? "crg-sync" : shellCrg![2] ?? "";
      layer.emit({ event: "crg_use", via: crgVia, op: sub, tool: n.tool });
      state.crgUses = (state.crgUses ?? 0) + 1;
    }

    // Alteração feita por shell (python, sed, patch...) não passa por ferramenta de edição: detecta pela árvore git.
    if (kind === "shell") {
      const sig = n.agent === "pi" ? piTreeSignature(root, state.baseSha) : treeSignature(root);
      if (sig && state.treeSig !== undefined && sig !== state.treeSig) {
        state.editSeq += 1;
        state.lastProgressCall = state.toolCalls + 1;
      }
      if (sig) state.treeSig = sig;
    }
    const prevEdits = JSON.parse(JSON.stringify(state.editsByFile));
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

    if (layer && kind === "edit") {
      const abs = filePathOf(n.toolInput);
      const f = abs.startsWith("/") ? relative(root, abs) : abs;
      const files = Object.keys(state.editsByFile).map((x) => (x.startsWith("/") ? relative(root, x) : x));
      const setKey = sha256(files.slice().sort().join("|")).slice(0, 12);
      if (!state.triaged.includes(setKey)) {
        state.triaged.push(setKey);
        const d = await decideContract(layer, "diff_triage", { files, added: state.linesAdded, removed: state.linesRemoved });
        if (acts(d) && d.effective !== "routine") lines.push(`diff_triage=${d.effective}: ${d.effective === "needs_tests" ? "adicione/rode testes da área alterada" : "peça revisão independente e valide antes de concluir"}`);
        const sc = await decideContract(layer, "scope_guard", { goal: state.goal, scope: state.scope, file: f });
        if (acts(sc) && sc.effective === "out_of_scope") lines.push(`scope_guard: ${f} parece fora do escopo da tarefa; confirme ou reverta`);
      }
      if (/\.(tsx|css|scss)$/.test(f)) {
        const added = String(n.toolInput?.new_string ?? n.toolInput?.content ?? "").split("\n");
        await decideContract(layer, "design_judge", { files: [f], addedLines: added });
      }
      const prev = prevEdits[abs]?.lastDigest ?? [];
      const cur = state.editsByFile[abs]?.lastDigest ?? [];
      if (prev.length && cur.length > 1 && cur.at(-1) !== cur.at(-2)) {
        await decideContract(layer, "fix_equivalence", { file: f, a: cur.at(-2), b: cur.at(-1) });
      }
    }

    if (layer && kind === "shell" && failed) {
      const tail = (n.error || JSON.stringify(n.toolResponse ?? "")).slice(-1500);
      const d = await decideContract(layer, "incident_triage", { command: String(n.toolInput?.command ?? ""), exitCode: 1, tail });
      if (acts(d)) lines.push(`incident_triage=${d.effective}`);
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
    if (state.editSeq === 0 || ORCHESTRATED) return null;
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
    const bad = !!delivery && delivery.verdict !== "accept";
    const mode = config.guards.stop;
    let action = "allow";
    if (bad) action = mode !== "active" ? "shadow" : !CAPS[n.agent].stopBlock ? "unsupported-by-runtime" : mayBlockStop(state, n.stopHookActive) ? "block" : "limit-reached";
    if (delivery) {
      layer.emit({ event: "delivery", verdict: delivery.verdict, reasons: delivery.reasons, advisories: delivery.advisories, diffClass: delivery.diffClass, review: delivery.review, changes: delivery.changes, decisions: delivery.decisions, action, stopBlocks: state.stopBlocks });
      layer.emit({ event: "guard", guard: "stop", kind: delivery.verdict, action, stopBlocks: state.stopBlocks, stopHookActive: n.stopHookActive });
    }
    if (!n.stopHookActive && state.evidence.some((e) => e.ok)) {
      const lesson = await decideContract(layer, "session_learning", { goal: state.goal, outcome: n.lastMessage, evidence: state.evidence.filter((e) => e.ok).map((e) => e.command) });
      if (lesson.answer === "save_lesson" && lesson.status === "ok") {
        mkdirSync(config.stateDir, { recursive: true });
        appendFileSync(join(config.stateDir, "lessons-candidates.jsonl"), JSON.stringify({ ts: new Date().toISOString(), sessionId: n.sessionId, goal: state.goal, summary: sanitize(n.lastMessage, 300, "head"), confidence: lesson.confidence }) + "\n");
      }
    }
    if (action === "block" && delivery) {
      state.stopBlocks += 1;
      saveState(config.stateDir, state);
      return { decision: "block", reason: blockMessage(delivery, n.sessionId, state.stopBlocks, LIMITS.maxStopBlocks) };
    }
    // A sessão termina aqui (sem bloqueio): entrega sem aceite fica REGISTRADA como pendente, nunca como aceita.
    if (delivery && delivery.verdict !== "accept") {
      recordPending(config.stateDir, { sessionId: n.sessionId, repo: repoKey, verdict: delivery.verdict, reasons: delivery.reasons, at: new Date().toISOString(), diffHash: delivery.changes.diffHash, goal: state.goal, via: `stop:${action}` });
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

