// Extensão do workspace no Pi: perfis 9Router, telemetria de uso, aviso de contexto e sinais de competência.
// Não administra demandas nem bloqueia ferramentas. O fluxo automático (review, segurança, QA, Jev) está em jev/pipeline.ts.
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { appendFileSync, chmodSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describePlan, planOrchestration, DELEGATED_MARKER } from "../../jev/orchestration.ts";
import pipeline from "../../jev/pipeline.ts";

export const PROFILES = ["FAST", "DEV", "REASON", "REVIEW", "PI-MEMORY"];
const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const CONTEXT_WARNING_RATIO = 0.75;
const CONTEXT_WARNING_FALLBACK = 80_000;

export function contextWarningThreshold(contextWindow?: number): number {
  if (typeof contextWindow !== "number" || !Number.isFinite(contextWindow) || contextWindow <= 0) return CONTEXT_WARNING_FALLBACK;
  return Math.floor(contextWindow * CONTEXT_WARNING_RATIO);
}

// No model aliases or inferred capabilities: the validated catalog owns the mapping.
export function profileTarget(catalog: any, name: string, registry: any) {
  const target = catalog?.profiles?.[name];
  if (catalog?.version !== 1 || catalog?.validated !== true || !PROFILES.includes(name) || !target) {
    throw new Error(`Perfil ${name} aguarda catálogo validado do 9Router.`);
  }
  if (target.validated === false || target.authorized === false) throw new Error("Perfil ainda sem homologação/autorização efetiva para o cliente.");
  if (target.provider !== "9router" || typeof target.model !== "string") throw new Error("Perfil deve apontar para 9router e um ID validado.");
  const model = registry.find(target.provider, target.model);
  if (!model || !Number.isSafeInteger(model.contextWindow) || model.contextWindow <= 0 || !Number.isSafeInteger(model.maxTokens) || model.maxTokens <= 0) {
    throw new Error("Modelo ainda não descoberto ou sem limites válidos; use /9router-reload.");
  }
  const thinking = target.thinking ?? "off";
  if (!thinkingLevels.includes(thinking) || (!model.reasoning && thinking !== "off")) throw new Error("Thinking incompatível com o modelo descoberto.");
  return { model, thinking };
}

export function usageRecord(message: any) {
  if (message?.role !== "assistant") return null;
  const u = message.usage ?? {};
  return {
    provider: message.provider, model: message.model, api: message.api,
    input: u.input ?? null, output: u.output ?? null,
    cacheRead: u.cacheRead ?? null, cacheWrite: u.cacheWrite ?? null,
    totalTokens: u.totalTokens ?? null, cost: u.cost?.total ?? null,
    // Modelo que de fato respondeu, como o provedor devolveu no corpo (chunk.model); null se não veio.
    responseModel: typeof message.responseModel === "string" ? message.responseModel : null,
    stopReason: message.stopReason,
    failed: message.stopReason === "error" || message.stopReason === "aborted",
  };
}

export function conservativeRoutedModel(selected: any, upstream: any) {
  if (!selected || !upstream || selected.provider !== "9router" || upstream.provider !== "9router"
    || !Number.isSafeInteger(selected.contextWindow) || !Number.isSafeInteger(selected.maxTokens)
    || !Number.isSafeInteger(upstream.contextWindow) || !Number.isSafeInteger(upstream.maxTokens)) return undefined;
  const contextWindow = Math.min(selected.contextWindow, upstream.contextWindow);
  const maxTokens = Math.min(selected.maxTokens, upstream.maxTokens, contextWindow);
  if (contextWindow === selected.contextWindow && maxTokens === selected.maxTokens) return undefined;
  return { ...selected, contextWindow, maxTokens };
}

