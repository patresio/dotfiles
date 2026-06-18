# Components

## Overview

Each component is declared in `manifests/components.conf` with a name, description, category, and graphical flag.

## zsh

- **Purpose**: Shell with plugins, completions, and functions
- **Category**: core
- **Files**: `shell/zsh/zshenv.zsh`, `shell/zsh/zshrc.zsh`, `shell/zsh/config/options.zsh`, all loaders, aliases, and functions
- **Dependencies**: zinit (installed automatically)
- **Profiles**: desktop, server, wsl, minimal
- **Installation**: Installs zinit, creates symlinks, compiles .zwc files, optionally sets as default shell
- **Key commands**: `zshreload`, `zshbench`, `zshconfig`, `zcompile_configs`
- **Notes**: `DOTFILES_ROOT` resolved by walking up from symlink target to find VERSION file

## git

- **Purpose**: Version control with aliases and workflow helpers
- **Category**: core
- **Files**: `shell/zsh/aliases/common.zsh` (git aliases), `shell/zsh/functions/git.zsh`
- **Dependencies**: git
- **Profiles**: desktop, server, wsl, minimal
- **Installation**: None (uses system git)
- **Key commands**: `gs`, `gct`, `gnewb`, `gdone`, `gcob`, `gcbc`, `gmain`, `gdelb`, `glgc`, `gstf`, `greset`, `gclni`, `gpsf`
- **Notes**: `gct` uses 9Router AI for commit message generation with FZF manual fallback. `greset` requires typed "RESET" confirmation.

## starship

- **Purpose**: Cross-shell prompt with git, language, and container info
- **Category**: terminal
- **Files**: `terminal/starship/starship.toml`, `terminal/starship/starship-powershell.toml`
- **Dependencies**: starship
- **Profiles**: desktop, server, wsl
- **Installation**: Installed via package manager or cargo fallback
- **Key features**: Custom modules for docker_project and ssh_origin, neon_storm palette, command_timeout=2200ms, scan_timeout=80ms
- **Notes**: Prompt is two lines: context on first, OS/shell/character on second. SSH origin shown when connected remotely.

## fzf

- **Purpose**: Fuzzy finder for files, history, and directories
- **Category**: terminal
- **Files**: `terminal/fzf/options.zsh`, `terminal/fzf/setup.zsh`, `terminal/fzf/scripts/preview`
- **Dependencies**: fzf, fd (or fdfind), bat (or batcat), eza (or exa)
- **Profiles**: desktop, server, wsl
- **Installation**: Installed via package manager
- **Key bindings**: `Ctrl+T` (files), `Ctrl+R` (history), `Alt+C` (directories)
- **Notes**: Multi-path loader for cross-distro portability. Colors adapt to terminal (truecolor or 256-color fallback). Preview uses bat for files, eza for directories.

## tmux

- **Purpose**: Terminal multiplexer with persistent sessions
- **Category**: terminal
- **Files**: `terminal/tmux/tmux.conf`, `terminal/tmux/tmux-fzf.sh`, `terminal/tmux/tmux-git-branch`
- **Dependencies**: tmux, TPM (installed automatically)
- **Profiles**: desktop, server, wsl
- **Installation**: Installs TPM, installs plugins, copies helper scripts
- **Key bindings**: `Prefix=C-a`, `Prefix+|/-` splits, `Prefix+hjkl` navigation, `Prefix+p` sessions (FZF), `Prefix+g` lazygit popup
- **Plugins**: tpm, tmux-yank, tmux-resurrect, tmux-continuum, vim-tmux-navigator
- **Notes**: `C-h/j/k/l` for vim-tmux-navigator (no prefix), `Prefix+h/j/k/l` for pane navigation. Popup-border-lines=rounded.

## ghostty

- **Purpose**: High-performance terminal emulator
- **Category**: terminal, graphical
- **Files**: Not yet implemented
- **Dependencies**: Ghostty terminal
- **Profiles**: desktop (GUI only)
- **Installation**: Not yet implemented
- **Status**: PLANNED - will be configured after real installation on Fedora/CachyOS
- **Notes**: Will require COPR on Fedora, build from source on Debian/openSUSE

