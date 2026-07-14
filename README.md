# patrese dotfiles

> **Status: v0.13.1** — validated on Fedora 44 + Ubuntu 24.04.

Multiplatform dotfiles for terminal development. Declarative profiles, automated installation, 245+ commands across 17 categories.

## Features

- **Declarative profiles** — `desktop`, `server`, `wsl`, `minimal` with 2-18 components each
- **Multi-distro support** — Arch, Fedora, Debian, openSUSE, WSL with auto-detection
- **AI-powered workflow** — Natural language to shell commands, code review via 9Router
- **Atuin shell history** — Fuzzy search, directory-aware, encrypted sync across machines
- **GitHub Dashboard** — `gh dash` TUI for PRs, issues, and reviews
- **Television picker** — `tv` multi-channel picker for aliases, files, dirs, and git branches
- **Git productivity** — Semantic commits, branch management, stash tools, all via FZF
- **Docker helpers** — Interactive container/image management, compose shortcuts, nuclear cleanup
- **Neovim + LazyVim** — 68 keybindings for navigation, splits, git, AI completion, diagnostics
- **Tmux multiplexing** — Local `Ctrl+A`, server `Ctrl+\\`, FZF popups, persistent popup session, project helpers
- **SSH workflow helpers** — tmux-aware `sshc`, encrypted `backup_ssh`, FZF host picker
- **47 test suites** — Automated validation across all components
- **Idempotent installer** — Safe to re-run, dry-run preview, profile selection

## Quick Start

```bash
git clone git@github.com:patresio/dotfiles.git
cd dotfiles
./install.sh --profile desktop --dry-run   # preview (safe)
./install.sh --profile desktop              # install
```

### Install Options

```bash
./install.sh --yes                  # Full install (auto-confirm)
./install.sh --yes --skip-packages  # Skip package installation
./install.sh --yes --skip-cargo     # Skip cargo bootstrap
./install.sh --dry-run              # Preview only
```

### Post-Install: Secrets

```bash
cp ~/.zshenv.local.example ~/.zshenv.local
# edit ~/.zshenv.local with your API keys
exec zsh
```

Never commit API keys. `~/.zshenv.local` is not versioned.

## Profiles

| Profile | Components | Use Case |
|---------|-----------|----------|
| **desktop** | zsh, git, starship, fzf, tmux, alacritty, ghostty, nvim, mise, zoxide, direnv, lazygit, ai, scripts, atuin, gh-dash, tools, television | Full dev workstation |
| **server** | zsh, git, starship, fzf, tmux, mise, zoxide, scripts, atuin, tools, television | Headless servers |
| **wsl** | zsh, git, starship, fzf, tmux, alacritty, nvim, mise, zoxide, direnv, ai, scripts, wsl-extras, atuin, tools, television | Windows WSL |
| **minimal** | zsh, git | Base setup |

## Command Reference

245+ commands across 14 categories. Full reference: [docs/commands.md](docs/commands.md) | [Interactive Cheatsheet](docs/cheatsheet/index.html)

### AI (9Router)

```zsh
ask "list files modified today"     # natural language -> command
explain "docker ps -a"              # explain a command in Portuguese
review                              # review unstaged git diff
review --cached                     # review staged git diff
ai-health                           # validate API configuration
```

### SSH

```zsh
sshc user@host                      # ssh with tmux-aware status feedback
ssh-hosts-fzf                       # pick host from ~/.ssh/config via FZF
backup_ssh                          # encrypted ~/.ssh backup with 7z validation
agentssh                            # start ssh-agent
```

### Git

```zsh
gct                                 # semantic commit (AI-generated message)
gnewb feature/new-thing             # guided branch creation
gdone                               # finish branch (push, merge, delete)
gs                                  # compact git status
gcob                                # checkout branch via FZF
gdelb                               # delete branches via FZF
glgc                                # graphical git log
gstf                                # stash manager via FZF
```

### Docker

```zsh
dstartch                            # start containers via FZF
dexin container                     # exec into container (auto-detects shell)
dcup                                # docker compose up -d
dcleanall                           # nuclear cleanup (typed confirmation)
dps                                 # docker ps
dusage                              # docker system df
```