const AUTOMATED_PROMPT = /^\s*(<system-reminder|<task-notification|<command-|\[SYSTEM NOTIFICATION)|NOT USER INPUT/;
export function orchestrationAdvice(prompt: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const text = (prompt ?? "").trim();
  if (env.TEAM_DELEGATE_ACTIVE || text.length < 16 || text.startsWith("/") || AUTOMATED_PROMPT.test(text) || text.includes(DELEGATED_MARKER)) return undefined;
  const plan = planOrchestration({ prompt: text, scope: [], herdr: !!env.HERDR_ENV });
  return plan.advice ? `[SINAIS DE COMPETENCIA]\n${describePlan(plan)}` : undefined;
}

export default function workspace(pi: ExtensionAPI) {
  process.env.PI_LENS_HOME ??= join(homedir(), ".pi-lens");
  let contextWarned = false;
  pipeline(pi);

  function telemetry(ctx: ExtensionContext, event: string, fields: Record<string, unknown> = {}) {
    try {
      const dir = join(process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"), "pi");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, "demands.jsonl");
      appendFileSync(file, JSON.stringify({ version: 1, at: new Date().toISOString(), event,
        piSessionId: ctx.sessionManager.getSessionId(), worktree: resolve(ctx.cwd), ...fields }) + "\n", { mode: 0o600 });
      chmodSync(file, 0o600);
    } catch { ctx.ui.setStatus("workspace-telemetry", "telemetria indisponível"); }
  }

  pi.on("session_start", (_event, ctx) => { contextWarned = false; telemetry(ctx, "session_start"); });

  pi.registerCommand("profile", {
    description: "Selecionar um perfil 9Router pelo catálogo privado validado",
    handler: async (args, ctx) => {
      const name = args.trim().toUpperCase();
      if (!name) { ctx.ui.notify(`Perfis: ${PROFILES.join(", ")}. Requer model-profiles.json validado em ~/.pi/agent.`, "info"); return; }
      let catalog;
      try {
        catalog = JSON.parse(readFileSync(join(process.env.PI_CODING_AGENT_DIR ?? join(homedir(), ".pi/agent"), "model-profiles.json"), "utf8"));
      } catch {
        throw new Error("Catálogo validado pendente ou inválido em ~/.pi/agent/model-profiles.json.");
      }
      const target = profileTarget(catalog, name, ctx.modelRegistry);
      if (!await pi.setModel(target.model)) throw new Error("Provedor sem credencial disponível.");
      pi.setThinkingLevel(target.thinking);
      telemetry(ctx, "profile", { profile: name, provider: target.model.provider, model: target.model.id, thinking: target.thinking });
    },
  });

  pi.on("before_agent_start", (event) => {
    if (event.messageType !== "user") return;
    // Orienta quem orquestra; não concede permissão nem registra nada.
    const advice = orchestrationAdvice(event.prompt);
    if (advice) return { message: { customType: "workspace-orchestration", content: advice, display: false } };
  });
  pi.on("tool_execution_end", (event, ctx) => { telemetry(ctx, "tool", { tool: event.toolName, failed: event.isError, durationMs: event.durationMs }); });
  pi.on("message_end", (event, ctx) => {
    const usage = usageRecord(event.message);
    if (!usage) return;
    const route = [...ctx.sessionManager.getBranch()].reverse().find((entry) =>
      entry.type === "custom" && entry.customType === "9router-last-route");
    // Cabeçalho de roteamento (pi-9router-ext) quando o 9Router o envia; senão o modelo do corpo da resposta, se diferente do perfil.
    const header = route?.type === "custom" ? (route.data as any)?.model : undefined;
    const routedModel = typeof header === "string" ? header
      : usage.responseModel && usage.responseModel !== usage.model ? usage.responseModel : undefined;
    telemetry(ctx, "request", { ...usage, routedModel: typeof routedModel === "string" ? routedModel : null });
    if (ctx.model?.provider !== "9router" || typeof routedModel !== "string") return;
    const upstream = ctx.modelRegistry.find("9router", routedModel);
    if (!upstream) return;
    const conservative = conservativeRoutedModel(ctx.model, upstream);
    if (!conservative) return;
    void pi.setModel(conservative).then((changed) => {
      telemetry(ctx, changed ? "router_context_lowered" : "router_context_unavailable", {
        routedModel, selectedContextWindow: ctx.model?.contextWindow, observedContextWindow: upstream.contextWindow,
        selectedMaxTokens: ctx.model?.maxTokens, observedMaxTokens: upstream.maxTokens,
      });
      if (changed) contextWarned = false;
    }).catch(() => telemetry(ctx, "router_context_unavailable", { routedModel }));
  });
  pi.on("turn_end", (_event, ctx) => {
    const usage = ctx.getContextUsage();
    telemetry(ctx, "context", { tokens: usage?.tokens, percent: usage?.percent, contextWindow: usage?.contextWindow });
    const warningThreshold = contextWarningThreshold(usage?.contextWindow);
    if (!contextWarned && (usage?.tokens ?? 0) >= warningThreshold) {
      contextWarned = true;
      const percent = usage?.contextWindow ? Math.round((usage.tokens ?? 0) / usage.contextWindow * 100) : null;
      const level = percent === null ? `${warningThreshold} tokens` : `${percent}% da janela`;
      pi.sendMessage({ customType: "workspace-context", content: `Contexto em ${usage?.tokens ?? 0} tokens (${level}). O Pi gerencia a compactação automática.`, display: true }, { triggerTurn: false });
    }
  });
  pi.on("session_compact", (_event, ctx) => { contextWarned = false; telemetry(ctx, "compaction"); });
  pi.on("session_shutdown", (_event, ctx) => { telemetry(ctx, "session_end"); });
}
