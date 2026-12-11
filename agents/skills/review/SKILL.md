---
name: review
description: Independent review of a diff, branch or PR against the original request, the work document, the checklist, the tests and CI — with structured findings and, when required, an independent receipt from Codex or Grok. Use when asked to review, before delivering a change, and for every security, authorization, tenant or schema change.
---

# Review

The reviewer never reviews its own work. Review against: the original request, the work document and its checklist, the actual diff, the implementation report, tests and CI, and any independent review evidence.

1. **Brief.** `node scripts/review-pack.mjs --repo . [--base REF]` → areas touched, `sourceWithoutTests`, biggest files, `independentReviewRequired`. Start with sensitive areas and the biggest files.
2. **Check.** Each requirement of the document and each checklist item: implemented, tested, or missing. Also correctness, regressions, security, architecture, integration and documentation consistency. Style is not a defect.
3. **Findings** are structured, one per problem: affected file or component (`file:line`), the problem, supporting evidence (command, test, line), the affected requirement, the expected correction, and whether it blocks. End with exactly one line: `VERDICT: APPROVED` or `VERDICT: CHANGES_REQUIRED`.
4. **Independent receipt.** When `independentReviewRequired` is true (security, authorization, tenant, schema), only a receipt issued by `team-delegate <codex|grok> review --uncommitted` (or `--base SHA` with everything committed) for this exact diff counts. Your own review does not, and any edit after the review invalidates it. Run one reviewer, or two in parallel for risky changes (`delegate` skill); classify each finding as confirmed, hypothesis or false positive before acting on it.
5. **On a PR with defects.** Post the findings on the PR (review comment with the findings, tied to the SHA reviewed), tell the orchestrator, who returns them to the responsible worker on the same branch and PR. Revalidate the corrected revision once; do not re-run unchanged checks. Continue while there is progress; if the same finding survives two corrections, report it as a genuine blocker on the PR.
6. A reviewer reads and reports; it does not edit. Missing context is UNVERIFIED, not failure; omitted sensitive content (secrets, data files) is never read to settle a point.
