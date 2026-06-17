# Repository Guidelines

## Project Structure & Module Organization
This repository is a modular Zsh setup plus terminal tooling. Core entry points are `zshenv.zsh`, `zshrc.zsh`, `zsh_aliases.zsh`, and `zsh_functions.zsh`. Shared behavior lives in `zsh_aliases_common.zsh` and `zsh_functions_common.zsh`; distro-specific overrides live in files such as `zsh_aliases_arch.zsh` or `zsh_functions_pkg_debian.zsh`. Terminal app configs live at the root (`starship.toml`, `alacritty.toml`, `.tmux.conf`). User-facing docs are `README.md`, `CHEATSHEET.md`, and `COMPATIBILIDADE_DISTROS.md`.

## Build, Test, and Development Commands
Use the installer for a full bootstrap:

```bash
./install.sh --yes
./install.sh --dry --yes
```

`--dry` previews package installs, symlinks, and backups without changing the system. For day-to-day iteration, reload shell code with `zshreload`; use `exec zsh` after changing environment variables or `PATH`. Rebuild compiled Zsh files with `zcompile_configs` when you need to refresh `.zwc` artifacts manually.

## Coding Style & Naming Conventions
Shell files use compact Bash/Zsh style with lowercase snake-case function names such as `pkg_install` and short aliases such as `gct`. Keep new modules in the existing `zsh_aliases_*` / `zsh_functions_*` naming scheme. Match current formatting: short functions, 2-space indentation inside blocks, and brief comments only where behavior is not obvious. Prefer portable shell patterns and guard optional commands with `command -v` checks.

## Testing Guidelines
Validate changes with automated tests and syntax checks:

```bash
bash tests/run-tests.sh
zsh -n zshrc.zsh zshenv.zsh zsh_functions*.zsh zsh_aliases*.zsh
./install.sh --dry --yes
zshreload
```

If you touch distro-specific loaders, test the fallback path and the targeted profile. When adding dynamic `source` logic, keep ShellCheck suppressions narrow and justified.

## Commit & Pull Request Guidelines
Recent history follows conventional prefixes: `feat:`, `fix:`, `docs:`, `refactor:`, and `chore:`. Keep commit subjects short, imperative, and scoped to one change. For pull requests, include: what changed, why it changed, how you verified it, and any distro-specific impact. Add screenshots only for visual config changes such as prompt, Alacritty, or tmux appearance.

## Configuration & Safety Notes
Do not commit machine-local secrets; use `zshenv.local.example` as the template for local overrides. Avoid editing generated `.zwc` files directly; update the matching `.zsh` source and recompile.
