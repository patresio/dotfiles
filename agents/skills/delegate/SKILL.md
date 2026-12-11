---
name: delegate
description: Delegate to Codex (OpenAI) or Grok (xAI) through team-delegate when it brings concrete gain — independent review, second opinion, wide investigation, or an independent part implemented in parallel in its own worktree. Use when the user asks for the team, a second opinion, a review by another model, or work in parallel; and for the independent review receipt that security, authorization, tenant and schema changes require.
---

# Delegate

You stay responsible for the task and validate everything that comes back. Delegation is optional and only worth it for independence, real parallelism or a second opinion. Specialists do not delegate (`team-delegate` refuses nested calls). One writer per worktree, always.

## Commands (`team-delegate <codex|grok> <mode>`)

```bash
team-delegate codex review --uncommitted          # or --base main / --commit SHA [--task "focus"]
team-delegate grok  review --uncommitted
team-delegate codex investigate --task '<task contract>'   # read-only research / second opinion
team-delegate grok  investigate --task '<task contract>'
team-delegate codex implement --cwd /backup/workingtrees/<repo>/<branch> --task '<task contract>'
team-delegate grok  implement --cwd /backup/workingtrees/<repo>/<branch> --task '<task contract>'
```

- `review` and `investigate` are read-only (kernel sandbox); `implement` writes only inside `--cwd` and cannot run write-git. Pass `--task '...'` inline in single quotes (no `mktemp`, heredoc or `$PWD`).
- Task contract: goal, directory/worktree, branch and SHA, files the specialist owns, restrictions, acceptance criteria, tests to run, forbidden operations. Never the conversation history or secrets.
- Long runs: Bash with `run_in_background`, keep working, no sleep loops. `--timeout SEC` (default 1200). Exit codes: 3 nested call refused, 4 not logged in (ask the user to run `! codex login` or `! grok login`), 5 CLI missing, 6 index/tree changed during a read-only mode (incident: discard the result), 124 timeout.

## Modes of work

| Mode | When |
|---|---|
| Direct | simple or localized request: no delegation |
| Investigate | unknown cause, wide search: read-only, in parallel with your own work |
| Build | an independent part of a feature goes to a specialist in its own worktree |
| Review | someone else reviews what you implemented (or you review what they implemented) |
| Double review | risky change: both reviewers on the same snapshot, in parallel, read-only |

Parallel writers: one worktree each. Create it with `herdr-delegate --repo <abs path> --branch <branch> --create --base <base> --prepare-only` (it lives in `/backup/workingtrees/<repo>/<branch>`), then pass it as `--cwd`. For a visible pane use `herdr-delegate --kind codex|pi|claude`. While read-only reviewers run, do not write to the tree.

## Independent review receipt

Security, authorization, tenant or schema changes are accepted by `jev-decide deliver` only with a receipt: `team-delegate <codex|grok> review --uncommitted` (or `--base <SHA>` with everything committed) issues it, bound to the exact diff. Declaring that you reviewed does not count and any later edit invalidates it.

## After

Check every claim against the code and tests. Classify each review finding as confirmed, hypothesis or false positive; fix only confirmed ones inside the authorized scope; re-run the affected tests; if the diff changed and a receipt is required, review again.
