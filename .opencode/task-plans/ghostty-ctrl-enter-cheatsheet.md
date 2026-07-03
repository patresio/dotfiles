# Task Plan: ghostty-ctrl-enter-cheatsheet

- Classification: implementation/docs
- Status: approved
- Approval: user confirmed "pode aplicar" and requested docs/cheatsheet update
- Scope: make Ghostty Ctrl+Enter send Enter; update cheatsheet documentation
- Exclusions: no tmux prefix change, no Neovim remaps

## Checklist
- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [x] Build
- [x] Review
- [x] Archive
- [ ] Commit
- [ ] Push
- [ ] Pull Request

## Steps
1. Add `keybind = ctrl+enter=text:\r` to `terminal/ghostty/local.ghostty`.
2. Update Ghostty section in `docs/cheatsheet/manual.md`.
3. Update `docs/cheatsheet/manual.json` if it mirrors manual entries.
4. Check diff and run relevant lightweight validation.

## TDD / Validation
- Config/docs-only change; TDD exception.
- Validate by diff review and text search for documented binding.

## Current State
- Ghostty binding applied in `terminal/ghostty/local.ghostty`.
- Cheatsheet docs updated in `docs/cheatsheet/manual.md` and `docs/cheatsheet/manual.json`.

## Evidence
- Added `keybind = ctrl+enter=text:\r` after `Ctrl+Shift+Enter` split binding.
- Added `Ctrl+Enter` entry plus behavior note in cheatsheet docs.

## Validation
- Read `terminal/ghostty/local.ghostty`: line 45 has `keybind = ctrl+enter=text:\r`.
- Read `docs/cheatsheet/manual.md`: Ghostty keybindings table includes `Ctrl+Enter` and behavior note.
- Read `docs/cheatsheet/manual.json`: Ghostty section includes `Ctrl+Enter` entry.
- Grep confirmed expected entries in changed files.

## Review
- Scope limited to Ghostty config, cheatsheet docs, and task plan.
- No tmux prefix or Neovim mappings changed.

## Next Action
- User reloads/restarts Ghostty to apply config.
