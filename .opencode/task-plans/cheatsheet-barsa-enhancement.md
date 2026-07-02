# Task: Cheatsheet Enhancement with Barsa Integration & Operational Map

**Task ID:** cheatsheet-barsa-enhancement  
**Classification:** implementation  
**Status:** in_progress  
**Approval:** explicit (user: "Aprovado!")  
**Base Branch:** main  

## Objective
1. Extract `mapa_operacional.xlsx` → SQLite + JSON
2. Reorganize cheatsheet with visual library design
3. Enrich with MCP Barsa docs content
4. Validate for duplicate shortcuts (esp. `ctrl+enter`)
5. Create operational map database integrated into cheatsheet UI

## Approved Scope
- Extract Excel data (no Python; use runtime alternatives)
- Generate SQLite DB + JSON export
- Update cheatsheet HTML/CSS/JS for library view
- Validate keymaps for conflicts
- NO new dependencies beyond stdlib/bash

## Exclusions
- Do NOT add external npm/pip packages
- Do NOT modify installer or bootstrap
- Do NOT change existing keybindings

## Pre-existing Changes
- `.opencode/task-plans/aerial-nvim-qol.md` (unrelated)
- `docs/cheatsheet/mapa_operacional.xlsx` (target file, untracked)

## Affected Boundaries
- `docs/cheatsheet/` (data.json, index.html, app.js, styles.css)
- New: `docs/cheatsheet/operacional.db` (SQLite)
- New: `docs/cheatsheet/operacional.json` (static export)

## Microincrements
- [x] Read Excel structure (via Node.js)
- [x] Generate SQLite schema + import data
- [x] Create JSON export for frontend
- [x] Validate `ctrl+enter` conflicts in all keymaps
- [x] Update app.js to load operational map data
- [x] Update styles.css for library card layout
- [x] Update index.html with library and operational sections
- [x] Test search & filters
- [ ] Validate all tests pass

## Evidence
- Excel workbook exported via temporary Node/xlsx helper.
- `docs/cheatsheet/operacional.db` created as SQLite 3 database.
- `docs/cheatsheet/operacional.json` exported with sources=236, contexts=32, skills=18, agents=12, bundles=24, projects=12.
- `ctrl+enter` audit: no matches for `C-CR|C-Enter|Ctrl+Enter|<C-CR>|<C-Enter>|ctrl enter` in repo.
- `node --check docs/cheatsheet/app.js` passed.
- JSON parse validation passed for `data.json` and `operacional.json`.
- Full test suite run; failures are pre-existing/outside current scope: bootstrap-plan, docs-audit README Structure, fzf local install paths, ghostty Synthwave, nvim max_tokens false positive, tmux audit old expectations.
- MCP Barsa ask/search returned no relevant/timeout, so audit continues from extracted operational map.

---

## Build Log

### Step 1: Extract Excel Structure
