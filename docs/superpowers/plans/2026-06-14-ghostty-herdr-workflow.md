# Ghostty + Herdr Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve the Linux-local Ghostty + Herdr project/agent workflow, remove repository references specific to the user's Ubuntu Homelab, and align affected docs/tests without disturbing local user data.

**Architecture:** Keep Ghostty as the outer terminal and Herdr as the project/agent multiplexer; review key ownership against tmux and Neovim before changing bindings. Make minimal changes to existing configs and directly related documentation/tests, validating with installed CLIs and existing shell test conventions.

**Tech Stack:** Ghostty 1.3.1 CLI, Herdr 0.9.3 CLI, TOML/ Ghostty config, Bash repository tests, Zsh config/docs.

**Spec:** `docs/superpowers/specs/2026-06-14-ghostty-herdr-workflow-design.md`

## Global Constraints

- Linux local is the target; do not put macOS-only settings in the shared config.
- Remove only personal Ubuntu Homelab references; preserve generic Ubuntu/Debian support and generic homelab references.
- Do not delete the local Herdr session, worktrees, branches, or any user data.
- Do not add a sessionizer unless the current workflow proves frequent named-session switching is needed.
- Preserve existing uncommitted user changes and do not overwrite unrelated edits.
- Do not commit unless separately requested.

## Review Focus

- A shared keybinding is intercepted by Ghostty before reaching Herdr or Neovim: runtime routing test/check the documented ownership and fallback.
- A config key works on Herdr 0.9.3 but differs from stale 0.8.0 assumptions: validate with installed `herdr config check` and effective key help.
- Cleanup removes generic distro support instead of personal Homelab data: audit target matches and assert generic Ubuntu/Debian installer references remain.
- Ghostty theme/font/blur settings are copied without available font or runtime support: validate effective config and avoid enabling unverified aesthetic changes.
- Docs describe different config paths or keybindings than the active files: search and run relevant docs/config tests after edits.

---

### Task 1: Inventory personal Homelab references and establish safe cleanup set

**Files:**
- Inspect: `zshenv.local.example`, `shell/zsh/zshenv.local.example`, `docs/secrets.md`, `docs/library/projects.md`, and all `rg` hits for `Ubuntu-homelab`, `HOMELAB_AI_CODING_MCP_URL`, and explicitly personal Homelab names.
- Modify: only confirmed personal references among those tracked files.
- Test: `tests/test-no-tracked-secrets.sh`, `tests/test-docs-audit.sh` (if cleanup affects their assertions).

- [ ] **Step 1: Record baseline matches** with `rg -n -i 'ubuntu[- _]?homelab|HOMELAB_AI_CODING_MCP_URL' .` and inspect each full surrounding section before editing.
- [ ] **Step 2: Remove only personal setup examples/documentation**, preserving generic homelab concepts and all Ubuntu/Debian platform support.
- [ ] **Step 3: Add or update assertions** in the smallest appropriate existing test so personal identifiers are absent from tracked configuration/docs while generic Ubuntu/Debian installer support remains.
- [ ] **Step 4: Run targeted checks** `bash tests/test-no-tracked-secrets.sh` and `bash tests/test-docs-audit.sh`; expected exit 0.
- [ ] **Step 5: Verify no local Herdr data was touched**; do not issue `herdr session stop/delete` or remove filesystem state.

### Task 2: Reconcile Herdr workflow, config, and runtime-version guidance

**Files:**
- Modify if justified: `terminal/herdr/config.toml`, `tests/test-herdr-audit.sh`, `docs/AUDITORIA_APPS_2026.md`, `docs/AUDITORIA_IMPLEMENTACAO_2026.md`, `CHEATSHEET.md`, `docs/references/keybinds-and-commands.md`.

