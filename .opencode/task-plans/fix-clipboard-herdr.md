# Task: Fix clipboard yank inside herdr

**Status:** pending
**Phase:** approval-gate
**Branch:** fix/clipboard-herdr
**Base:** main

## Objective
Fix neovim `"+y` / `:%y` yanking when running inside a herdr session. OSC52 clipboard is already configured in `options.lua` but the terminal (Ghostty) or herdr may not forward OSC52 sequences.

## Acceptance Criteria
- [ ] `"+y` in nvim inside herdr copies to system clipboard
- [ ] `:%y` in nvim inside herdr copies to system clipboard
- [ ] Yanked text can be pasted outside herdr (browser, other app)

## Scope
### In Scope
- Investigate Ghostty OSC52 clipboard passthrough
- Investigate herdr OSC52 passthrough
- Apply necessary config changes

### Out of Scope
- Tmux clipboard integration (already handled by tmux-yank)
- Atuin/other app clipboard

## Explore Findings
- OSC52 clipboard already configured in `editors/nvim/lua/config/options.lua` lines 9-19
- Ghostty config (`terminal/ghostty/local.ghostty`) has NO `clipboard-read`/`clipboard-write` settings
- Ghostty may need `clipboard-read = allow` and `clipboard-write = allow` to forward OSC52
- Herdr may also strip OSC52 sequences — need to test
- Tmux has OSC52 support via `set -g set-clipboard on` (already in tmux.conf line 31)

## Microincrements

### MI1: Diagnose
- [ ] Test OSC52 inside Ghostty alone (no herdr): `echo -e "\e]52;c;$(echo 'test' | base64)\a"`
- [ ] Test OSC52 inside Ghostty + herdr
- [ ] Check Ghostty clipboard-read/clipboard-write settings in documentation

### MI2: Fix
- [ ] Add `clipboard-read = allow` in `terminal/ghostty/local.ghostty`
- [ ] Add `clipboard-write = allow` if needed
- [ ] Or configure herdr OSC52 passthrough if applicable

### MI3: Verify
- [ ] Yank from nvim inside herdr, paste externally
- [ ] Yank from nvim inside herdr inside tmux, paste externally
