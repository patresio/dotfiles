# Commands Reference

Source of truth: `docs/cheatsheet/data.json`. This file is a human-readable reference.

## AI Commands

| Command | Description | Risk |
|---------|-------------|------|
| ask "question" | Converts natural language to shell command | safe |
| explain "command" | Explains what a command does | safe |
| review | Reviews unstaged git diff | safe |
| review --cached | Reviews staged git diff | safe |
| ai-health | Validates 9Router API configuration | safe |

## Git Commands

### Pipeline

| Command | Description | Risk |
|---------|-------------|------|
| gct | Semantic commit with AI message generation | safe |
| gnewb | Guided branch creation (type + slug + task ID) | safe |
| gdone | Finish branch: push, merge, delete | review |

### Navigation

| Command | Description | Risk |
|---------|-------------|------|
| gcob | Checkout branch via FZF (local + remote) | safe |
| gcbc name | Create branch from main with rebase | safe |
| gmain | Switch to main/master and pull | safe |
| gdelb | Delete branches via FZF (multi-select) | destructive |

### Log & History

| Command | Description | Risk |
|---------|-------------|------|
| glgc | Graphical git log (all branches, colorized) | safe |
| glogg | Compact git log (oneline graph) | safe |
| gchc | Checkout commit via FZF (detached HEAD) | safe |
| gcheckm | Preview what would be merged (commits + diff) | safe |

### Stash

| Command | Description | Risk |
|---------|-------------|------|
| gstf | Stash manager via FZF (pop/apply/drop/diff) | safe |
| gst | git stash | safe |
| gsu | git stash push -u (include untracked) | safe |
| gsl | git stash list | safe |
| gsp | git stash pop | safe |
| gsa | git stash apply | safe |

### Quick Aliases

| Command | Description | Risk |
|---------|-------------|------|
| gs | Git status (compact) | safe |
| gadd | Git add | safe |
| gadda | Git add all | safe |
| gaddp | Git add patch (interactive hunk selection) | safe |
| gpull | Git pull | safe |
| gpullr | Git pull with rebase | safe |
| gamend | Amend commit (no edit) | safe |
| gamendm | Amend commit (with edit) | safe |
| greset | Hard reset (requires typing RESET to confirm) | destructive |
| gclni | Git clean (dry-run by default) | review |
| gclni -f | Git clean (force, with confirmation) | destructive |
| gclni -fx | Git clean including ignored (confirmation) | destructive |
| gpsf | Safe push (confirms before pushing to main) | review |

## Docker Commands

### Interactive (FZF)

| Command | Description | Risk |
|---------|-------------|------|
| dstartch | Start stopped containers via FZF (multi-select) | safe |
| drmimg | Remove images via FZF (multi-select) | destructive |
| dtopc | Container stats via FZF (multi-select) | safe |

### Direct Operations

| Command | Description | Risk |
|---------|-------------|------|
| dexin container | Exec into container (auto-detects bash/sh) | safe |
| dlf container | Follow container logs | safe |
| dport container | Show port mappings | safe |
| dip container | Show container IP address | safe |
| dinspect container | Inspect container (formatted with jq) | safe |

### Compose

| Command | Description | Risk |
|---------|-------------|------|
| dcup | docker compose up -d | safe |
| dcdown | docker compose down | safe |
| dclogs | docker compose logs -f | safe |
| dcps | docker compose ps | safe |
| dcbuild | docker compose build | safe |
| dcrestart | docker compose restart | safe |

### Cleanup

| Command | Description | Risk |
|---------|-------------|------|
| dprune | docker system prune -f | safe |
| dprune-all | docker system prune -af (removes all unused) | review |
| dcleanall | Remove ALL containers, images, volumes (nuclear) | destructive |
| drmalli | Force-remove ALL containers | destructive |

### Quick Aliases

| Command | Description | Risk |
|---------|-------------|------|
| dps | docker ps | safe |
| dpsa | docker ps -a | safe |
| di | docker images | safe |
| dstop | docker stop | safe |
| dstopall | Stop all running containers | safe |
| drm | docker rm -i | safe |
| dusage | docker system df | safe |