- [ ] **Step 1: Capture effective defaults** with `herdr --version`, `herdr --default-config`, `HERDR_CONFIG_PATH="$PWD/terminal/herdr/config.toml" herdr config check`, and `herdr --help`; inspect Herdr 0.9.3 key help/runtime where safe.
- [ ] **Step 2: Decide minimal project workflow settings**: retain one default session; use workspaces/tabs/panes/worktrees; no sessionizer unless repository evidence or user workflow requires multiple named sessions. Do not alter visual/notices preferences unless validated as an explicit chosen improvement.
- [ ] **Step 3: Update stale version/detach guidance** only where current docs/config conflict with verified Herdr 0.9.3 behavior; keep runtime settings compatible with the CLI.
- [ ] **Step 4: Update `tests/test-herdr-audit.sh`** to assert only verified, intentionally selected config behavior rather than outdated assumptions.
- [ ] **Step 5: Run** `HERDR_CONFIG_PATH="$PWD/terminal/herdr/config.toml" herdr config check` and `bash tests/test-herdr-audit.sh`; expected config ok and test success.

### Task 3: Review Ghostty Linux appearance and key ownership

**Files:**
- Modify if justified: `terminal/ghostty/config.ghostty`, `tests/test-ghostty-audit.sh`, `docs/references/keybinding-decisions.md`, `docs/references/keybinds-summary.md`, `docs/references/keybinds-and-commands.md`, `CHEATSHEET.md`.

- [ ] **Step 1: Inspect effective Ghostty config and defaults** with `ghostty --version`, `ghostty +show-config`, and `ghostty +list-keybinds --default`; verify the installed font and theme files before considering visual changes.
- [ ] **Step 2: Write/update a concise ownership map** for Ghostty, Herdr, tmux, and Neovim covering split navigation, tab/workspace navigation, prefix, zoom, and reload.
- [ ] **Step 3: Keep or change only verified Linux bindings**. Do not copy macOS `cmd`/Option settings; use `performable:` only if supported by the installed Ghostty and validate routing at split boundaries and inside Herdr/Neovim.
- [ ] **Step 4: Make visual choices only when explicitly justified**; avoid speculative font-feature, cell-height, theme, opacity, or blur changes. If retaining current visuals, document no change rather than churn config.
- [ ] **Step 5: Update config audit assertions** for actual selected values and run `bash tests/test-ghostty-audit.sh`; expected exit 0 and no unsupported-option warnings.
- [ ] **Step 6: Perform a short interactive check** in Ghostty/Herdr/Neovim for focus movement at edges and within nested contexts; document any routing limitation instead of claiming config parsing proves it.

### Task 4: Align docs and run final repository validation

**Files:**
- Modify: only docs/tests identified in Tasks 1–3, including stale Ghostty path references if confirmed.
- Validate: full repository test suite and changed Zsh syntax where applicable.

- [ ] **Step 1: Search for drift** using `rg -n '0\.8\.0|local\.ghostty|Ubuntu-homelab|HOMELAB_AI_CODING_MCP_URL|Ctrl\+Alt\+Q|prefix\+q'` and inspect each result; update only directly affected inaccurate docs.
- [ ] **Step 2: Run targeted tests** `bash tests/test-ghostty-audit.sh`, `bash tests/test-herdr-audit.sh`, `bash tests/test-docs-audit.sh`, `bash tests/test-no-tracked-secrets.sh`, and `bash tests/test-keybind-runtime.sh`.
- [ ] **Step 3: Run repository suite** `bash tests/run-tests.sh`; report failures without broad unrelated fixes.
- [ ] **Step 4: Run Zsh syntax validation** on changed Zsh files only; skip if none changed.
- [ ] **Step 5: Review `git diff` and `git status`** to ensure no user changes were overwritten, no local Homelab data was touched, and only scoped files changed.
- [ ] **Step 6: Report phase outcomes and residual risks**, then perform the separately requested fresh repository/apps exploration and present a new evidence-based improvements proposal without implementing that follow-up.
