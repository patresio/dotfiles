# Task: Fix nvim Alt+Arrow line move

**Status:** pending
**Phase:** approval-gate
**Branch:** fix/nvim-alt-arrow
**Base:** main

## Objective
Restore `Alt+ArrowUp`/`Alt+ArrowDown` line-moving in neovim. The keymaps exist in `init.lua` but stopped working — likely Ghostty sends different escape sequences than neovim expects for `<A-Up>`/`<A-Down>`.

## Acceptance Criteria
- [ ] `Alt+ArrowUp` moves current line up in normal mode
- [ ] `Alt+ArrowDown` moves current line down in normal mode
- [ ] `Alt+ArrowUp` moves selected lines up in visual mode
- [ ] `Alt+ArrowDown` moves selected lines down in visual mode

## Scope
### In Scope
- Diagnose the actual escape sequence Ghostty sends for Alt+Arrow
- Fix the nvim keymap to match the received sequence
- Test in normal and visual mode

### Out of Scope
- Other Alt/Modifier key combos
- Terminal emulator changes

## Explore Findings
- Keymaps exist in `editors/nvim/init.lua` lines 5-10 (both normal and visual mode)
- Ghostty config has NO Alt+Arrow interception
- Possible cause: Ghostty encodes Alt+Arrow as `ESC [ A` / `ESC [ B` (escape prefix) while nvim expects `<A-Up>` directly
- Need to capture the exact sequence Ghostty sends with `cat -v` or `sed -n l`
- Alternative: use GVim/MacVim-style GUI mapping if terminal sequences are the issue

## Microincrements

### MI1: Diagnose
- [x] Keymaps confirmed in `editors/nvim/init.lua`
- [ ] Capture what Ghostty sends: `cat -v` then press Alt+Arrow
- [ ] Test with `nvim -c 'echo execute("normal \\<A-Up>")'` to check if nvim receives it

### MI2: Fix keymap
- [ ] Update `editors/nvim/init.lua` with correct escape sequence or alternative mapping
- [ ] Validate in normal mode
- [ ] Validate in visual mode

### MI3: Verify
- [ ] Restart nvim, test both modes