## nvim

- **Purpose**: Neovim with LazyVim framework
- **Category**: editor
- **Files**: `editors/nvim/` (init.lua, lua/config/, lua/plugins/, lazy-lock.json, lazyvim.json)
- **Dependencies**: neovim, Node.js (for some LSPs), Python (for pyright)
- **Profiles**: desktop, wsl
- **Installation**: Symlink to ~/.config/nvim, headless Lazy sync
- **Key bindings**: `<leader>e` (explorer), `<leader>gg` (lazygit), `<leader>xx` (trouble), `<leader>ca` (code action), `<leader>cI` (AI fix), `K` (hover)
- **Notes**: 56 plugins locked, 28 LazyVim extras. Custom pyright config. Startup ~75ms headless.

## mise

- **Purpose**: Version manager for programming languages (Node.js, Python, Go, Rust, etc.)
- **Category**: extra
- **Files**: `install.sh` (install_mise function)
- **Dependencies**: curl
- **Profiles**: desktop, server, wsl
- **Installation**: Official script (`curl https://mise.run`), asdf fallback
- **Key features**: Activated eagerly in zshenv.zsh. asdf compatibility layer.
- **Notes**: mise is preferred over asdf. asdf activates only if mise is not found. PATH set in zshenv.zsh with `typeset -U path`.

## zoxide

- **Purpose**: Smart cd that learns your habits
- **Category**: extra
- **Files**: None (uses default config)
- **Dependencies**: zoxide
- **Profiles**: desktop, server, wsl
- **Installation**: Package manager or cargo fallback
- **Key commands**: `z <pattern>` (jump to directory), `zi` (interactive selection)
- **Notes**: Replaces `cd` for frecency-based navigation.

## direnv

- **Purpose**: Per-directory environment variables
- **Category**: extra
- **Files**: None (hook loaded in zshrc)
- **Dependencies**: direnv
- **Profiles**: desktop, wsl
- **Installation**: Package manager
- **Key features**: Hook loaded eagerly in zshrc (needs directory change detection). `.envrc` files in project directories.
- **Notes**: direnv hook is kept eager for proper functionality.

## lazygit

- **Purpose**: Terminal UI for git
- **Category**: extra
- **Files**: None (uses default config)
- **Dependencies**: lazygit
- **Profiles**: desktop
- **Installation**: Package manager or go install fallback
- **Key commands**: `lg` (alias), `Prefix+g` in tmux (popup)
- **Notes**: Also accessible via `<leader>gg` in Neovim.

## ai

- **Purpose**: AI-powered terminal functions via 9Router API
- **Category**: ai
- **Files**: `shell/zsh/functions/ai.zsh`, `shell/zsh/functions/ai-9router.zsh`
- **Dependencies**: curl, jq, 9Router API key
- **Profiles**: desktop, wsl
- **Installation**: Installs AI CLIs (claude, codex, opencode, 9router) via npm
- **Key commands**: `ask "question"`, `explain "command"`, `review`, `review --cached`, `ai-health`
- **Notes**: All AI calls go through `_ai_9router_request`. No direct curl. Keys in `~/.zshenv.local`. Model: `combo-cheap` (configurable via `NINEROUTER_MODEL`).

## scripts

- **Purpose**: Helper scripts in ~/.local/bin
- **Category**: extra
- **Files**: `scripts/install-ai-lsp-tools.sh`
- **Dependencies**: None
- **Profiles**: desktop, server, wsl
- **Installation**: Builtin (copies scripts)
- **Notes**: Scripts are installed to ~/.local/bin.

## wsl-extras

- **Purpose**: Windows integration helpers for WSL
- **Category**: extra
- **Files**: `shell/zsh/aliases/platform/wsl.zsh`
- **Dependencies**: WSL environment
- **Profiles**: wsl
- **Installation**: Builtin (aliases loaded conditionally)
- **Key commands**: `explorer` (opens Windows Explorer), `pbcopy` (copies to Windows clipboard)
- **Notes**: Only activates when `df_is_wsl` returns true.