### Navigation & Productivity

```zsh
.. / ... / .... / ..... / ......    # cd up 1-5 levels
cx / fcd / fv                       # cd+list, fzf cd, fzf nvim
--                                  # cd - (go back)
ls / ll / lla / tree               # file listing (eza)
cat                                 # syntax highlighting (bat)
extract archive.tar.gz              # universal extractor
mkcd my-project                     # mkdir + cd
fkill                               # kill process via FZF
```

### System

```zsh
sysupdate                           # update packages + zinit + tmux plugins
zshreload                           # reload shell config (aliases/functions)
cleanup                             # full system cleanup
zshbench                            # benchmark zsh startup (10 runs)
```

### Packages (Multi-distro)

```zsh
atualiza                            # update system (auto-detects distro)
instala git                         # install package
remove git                          # remove package
busca editor                        # search packages
```

## Architecture

## Structure

```
shell/zsh/                 Zsh source (aliases, functions, loaders, config)
shell/zsh/loaders/         Dynamic loader scripts (aliases.zsh, functions.zsh, platform.zsh)
shell/zsh/aliases/         Common + platform-specific alias files
shell/zsh/functions/       Common + domain-specific function files (git, docker, ai, extra)
shell/zsh/functions/packages/    Per-distro package manager wrappers
terminal/                  Tmux, FZF, Starship, Atuin, Television, Ghostty, Alacritty configs
editors/nvim/              LazyVim config (symlinked to ~/.config/nvim)
manifests/                 Declarative installer data (profiles, components, packages, links)
bootstrap/                 Installer modules (detect, cli, profiles, components, packages, plan, ui)
tests/                     46 test suites (bash-based, no framework)
```

### Zsh Loading Order

1. Zinit plugin manager
2. FZF (before functions/aliases that reference fzf widgets)
3. Zoxide
4. Atuin (shell history)
5. Platform detection
6. Aliases (common + distro-specific)
6. Functions (git, docker, ai, extra, packages)
7. Starship prompt
8. Fast-syntax-highlighting (must be last)

### Platform Detection

`shell/zsh/loaders/platform.zsh` detects distro and sets `DOTFILES_DISTRO_PROFILE`:
- **arch**: Manjaro, EndeavourOS, CachyOS
- **debian**: Ubuntu, Debian, Mint
- **fedora**: Fedora, RHEL, CentOS
- **suse**: openSUSE, SLE
- **generic**: Fallback

Package wrappers in `shell/zsh/functions/packages/` auto-map to the right package manager.

## Platform Support

| Platform | Status | Package Manager | Notes |
|----------|--------|----------------|-------|
| Arch/CachyOS | Validated | yay/pacman | Primary dev platform |
| Fedora | Simulated | dnf | Awaiting validation |
| Debian/Ubuntu | Simulated | apt-get | Awaiting validation |
| openSUSE | Simulated | zypper | Awaiting validation |
| WSL | Validated | (inherits host) | explorer.exe, clip.exe integration |

### Required Tools (installed by profile)

| Tool | desktop | server | wsl | minimal |
|------|---------|--------|-----|---------|
| Zsh | yes | yes | yes | yes |
| Git | yes | yes | yes | yes |
| Starship | yes | yes | yes | — |
| FZF | yes | yes | yes | — |
| Tmux | yes | yes | yes | — |
| Neovim | yes | — | yes | — |
| Alacritty | yes | — | yes | — |
| Ghostty | yes | — | — | — |
| mise | yes | yes | yes | — |
| Zoxide | yes | yes | yes | — |
| Direnv | yes | — | yes | — |
| LazyGit | yes | — | — | — |
| AI (9Router) | yes | — | yes | — |
| Atuin | yes | yes | yes | — |
| GitHub CLI | yes | yes | yes | — |
| GitHub Dashboard | yes | — | — | — |
| Herdr | yes | yes | yes | — |
| Television | yes | yes | yes | — |

## Keybindings Summary

### Tmux (local `Ctrl+a`, server `Ctrl+\\`)