## Filesystem Commands

| Command | Description | Risk |
|---------|-------------|------|
| mkcd dir | Create directory and cd into it | safe |
| mkbak file | Create timestamped backup of file | safe |
| mkbak dir | Create tar.gz of directory | safe |
| extract files | Universal archive extractor (tar, gz, zip, rar, 7z, zst) | safe |
| dtouch path | Create file including parent directories | safe |
| servehere port | Start local HTTP server (default port 8000) | safe |
| ports tcp/udp | Show listening ports | safe |
| fkill | Kill process via FZF (sorted by CPU) | safe |
| memoryUsage regex | Show memory usage of processes matching regex | safe |
| deletePythonCache | Remove __pycache__, .pyc, .pyo, build, dist dirs | safe |
| cleanup | Full system cleanup (pkg cache, tmp, logs, npm, pip) | review |

## Navigation Commands

| Command | Description | Risk |
|---------|-------------|------|
| .. | cd .. | safe |
| ... | cd ../.. | safe |
| .... | cd ../../.. | safe |
| ..... | cd ../../../.. | safe |
| ...... | cd ../../../../.. | safe |
| -- | cd - (go back) | safe |
| cx dir | cd into directory and list contents | safe |
| fcd | Pick directory via FZF and cd into it | safe |
| fv | Pick file via FZF and open in Neovim | safe |
| auto_cd | Type directory name to enter it | safe |
| ls | List files with icons (via eza) | safe |
| l | Long listing with icons, git, and hidden files | safe |
| lsa | List files including hidden (via eza) | safe |
| ll | Long format listing with icons | safe |
| lla | Long format listing including hidden files | safe |
| tree | Tree view with icons (via eza) | safe |
| lt | Tree view limited to depth 2 | safe |
| cat | View files with syntax highlighting (via bat) | safe |

## System Commands

| Command | Description | Risk |
|---------|-------------|------|
| sysupdate | Update packages + zinit plugins + tmux plugins | safe |
| zshreload | Recompile and reload Zsh config | safe |
| zshbench | Benchmark Zsh startup (10 runs) | safe |
| zshconfig | Open ~/.zshrc in VS Code | safe |
| zcompile_configs | Compile all .zsh to .zwc for faster loading | safe |

## Editor Commands

| Command | Description | Risk |
|---------|-------------|------|
| co. | Open current directory in VS Code | safe |
| agy. | Open current directory in Antigravity | safe |
| oc | Open OpenCode CLI | safe |
| lg | Open lazygit TUI | safe |

## Network Commands

| Command | Description | Risk |
|---------|-------------|------|
| meuip | Show public IP address | safe |
| meuip-all | Show full public IP info as JSON | safe |
| http | Alias to `xh` HTTP client | safe |

## SSH Commands

| Command | Description | Risk |
|---------|-------------|------|
| agentssh | Start ssh-agent | safe |
| patresio | Add GitHub SSH key for patresio | safe |
| patrese | Add patrese SSH key | safe |
| ssh-aws-connect | Add AWS Connect SSH key | safe |

## Python Commands

| Command | Description | Risk |
|---------|-------------|------|
| uvsh venv | Activate Python venv (auto-detects Linux/Windows) | safe |
| cvenv | Create .venv in current project | safe |
| venv path | Activate specific virtual environment | safe |
| manage | Run Django manage.py from active venv | safe |

## Package Commands

| Command | Description | Risk |
|---------|-------------|------|
| atualiza | Update system packages (distro-aware) | safe |
| instala pkg | Install package (distro-aware) | safe |
| remove pkg | Remove package (distro-aware) | safe |
| busca term | Search packages (distro-aware) | safe |
| info-pkg pkg | Show package info (distro-aware) | safe |
| limpa-cache | Clean package cache (distro-aware) | safe |
| limpa-yay | Clean yay/pacman cache (Arch only) | safe |

