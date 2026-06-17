# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository purpose

This is a personal Linux/WSL dotfiles repository centered on a Zsh development environment. It manages shell startup, aliases, functions, prompt, tmux, Alacritty, helper scripts, and a LazyVim-based Neovim configuration.

## Common commands

### Install and update

```bash
./install.sh --dry --yes      # preview install actions without changing the system
./install.sh --yes            # install packages, bootstrap tools, create symlinks, compile configs
./install.sh --yes --skip-packages
./install.sh --yes --skip-cargo
```

The installer supports Arch/yay/pacman, Ubuntu/Debian/apt, Fedora/dnf, and openSUSE/zypper. It refuses to run as root unless `DOTFILES_ALLOW_ROOT=1` is set.

### Shell validation

```bash
zsh -n zshrc.zsh
zsh -n zshenv.zsh
zsh -n zsh_config.zsh
zsh -n zsh_aliases.zsh
zsh -n zsh_functions.zsh
```

For changed helper layers, run `zsh -n` on the specific `zsh_aliases_*.zsh` or `zsh_functions_*.zsh` file.

### Neovim validation and formatting

```bash
nvim --headless '+Lazy! sync' '+qa'
nvim --headless '+checkhealth' '+qa'
stylua nvim/lua
```

There is no dedicated test suite in this repository. Use syntax checks, headless Neovim startup, and the installer dry run as the main validation path.

### Starship and tmux checks

```bash
starship explain              # validates prompt config in the current directory context
tmux source-file .tmux.conf   # reload tmux config in an existing tmux session
```

## Architecture overview

### Installation flow

`install.sh` is the entrypoint for machine setup. It:

- detects distro/package manager (`yay`, `pacman`, `apt`, `dnf`, `zypper`);
- installs terminal/editor dependencies and falls back to cargo/go installs for tools missing from distro repos;
- creates timestamped backups before symlinking dotfiles into `$HOME`;
- bootstraps Zinit, TPM, and supporting terminal tools;
- compiles Zsh files to `.zwc` for startup performance.

When editing install behavior, keep changes idempotent and test with `./install.sh --dry --yes` first.

### Zsh layering

Shell configuration is split by responsibility:

- `zshenv.zsh`: environment and PATH loaded for all shells.
- `zshrc.zsh`: interactive shell entrypoint, Zinit plugins, prompt setup, loader orchestration.
- `zsh_config.zsh`: Zsh options, history, completion behavior.
- `zsh_aliases.zsh`: alias loader; delegates to common, distro-specific, and WSL files.
- `zsh_functions.zsh`: function loader; delegates to common, Git, Docker, AI, package-manager, distro, and extra function files.
- `zsh_functions_platform.zsh`: platform detection and package-manager abstraction.

The `.zwc` files are generated artifacts for performance. Edit the `.zsh` sources, not the compiled `.zwc` files.

### Neovim layout

`nvim/` is a LazyVim configuration symlinked to `~/.config/nvim` by the installer.

- `nvim/init.lua` loads `lua/config/lazy.lua`.
- `nvim/lua/config/lazy.lua` bootstraps lazy.nvim, imports LazyVim, then imports local plugin specs from `nvim/lua/plugins/`.
- `nvim/lazyvim.json` enables LazyVim extras for languages, AI, editor tools, dashboard, formatting, linting, and utilities.
- `nvim/lua/config/keymaps.lua`, `options.lua`, and `autocmds.lua` contain local overrides.
- `nvim/lua/plugins/*.lua` are small plugin specs grouped by feature: completion, diagnostics/Trouble, Aerial, Snacks QoL, statusline, colorscheme, linting, smart splits, visual multi, etc.

Prefer adding or editing isolated plugin specs under `nvim/lua/plugins/` rather than modifying LazyVim internals.

### Prompt, terminal, and tmux

- `starship.toml` is the primary prompt for Unix shells.
- `starship-powershell.toml` is the PowerShell variant.
- `.tmux.conf` configures tmux with `Ctrl+a` prefix, vim-style splits/navigation, TPM plugins, and custom status helpers.
- `tmux-git-branch`, `tmux-fzf.sh`, and `fzf-preview` support tmux status and fuzzy workflows.
- `alacritty.toml` stores terminal UI settings.

### Secrets and local-only state

`zshenv.local.example` is the template for local secrets. Actual secrets belong in `~/.zshenv.local`, not in the repository.

Generated caches and compiled files may already exist in the repo state; do not treat `.zwc` files as source of truth.
