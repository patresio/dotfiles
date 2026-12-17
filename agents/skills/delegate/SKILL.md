---
name: delegate
description: Delegate to Codex (OpenAI), Grok (xAI) or Claude (Anthropic, consultation only) through team-delegate when it brings concrete gain — independent review, second opinion, wide investigation, or an independent part implemented in parallel in its own worktree. Use when the user asks for the team, a second opinion, a review by another model, or work in parallel; and for the independent review that security, authorization, tenant and schema changes require.
---

# Delegate

You stay responsible for the task and validate everything that comes back. Delegation is optional and only worth it for independence, real parallelism or a second opinion. Specialists do not delegate (`team-delegate` refuses nested calls). One writer per worktree, always.

## Commands (`team-delegate <codex|grok|claude> <mode>`)

```bash
team-delegate codex review --uncommitted          # or --base main / --commit SHA [--task "focus"]
team-delegate grok  review --uncommitted
team-delegate codex investigate --task '<task contract>'   # read-only research / second opinion
team-delegate grok  investigate --task '<task contract>'
team-delegate claude review --uncommitted          # Claude: review and investigate only, never implement
team-delegate claude investigate --task '<task contract>'
team-delegate codex implement --cwd /backup/workingtrees/<repo>/<branch> --task '<task contract>'
team-delegate grok  implement --cwd /backup/workingtrees/<repo>/<branch> --task '<task contract>'
```

- `review` and `investigate` are read-only (Codex: kernel sandbox; Grok: sandbox profile; Claude: `--safe-mode` with Read/Grep/Glob only, no MCP, hooks or shell); `implement` writes only inside `--cwd` and cannot run write-git. Pass `--task '...'` inline in single quotes (no `mktemp`, heredoc or `$PWD`).
- Task contract: goal, directory/worktree, branch and SHA, files the specialist owns, restrictions, acceptance criteria, tests to run, forbidden operations. Never the conversation history or secrets.
- Long runs: Bash with `run_in_background`, keep working, no sleep loops. `--timeout SEC` (default 1200). Exit codes: 2 usage (including `claude implement`), 3 nested call refused, 4 not logged in (ask the user to run `! codex login`, `! grok login` or `! claude` then `/login`), 5 CLI missing, 6 index/tree changed during a read-only mode (incident: discard the result), 124 timeout.

## Council (several vendors at once)

```bash
team-council investigate --task '<full context: the specialists do not see the conversation>'   # second opinions, quorum 2
team-council review --uncommitted [--task "focus"]                                              # risky change: every vendor reviews the same snapshot
```

Same request to Claude, Codex and Grok in parallel through `team-delegate`, read-only. Members that do not answer are listed with the reason; review needs verdicts from `--quorum` distinct vendors (default 2), any FAIL fails, below quorum exits 7 and never passes. Full answers in `.jev/council/<time>-<mode>/`, the vote in the branch record (`jev-registro ver`). Report agreements and disagreements; you still decide what to fix.

## Modes of work

| Mode | When |
|---|---|
| Direct | simple or localized request: no delegation |
| Investigate | unknown cause, wide search: read-only, in parallel with your own work |
| Build | an independent part of a feature goes to a specialist in its own worktree |
| Review | someone else reviews what you implemented (or you review what they implemented) |
| Double review | risky change: both reviewers on the same snapshot, in parallel, read-only |

Parallel writers: one worktree each. Create it with `herdr-delegate --repo <abs path> --branch <branch> --create --base <base> --prepare-only` (it lives in `/backup/workingtrees/<repo>/<branch>`), then pass it as `--cwd`. For a visible pane use `herdr-delegate --kind codex|pi|claude`. While read-only reviewers run, do not write to the tree.

## Independent review

Security, authorization, tenant or schema changes need one: `team-delegate <codex|grok|claude> review --uncommitted` (or `--base <SHA>` with everything committed). Pass its output to `jev-decide evaluate --review`; a final `REVIEW_RESULT: FAIL` is never accepted.

## After

Check every claim against the code and tests. Classify each review finding as confirmed, hypothesis or false positive; fix only confirmed ones inside the authorized scope; re-run the affected tests; if the fixes were substantial, review again.
