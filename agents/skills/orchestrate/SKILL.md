---
name: orchestrate
description: Plan and run a multi-agent delivery in Pi and Herdr — size the demand, pick roles and skills, split work into disjoint worktrees, delegate, validate and close with the gate. Use when a demand is moderate or larger, spans several areas, touches security/schema/docs together, or the JEV advisory says orquestracao=orchestrate.
---

# Orchestrate

The main Pi session runs this flow itself (it is the coordinator and delegates directly); the `orchestrator` agent runs it only for an explicit `/orquestrar`. The deterministic planner decides whether it is worth it.

0. **Document first.** If the work is (or should be) described by documents, do not plan ad hoc: Specification Mode (`/especificar`) writes them, Execution Mode (`/executar-doc ID`: `jev-run docs-plan` → `docs-dispatch`) runs the approved ones in parallel worktrees. The steps below are only for ad hoc work with no document.
1. Register the demand once: `jev-decide task --goal ... --accept "a;b" --scope "paths"`.
2. Plan: `node scripts/plan.mjs --prompt "<demand>" --task <label> [--complexity <label>: only when the JEV classifier reported it; never self-assess] --scope "<paths>"`. `mode=direct` → one agent, no fan-out. `mode=orchestrate` → roles, skills, groups and the `herdr-delegate` command per group.
3. Every task text sent to a worker/specialist (subagent or herdr-delegate) must start with `[TAREFA DELEGADA]`, so the worker executes and never re-orchestrates. Specialists by role: `scout` (recon), `architect` (design + file ownership), `analyst` (root cause), `worker`/`refactorer` (implement), `doc-writer`, `devops`, `validator` (tests + `jev-decide evidence`), `reviewer`, `judge` (skill `completion-judge`), `pr-manager`.
4. Parallelism: at most 4 workers, one worktree each (never `subagent` with `async`: 9router models do not resolve in background children) under `/backup/workingtrees/<repo>/<branch>`, disjoint paths. With Herdr use `herdr-delegate` (visible, one pane per worker; follow with `herdr agent list|wait|read`); without it use `subagent`.
5. Each agent answers `DONE`/`FAILED`/`BLOCKED` then ≤ 30 lines. The coordinator integrates one result at a time, never waits on the rest, and frees finished workers.
6. Close: `completion-judge` → `jev-decide deliver`. Not accepted = pending, said plainly. Push/PR/merge only with explicit authorization in the task.
