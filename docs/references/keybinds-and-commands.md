# Keybinds & Commands — Reference Card

Todos os 19 componentes do dotfiles (v0.13.1), categorizados por keybinds custom, keybinds oficiais, e comandos disponíveis.

## Profiles

| Profile | Components |
|---------|-----------|
| desktop | zsh, git, starship, fzf, tmux, alacritty, ghostty, nvim, mise, zoxide, direnv, lazygit, ai, scripts, atuin, gh-dash, tools, television |
| server | zsh, git, starship, fzf, tmux, mise, zoxide, scripts, atuin, tools, television |
| wsl | zsh, git, starship, fzf, tmux, alacritty, nvim, mise, zoxide, direnv, ai, scripts, wsl-extras, atuin, tools, television |
| minimal | zsh, git |

---

## 1. Zsh

| Keybinds (custom) | Ação |
|-------------------|------|
| `Ctrl+A` / `Home` / `Ctrl+H` | Início da linha |
| `Ctrl+E` / `End` / `Ctrl+F` | Fim da linha |
| `Ctrl+F` | Aceitar autosuggest |
| `Ctrl+G` | Toggle autosuggest |
| `Ctrl+X` | Executar autosuggest |
| `jj` / `jk` | Sair do modo insert (vi mode) |
| `↑` / `↓` | Histórico filtro por prefixo |

| Comandos | Ação |
|----------|------|
| `zshreload` | Recarregar config completa |
| `zshbench` | Benchmark startup |
| `zcompile_configs` | Recompilar .zwc |

---

## 2. Git

| Comandos (aliases) | Ação |
|--------------------|------|
| `gs` | `git status -sb` |
| `gst` | `git status` |
| `gadd` / `gadda` | `git add` / `git add .` |
| `gaddp` / `ga` | `git add -p` |
| `gpull` / `gpullr` | `git pull` / `--rebase` |
| `gpu` / `gpo` | `git push origin HEAD` / `origin` |
| `gamend` / `gamendm` | Amend sem / com edição |
| `gco` / `gcoall` | Checkout / descartar |
| `gb` / `gba` | Branches local / all |
| `gr` | `git remote -v` |
| `gre` | `git reset` |
| `glogg` | Log grafico compacto |
| `gdi` / `gds` | Diff / diff staged |
| `gstash` / `gsa` / `gsp` / `gsl` | Stash atalhos |
| `gsu` | Stash com untracked |
| `gget` | Clone repositório |

| Comandos (funções) | Ação |
|--------------------|------|
| `gct` | Commit semântico (AI ou manual com FZF) |
| `gnewb` | Criar branch guiado (tipo+slug+task) |
| `gdone` | Finalizar branch (push→merge→push→delete) |
| `gmain` | Ir pra main e pull --rebase |
| `gcob` | Checkout branch via FZF |
| `gcbc` | Criar branch de main/master |
| `gdelb` | Deletar branches via FZF (multi) |
| `gstf` | Stash manager via FZF |
| `gchc` | Checkout commit via FZF |
| `gcheckm` | Preview merge |
| `greset` | Hard reset com confirmação |
| `gclni` | Git clean com dry-run |
| `gpsf` | Push com proteção main |
| `glgc` | Log grafico cinematográfico |

---

## 3. Tmux

### Local (prefix `Ctrl+A`)

| Keybind | Ação |
|---------|------|
| `Prefix + C-a` | Enviar prefix (nested) |
| `Prefix + C-l` | Switch janela/sessão FZF |
| `Prefix + f` | FZF file picker (nova janela) |
| `Prefix + C-f` | FZF file picker (popup) |
| `Prefix + "` / `%` / `\|` / `-` | Splits |
| `Prefix + h/j/k/l` | Navegar painéis |
| `Prefix + H/J/K/L` | Redimensionar 5 células |
| `Prefix + r` | Recarregar config |
| `Prefix + a` | Toggle sync-panes |
| `Prefix + D` | Dev layout (nvim+git+terminal) |
| `Prefix + C` | Split + opencode |
| `Prefix + O` | Split + opencode |
| `Prefix + A` | Split + claude |
| `Prefix + I` | Instalar TPM plugins |
| `Prefix + U` | Atualizar TPM plugins |
| `Prefix + o` | tmux-sessionx (FZF+zoxide) |
| `Prefix + p` | tmux-floax (flutuante) |
| `Prefix + s` | Switch sessão popup |
| `Prefix + S` | Criar project sessions |
| `Prefix + P` | Abrir projeto em nova janela |
| `Prefix + g` | Lazygit popup (95%) |
| `Prefix + u` | Extrair URLs do painel |
| `Prefix + ?` | Histórico do painel (FZF) |
| `Prefix + /` | Search pane history |
| `Prefix + C-p` | Toggle persistent popup |

