---
name: orchestrate
description: Plan and run a multi-agent delivery — size the request, pick agents and skills, split work into disjoint worktrees, delegate in parallel, validate and close through review and delivery. Use when a request is moderate or larger, spans several areas, or touches security, schema and documents together.
---

# Orchestrate

The orchestrator manages the team; the user never picks agents or skills. Small or self-contained requests (a script, a small app, a text fix) are done directly or by one agent with no document, worktree, JEV evaluation, PR or review ritual: do not fan out.

1. **Understand the intent.** Documentation request (write docs only), execution request (implement within scope), investigation or review. Exploratory talk starts nothing. Load the project knowledge first: `AGENTS.md`/`CLAUDE.md`, Second Brain, relevant documents (`docs` skill resolves documents, modules and prerequisites; no approval step).
2. **Size from understanding, not from the prompt.** Read the project, the documents the request names or implies, the Second Brain, the real code and open work first. `node ~/.agents/skills/orchestrate/scripts/plan.mjs --prompt "<request>" --scope "<paths>"` is an assistant: it lists competency signals (agent + specialist skills), disjoint scope groups, whether the request references a document/module (then resolve it with `jev-run docs-plan`), whether the area is sensitive, and a delegation form per group (`herdr-delegate` when Herdr is active, native foreground `subagent` otherwise). It never decides "direct vs orchestrate"; a request with no signals returns "faça direto". Short prompts can hide large work ("Execute a ADR-001"); long prompts can be one change.
3. **Team and routing** (select without asking the owner; each agent already carries its core skills, you name the specialist ones in the task text). Builtins: `scout` (recon), `researcher`, `oracle` (second opinion). In Claude Code and Codex the client itself is the orchestrator and delegates to these same engineers as native subagents.

| Competency | Engineer | Specialist skills to name in the task |
|---|---|---|
| Product, requirements, documents, Second Brain | `spec-writer` | `requirements-engineering`, `docs` |
| Architecture, ADRs, contracts, boundaries | `architect` | `software-architecture`, `graph-investigation` |
| APIs, services, business rules, data, security hardening | `worker` | `backend-engineering`, `database-engineering`, `security-engineering`, `tdd`, `diagnosing-bugs`, `refactor-safe` |
| UI, design system, accessibility, interaction | `frontend` | `frontend-engineering`, `impeccable`, `unslop`, `playwright-cli`; as needed `emil-design-eng`, `animate`, `mobile-native`, `break-ui`, `fix-layout-shift`, `prototype`, `learn-taste` |
| Verification, test strategy, exploratory, regressions | `qa` | `qa-engineering`, `playwright-cli`, `break-ui` |
| Independent review | `reviewer` (+ Codex/Grok review) | `review`, `delegate`, `security-engineering`, `review-animations`, `unslop` |
| CI, PR, release, integration | `devops` | `delivery`, `docs` |
| Recon, research, second opinion | builtin `scout`, `researcher`, `oracle` | — |

4. **Delegate.** Every task text starts with `[TAREFA DELEGADA]`. Give goal, acceptance criteria, owned paths, forbidden paths, proof command. Max 4 parallel workers, one worktree each under `/backup/workingtrees/<repo>/<branch>`, disjoint paths; dependent pieces run in sequence. Use `herdr-delegate` when `HERDR_ENV` is set (one pane per worker; never `subagent` with `async`, 9router models do not resolve in background children), otherwise the client's native delegation, in the foreground: Pi `subagent {agent, task}`; Claude Code the Agent tool with `subagent_type: <engineer>`; Codex by naming the engineer (custom agent) in the spawn request. One engineer or sequential pieces need no worktree; parallel writers do.
5. **Collect.** Each agent answers `DONE`/`FAILED`/`BLOCKED` then at most 30 lines. Integrate one result at a time; do not wait on the others; free finished workers; a silent or failed agent is a blocker for that branch only.
6. **Close.** Independent review (`review`, `delegate`), then `delivery`. Findings go back to the responsible worker on the same branch and PR. Update the Second Brain only after verified integration. Not accepted = pending, said plainly.
