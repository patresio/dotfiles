# Task Plan: cheatsheet-docs-reorg

- Task ID: cheatsheet-docs-reorg
- Classification: implementation
- Status: in_progress
- Approval evidence: user approved initial proposal and later approved expanded reorganization with subagents.
- Scope: reorganize docs/cheatsheet across Shortcuts, Library, Operational Map, and Manual with nested parent/children dropdowns/accordions, better taxonomy, dedupe library against local and `/srv` evidence when accessible, richer tags/colors/cross-links, improved installation guidance for opencode-engineering-harness, and audit of aliases/functions/default shortcuts for possible additions.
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
1. Audit and redesign parent/children navigation model across all tabs.
2. Rebuild Shortcut taxonomy from actual tools/workflows instead of example-only subcategories.
3. Audit Library duplicates by title+content/hash and reconcile with `/srv/docs/biblioteca/BibliotecaOrganizada` when accessible.
4. Audit Operational Map from `/srv/projects/opencode-engineering-harness` and `mapa_operacional.xlsx`, including installation docs, workflows, tags, colors, and cross-links.
5. Audit aliases/functions/default shortcuts coverage and decide additions.
6. Implement minimal UI/data changes.
7. Run JSON syntax checks and project validation commands where available.

## Current State
All major changes implemented:
- Shortcuts: Taxonomy refactored with real workflow-based subcategories (Panes · navigation and splits, Pickers and popups, Sessions, etc.)
- Library: Accordion with parent/children, tags clickable with cross-links
- Operational Map: Categories meta, accordion, content_hash added for dedupe against harness
- Manual: Accordion with enriched details
- UI/UX: Tag navigation, cross-tab filtering, colors by entity type
- Ghostty: theme fixed to cyberdream
- Tmux/fzf/Nvim: audit fixes applied
- All 47 tests pass

Explore improvements/incomplete work before further mutation.

## Next Action
Launch parallel read-only subagents for Shortcuts, Library, Operational Map, and Manual/UI audits.

## Evidence
- Read docs/cheatsheet/data.json, operacional.json, manual.json, app.js, styles.css, index.html.
- Edited resize/zoom shortcut entries in docs/cheatsheet/data.json.
- Normalized docs/cheatsheet/manual.json to add `details` and dedupe duplicate commands.
- Normalized docs/cheatsheet/data.json to add fallback `details_pt` and visual `subcategory` fields.
- Synced docs/cheatsheet/operacional.json from `/srv/projects/opencode-engineering-harness/mapa_operacional.xlsx` sheets 02–06 and added workflow/install-guide data.
- Validated local JSON: 0 duplicate sources by title+author, 0 broken source refs for bundle/skill/agent/context.

## Deviations
- Task plan created after first data.json edits due delegated implementation start; no production logic changed before ledger.