| Keybinding | Action |
|------------|--------|
| `Prefix + c` | New window |
| `Prefix + \|` / `-` | Split vertical / horizontal |
| `Prefix + h/j/k/l` | Navigate panes (vim) |
| `Prefix + H/J/K/L` | Resize panes |
| `Prefix + s` | Session popup (FZF) |
| `Prefix + p` | Floax — pane flutuante scratchpad |
| `Prefix + P` | Project popup (FZF) |
| `Prefix + C-p` | Persistent popup session |
| `Prefix + g` | LazyGit popup (95%) |
| `Prefix + D` | Dev layout (nvim + git + codex) |
| `Prefix + r` | Reload config |
| `Prefix + a` | Sync panes |

### Neovim (Leader = Space)

| Keybinding | Action |
|------------|--------|
| `<C-h/j/k/l>` | Navigate windows / smart-splits fallback |
| `<A-h/j/k/l>` | Navigate splits (smart-splits) |
| `<Leader>a` | Toggle Aerial outline |
| `<Leader>fs` | Symbol picker (Aerial + Snacks) |
| `<Leader>e` | File explorer (Snacks) |
| `<Leader>gg` | LazyGit |
| `<Leader>ft` | Toggle terminal |
| `<Leader>xx` | Trouble diagnostics |
| `<Leader>ca` | Code action |
| `K` | Hover / diagnostics |

### FZF

| Keybinding | Action |
|------------|--------|
| `Ctrl+T` | Search files |
| `Ctrl+R` | Search history |
| `Alt+C` | Navigate directories |

## Documentation

| Doc | Description |
|-----|-------------|
| [Installation](docs/installation.md) | Full install guide |
| [Profiles](docs/profiles.md) | Profile definitions |
| [Tmux Server Profile](docs/tmux-server-profile.md) | Remote tmux config with `Ctrl+\\` prefix |
| [Platforms](docs/platforms.md) | Per-platform compatibility |
| [Commands](docs/commands.md) | Complete command reference (245 entries) |
| [Operational Library](docs/library/README.md) | MCP/Barsa contexts, skills, agents, bundles, projects |
| [Library Contexts](docs/library/contexts.md) | 32 semantic routing contexts |
| [Library Skills](docs/library/skills.md) | 18 reusable operational skills |
| [Library Agents](docs/library/agents.md) | 12 specialist agents |
| [Library Bundles](docs/library/bundles.md) | Source bundles and retrieval rules |
| [Library Projects](docs/library/projects.md) | Project-to-context mapping |
| [Library Roadmap](docs/library/gaps-and-roadmap.md) | Gaps and implementation roadmap |
| [Secrets](docs/secrets.md) | Secrets management |
| [Troubleshooting](docs/troubleshooting.md) | Common issues |
| [COMPATIBILIDADE_DISTROS.md](COMPATIBILIDADE_DISTROS.md) | Per-distro compatibility (PT) |
| [Interactive Cheatsheet](docs/cheatsheet/index.html) | Searchable cheatsheet + operational map UI |
| [Manual](docs/cheatsheet/manual.md) | Complete manual with 325 commands across all components |

## Reload Guide

| Changed | Command |
|---------|---------|
| Aliases, functions, options | `zshreload` |
| PATH, env vars, secrets | `exec zsh` |
| Tmux config | `Prefix + r` |
| Starship prompt | `zshreload` (reads TOML per prompt) |

## Testing

```bash
bash tests/run-tests.sh                              # all 47 test suites
bash tests/test-zsh-syntax.sh                        # syntax check
bash tests/test-tmux-audit.sh                        # tmux audit
bash tests/test-ghostty-audit.sh                     # ghostty audit
zsh -n shell/zsh/zshenv.zsh shell/zsh/zshrc.zsh    # validate zsh files
./install.sh --profile desktop --dry-run --yes       # installer dry run
```

## Secrets

- **Never commit API keys.** Use `zshenv.local.example` as template.
- Secrets live in `~/.zshenv.local` (not versioned).
- The installer refuses to run as root unless `DOTFILES_ALLOW_ROOT=1`.
