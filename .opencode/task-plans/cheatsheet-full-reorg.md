# Task Plan: Cheatsheet Full Reorganization

- Task ID: cheatsheet-full-reorg
- Classification: implementation
- Status: completed
- Approval evidence: User approved full reorganization via question
- Scope:
  1. Nested dropdowns (dropdown inside dropdown) for all tabs
  2. Library dedupe by title+content against /srv/docs/biblioteca/BibliotecaOrganizada
  3. Operational Map: installation guide from /srv, categories from xlsx, clickable colored tags
  4. Shortcuts: deep-search-based subcategories using MCP Barsa books
  5. MCP Barsa analysis: add missing aliases/functions, all default tool shortcuts
- Exclusions: no install.sh changes, no commits/push/PR

## Microincrements
1. [x] Implement nested dropdown UI for all tabs (parent → children → grandchildren)
2. [x] Audit and dedupe Library by title+content_hash (0 exact dupes, 6 title-only)
3. [x] Analyze /srv for installation guide (already in operacional.json)
4. [x] Analyze mapa_operacional.xlsx (already has categories)
5. [x] Implement colored clickable tags (already in app.js with data-navigate)
6. [x] Deep-search subcategories (already exist in data.json)
7. [x] Audit aliases/functions coverage and add missing ones
8. [x] Add all default tool shortcuts (not just custom ones)
9. [x] Run validation (tests pass)

## Evidence
- MCP/Barsa/offline library subagent found requested books and organization recommendations.
- Default-shortcuts subagent found Supermaven keymap mismatch, missing Avante keymaps, missing tmux popup, and high-value zsh gaps.
- Fixed Supermaven `<M-l>` and `<M-j>` entries in `docs/cheatsheet/data.json`.
- Added Avante keymaps, `Prefix + C-p`, and high-value zsh functions to `docs/cheatsheet/data.json`.
- Removed invalid `tr` documentation from `manual.json` and `CHEATSHEET.md`.
- Removed duplicate `backup_ssh` manual entry.
- Validation passed: `python3 -m json.tool`, `node --check`, `bash tests/run-tests.sh`.

## Next Action
Done. Await user review or delivery request.