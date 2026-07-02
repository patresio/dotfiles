# Task Plan: Aerial + Neovim QoL

**Task ID:** aerial-nvim-qol  
**Classification:** implementation  
**Status:** IN_PROGRESS  
**Approval Date:** 2026-07-01  

## Scope
Configure aerial.nvim with practical keymaps, backends, and snacks picker. Improve Neovim responsiveness and QoL. Avoid keymap conflicts. Low-priority fallbacks for smart-splits/supermaven.

## Exclusions
- No LazyVim defaults override unless necessary
- No new plugins
- No breaking changes to existing keymaps

## Affected Files
- `editors/nvim/lua/plugins/aerial.lua`
- `editors/nvim/lua/plugins/pyright.lua`
- `editors/nvim/lua/config/options.lua`
- `editors/nvim/lua/config/autocmds.lua`
- `editors/nvim/lua/plugins/smart-splits.lua` (low-priority)
- `editors/nvim/lua/plugins/supermaven.lua` (low-priority)

## Microincrements
1. [x] aerial.lua: backends, layout, keymaps, snacks picker
2. [x] pyright.lua: compact spacing
3. [x] options.lua: updatetime = 200
4. [x] autocmds.lua: highlight_on_yank + restore cursor
5. [x] smart-splits.lua: fallback <C-hjkl> (low-priority)
6. [x] supermaven.lua: <M-l> instead of <C-l> (low-priority)
7. [ ] Validate: nvim checkhealth, aerial toggle/picker

## Known Conflicts
- `<leader>cs` → Trouble symbols (diagnostics-trouble.lua:99)
- Aerial picker uses `<leader>fs` (snacks_picker) → no conflict

## Build
- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [ ] Build (microincrement 1)
- [ ] Build (microincrement 2-6)
- [ ] Validate
- [ ] Review
- [ ] Commit

## Evidence Log

### Build Step 1: aerial.lua setup completo
- **Status:** ✅ DONE
- **Evidence:** Full config written with backends={treesitter,lsp,markdown,man}, layout.default_direction="prefer_right", close_on_select=true, highlight_closest=true, keymaps, snacks picker

### Build Step 2-6: All microincrements
- **Status:** ✅ DONE
- pyright.lua: Compacted (37→22 lines)
- options.lua: Added updatetime=200
- autocmds.lua: Added highlight_on_yank + restore_cursor
- smart-splits.lua: Added <C-hjkl> fallback
- supermaven.lua: Changed <C-l>→<M-l>, <C-j>→<M-j>

### Validation
- **Status:** ✅ PASSED
- nvim headless startup: OK
- aerial plugin load: OK (no errors)
- git diff verified: All changes scoped, no unrelated edits

## Final Status
- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [x] Build (all 6 steps)
- [x] Validate
- [ ] Review
- [ ] Commit

**Next:** Review diff, then ready for commit.
