# Architecture

## Overview

This repository is a modular, multiplatform dotfiles system. It uses declarative manifests and a profile-based installer to configure a complete terminal development environment.

## Load Order

```
~/.zshenv          (DOTFILES_ROOT resolved, PATH set)
  -> zinit         (plugin manager)
    -> ~/.zshrc    (plugins, completions)
      -> ~/.zsh_aliases       (common + platform aliases)
        -> ~/.zsh_aliases_common.zsh
        -> ~/.zsh_aliases_{arch,debian,fedora,suse}.zsh
        -> ~/.zsh_aliases_wsl.zsh (if WSL)
      -> ~/.zsh_functions     (common + platform functions)
        -> ~/.zsh_functions_common.zsh
        -> ~/.zsh_functions_{arch,debian,fedora,suse}.zsh
        -> ~/.zsh_functions_git.zsh
        -> ~/.zsh_functions_docker.zsh
        -> ~/.zsh_functions_ai.zsh
        -> ~/.zsh_functions_extra.zsh
```

## Directory Structure

```
repo/
  shell/zsh/
    zshenv.zsh              Variables (PATH, EDITOR, DOTFILES_ROOT)
    zshrc.zsh               Main config (zinit, plugins, completions)
    config/options.zsh      Zsh options (history, completion, keybindings)
    loaders/
      aliases.zsh           Loads common + platform aliases
      functions.zsh         Loads common + platform functions
      platform.zsh          Platform detection, df_has, df_sudo
    aliases/
      common.zsh            Universal aliases
      platform/{arch,debian,fedora,suse,wsl}.zsh  Distro aliases
    functions/
      common.zsh            Universal functions (logging, cleanup, etc)
      git.zsh               Git workflow functions
      docker.zsh            Docker helper functions
      ai.zsh                AI functions (ask, explain, review)
      ai-9router.zsh        9Router API integration
      extra.zsh             Extra functions (sysupdate)
      packages/{common,arch,debian,fedora,suse}.zsh  Package wrappers
  terminal/
    tmux/tmux.conf          Tmux configuration
    tmux/tmux-fzf.sh        Session/window picker via FZF
    tmux/tmux-git-branch    Git branch for status bar
    fzf/options.zsh         FZF options (colors, defaults)
    fzf/setup.zsh           FZF setup (keybindings, completion)
    fzf/scripts/preview     File picker with preview
    starship/starship.toml  Prompt configuration (Linux)
    starship/starship-powershell.toml  Prompt configuration (PowerShell)
  editors/nvim/             Neovim configuration (LazyVim)
  manifests/
    components.conf         Component definitions
    profiles.conf           Profile definitions
    packages.conf           Package list per platform
    links.conf              Symlink mappings
  bootstrap/
    detect.sh               Platform detection
    profiles.sh             Profile resolution
    components.sh           Component validation
    packages.sh             Package resolution
    plan.sh                 Installation plan generation
    ui.sh                   Banner, menus, messages
    cli.sh                  Argument parsing
  install.sh                Main installer
  tests/                    Test suites
  docs/library/             MCP/Barsa operational map (contexts, skills, agents, bundles, projects)
  docs/cheatsheet/          Interactive cheatsheet + operational map database and JSON export
```

## DOTFILES_ROOT Resolution

`DOTFILES_ROOT` is resolved in two places:

1. **Zsh (runtime)**: `zshenv.zsh` walks up from the symlink target to find a `VERSION` file, then exports `DOTFILES_ROOT`.
2. **Bash (install)**: `install.sh` uses `BASH_SOURCE[0]` to find the repo root.

## Profiles

Profiles map to component lists. Components map to installation steps. Steps map to functions in `install.sh`.

```
profiles.conf -> components -> COMPONENT_STEPS -> install.sh functions
```

## Manifest Format

All manifests use pipe-delimited, comment-friendly, shell-parseable format:

```
# field1|field2|field3|field4
value1|value2|value3|value4
```

Dependencies: none beyond Bash 4+. No gum, fzf, Python, or Node required for installation.

## Key Design Decisions

- Secrets in `~/.zshenv.local` (gitignored), never in tracked files
- `direnv hook` kept eager (needs directory change detection)
- All AI calls go through `_ai_9router_request` (no direct curl)
- Platform-specific code isolated in separate files, loaded conditionally
- No network calls during Zsh startup
- `typeset -U path` prevents PATH duplicates
- Tmux prefix: `Ctrl+a` (not `Ctrl+b`)
- FZF setup: multi-path loader for cross-distro portability
