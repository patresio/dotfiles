---
name: doc-sync
description: Find documentation that mentions code, files or settings changed in the current diff but was not updated with it, then update or confirm it. Use when a code change may leave READMEs, ADRs, specs or guides stale, or before closing a change that alters behavior, commands or configuration.
---

# Doc sync

1. `node scripts/stale-docs.mjs --repo . [--base REF]` lists documents that cite changed paths, exported names or constants but were not touched.
2. Open the top candidates; update what is now wrong (behavior, commands, defaults, paths). Docs that are still correct stay untouched. Do not rewrite for style.
3. Project documentation formats (brief, HLD/LLD, ADR, PRD, spec): use the `sdd` skill and validate with `jev-run docs-check`.
4. Mention in the summary which docs you updated and which candidates you confirmed as current.
