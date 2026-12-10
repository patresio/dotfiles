---
name: devops-preflight
description: Read-only pre-publication checks — clean tree, work branch, upstream, worktrees, runtime links pointing at temporary worktrees, CI config, obvious secrets in the diff, and one PR checks query. Use before pushing, opening a PR, activating the runtime, removing a worktree, or when CI or deploy plumbing is involved.
---

# DevOps preflight

1. `node scripts/preflight.mjs --repo . [--base REF]` → JSON with `ok` and each check. It changes nothing.
2. Fix what fails: commit or stash, switch off protected branches, set the upstream on first push (`git push -u`), replace runtime links that point into a temporary worktree (activate from the permanent checkout with `workspace-install --activate --sessions-closed`).
3. A `secrets-in-diff` failure blocks publishing: remove the value, rotate it if it was ever pushed, never print it.
4. For deploy, release or pipeline changes: no deploy, publish or force-push without explicit authorization; destructive cleanup (worktrees with uncommitted work, branch deletion) needs confirmation.
