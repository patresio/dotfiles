# ZSH Dev Environment

Multiplatform dotfiles system for terminal development. Declarative profiles, automated installation, comprehensive testing.

## Status

- **Version**: 0.1.0
- **Test suites**: 45 (314+ tests, all passing)
- **Profiles**: desktop, server, wsl, minimal
- **Components**: 14
- **Platforms**: Arch (validated), Fedora/Debian/openSUSE (simulated)

## What This Does

Configures a complete terminal development environment with:

- **Zsh** with zinit plugin manager, completions, and syntax highlighting
- **Starship** prompt with git, language, and container info
- **FZF** fuzzy finder for files, history, and directories
- **Tmux** with vim-style navigation, TPM plugins, and session management
- **Neovim** with LazyVim framework (desktop/wsl profiles)
- **Git** workflow helpers with AI-powered commit messages
- **Docker** helper functions with FZF selection
- **AI** functions via 9Router API (ask, explain, review)
- **Version management** via mise with asdf fallback

## Quick Start

```bash
git clone git@github.com:patresio/minhas_configs_zsh.git
cd minhas_configs_zsh
./install.sh --profile desktop --dry-run
./install.sh --profile desktop
```

## Profiles

| Profile | Components | Use Case |
|---------|-----------|----------|
| desktop | 13 | Full dev environment with GUI tools |
| server | 8 | Headless, no GUI required |
| wsl | 12 | Linux + Windows integration |
| minimal | 2 | Just Zsh and Git |

See [docs/profiles.md](docs/profiles.md) for details.

## Commands

### AI

| Command | Description |
|---------|-------------|
| `ask "question"` | Natural language to shell command |
| `explain "command"` | Explain what a command does |
| `review` | Review unstaged git diff |
| `review --cached` | Review staged git diff |

### Git

| Command | Description |
|---------|-------------|
| `gct` | Semantic commit (AI-powered) |
| `gnewb` | Guided branch creation |
| `gdone` | Finish branch (push, merge, delete) |
| `gcob` | Checkout branch via FZF |
| `gs` | Git status (compact) |

### Docker

| Command | Description |
|---------|-------------|
| `dstartch` | Start containers via FZF |
| `dexin container` | Exec into container |
| `dcleanall` | Nuclear cleanup (with confirmation) |

### System

| Command | Description |
|---------|-------------|
| `sysupdate` | Update packages + plugins |
| `zshreload` | Reload shell config |
| `cleanup` | Full system cleanup |

See [docs/commands.md](docs/commands.md) for the complete reference or open `docs/cheatsheet/index.html` for the interactive cheatsheet.

## Security

- Secrets in `~/.zshenv.local` (never versioned)
- Template: `zshenv.local.example`
- No API keys in logs, README, or tracked files

See [docs/secrets.md](docs/secrets.md).

## Installation

```bash
./install.sh --profile desktop --dry-run  # Preview
./install.sh --profile desktop             # Install
```

Flags: `--yes`, `--skip-packages`, `--skip-cargo`, `--list`, `--version`

See [docs/installation.md](docs/installation.md) for full guide.

## Platforms

| Platform | Status | Package Manager |
|----------|--------|----------------|
| Arch / CachyOS | Validated | yay / pacman |
| Fedora | Simulated | dnf |
| Debian / Ubuntu | Simulated | apt |
| openSUSE | Simulated | zypper |
| WSL | Partial | (uses base distro) |

See [docs/platforms.md](docs/platforms.md).

## Documentation

| Document | Description |
|----------|-------------|
| [docs/architecture.md](docs/architecture.md) | System design and load order |
| [docs/installation.md](docs/installation.md) | Installation guide |
| [docs/profiles.md](docs/profiles.md) | Profile definitions |
| [docs/platforms.md](docs/platforms.md) | Platform compatibility |
| [docs/components.md](docs/components.md) | Component reference |
| [docs/secrets.md](docs/secrets.md) | Secrets management |
| [docs/commands.md](docs/commands.md) | Command reference |
| [docs/updating.md](docs/updating.md) | Update guide |
| [docs/rollback.md](docs/rollback.md) | Rollback procedures |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Common issues and fixes |
| [docs/cheatsheet/index.html](docs/cheatsheet/index.html) | Interactive cheatsheet |

## Reloading

| What Changed | Command |
|--------------|---------|
| Aliases, functions, options | `zshreload` |
| Environment variables, PATH | `exec zsh` |
| Tmux config | `Prefix + r` |
| Secrets | `exec zsh` |

## Reinstalling

Running the installer again is safe (idempotent). Already-correct symlinks are skipped.

## Ghostty

Ghostty terminal configuration is **planned** but not yet implemented. It will be configured after real installation on Fedora/CachyOS.

## Structure

```
shell/zsh/         Zsh configuration (aliases, functions, loaders)
terminal/          Tmux, FZF, Starship configs
editors/nvim/      Neovim configuration (LazyVim)
manifests/         Declarative component/profile/package/link definitions
bootstrap/         Installer modules (detect, profiles, components, packages, plan, ui, cli)
tests/             Test suites (45 files, 314+ tests)
install.sh         Main installer
```
