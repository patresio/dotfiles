---
name: orchestrate
description: Plan and run a multi-agent delivery — size the request, pick agents and skills, split work into disjoint worktrees, delegate in parallel, validate and close through review and delivery. Use when a request is moderate or larger, spans several areas, or touches security, schema and documents together.
---

# Orchestrate

The orchestrator manages the team; the user never picks agents or skills. Small requests go to one agent (or are done directly): do not fan out.

1. **Understand the intent.** Documentation request (write docs only), execution request (implement within scope), investigation or review. Exploratory talk starts nothing. Load the project knowledge first: `AGENTS.md`/`CLAUDE.md`, Second Brain, relevant documents (`docs` skill resolves documents, modules and prerequisites; no approval step).
2. **Plan.** `node scripts/plan.mjs --prompt "<request>" --scope "<paths>" [--task implementation|debugging|architecture|research|review]` returns the deterministic plan: mode (`direct` or `orchestrate`), agents, skill hints, scope groups and the `herdr-delegate` command per group. Ambiguous complexity is not self-assessed upward: when in doubt, start with `scout`.
3. **Team.** `spec-writer` (product, requirements, architecture, specs, Second Brain; never implements), `worker` (backend, frontend, database, tests; loads the specialist skills the task needs: `tdd`, `diagnosing-bugs`, `refactor-safe`, `impeccable`, `playwright-cli`, `neon-*` when the project uses Neon; security hardening follows the project's security documents), `reviewer` (independent review), `devops` (CI, PR, release, integration). Builtins: `scout` (recon), `researcher`, `oracle` (second opinion).
4. **Delegate.** Every task text starts with `[TAREFA DELEGADA]`. Give goal, acceptance criteria, owned paths, forbidden paths, proof command. Max 4 parallel workers, one worktree each under `/backup/workingtrees/<repo>/<branch>`, disjoint paths; dependent pieces run in sequence. Use `herdr-delegate` when `HERDR_ENV` is set (one pane per worker; never `subagent` with `async`, 9router models do not resolve in background children), otherwise the foreground `subagent` tool.
5. **Collect.** Each agent answers `DONE`/`FAILED`/`BLOCKED` then at most 30 lines. Integrate one result at a time; do not wait on the others; free finished workers; a silent or failed agent is a blocker for that branch only.
6. **Close.** Independent review (`review`, `delegate`), then `delivery`. Findings go back to the responsible worker on the same branch and PR. Update the Second Brain only after verified integration. Not accepted = pending, said plainly.
