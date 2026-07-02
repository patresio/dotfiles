# Task Plan: cheatsheet-docs-reorg

- Task ID: cheatsheet-docs-reorg
- Classification: implementation
- Status: in_progress
- Approval evidence: user said "Aprovado time."
- Scope: improve docs/cheatsheet Shortcuts, Library, Operational Map, and Manual UI/data per approved proposal.
- Exclusions: no install.sh changes, no repo-wide refactor, no commits/push/PR.

## Workflow
- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [ ] Build
- [ ] Review
- [ ] Archive
- [ ] Commit
- [ ] Push
- [ ] Pull Request

## Microincrements
1. Add Shortcut subcategory/details_pt fields and render subgroups.
2. Add Operational Map dropdowns, colors, and installation guide section.
3. Improve Manual modal/details generation from local data.
4. Validate operacional references and duplicates from local JSON.
5. Run JSON syntax checks and project validation commands where available.

## Current State
JSON data normalized. UI logic partially updated for subcategories, operational dropdowns, workflows, installation guide, and manual details. Validation commands still pending.

## Next Action
Run syntax/project validation and inspect diff for regressions.

## Evidence
- Read docs/cheatsheet/data.json, operacional.json, manual.json, app.js, styles.css, index.html.
- Edited resize/zoom shortcut entries in docs/cheatsheet/data.json.
- Normalized docs/cheatsheet/manual.json to add `details` and dedupe duplicate commands.
- Normalized docs/cheatsheet/data.json to add fallback `details_pt` and visual `subcategory` fields.
- Synced docs/cheatsheet/operacional.json from `/srv/projects/opencode-engineering-harness/mapa_operacional.xlsx` sheets 02–06 and added workflow/install-guide data.
- Validated local JSON: 0 duplicate sources by title+author, 0 broken source refs for bundle/skill/agent/context.

## Deviations
- Task plan created after first data.json edits due delegated implementation start; no production logic changed before ledger.
