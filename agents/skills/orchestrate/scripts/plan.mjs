#!/usr/bin/env node
// Assistente do orquestrador: sinais de competência, skills especialistas sugeridas, grupos de escopo disjuntos e a forma de
// delegar (Herdr quando houver, subagent nativo caso contrário). Não decide complexidade e não executa nada.
// Uso: plan.mjs --prompt "..." [--scope "a/,b/"] [--repo DIR] [--branch-prefix feat]
import { parseArgs } from "node:util";
import { delegationsFor, describePlan, planOrchestration } from "../../../workspace/jev/orchestration.ts";

const { values: a } = parseArgs({ options: {
  prompt: { type: "string", default: "" }, scope: { type: "string", default: "" },
  repo: { type: "string", default: process.cwd() }, "branch-prefix": { type: "string", default: "feat" },
} });
const scope = a.scope.split(",").map((s) => s.trim()).filter(Boolean);
const plan = planOrchestration({ prompt: a.prompt, scope, herdr: !!process.env.HERDR_ENV });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "parte";
const delegations = delegationsFor(plan).map((d, i) => {
  const name = `w${i + 1}-${slug(d.owner[0] ?? d.agent)}`.slice(0, 32);
  const task = `[TAREFA DELEGADA] agente=${d.agent}; skills=${d.skills.join(",") || "(as centrais do agente)"}; escopo=${d.owner.join(" ") || "(definir)"}`;
  return {
    ...d, name, task,
    command: d.via === "herdr"
      ? `herdr-delegate --repo ${a.repo} --branch ${a["branch-prefix"]}/${slug(d.owner[0] ?? d.agent)} --kind pi --name ${name} --task-file <arquivo-da-tarefa>  # --create só se a tarefa autorizar worktree nova`
      : `subagent {agent: "${d.agent}", task: "<tarefa com critérios, caminhos próprios, proibidos e comando de prova>"}  # primeiro plano; Claude Code: Agent tool; Codex: agente "${d.agent}"`,
  };
});
console.log(JSON.stringify({ summary: describePlan(plan), ...plan, delegations }, null, 1));
