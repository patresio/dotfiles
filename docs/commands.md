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

| Command | Description | Risk |
|---------|-------------|------|
| gct | Semantic commit with AI message generation | safe |
| gnewb | Guided branch creation (type + slug + task ID) | safe |
| gdone | Finish branch: push, merge, delete | review |
| gcob | Checkout branch via FZF | safe |
| gcbc name | Create branch from main with rebase | safe |
| gmain | Switch to main and pull | safe |
| gdelb | Delete branches via FZF (multi-select) | destructive |
| glgc | Graphical git log (all branches) | safe |
| glogg | Compact git log (oneline graph) | safe |
| gstf | Stash manager via FZF | safe |
| gchc | Checkout commit via FZF (detached HEAD) | safe |
| gcheckm | Preview what would be merged | safe |
| greset | Hard reset (requires RESET confirmation) | destructive |
| gclni | Git clean (dry-run by default) | review |
| gclni -f | Git clean (force, with confirmation) | destructive |
| gclni -fx | Git clean including ignored (confirmation) | destructive |
| gpsf | Safe push (confirms for main branch) | review |
| gs | Git status (compact) | safe |
| gadd | Git add | safe |
| gadda | Git add all | safe |
| gaddp | Git add patch (interactive) | safe |
| gpull | Git pull | safe |
| gpullr | Git pull with rebase | safe |
| gamend | Amend commit (no edit) | safe |
| gamendm | Amend commit (with edit) | safe |
| gst | git stash | safe |
| gsu | git stash push -u (include untracked) | safe |
| gsl | git stash list | safe |
| gsp | git stash pop | safe |
| gsa | git stash apply | safe |

## Docker Commands

| Command | Description | Risk |
|---------|-------------|------|
| dstartch | Start stopped containers via FZF | safe |
| drmimg | Remove images via FZF | destructive |
| dtopc | Container stats via FZF | safe |
| dexin container | Exec into container (auto-detects shell) | safe |
| dlf container | Follow container logs | safe |
| dport container | Show port mappings | safe |
| dip container | Show container IP | safe |
| dinspect container | Inspect container (formatted) | safe |
| dcleanall | Remove ALL containers, images, volumes | destructive |
| drmalli | Force-remove ALL containers | destructive |
| dcup | docker compose up -d | safe |
| dcdown | docker compose down | safe |
| dclogs | docker compose logs -f | safe |
| dcps | docker compose ps | safe |
| dcbuild | docker compose build | safe |
| dcrestart | docker compose restart | safe |
| dps | docker ps | safe |
| dpsa | docker ps -a | safe |
| di | docker images | safe |
| dstop | docker stop | safe |
| dstopall | Stop all containers | safe |
| drm | docker rm -i | safe |
| dprune | docker system prune -f | safe |
| dprune-all | docker system prune -af | review |
| dusage | docker system df | safe |

## Filesystem Commands

| Command | Description | Risk |
|---------|-------------|------|
| mkcd dir | Create directory and cd into it | safe |
| mkbak file | Create timestamped backup | safe |
| mkbak dir | Create tar.gz of directory | safe |
| extract files | Universal archive extractor | safe |
| dtouch path | Create file with parent dirs | safe |
| servehere port | Local HTTP server (default 8000) | safe |
| ports tcp/udp | Show listening ports | safe |
| fkill | Kill process via FZF | safe |
| memoryUsage regex | Show process memory usage | safe |
| deletePythonCache | Remove pycache, pyc, build dirs | safe |
| cleanup | Full system cleanup | review |

## Package Commands

| Command | Description | Risk |
|---------|-------------|------|
| atualiza | Update system packages | safe |
| instala pkg | Install package | safe |
| remove pkg | Remove package | safe |
| busca term | Search packages | safe |
| info-pkg pkg | Show package info | safe |
| limpa-cache | Clean package cache | safe |
| limpa-yay | Clean yay/pacman cache (Arch only) | safe |

## Navigation Commands

| Command | Description | Risk |
|---------|-------------|------|
| .. | cd .. | safe |
| ... | cd ../.. | safe |
| .... | cd ../../.. | safe |
| ..... | cd ../../../.. | safe |
| -- | cd - (go back) | safe |
| auto_cd | Type directory name to enter it | safe |

## System Commands

| Command | Description | Risk |
|---------|-------------|------|
| sysupdate | Update packages + zinit + tmux plugins | safe |
| zshreload | Recompile and reload Zsh config | safe |
| zshbench | Benchmark Zsh startup (10 runs) | safe |
| zshconfig | Open ~/.zshrc in VS Code | safe |
| zcompile_configs | Compile all .zsh to .zwc | safe |

## Editor Commands

| Command | Description | Risk |
|---------|-------------|------|
| co. | Open current dir in VS Code | safe |
| agy. | Open current dir in Antigravity | safe |
| agy | Run Antigravity | safe |
| lg | Open lazygit | safe |

## Network Commands

| Command | Description | Risk |
|---------|-------------|------|
| meuip | Show public IP | safe |
| meuip-all | Show full IP info as JSON | safe |

## SSH Commands

| Command | Description | Risk |
|---------|-------------|------|
| agentssh | Start ssh-agent | safe |
| patresio | Add GitHub SSH key (patresio) | safe |
| patrese | Add patrese SSH key | safe |
| ssh-aws-connect | Add AWS Connect SSH key | safe |

## Python Commands

| Command | Description | Risk |
|---------|-------------|------|
| uvsh venv | Activate Python venv | safe |
| cvenv | Create .venv in current project | safe |
| venv path | Activate specific venv | safe |
| manage | Run Django manage.py | safe |

## Tmux Keybindings

| Keybinding | Description |
|------------|-------------|
| Prefix + c | New window |
| Prefix + pipe | Split vertical |
| Prefix + - | Split horizontal |
| Prefix + h/j/k/l | Navigate panes (vim-style) |
| Prefix + H/J/K/L | Resize panes |
| Prefix + a | Synchronize panes |
| Prefix + r | Reload config |
| Prefix + D | Dev layout (nvim + terminal) |
| Prefix + p | Session popup (FZF) |
| Prefix + P | Project popup (FZF) |
| Prefix + g | LazyGit popup |
| Prefix + u | URL popup |
| Prefix + ? | History popup (FZF) |
| Prefix + I | Install TPM plugins |
| Prefix + U | Update TPM plugins |
| Prefix + [ | Copy mode (vi) |

## FZF Keybindings

| Keybinding | Description |
|------------|-------------|
| Ctrl+T | Search files (preview with bat/eza) |
| Ctrl+R | Search command history |
| Alt+C | Navigate to directories |
| Tab | Select multiple items |
| Ctrl+Space | Toggle preview |

## Neovim Keybindings

| Keybinding | Description |
|------------|-------------|
| leader + e | Explorer (Snacks) |
| leader + gg | LazyGit |
| leader + ft | Terminal |
| leader + xx | Trouble diagnostics |
| leader + ca | Code action |
| leader + cI | AI fix |
| K | Hover / diagnostic |
| ]d / [d | Next / prev diagnostic |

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
