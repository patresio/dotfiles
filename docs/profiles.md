# Profiles

## Overview

Profiles define which components are installed. Each profile targets a specific use case.

## Component Matrix

| Component | desktop | server | wsl | minimal |
|-----------|:-------:|:------:|:---:|:-------:|
| zsh | x | x | x | x |
| git | x | x | x | x |
| starship | x | x | x | |
| fzf | x | x | x | |
| tmux | x | x | x | |
| ghostty | x (GUI) | | | |
| nvim | x | | x | |
| mise | x | x | x | |
| zoxide | x | x | x | |
| direnv | x | | x | |
| lazygit | x | | | |
| ai | x | | x | |
| scripts | x | x | x | |
| wsl-extras | | | x | |

## desktop

Full development environment with all components. Includes GUI tools (Ghostty), editor (Neovim), AI functions, and all extras.

**Components**: zsh, git, starship, fzf, tmux, ghostty, nvim, mise, zoxide, direnv, lazygit, ai, scripts

**Use case**: Primary development workstation with graphical desktop.

**Steps**: 23 installation steps

## server

Headless server environment. No GUI components. No Neovim (not in profile). Stripped-down but still includes prompt, search, and version management.

**Components**: zsh, git, starship, fzf, tmux, mise, zoxide, scripts

**Use case**: Remote servers, VPS, containers where only terminal is available.

**Steps**: 18 installation steps

**Note**: Neovim is intentionally excluded from server. You can add it manually by editing `manifests/profiles.conf`.

## wsl

Windows Subsystem for Linux integration. Includes AI functions, direnv, and Windows-specific helpers (explorer.exe, clip.exe). Does not assume Ghostty (Linux GUI terminal).

**Components**: zsh, git, starship, fzf, tmux, nvim, mise, zoxide, direnv, ai, scripts, wsl-extras

**Use case**: WSL2 development on Windows with cross-platform workflow.

**Steps**: 22 installation steps

## minimal

Essential base only. Zsh and Git. No prompt, no search, no editor. Good for quick setup or when you want to add components incrementally.

**Components**: zsh, git

**Use case**: Testing, minimal containers, or building your own environment step by step.

**Steps**: 9 installation steps

## workstation Alias

The `workstation` profile name is an alias for `desktop`. Using `--profile workstation` will redirect to `desktop` with a deprecation warning.

## Customizing Profiles

Edit `manifests/profiles.conf` to add or remove components:

```
desktop|zsh,git,starship,fzf,tmux,ghostty,nvim,mise,zoxide,direnv,lazygit,ai,scripts
```

Each component must be declared in `manifests/components.conf`.
