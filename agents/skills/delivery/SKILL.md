---
name: delivery
description: Deliver work through GitHub — read-only preflight, branch and worktree hygiene, a pull request description built from real commits and verification, one CI query, correction of review findings on the same PR, authorized merge and verification of the integrated revision. Use before pushing, opening or updating a PR, activating the runtime, removing a worktree, handling CI, or integrating.
---

# Delivery

A local implementation is not done when remote integration is required. Never mark work done on an agent's self-report.

1. **Preflight (read-only).** `node ~/.agents/skills/delivery/scripts/preflight.mjs --repo . [--base REF]` → JSON with `ok` and each check (clean tree, work branch, upstream, worktrees, runtime links into temporary worktrees, CI config, secrets in the diff, one PR checks query). `node ~/.agents/skills/delivery/scripts/worktree-inventory.mjs` lists worktrees and their state. Fix what fails. A `secrets-in-diff` failure blocks publishing: remove the value, rotate it if it was ever pushed, never print it.
2. **Checkpoint.** For non-trivial work (fora do Pi; no Pi o pipeline automático executa) run `jev-decide evaluate --request ... --report ... --check "<command>=<exit>"` once (add `--doc` and `--review`; in a worktree whose work is already committed, add `--base <origin ref>`, as given by `herdr-delegate`). `CONTINUE` means fix and verify; `ESCALATE` means you decide from the evidence; if `evaluated` is false, say Jev did not evaluate. Security, authorization, tenant or schema changes need an independent review (see `review`).
3. **PR.** Conventional Commits on a work branch; one worktree per concurrent task under `/backup/workingtrees/<repo>/<branch>`. Description: `node ~/.agents/skills/delivery/scripts/pr-body.mjs --repo . --base origin/main --verified "<cmd>: <result>" --verdict "<gate>"`, with the real why and risks; never claim a test you did not run. Push (never force) and `gh pr create` only when the task authorizes it; reuse the existing PR. A PR with unresolved required work stays DRAFT with findings and the remaining checklist.
4. **CI.** Query once (`gh pr checks <pr>`); do not loop with `sleep` or `gh run watch`.
5. **Findings.** Defects from review or CI are correction work, not owner decisions: publish the findings on the PR, return them to the responsible worker on the same branch and PR, revalidate the corrected revision, repeat while there is progress. Same failure with the same state twice = change approach or reassign; a genuine blocker is recorded on the PR. Out-of-scope improvements become an Issue or a document, never a blocker.
6. **Integrate.** Merge through GitHub only when the task authorizes it, the reviewed SHA is the PR head, required checks are green and there is no conflict. Then verify the integrated revision on the target branch, update the Second Brain (`docs` skill) and only then call it DONE. Merge order across deliveries is dependency-aware (`jev-run queue`).
7. **Never** without explicit authorization: push to `main`/`develop`/`staging`, force-push, deploy, delete remote branches, remove a worktree with uncommitted work, delete real data.
