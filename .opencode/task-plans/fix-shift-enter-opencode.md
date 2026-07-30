# Task: Fix Shift+Enter in opencode inside tmux+herdr

**Status:** pending
**Phase:** approval-gate
**Branch:** fix/shift-enter-opencode
**Base:** main

## Objective
Fix `Shift+Enter` inside opencode when running in a tmux pane inside herdr. Currently `Shift+Enter` submits the text instead of inserting a newline. The terminal (Ghostty), tmux, or herdr may be intercepting `Shift+Enter`.

## Acceptance Criteria
- [ ] `Shift+Enter` in opencode inserts a newline instead of submitting
- [ ] Other `Shift+Enter` behavior preserved in other TUI apps

## Scope
### In Scope
- Diagnose which layer captures Shift+Enter (Ghostty, tmux, herdr, or opencode)
- Fix at the appropriate layer

### Out of Scope
- Other key combos
- Other TUI apps beyond opencode

## Explore Findings
- Ghostty config has `keybind = ctrl+enter=text:\r` (Ctrl+Enter, not Shift+Enter)
- No explicit Shift+Enter binding in Ghostty
- Ghostty may send `\r` (CR) for Shift+Enter by default, which opencode interprets as submit
- Tmux config has no Shift+Enter binding
- Herdr (terminal multiplexer) may intercept Shift+Enter
- The issue only manifests in opencode's multi-line input — Shift+Enter should insert \n but sends \r instead

## Microincrements

### MI1: Diagnose
- [ ] Test Shift+Enter in opencode with `cat -v` to see what sequence is sent
- [ ] Test Shift+Enter in opencode inside tmux (no herdr)
- [ ] Test Shift+Enter in opencode inside herdr (no tmux)  
- [ ] Test Shift+Enter in opencode inside herdr + tmux
- [ ] Test in plain bash with `cat -v` to see what Shift+Enter sends

### MI2: Fix
- [ ] If Ghostty is converting Shift+Enter to \r: add `keybind = shift+enter=text:\n`
- [ ] If tmux: adjust terminal features for shift+enter passthrough
- [ ] If herdr: check herdr config for enter handling

### MI3: Verify
- [ ] OpenCode Shift+Enter inserts newline
- [ ] Other apps not broken