## Atuin Shell History

> **Config**: `~/.config/atuin/config.toml` → fuzzy search, directory-aware, compact UI

| Command | Description |
|---------|-------------|
| `Ctrl+R` | Search history (fuzzy, multi-filter) |
| `UpArrow` | Search history in current directory |
| `atuin login` | Login to sync server |
| `atuin register` | Create new sync account |
| `atuin import auto` | Import history from shell |
| `atuin sync` | Manual sync |
| `atuin stats` | Command usage statistics |

## Television

> **Config**: `~/.config/television/config.toml` + `~/.config/television/cable/` — multi-channel TUI picker

| Command | Description |
|---------|-------------|
| `tv` | Open Television picker |
| `Ctrl+T` | Smart autocomplete in shell |
| `Ctrl+R` | History picker |

## GitHub Dashboard (gh-dash)

> **Config**: `~/.config/gh-dash/config.yml` — PRs/issues dashboard via `gh dash`

| Command | Description |
|---------|-------------|
| `gh dash` | Open dashboard (PRs, issues, notifications) |
| `?` | Show keybindings help inside the TUI |
| `/` | Filter/search within the dashboard |
| `Enter` | Open selected PR/issue in browser |
| `c` | Checkout PR locally |
| `o` | Open PR/issue in browser |

## Tmux Keybindings

> **Prefix**: desktop/wsl `Ctrl+a`, server `Ctrl+\\`

