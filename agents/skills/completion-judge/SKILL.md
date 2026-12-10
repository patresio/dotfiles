---
name: completion-judge
description: Judge whether each acceptance criterion of a demand is met by the current diff and evidence, reading large diffs page by page. Use when the delivery gate returns UNVERIFIED or incomplete, before declaring a demand done, or when a diff is too large for the automatic context.
---

# Completion judge

The gate (`jev-decide deliver`) only shows the judge a few files per criterion. For large diffs, do the judging yourself with progressive retrieval, then record evidence the gate can verify. Never force acceptance: a criterion without proof stays pending.

## Procedure

1. `jev-decide task` state: list the acceptance criteria (one id per criterion).
2. Overview once: `node scripts/judge-pack.mjs --repo . --manifest` (files per area, tests touched, diff hash).
3. For each criterion: `node scripts/judge-pack.mjs --repo . --criterion "<text>" --page 1`. Read the excerpts; if the answer is not decidable, ask for `--page 2`, and so on while `hasMore` is true. Stop at the first page that decides it.
4. Decide per criterion:
   - **MET**: a file/line in the diff or a passing command proves it. Cite `file:line`.
   - **NOT_MET**: the examined set is complete and shows it is not satisfied. Implement or test what is missing.
   - **UNVERIFIED**: cannot decide from what is readable (sensitive/omitted content). Say what is missing; do not call it failed.
5. Prove MET criteria with commands, not prose: run the affected tests, then `jev-decide evidence --cmd "<test command>"` (evidence is bound to the diff hash; any later edit makes it stale).
6. Run `jev-decide deliver`. Report its verdict as is. `incomplete` or `review_required` means **pending**.

## Rules

- Excerpts are sanitized; secrets, data files and binaries are never shown. Do not try to read them to settle a criterion.
- Security, authorization, tenant or schema changes need the independent receipt from `team-delegate`; this skill does not replace it.
- The judge reads; it does not edit. Fixes go back to the worker.
