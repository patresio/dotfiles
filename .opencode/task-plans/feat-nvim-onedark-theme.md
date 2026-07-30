# Task: Switch nvim theme to onedark + transparent acrylic

**Status:** pending
**Phase:** approval-gate
**Branch:** feat/nvim-onedark-theme
**Base:** main

## Objective
Change neovim colorscheme from the current LazyVim default (tokyonight) to **onedark** with a **transparent/translucent acrylic** background that inherits Ghostty's terminal transparency (`background-opacity = 0.85`).

## Acceptance Criteria
- [ ] Colorscheme set to onedark (tokyonight replaced)
- [ ] Neovim background is transparent/translucent (inherits terminal opacity)
- [ ] Syntax highlighting working with onedark palette
- [ ] LSP, diagnostics, and other UI elements readable with transparent background

## Scope
### In Scope
- Add onedark theme plugin or configure LazyVim to use it
- Set `vim.opt.background` or equivalent to allow terminal background to show through
- Ensure all nvim UI elements (sidebar, statusline, popups) respect transparency

### Out of Scope
- Ghostty theme changes (already `theme = ayu`)
- Terminal opacity changes (already `background-opacity = 0.85`)
- Other theme alternatives (onedark only, not onedarkpro or variants)

## Explore Findings
- Ghostty already has `background-opacity = 0.85` with `background-blur = true`
- Neovim currently uses LazyVim default colorscheme: `tokyonight` (configured in `lazy.lua` line 33)
- No explicit colorscheme/theme config beyond LazyVim defaults
- Ghostty uses `theme = ayu` for its own color palette
- User describes current nvim as "laranja/roxo" (orange/purple)
- To get transparent/acrylic nvim: need to set Normal bg to none AND use terminal transparency
- Options:
  1. LazyVim has built-in `onedark` extra (already available, just enable)
  2. `onedark.nvim` plugin — more configurable
  3. `onedarkpro.nvim` — even more features
- LazyVim extras include `lang.onedark`? No — LazyVim uses colorscheme extras
- Simplest: enable LazyVim's `onedark` extra or just `vim.cmd.colorscheme("onedark")`

## Microincrements

### MI1: Install onedark
- [ ] Add onedark to LazyVim install colorscheme list
- [ ] Set colorscheme to `onedark` in `options.lua`
- [ ] Test basic rendering

### MI2: Transparency
- [ ] Enable transparent background: `vim.api.nvim_set_hl(0, 'Normal', { bg = 'none' })`
- [ ] Same for `NormalFloat`, `SignColumn`, `LineNr`, `FoldColumn`
- [ ] Test with Ghostty background-opacity
- [ ] Ensure LSP, diagnostics, completion popups are readable

### MI3: Polish
- [ ] Adjust if any UI elements become unreadable
- [ ] Verify in tmux and herdr
