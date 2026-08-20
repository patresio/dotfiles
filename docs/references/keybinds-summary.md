## Apps com KEYBINDS CUSTOM (definidas no repo)

| App | Keybinds |
|-----|----------|
| **Zsh** | `Ctrl+A/E` (begin/end line), `Ctrl+F/G/X` (autosuggest), `jj`/`jk` (esc), setas (history search) |
| **Tmux** | **35+ binds** com prefix `Ctrl+A` (local) ou `Ctrl+\` (server): splits, navegação `hjkl`, resize `HJKL`, FZF pickers, lazygit popup, tmux-sessionx/floax, dev layout, sync-panes |
| **Ghostty** | **17 keybinds**: `Ctrl+Shift+Enter` (split), `Ctrl+Shift+H/J/K/L` (navegação), `` Ctrl+\` `` (quake terminal), `Ctrl+G >` (sequence commands) |
| **Neovim** | **~80 keymaps** em 14 plugins: OpenCode (9 binds leader+o), Snacks (12 binds), Trouble/diagnostics (10 binds), smart-splits (12 binds), supermaven (3 binds), Diffview (3 binds), visual-multi (3 binds), mini-align (2 binds), aerial (20+ binds no buffer aerial) |
| **FZF** | 11 custom binds: `Ctrl+R` (history), `Ctrl+T` (files), `Alt+C` (dirs), `Ctrl+Space` (preview), `Ctrl+U/D` (scroll), `Alt+S/E` (VS Code/editor), `Ctrl+Y` (clipboard). **Obs:** fzf ganha `^R`/`^T` sobre television via rebind pós-init no zshrc |
| **Television** | **25+ binds** no config.toml: navegação `Ctrl+N/P/J/K`, `Tab` seleção, `Ctrl+F/S/R/X/O` ações, canais cable com `Ctrl+D/M/R` (git-branch). **Obs:** bindings `^R`/`^T` de shell são do fzf (não TV) — ver keybinding-decisions.md |
| **Alacritty** | 7 keybinds padrão: `Ctrl+Shift+N/C/V`, `Ctrl++/-/0`, `Ctrl+Shift+F/K` |

## Apps com KEYBINDS OFICIAIS (não definimos aqui)

| App | Onde aprender |
|-----|---------------|
| **Lazygit** | TUI completo — `lg` pra abrir, `?` pra help interno. Docs: `lazygit.github.io` |
| **Lazydocker** | TUI completo — `lazydocker` pra abrir, `?` pra help. Docs: `github.com/jesseduffield/lazydocker` |
| **Hedr** | **~20 binds** com prefix `Ctrl+B`: tabs, splits, workspaces, sidebar. Docs: `herdr.dev` ou CHEATSHEET seção 6 |
| **gh-dash** | TUI GitHub — `gh dash` pra abrir. Docs: `github.com/dlvhdr/gh-dash` |
| **Yazi** | TUI file manager — `yazi` pra abrir. Docs: `yazi-rs.github.io/docs` |
| **Atuin** | Seta pra cima filtra histórico. Docs: `atuin.sh/docs` |
| **Neovim (LazyVim defaults)** | `<Space>` leader, `K` hover, `gd` go-to-def, `gr` references, `g/` live grep, `gcf` format... Docs: `lazyvim.github.io` |
| **Mise** | Só comandos, sem TUI. Docs: `mise.jdx.dev` |

## Apps com COMANDOS CUSTOM (aliases/funções)

| App | Alias/Funções |
|-----|---------------|
| **Git** | **30+ aliases + 20 funções**: `gs`, `gadda`, `gaddp`, `gco`, `gpull`, `gpu`, `gamend`, `glogg`, `gstash`, `gdi`, `gds`, `gb`, `gba` + funções: `gct` (commit AI/manual), `gnewb` (branch), `gdone` (finalizar), `gmain` (sync main), `gdelb` (deletar), `gstf` (stash FZF), `gchc` (checkout commit), `gcheckm` (preview merge), `greset` (hard reset), `gclni` (clean), `gpsf` (push protegido), `gcob`/`gcbc` (checkout/criar branch) |
| **Docker** | **15 aliases + 10 funções**: `dps`, `dpsa`, `dstop`, `dstopall`, `dprune`, `dcup`, `dcdown`, `dclogs`, `dcps` + funções: `dstartch`, `drmimg`, `dtopc`, `dexin`, `dlf`, `dport`, `dip`, `dinspect`, `dcleanall`, `drmalli`, `dcbuild`, `dcrestart` |
| **Sistema** | `sysupdate` (update full), `cleanup` (limpeza completa), `zshreload` (recarregar config), `zcompile_configs` (compilar .zwc), `servehere` (HTTP server), `ports` (portas em uso), `fkill` (matar processo), `memoryUsage` (RAM por processo), `deletePythonCache`, `extract` (extrair arquivos), `mkcd`, `mkbak`, `dtouch` |
| **Pacotes** | `atualiza`, `instala`, `remove`, `busca`, `info-pkg`, `limpa-cache` (funcionam em Arch/Debian/Fedora/SUSE) |
| **AI** | `ask` (comando shell), `explain` (explicar comando), `review` (revisar diff) — todos via 9Router |
| **Navegação** | `..`/`...`/`.....` (cd up), `-` (cd -), `cx` (cd+ls), `fcd` (cd FZF), `fv` (find+nvim FZF), `z` (zoxide), `zi` (zoxide interativo) |
| **SSH** | `sshc` (SSH+tmux), `backup_ssh`, `ssh-hosts-fzf` |
| **Tmux** | `tdev` (layout dev nvim+terminal) |
| **Ferramentas CLI** | Todas são comandos diretos: `dust`, `duf`, `btm`, `procs`, `tldr`, `sd`, `broot`, `xh`, `doggo`, `bandwhich`, `websocat`, `hyperfine`, `hexyl`, `grex`, `fx`, `ouch`, `yazi`, `just`, `fastfetch`, `delta`, `eza`, `bat`, `lazygit`, `lazydocker`, `uv` |
| **Portabilidade** | `df_has`, `df_is_wsl`, `df_sudo`, `df_cmd_fd`, `df_cmd_bat`, `copy_clipboard` |
| **Segurança** | `rm -I`, `cp -i`, `mv -i` (com confirmação), `greset` com confirmação |
| **Python** | `cvenv` (criar venv), `venv` (ativar), `manage` (Django), `uvsh` (ativar com uv) |

## Referência rápida: top 10 apps que mais uso no dia

| App | Keybinds? | Comandos? | Docs oficiais |
|-----|-----------|-----------|---------------|
| **Neovim** | ~80 custom + LazyVim defaults | — | `:help`, `lazyvim.github.io` |
| **Tmux** | 35+ custom (Ctrl+A) | `tdev` | `man tmux` |
| **Lazygit** | TUI nativo (?) | `lg`, `Prefix+g`, `<leader>gg` | `lazygit.dev` |
| **Television** | 25+ custom | `tv` | `github.com/alexpasmantier/television` |
| **Hedr** | ~20 nativos (Ctrl+B) | — | CHEATSHEET seção 6 |
| **FZF** | 8 custom + 3 padrão | — | `github.com/junegunn/fzf` |
| **Ghostty** | 17 custom | — | `ghostty.org/docs/config` |
| **Atuin** | Seta p/cima | — | `atuin.sh/docs` |
| **Zoxide** | — | `z`, `zi` | `github.com/ajeetdsouza/zoxide` |
| **gh-dash** | TUI nativo | — | `github.com/dlvhdr/gh-dash` |
