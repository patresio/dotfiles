# Repository Guidelines

## Project Structure & Module Organization
This is a modular dotfiles repo with a component/profile installer, not a flat dotfiles dump. Source files live under `shell/zsh/`, not at the repo root. The installer symlinks them to `$HOME`.

**Real directory layout:**
```
shell/zsh/              Zsh source (aliases, functions, loaders, config)
shell/zsh/loaders/      Dynamic loader scripts (aliases.zsh, functions.zsh, platform.zsh)
shell/zsh/aliases/      Common + platform-specific alias files
shell/zsh/functions/    Common + domain-specific function files (git, docker, ai, extra)
shell/zsh/functions/packages/   Per-distro package manager wrappers
terminal/               Tmux, FZF, Starship, Alacritty configs
editors/nvim/           LazyVim config (symlinked to ~/.config/nvim)
manifests/              Declarative installer data (profiles, components, packages, links)
bootstrap/              Installer modules (detect, cli, profiles, components, packages, plan, ui)
tests/                  Bash test suites discovered by tests/run-tests.sh
```

**Key distinction:** Files like `starship.toml` and `.tmux.conf` are NOT at the repo root. They are at `terminal/starship/starship.toml` and `terminal/tmux/tmux.conf`. The symlinks in `manifests/links.conf` map them to `$HOME`. Alacritty has platform-specific configs: `terminal/alacritty/alacritty.toml` (Linux native) and `terminal/alacritty/alacritty-wsl.toml` (WSL with `wsl.exe`).

## Build, Test, and Development Commands

```bash
./install.sh --profile desktop --dry-run --yes  # Preview install (safe, no changes)
./install.sh --profile desktop --yes            # Full install
./install.sh --yes --skip-packages              # Skip package installation
./install.sh --yes --skip-cargo                 # Skip cargo bootstrap
./install.sh --profile desktop --dry-run        # Profile-specific dry run
```

**Reload after changes:**
- Aliases/functions changed → `zshreload`
- PATH, env vars, secrets changed → `exec zsh`
- Tmux config → `Prefix + r` or `tmux source-file .tmux.conf`

**Validation (run in this order):**
```bash
bash tests/run-tests.sh                                                    # All Bash test suites
zsh -n shell/zsh/zshenv.zsh shell/zsh/zshrc.zsh shell/zsh/aliases/common.zsh shell/zsh/functions/common.zsh shell/zsh/functions/ssh.zsh  # Syntax check changed files
./install.sh --profile desktop --dry-run --yes                              # Installer dry run
```

**Neovim validation:**
```bash
nvim --headless '+Lazy! sync' '+qa'
nvim --headless '+checkhealth' '+qa'
stylua editors/nvim/lua
```

## Architecture: How It Fits Together

### Installer (`install.sh`)
1. Sources 7 bootstrap modules from `bootstrap/`
2. Detects distro/package-manager via `/etc/os-release`
3. Reads `manifests/profiles.conf` → resolves components from `manifests/components.conf`
4. Resolves per-platform packages from `manifests/packages.conf`
5. Generates and executes an installation plan
6. Creates symlinks defined in `manifests/links.conf` (29 entries)
7. Bootstraps Zinit, TPM, cargo, mise, and optional AI CLIs
8. Compiles Zsh files to `.zwc` for startup performance

### Zsh Loading Order (`zshrc.zsh`)
The loading order matters — plugins must load before functions that depend on them:
1. Zinit plugin manager
2. FZF (before functions/aliases that reference fzf widgets)
3. Zoxide
4. Platform detection (`~/.zsh_functions_platform`)
5. Aliases (`~/.zsh_aliases`)
6. Functions (`~/.zsh_functions`, `_git`, `_docker`, `_ssh`, `_extra`, `_ai`, `_ai_9router`)
7. Starship prompt
8. Fast-syntax-highlighting (must be last — hooks edit widgets)