| Navegação (sem prefix) | Ação |
|------------------------|------|
| `Ctrl+h/j/k/l` | vim-tmux-navigator (pane a pane) |
| `[` + hint | tmux-thumbs (copiar texto) |

| Comandos | Ação |
|----------|------|
| `tdev` | Layout dev (nvim + terminal + git) |

### Server (prefix `Ctrl+\`)

Mesmo layout do local, mas com `Ctrl+\` como prefix para evitar conflito com sessão local `Ctrl+A` e Hedr `Ctrl+B`.

---

## 4. Neovim

### OpenCode (`<leader>ot`)

| Keybind | Modo | Ação |
|---------|------|------|
| `<leader>ot` | n | Toggle OpenCode embed |
| `<leader>oa` | n/v | Ask (cursor/selection) |
| `<leader>o+` | n/v | Add buffer/selection |
| `<leader>oe` | n | Explain code |
| `<leader>on` | n | New session |
| `<leader>os` | n/v | Select prompt |
| `<S-C-u>` | n | Messages half page up |
| `<S-C-d>` | n | Messages half page down |

### Snacks Picker (`<leader><space>`)

| Keybind | Ação |
|---------|------|
| `<leader><space>` | Smart find files |
| `<leader>sf` | Find files |
| `<leader>sg` | Grep |
| `<leader>sb` | Buffers |
| `<leader>sh` | Help pages |
| `<leader>sk` | Keymaps |
| `<leader>sr` | Resume |
| `<leader>e` | Explorer (sidebar) |
| `<leader>gg` | Lazygit |
| `<leader>ft` | Terminal toggle |
| `<leader>ur` | Runner terminal |

### Navegação (smart-splits)

| Keybind | Ação |
|---------|------|
| `<A-h/j/k/l>` | Mover cursor entre splits |
| `<C-h/j/k/l>` | Mover cursor entre splits |
| `<A-S-h/j/k/l>` | Redimensionar split |

### Trouble / Diagnostics

| Keybind | Ação |
|---------|------|
| `<leader>xx` | Toggle diagnostics |
| `<leader>xX` | Buffer diagnostics |
| `<leader>cs` | Symbols |
| `<leader>cS` | LSP |
| `K` | Hover / line diagnostics |
| `<leader>ca` | Code action |
| `<leader>cd` | Line diagnostics |
| `<leader>cI` | AI fix diagnostic |
| `]d` / `[d` | Next/prev diagnostic |

### Diffview

| Keybind | Ação |
|---------|------|
| `<leader>gD` | DiffviewOpen |
| `<leader>gH` | DiffviewFileHistory |
| `<leader>gC` | DiffviewClose |

### Outros plugins

| Keybind | Plugin | Ação |
|---------|--------|------|
| `<M-l>` | supermaven | Aceitar sugestão |
| `<C-]>` | supermaven | Limpar sugestão |
| `<M-j>` | supermaven | Aceitar palavra |
| `<C-n>` | visual-multi | Find under cursor |
| `<C-Down>` / `<C-Up>` | visual-multi | Add cursor |
| `ga` / `gA` | mini-align | Align |
| `<leader>a` / `<leader>fs` | aerial | Toggle outline |

### LazyVim defaults (não definimos)

| Keybind | Ação |
|---------|------|
| `<Space>` | Leader key |
| `gd` | Go to definition |
| `gr` | References |
| `gi` | Implementation |
| `K` | Hover doc |
| `[d` / `]d` | Prev/next diagnostic |
| `<leader>w` | Window commands |
| `<leader>l` | LSP commands |
| `<leader>q` | Quicklist |
| `gcf` | Format |

---

## 5. FZF

| Keybind (shell) | Ação |
|-----------------|------|
| `Ctrl+T` | Buscar arquivos (fzf — ganha sobre television) |
| `Ctrl+R` | Buscar histórico (fzf — ganha sobre television) |
| `Alt+C` | Navegar diretórios |
| | Television usa `tv` comando direto; `^R`/`^T` no shell são do fzf |

| Keybind (popup FZF) | Ação |
|----------------------|------|
| `Ctrl+Space` | Toggle preview |
| `Ctrl+U` | Preview half-page up |
| `Ctrl+D` | Preview half-page down |
| `Alt+S` | Abrir no VS Code |
| `Alt+E` | Abrir no $EDITOR |
| `Ctrl+Y` | Copiar p/ clipboard |

---

## 6. Television

| Keybind | Ação |
|---------|------|
| `Esc` / `Ctrl+C` | Sair |
| `↓` / `Ctrl+N` / `Ctrl+J` | Next entry |
| `↑` / `Ctrl+P` / `Ctrl+K` | Prev entry |
| `Tab` / `Backtab` | Toggle selection |
| `Enter` | Confirmar |
| `Ctrl+D` / `Ctrl+U` | Scroll preview (half page) |
| `Ctrl+F` | Cycle previews |
| `Ctrl+Y` | Copiar entry |
| `Ctrl+S` | Cycle sources |
| `Ctrl+R` | Toggle remote control |
| `Ctrl+X` | Toggle action picker |
| `Ctrl+O` | Toggle preview |
| `F9` | Help |
| `F10` | Status bar |
| `Ctrl+T` | Toggle layout |

| Channel | Keybind | Ação |
|---------|---------|------|
| git-branch | `Enter` | Checkout branch |
| git-branch | `Ctrl+D` | Delete branch |
| git-branch | `Ctrl+M` | Merge branch |
| git-branch | `Ctrl+R` | Rebase onto |

---

## 7. Ghostty

| Keybind | Ação |
|---------|------|
| `Ctrl+Shift+Enter` | New split (auto) |
| `Ctrl+Shift+H/J/K/L` | Goto split |
| `Ctrl+Shift+Z` | Toggle zoom |
| `Ctrl+Shift+↑/↓` | Jump prompt prev/next |
| `Ctrl+\`` | Toggle quake terminal |
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+Shift+O` | Tab overview |
| `Ctrl+Shift+F` | Search |
| `Ctrl+Shift+X` | Readonly mode |
| `Ctrl+G > V` | New split right (sequence) |
| `Ctrl+G > S` | New split down (sequence) |
| `Ctrl+G > Z` | Toggle zoom (sequence) |
| `Ctrl+G > E` | Equalize splits |
| `Ctrl+G > R` | Reload config |

---

## 8. Hedr

Todas oficiais (não customizadas). Docs: `herdr.dev`

| Keybind | Ação |
|---------|------|
| `Ctrl+B c` | New tab |
| `Ctrl+B n/p` | Next/prev tab |
| `Ctrl+B 1..9` | Switch tab by number |
| `Ctrl+B h/j/k/l` | Navegar painéis |
| `Ctrl+B v` | Split vertical |
| `Ctrl+B -` | Split horizontal |
| `Ctrl+B x` | Close pane |
| `Ctrl+B z` | Zoom pane |
| `Ctrl+B w` | Workspace selector |
| `Ctrl+B g` | Goto (session navigator) |
| `Ctrl+B Shift+N` | New workspace |
| `Ctrl+B Shift+W` | Rename workspace |
| `Ctrl+B Shift+D` | Close workspace |
| `Ctrl+B b` | Toggle sidebar |
| `Ctrl+B q` | Detach |
| `Ctrl+B [` | Copy mode |
| `Ctrl+B ?` | Help |

---

## 9. Alacritty

| Keybind | Ação |
|---------|------|
| `Ctrl+Shift+N` | New instance |
| `Ctrl+Shift+C` | Copy |
| `Ctrl+Shift+V` | Paste |
| `Ctrl++` | Aumentar fonte |
| `Ctrl+-` | Diminuir fonte |
| `Ctrl+0` | Reset fonte |
| `Ctrl+Shift+F` | Search |
| `Ctrl+Shift+K` | Clear history |

---

## 10. Docker

| Comandos (aliases) | Ação |
|--------------------|------|
| `dps` / `dpsa` | List containers |
| `di` | List images |
| `dstop` / `dstopall` | Stop container(s) |
| `drm` | Remove container |
| `dprune` / `dprune-all` | Prune |
| `dusage` | Disk usage |
| `dcup` | `docker compose up -d` |
| `dcdown` | `docker compose down` |
| `dclogs` | `docker compose logs -f` |
| `dcps` | `docker compose ps` |

| Comandos (funções) | Ação |
|--------------------|------|
| `dstartch` | Start containers via FZF |
| `drmimg` | Remove images via FZF |
| `dtopc` | Stats for containers |
| `dexin` | Exec into container (auto bash/sh) |
| `dlf` | Live logs |
| `dport` | Mostrar portas mapeadas |
| `dip` | IP do container |
| `dinspect` | Inspect com jq |
| `dcleanall` | Remove tudo (kamikaze) |
| `drmalli` | Force remove all |
| `dcbuild` | `docker compose build` |
| `dcrestart` | `docker compose restart` |

---

## 11. Pacotes (multi-distro)

| Comando | Ação |
|---------|------|
| `atualiza` | Atualizar sistema |
| `instala` | Instalar pacote(s) |
| `remove` | Remover pacote(s) |
| `busca` | Buscar pacote |
| `info-pkg` | Info do pacote |
| `limpa-cache` | Limpar cache |

Funciona em Arch (yay/pacman), Debian (apt), Fedora (dnf), SUSE (zypper).

---

## 12. AI / 9Router

| Comando | Ação |
|---------|------|
| `ask` | Gerar comando shell de linguagem natural |
| `explain` | Explicar comando shell |
| `review` | Revisar git diff (bugs/segurança) |
| `oc` | OpenCode CLI (`npm install -g opencode-ai`) |

---

## 13. Navegação & Produtividade

| Comando | Ação |
|---------|------|
| `..` / `...` / `.....` / `......` | cd up níveis |
| `-` | cd - (voltar) |
| `cx` | cd + ls |
| `fcd` | Find + cd via FZF |
| `fv` | Find + nvim via FZF |
| `z` | Zoxide jump |
| `zi` | Zoxide interativo |
| `mkcd` | mkdir + cd |
| `mkbak` | Backup (cp ou tar.gz) |
| `dtouch` | Touch com parent dirs |
| `extract` | Extrair qualquer archive |
| `servehere` | HTTP server local |
| `ports` | Portas em uso |
| `fkill` | Matar processo via FZF |

---

## 14. Sistema & Utilidades

| Comando | Ação |
|---------|------|
| `sysupdate` | Update full (pacotes + zinit + tpm) |
| `cleanup` | Limpeza completa (pacotes, tmp, npm, pip) |
| `memoryUsage` | RAM de um processo |
| `deletePythonCache` | Limpar caches Python |

| Ferramenta | Uso |
|------------|-----|
| `dust` | Disk usage (`dust /path`) |
| `duf` | Disk free (`duf`) |
| `btm` | Process monitor (`btm`) |
| `procs` | ps replacement (`procs nginx`) |
| `tldr` | Simplified man (`tldr tar`) |
| `sd` | sed replacement (`sd 'a' 'b' file`) |
| `broot` | Dir navigator (`broot /path`) |
| `xh` | HTTP client (`xh get http://...`) |
| `doggo` | DNS lookup (`doggo example.com`) |
| `bandwhich` | Bandwidth monitor (`bandwhich`) |
| `websocat` | WebSocket client (`websocat ws://...`) |
| `hyperfine` | Benchmark (`hyperfine 'cmd'`) |
| `hexyl` | Hex viewer (`hexyl file.bin`) |
| `grex` | Regex generator (`grex 'abc' 'abc123'`) |
| `fx` | JSON viewer (`fx file.json`) |
| `ouch` | Archive (`ouch compress file dir/`) |
| `fastfetch` | System info (`fastfetch`) |
| `just` | Task runner (`just recipe`) |
| `yazi` | File manager TUI (`yazi`) |
| `uv` | Python pkg manager (`uv venv`, `uv pip`) |

---

## 15. SSH

| Comando | Ação |
|---------|------|
| `sshc` | SSH com tmux + TERM fix |
| `backup_ssh` | Backup criptografado de ~/.ssh |
| `ssh-hosts-fzf` | Pick host de ~/.ssh/config |

---

## 16. Starship

Sem keybinds (prompt). Módulos custom por distro no starship.toml.

---

## 17. Outros apps TUI (keybinds oficiais)

| App | Abrir | Docs |
|-----|-------|------|
| Lazygit | `lg`, `Prefix+g`, `<leader>gg` | `lazygit.dev` — `?` pro help |
| Lazydocker | `lazydocker` | `github.com/jesseduffield/lazydocker` |
| gh-dash | `gh dash` | `github.com/dlvhdr/gh-dash` |
| Atuin | `↑` (histórico filtrado) | `atuin.sh/docs` |
| Tmux | `tmux` | `man tmux` |

---

## 18. Config reload

| Ação | Comando |
|------|---------|
| Aliases/functions mudaram | `zshreload` |
| PATH/env/secrets mudaram | `exec zsh` |
| Tmux config mudou | `Prefix + r` |
| Ghostty config mudou | `Ctrl+G > R` |
