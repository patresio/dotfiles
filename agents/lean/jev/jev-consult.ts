// Consulta o JEV real a partir do Claude Code, sem iniciar uma sessão Pi.
//
// Não há classificador aqui: perguntas, limiares, política de tier/skill/revisão,
// fallback Laya, configuração (~/.pi/agent/extensions/jev-skill-router.config.json)
// e telemetria no Mongo vêm de createJevRouter(), o mesmo núcleo que a extensão
// do Pi usa. Este arquivo só (1) monta o catálogo de skills a partir dos SKILL.md
// reais do Claude Code (~/.claude/skills), (2) chama o núcleo e (3) traduz a rota para os CLIs
// disponíveis. É consultivo: não troca modelo, não muda configuração, não delega.
//
// Uso: jev-consult [--cwd DIR] [--context TEXTO] [--json] < pedido.txt
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  createJevRouter,
  MAX_SKILLS,
  MIN_PROMPT_LENGTH,
  TASK_SKILL_THRESHOLD,
  type RouteInfo,
} from "../../pi/extensions/jev-skill-router.shadow.ts";
import { arg, discoverSkills, loadModelRegistry } from "./shared.ts";

function onPath(bin: string): boolean {
  return (process.env.PATH ?? "")
    .split(":")
    .some((dir) => dir && existsSync(join(dir, bin)));
}

// Tradução da rota para o ambiente Claude-first. Mesmo significado que no Pi:
// fast = trabalho leve (no Pi ia para o combo com Grok primeiro), main = modelo
// principal, deep = raciocínio mais forte justificado.
// Equivalentes no Claude Code das skills que a política do JEV nomeia no Pi
// (taskSkillPolicy). Só entram quando o JEV não escolheu skill e a mesma regra
// do Pi (probabilidade da tarefa >= TASK_SKILL_THRESHOLD) se aplica.
const SKILL_EQUIVALENTS: Record<string, string> = {
  debugging: "diagnosing-bugs", // systematic-debugging no Pi
  implementation: "tdd", // test-driven-development no Pi
};

function claudeMapping(route: RouteInfo, catalog: Set<string>) {
  const available = {
    claude: true,
    codex: existsSync(join(homedir(), ".local/bin/codex")),
    grok: existsSync(join(homedir(), ".local/bin/grok")),
    gemini: onPath("gemini"),
  };
  const task = route.task.value;
  const tier = route.tier.effective;
  const complexity = route.complexity.score;

  const modeByTask: Record<string, string> = {
    mechanical: "Direto",
    implementation: "Construir",
    debugging: "Investigar",
    architecture: "Investigar",
    review: "Revisar",
    research: "Investigar",
  };
  let mode = modeByTask[task] ?? "Direto";
  if (tier === "fast" && task !== "review") mode = "Direto";

  const specialists: string[] = [];
  const light = tier === "fast" || complexity < 1.5;
  if (!light) {
    if (task === "research" && available.grok) specialists.push("grok: investigar (read-only)");
    if (task === "debugging" && available.grok) specialists.push("grok: diagnóstico paralelo (read-only), opcional");
    if (task === "architecture" && available.codex) specialists.push("codex: segunda opinião de arquitetura (read-only)");
    if (task === "implementation" && tier === "deep" && available.codex) {
      specialists.push("codex: implementar parte independente (ex.: backend) em worktree própria, se houver divisão clara");
    }
    if (task === "review") {
      if (available.codex) specialists.push("codex: review read-only");
      if (available.grok && tier === "deep") specialists.push("grok: segundo revisor independente (revisão em dupla)");
    }
  }

  const review = route.review.recommended
    ? available.codex
      ? "uma revisão independente após implementar e validar (codex review --uncommitted); sem nova rodada sobre as correções"
      : "uma revisão independente após implementar e validar"
    : "não necessária além dos testes";

  return {
    mode,
    reasoning:
      tier === "deep"
        ? "tarefa exige raciocínio cuidadoso; planeje antes de editar"
        : tier === "fast"
          ? "tarefa leve; resolva direto, sem delegar"
          : "fluxo normal",
    specialists: specialists.length ? specialists : ["nenhum — Claude resolve"],
    skill: route.skill.effective ?? equivalentSkill(route, catalog),
    review,
    available,
    note: "Consultivo. O modelo da sessão não muda; Claude decide.",
  };
}

function equivalentSkill(route: RouteInfo, catalog: Set<string>): string | null {
  const score = route.task.probability ?? route.task.confidence;
  const name = SKILL_EQUIVALENTS[route.task.value];
  return name && score >= TASK_SKILL_THRESHOLD && catalog.has(name) ? name : null;
}

async function main(): Promise<number> {
  const cwd = arg("--cwd") ?? process.cwd();
  const context = arg("--context");
  const request = readFileSync(0, "utf8").trim();

  if (request.length < MIN_PROMPT_LENGTH) {
    // Mesmo corte do Pi: pedidos curtos ("sim", "pode") não são classificados.
    console.log(JSON.stringify({ ok: false, reason: "prompt-curto", minLength: MIN_PROMPT_LENGTH }));
    return 0;
  }

  // O pedido vai por último: routingState() preserva o fim quando trunca.
  const state = context
    ? `[Contexto do projeto]\n${context}\n\n[Pedido do usuário]\n${request}`
    : request;

  const skillDirs = (process.env.JEV_CONSULT_SKILL_DIRS ??
    join(homedir(), ".claude/skills")).split(":");
  const skills = discoverSkills(skillDirs, MAX_SKILLS);

  const router = createJevRouter();
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());

  const ctx = {
    cwd,
    signal: controller.signal,
    modelRegistry: await loadModelRegistry(),
    sessionManager: { getSessionId: () => `claude-code:${process.env.CLAUDE_SESSION_ID ?? "cli"}` },
  };

  try {
    const routed = await router.routeRequest(state, skills, ctx);
    if (!routed) {
      const failure = router.getLastFailure();
      console.log(JSON.stringify({
        ok: false,
        reason: failure?.reason ?? "cancelado",
        fallback: failure?.fallback ?? null,
        advice: "Sem classificação: siga o próprio julgamento (fail-open).",
      }, null, 2));
      return 0;
    }
    const { route } = routed;
    const out = {
      ok: true,
      engine: route.engine,
      model: route.model,
      fallbackReason: route.fallbackReason,
      task: route.task,
      complexity: route.complexity,
      tier: route.tier,
      review: route.review,
      skill: route.skill,
      skillCatalog: skills.map((s) => s.name),
      latencyMs: route.latencyMs,
      claude: claudeMapping(route, new Set(skills.map((s) => s.name))),
    };
    console.log(JSON.stringify(out, null, 2));
    return 0;
  } finally {
    await router.flush();
    await router.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`jev-consult: ${error instanceof Error ? error.message : String(error)}`);
    console.log(JSON.stringify({ ok: false, reason: "erro-interno", advice: "Siga o próprio julgamento." }));
    process.exit(1);
  },
);
