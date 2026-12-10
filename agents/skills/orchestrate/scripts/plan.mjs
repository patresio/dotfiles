#!/usr/bin/env node
// Plano de orquestração determinístico + comandos herdr-delegate por grupo de escopo. Não executa nada.
// Uso: plan.mjs --prompt "..." [--task implementation] [--complexity moderate] [--scope "a/,b/"] [--repo DIR] [--branch-prefix feat]
import { parseArgs } from "node:util";
import { describePlan, planOrchestration } from "../../../workspace/jev/orchestration.ts";

const { values: a } = parseArgs({ options: {
  prompt: { type: "string", default: "" }, task: { type: "string" }, complexity: { type: "string" },
  scope: { type: "string", default: "" }, repo: { type: "string", default: process.cwd() }, "branch-prefix": { type: "string", default: "feat" },
} });
const scope = a.scope.split(",").map((s) => s.trim()).filter(Boolean);
const plan = planOrchestration({ task: a.task, complexity: a.complexity, prompt: a.prompt, scope, herdr: !!process.env.HERDR_ENV });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "parte";
const delegations = plan.mode !== "orchestrate" || !plan.herdr ? [] : plan.groups.slice(0, plan.maxWorkers).map((g, i) => ({
  owner: g, name: `w${i + 1}-${slug(g[0])}`.slice(0, 32),
  command: `herdr-delegate --repo ${a.repo} --branch ${a["branch-prefix"]}/${slug(g[0])} --kind pi --name w${i + 1}-${slug(g[0])} --task-file <arquivo-da-tarefa>  # --create só se a tarefa autorizar worktree nova`,
}));
console.log(JSON.stringify({ summary: describePlan(plan), ...plan, delegations }, null, 1));