| Keybinding | Description |
|------------|-------------|
| Prefix + C-l | Switch window/session via FZF |
| Prefix + f | FZF file picker in new window |
| Prefix + C-f | FZF file picker in popup (60%) |
| Prefix + " | Split window horizontally (inherit dir) |
| Prefix + % | Split window vertically (inherit dir) |
| Prefix + \| | Split window vertically (shortcut) |
| Prefix + - | Split window horizontally (shortcut) |
| Prefix + h | Select pane left |
| Prefix + j | Select pane down |
| Prefix + k | Select pane up |
| Prefix + l | Select pane right |
| Prefix + H | Resize pane left (5 cells) |
| Prefix + J | Resize pane down (5 cells) |
| Prefix + K | Resize pane up (5 cells) |
| Prefix + L | Resize pane right (5 cells) |
| Prefix + [ then v | Begin selection in copy mode |
| Prefix + [ then y | Copy selection in copy mode |
| Prefix + p | Session picker popup via FZF |
| Prefix + P | Project picker popup via FZF |
| Prefix + g | LazyGit in large popup (95%) |
| Prefix + u | Extract URLs from pane via FZF |
| Prefix + ? | Pane history search via FZF |
| Prefix + / | Search pane (backward) |
| Prefix + r | Reload tmux config |
| Prefix + a | Toggle pane synchronization |
| Prefix + D | Dev layout: nvim + git + codex (3 panes) |
| Prefix + C | Open Codex in horizontal split |
| Prefix + O | Open OpenCode in horizontal split |
| Prefix + A | Open Claude in horizontal split |
| Prefix + I | Install TPM plugins |
| Prefix + U | Update TPM plugins |
| Prefix + [ | Copy mode (vi) |
| Prefix + d | Detach session |
| Prefix + x | Close pane |

## FZF Keybindings

| Keybinding | Description |
|------------|-------------|
| Ctrl+T | Search files (preview with bat/eza) |
| Ctrl+R | Search command history |
| Alt+C | Navigate to directories |
| Tab | Select multiple items |
| Ctrl+Space | Toggle preview |
| Ctrl+U | Preview half page up |
| Ctrl+D | Preview half page down |
| Alt+S | Open in VS Code (aborts fzf) |
| Alt+E | Open in $EDITOR (aborts fzf) |
| Ctrl+Y | Copy to clipboard |

## Neovim Keybindings

> Based on LazyVim. Leader = `<Space>`.

### Window Navigation

| Keybinding | Description |
|------------|-------------|
| Ctrl+h | Go to left window |
| Ctrl+j | Go to lower window |
| Ctrl+k | Go to upper window |
| Ctrl+l | Go to right window |

### Smart Splits (Alt keys)

| Keybinding | Description |
|------------|-------------|
| Alt+h | Move cursor to left split |
| Alt+j | Move cursor to lower split |
| Alt+k | Move cursor to upper split |
| Alt+l | Move cursor to right split |
| Alt+Shift+h | Resize split left (5 cells) |
| Alt+Shift+j | Resize split down (5 cells) |
| Alt+Shift+k | Resize split up (5 cells) |
| Alt+Shift+l | Resize split right (5 cells) |

### Window Resize

| Keybinding | Description |
|------------|-------------|
| Ctrl+Up | Increase window height |
| Ctrl+Down | Decrease window height |
| Ctrl+Left | Decrease window width |
| Ctrl+Right | Increase window width |

### Splits

| Keybinding | Description |
|------------|-------------|
| Leader + - | Split window below |
| Leader + \| | Split window right |
| Leader + wd | Delete window |
| Leader + wm | Toggle zoom |

### Zen Mode

| Keybinding | Description |
|------------|-------------|
| Leader + uz | Toggle Zen mode |

### Buffers

| Keybinding | Description |
|------------|-------------|
| Shift+h | Previous buffer |
| Shift+l | Next buffer |
| [b | Previous buffer (alt) |
| ]b | Next buffer (alt) |
| Leader + bb | Switch to other buffer |
| Leader + bd | Delete buffer |
| Leader + bo | Delete other buffers |
| Leader + bi | Delete invisible buffers |
| Leader + bD | Delete buffer and window |

### Move Lines

| Keybinding | Description |
|------------|-------------|
| Alt+j | Move line down (insert/visual/normal) |
| Alt+k | Move line up (insert/visual/normal) |

### General

| Keybinding | Description |
|------------|-------------|
| Ctrl+s | Save file |
| Escape | Escape and clear search highlight |
| ga | Align (mini.align) |
| gA | Align with preview (mini.align) |
| gco | Add comment below |
| gcO | Add comment above |

### Multi-cursor

| Keybinding | Description |
|------------|-------------|
| Ctrl+n | Select next match (vim-visual-multi) |
| Ctrl+Down | Add cursor below |
| Ctrl+Up | Add cursor above |

### Code

| Keybinding | Description |
|------------|-------------|
| Leader + cf | Format code |
| Leader + fn | New file |
| Leader + ur | Open Runner terminal |
| Leader + ui | Inspect position (highlights under cursor) |
| Leader + uI | Inspect treesitter tree |

### Quickfix

| Keybinding | Description |
|------------|-------------|
| [q | Previous quickfix |
| ]q | Next quickfix |
| Leader + xq | Toggle quickfix list |
| Leader + xl | Toggle location list |

### Toggles

| Keybinding | Description |
|------------|-------------|
| Leader + us | Toggle spelling |
| Leader + uw | Toggle wrap |
| Leader + uL | Toggle relative line numbers |
| Leader + ul | Toggle line numbers |
| Leader + ud | Toggle diagnostics |
| Leader + ug | Toggle indent guides |
| Leader + uh | Toggle inlay hints |
| Leader + uf | Toggle format on save |
| Leader + ub | Toggle dark background |
| Leader + ua | Toggle animate |
| Leader + uS | Toggle scroll |

### Explorer / Git

| Keybinding | Description |
|------------|-------------|
| Leader + e | Open file explorer (Snacks sidebar) |
| Leader + gg | Open LazyGit |
| Leader + gG | Open LazyGit (cwd) |
| Leader + gD | Diffview open |
| Leader + gH | File history (diffview) |
| Leader + gC | Diffview close |
| Leader + gL | Git log (cwd) |
| Leader + gl | Git log (root dir) |
| Leader + gb | Git blame line |
| Leader + gf | Current file history |
| Leader + gB | Git browse (open in browser) |
| Leader + gY | Git browse (copy URL) |

### AI

| Keybinding | Description |
|------------|-------------|
| Ctrl+l (insert) | Accept AI suggestion (supermaven) |
| Ctrl+] (insert) | Clear AI suggestion |
| Ctrl+j (insert) | Accept AI word |
| Leader + cI | AI fix diagnostic |
| Leader + ot | Toggle embedded OpenCode |
| Leader + oa | Ask OpenCode about cursor/selection |
| Leader + oe | Explain cursor context with OpenCode |
| Leader + o+ | Add buffer/selection to OpenCode prompt |
| Leader + on | New OpenCode session |

### Terminal

| Keybinding | Description |
|------------|-------------|
| Leader + ft | Toggle terminal |
| Leader + fT | Open terminal (cwd) |
| Ctrl+/ | Focus terminal |

### LSP

| Keybinding | Description |
|------------|-------------|
| K | Hover or diagnostics (smart) |
| Leader + ca | Code action |
| Leader + cd | Line diagnostics (float) |
| ]d | Next diagnostic |
| [d | Previous diagnostic |
| ]e | Next error |
| [e | Previous error |
| ]w | Next warning |
| [w | Previous warning |

### Trouble

| Keybinding | Description |
|------------|-------------|
| Leader + xx | Trouble diagnostics |
| Leader + xX | Trouble buffer diagnostics |
| Leader + cs | Trouble symbols |
| Leader + cS | Trouble LSP references |

### LazyVim

| Keybinding | Description |
|------------|-------------|
| Leader + l | Open Lazy (plugin manager) |
| Leader + L | LazyVim changelog |
| Leader + qq | Quit all |

### Tabs

| Keybinding | Description |
|------------|-------------|
| Leader + tab tab | New tab |
| Leader + tab ] | Next tab |
| Leader + tab [ | Previous tab |
| Leader + tab d | Close tab |
| Leader + tab o | Close other tabs |

### Performance

| Keybinding | Description |
|------------|-------------|
| Leader + dpp | Toggle profiler |
| Leader + dph | Toggle profiler highlights |

## Ghostty Configuration

> Config file: `terminal/ghostty/local.ghostty` -> `~/.config/ghostty/local.ghostty`

### Keybindings

| Keybinding | Description |
|------------|-------------|
| Ctrl+Shift+Enter | New split (auto) |
| Ctrl+Shift+H/J/K/L | Navigate splits |
| Ctrl+Shift+Z | Toggle split zoom |
| Ctrl+Shift+P | Command palette |
| Ctrl+Shift+F | Search in terminal |
| Ctrl+Shift+X | Toggle read-only mode |
| Ctrl+Backquote | Quick terminal (quake-style, 40%) |
| Ctrl+G > V | Split right |
| Ctrl+G > S | Split down |
| Ctrl+G > Z | Toggle zoom |
| Ctrl+G > E | Equalize splits |
| Ctrl+G > R | Reload config |
| Ctrl+A > Ctrl+S | Tmux save buffer |
| Ctrl+A > Ctrl+Z | Tmux toggle zoom |

### Visual Settings

| Setting | Value | Description |
|---------|-------|-------------|
| background-opacity | 0.85 | Window transparency |
| background-blur | true | Background blur |
| font-thicken | true | Thicker font rendering |
| adjust-cell-height | 1 | Line spacing |
| copy-on-select | false | Disable auto-copy (tmux compat) |
| scrollback-limit | 67108864 | 64MB scrollback per terminal |

## Destructive Operations

These commands modify or delete data and require explicit confirmation:

| Command | What it does | Confirmation |
|---------|-------------|-------------|
| greset | git reset --hard | Type RESET |
| gclni -f | git clean -f | Type sim |
| gclni -fx | git clean -fx | Type sim |
| gdelb | Delete branches | FZF multi-select |
| dcleanall | Remove all Docker resources | Type sim |
| drmalli | Force-remove all containers | Type sim |
| drmimg | Remove Docker images | FZF multi-select |
| cleanup | System cleanup | Automatic (safe operations only) |
