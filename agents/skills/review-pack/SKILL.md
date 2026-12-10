---
name: review-pack
description: Build a risk briefing for a diff before reviewing it — areas touched, tests missing, largest changes and whether the independent review receipt is mandatory. Use when asked to review a branch, PR or uncommitted work, or before running team-delegate review.
---

# Review pack

1. `node scripts/review-pack.mjs --repo . [--base REF]` → areas, `sourceWithoutTests`, biggest files, `independentReviewRequired`.
2. Review the biggest files and every sensitive area first; flag source changes without tests.
3. Findings: severity, blocking or not, `file:line`, impact, fix. End with `VERDICT: APPROVED` or `VERDICT: CHANGES_REQUIRED`.
4. If `independentReviewRequired` is true, only a `team-delegate` receipt for this exact diff counts; your own review does not. Any edit after the review invalidates it.