### Platform/Distro System
- `shell/zsh/loaders/platform.zsh` detects distro, sets `DOTFILES_DISTRO_PROFILE` (arch|debian|fedora|suse|generic)
- Loaders in `shell/zsh/loaders/aliases.zsh` and `functions.zsh` auto-source common + distro-specific files
- Package wrappers live in `shell/zsh/functions/packages/{arch,debian,fedora,suse,common}.zsh`
- Helper functions: `df_has()`, `df_is_wsl()`, `df_sudo()`, `df_cmd_fd()`, `df_cmd_bat()`

### Profiles
| Profile | Components |
|---------|-----------|
| desktop | zsh, git, starship, fzf, tmux, ghostty, nvim, mise, zoxide, direnv, lazygit, ai, scripts |
| server | zsh, git, starship, fzf, tmux, mise, zoxide, scripts |
| wsl | zsh, git, starship, fzf, tmux, nvim, mise, zoxide, direnv, ai, scripts, wsl-extras |
| minimal | zsh, git |

## Coding Style & Naming Conventions
- Shell files use compact Bash/Zsh style with lowercase snake-case function names (e.g., `pkg_install`)
- Short aliases: `gct`, `gs`, `gnewb`, `dstartch`
- 2-space indentation inside blocks; brief comments only where behavior is non-obvious
- New modules: add to `shell/zsh/aliases/` or `shell/zsh/functions/` following the `common.zsh` / `platform/` split
- Guard optional commands with `command -v` checks
- Prefer portable shell patterns; avoid bashisms in zsh files unless intentional

## Testing Guidelines
- Tests are bash scripts in `tests/` — no framework, just `set -euo pipefail`
- Run all: `bash tests/run-tests.sh`
- Run one: `bash tests/test-zsh-syntax.sh`
- Tests validate: syntax, no tracked secrets, no exports in zshrc, bootstrap audit, installer behavior
- The bootstrap audit (`test-bootstrap-audit.sh`) runs 204 checks across 15 sections
- If you touch distro-specific loaders, test the fallback path and the targeted profile

## Commit & Pull Request Guidelines
- Conventional prefixes: `feat:`, `fix:`, `docs:`, `refactor:`, `chore:`
- Commit subjects: short, imperative, scoped to one change
- PRs include: what changed, why, how verified, distro-specific impact
- Screenshots only for visual config changes (prompt, Alacritty, tmux)

## Configuration & Safety Notes
- **Secrets:** Never commit API keys. Use `zshenv.local.example` as template → `~/.zshenv.local`
- **Compiled files:** Never edit `.zwc` files. Edit the `.zsh` source, then recompile with `zcompile_configs`
- **DOTFILES_ROOT:** Resolved by walking up from `~/.zshenv` symlink to `VERSION` marker. Works regardless of clone location.
- **Idempotent installer:** Safe to re-run. Symlinks skip if already correct; backups created only when overwriting.
- **Root guard:** Installer refuses to run as root unless `DOTFILES_ALLOW_ROOT=1` is set.

## Quick Reference
| Task | Command |
|------|---------|
| Syntax check all Zsh | `zsh -n shell/zsh/zshenv.zsh shell/zsh/zshrc.zsh` |
| Syntax check one file | `zsh -n <file>` |
| Full test suite | `bash tests/run-tests.sh` |
| Dry run | `./install.sh --profile desktop --dry-run --yes` |
| Reload aliases | `zshreload` |
| Reload env | `exec zsh` |
| Recompile .zwc | `zcompile_configs` |
| Validate installer | `./install.sh --profile desktop --dry-run` |

## Existing Instruction Files
- `CLAUDE.md` — detailed architecture for Claude Code sessions (Neovim layout, installation flow, secrets)
- `README.md` — user-facing docs, profiles, quick-start
- `CHEATSHEET.md` — command reference (106 commands)
- `COMPATIBILIDADE_DISTROS.md` — per-distro compatibility matrix

Workspace operacional: consulte `agents/workspace/docs/guia-operacional.md` e o índice `docs/README.md`; evidências da consolidação local em `agents/workspace/docs/ws-002.md`.
