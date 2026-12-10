---
name: pr-flow
description: Prepare and track a pull request — branch hygiene, a description built from real commits and verification, and a single CI check without polling. Use when asked to open, update or merge a PR, or to prepare a branch for review. Pushing and opening require explicit authorization in the task.
---

# PR flow

1. Preconditions: clean tree, Conventional Commits on a work branch, `jev-decide deliver` accepted (or state it is pending). Run `devops-preflight` for the read-only checks.
2. Description: `node scripts/pr-body.mjs --repo . --base origin/main --verified "<cmd>: <result>" --verdict "<gate verdict>"`; fill in the why and risks with real information. Never claim a test you did not run.
3. Publish only when the task authorizes push/PR: normal push (never force), then `gh pr create` (reuse the existing PR). Never push to `main`/`develop`/`staging`.
4. CI: query once (`gh pr checks <pr>`). Do not loop with `sleep` or `gh run watch`; for long waits delegate to `jev-run` (`waiting_ci`/`tick`).
5. Merge only when the project policy allows it and checks are green; protected targets need a person's approval.
