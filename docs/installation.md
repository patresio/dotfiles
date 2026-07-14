# Installation

## Prerequisites

- Linux (Arch, Debian, Ubuntu, Fedora, openSUSE) or WSL2
- Bash 4+
- Git
- curl
- sudo access (for package installation)

## Quick Start

```bash
git clone git@github.com:patresio/dotfiles.git
cd dotfiles
./install.sh --profile desktop --dry-run
./install.sh --profile desktop
```

## First-Time Setup

1. Clone the repository
2. Run dry-run to preview changes: `./install.sh --profile desktop --dry-run`
3. Run the installer: `./install.sh --profile desktop --yes`
4. Copy the secrets template: `cp ~/.zshenv.local.example ~/.zshenv.local`
5. Edit `~/.zshenv.local` with your API keys
6. Reload: `exec zsh`

## Dry-Run Mode

Shows what would happen without making any changes:

```bash
./install.sh --profile desktop --dry-run
```

Dry-run never:
- Modifies files in `$HOME`
- Calls sudo
- Calls curl or wget
- Calls package managers (pacman, dnf, apt, zypper)

## Interactive Installation

Without `--profile`, the installer shows a menu:

```bash
./install.sh
```

Select from: desktop, server, wsl, minimal.

## Non-Interactive Installation

Requires `--profile`:

```bash
./install.sh --profile desktop --yes
```

The `--yes` flag skips all confirmation prompts.

## Available Flags

| Flag | Description |
|------|-------------|
| `--profile <name>` | Select profile (desktop, server, wsl, minimal) |
| `--dry-run` | Preview without changes |
| `--yes` / `-y` | Skip confirmation prompts |
| `--skip-packages` | Don't install system packages |
| `--skip-cargo` | Don't bootstrap cargo/rustup |
| `--list` | List available profiles and components |
| `--version` | Show version and exit |
| `--help` | Show help and exit |

## Profiles

| Profile | Components | Use Case |
|---------|-----------|----------|
| desktop | 18 components | Full development environment |
| server | 11 components | Headless server, no GUI required |
| wsl | 16 components | Linux + Windows integration |
| minimal | 2 components | Just Zsh and Git |

## What the Installer Does

1. Detects platform (Arch, Debian, Fedora, openSUSE) and package manager
2. Installs system packages via native package manager
3. Bootstraps mise (version manager) with asdf fallback
4. Bootstraps cargo/rustup when needed
5. Installs tools via cargo/go as fallback
6. Installs zinit (Zsh plugin manager)
7. Installs TPM (Tmux Plugin Manager)
8. Creates symlinks with automatic backup
9. Copies `zshenv.local.example` template
10. Compiles Zsh configs for performance (.zwc)
11. Installs optional AI CLIs supported by the repo via npm (`opencode` today)
12. Installs GitHub CLI and `gh-dash` when enabled
13. Installs Herdr via official script when enabled
14. Syncs Neovim plugins (Lazy.nvim)
15. Installs Tmux plugins via TPM
16. Installs Television via cargo when enabled
17. Verifies active profile tools

## What Gets Symlinked

All symlinks are declared in `manifests/links.conf`. Key symlinks:

| Source | Target |
|--------|--------|
| `shell/zsh/zshenv.zsh` | `~/.zshenv` |
| `shell/zsh/zshrc.zsh` | `~/.zshrc` |
| `terminal/tmux/tmux.conf` | `~/.tmux.conf` (desktop/wsl) |
| `terminal/tmux/tmux.server.conf` | `~/.tmux.conf` (server profile) |
| `terminal/starship/starship.toml` | `~/.config/starship.toml` |
| `editors/nvim` | `~/.config/nvim` |

## Existing HOME

- Backups are created in `~/.dotfiles_backup_<timestamp>` before overwriting
- If a symlink already points to the correct target, it is skipped
- Only real files are backed up (not existing symlinks)

## First Open of Each Tool

### Zsh

After installation, run `exec zsh` or open a new terminal. The first prompt will load all plugins and compile configs.

### Neovim

Open `nvim` and wait for Lazy.nvim to sync plugins (~5 seconds). All LSP servers install automatically via Mason.

### Tmux

Open `tmux`. TPM installs plugins automatically on first run. If not, press `Prefix + I` to install manually.

- desktop/wsl prefix: `Ctrl+A`
- server prefix: `Ctrl+\\`

## Reinstallation

Running the installer again is safe (idempotent):

- Symlinks already correct are skipped
- Backups only created for files that need overwriting
- Package installation uses `--needed` flag
- No duplicate entries in PATH

## Updating

```bash
cd dotfiles
git pull
./install.sh --profile <your-profile> --dry-run
./install.sh --profile <your-profile>
```

## Verification

After installation, verify tools are configured:

```bash
# Check Zsh
zsh -n ~/.zshenv ~/.zshrc 2>&1

# Check Tmux
tmux source-file ~/.tmux.conf

# Check Neovim
nvim --headless '+Lazy! sync' '+qa'

# Check Starship
starship prompt --status=0
```
