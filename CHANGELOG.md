# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed
- Review, security and UI audit run in parallel; only concrete harm goes back for correction, the rest is listed as warnings.
- Every UI change is audited with the unslop skill before QA.
- Jev judges the real diff against the request; security and QA run in proportion to the change; unfinished verification survives a new message. `--pi-only --activate` now activates.

- Pi runs review, security, QA and Jev automatically after a change, sending failures back for correction; no commands needed.

### Added
- Alacritty cross-platform support: separate configs for Linux native and WSL (`terminal/alacritty/`)
- Alacritty added as declarative component in `components.conf` and `profiles.conf`

### Changed
- JEV is again only a decision component: `jev-decide evaluate` asks the TypeSafe Jev model once per delivery checkpoint and returns ACCEPT, CONTINUE or ESCALATE with findings and probabilities; `jev-run start` is now a small LangGraph implement/verify/evaluate repair loop without publication. Removed: JEV hooks, demand/evidence state, delivery and push gates, review receipts, remote facts, Pi auto-continuation and the previous publishing orchestrator (the `docs-*`, `event` and `queue` commands remain). This supersedes the deterministic JEV described below
- Workspace: one canonical skill set (`agents/skills`, 14 skills), five Pi agents declaring their core skills, a deterministic JEV (hooks record edits and evidence; the delivery gate and independent review receipts stay mandatory), documents execute on request without a separate approval step
- Alacritty symlink moved from hardcoded in `install.sh` to platform-aware `install_alacritty` function
- Alacritty config moved from repo root to `terminal/alacritty/`

### Removed
- Workspace consolidation: model-based JEV decision layer (17 shadow contracts, judge loop, retrieval, router), `jev-consult`, per-document approval ritual (`docs-approve`), seven overlapping Pi agents, 20 duplicated or overlapping skills (including the eight identical copies under `agents/workspace/claude/skills`), Pi prompts, the `agent-lean` profile consumers, Neon/typesafe plugins and obsolete status documents
- Hardcoded `alacritty.toml` from repo root (replaced by `terminal/alacritty/alacritty.toml` + `alacritty-wsl.toml`)

## [0.9.0] - 2026-06-18

### Added

- **Modular architecture**: shell/, terminal/, editors/, manifests/, bootstrap/, tests/
- **Declarative bootstrap**: components.conf, profiles.conf, packages.conf, links.conf
- **4 profiles**: desktop (13 components), server (8), wsl (12), minimal (2)
- **14 components**: zsh, git, starship, fzf, tmux, ghostty, nvim, mise, zoxide, direnv, lazygit, ai, scripts, wsl-extras
- **Multiplatform support**: Arch (validated), Fedora, Debian, openSUSE (simulated), WSL
- **DOTFILES_ROOT**: resolves by walking up to VERSION marker, supports any clone name
- **Dry-run mode**: `./install.sh --profile desktop --dry-run` previews without changes
- **Idempotent installer**: safe to run multiple times, skips correct symlinks
- **Symlink management**: 29 entries via links.conf, automatic backups
- **Interactive installer**: profile selection, confirmation prompts, system detection
- **Zsh**: zinit plugin manager, completions, syntax highlighting, autosuggestions
- **Starship**: custom modules (docker_project, ssh_origin), neon_storm palette
- **FZF**: adaptive colors, multi-path loader, file/directory/history search
- **Tmux**: prefix C-a, vi mode, TPM plugins (resurrect, continuum, yank, vim-tmux-navigator)
- **Neovim**: LazyVim v0.12.3, 56 plugins, 28 extras, pyright LSP
- **Git helpers**: gct (AI commits), gnewb, gdone, gcob, greset, gclni
- **AI functions**: ask, explain, review via 9Router API
- **Docker helpers**: dstartch, dexin, dcleanall with FZF selection
- **System helpers**: sysupdate, cleanup, zshreload
- **Secrets management**: ~/.zshenv.local (gitignored), zshenv.local.example template
- **Documentation**: architecture, installation, profiles, platforms, components, secrets, commands, updating, rollback, troubleshooting
- **Interactive cheatsheet**: offline HTML with search, filter, copy, keyboard nav
- **Comprehensive test suite**: 45 suites, 314+ tests, all passing
- **Bootstrap audit**: 204 checks across 15 sections

### Changed

- Repository renamed from `minhas_configs_zsh` to `dotfiles`
- Removed hardcoded credentials from zshenv.zsh
- Removed OMZ git/grep plugins (covered by own aliases)
- Replaced `eval` in ask() with clipboard + history on confirmation
- Replaced `trap RETURN` with Zsh `always` blocks for temp cleanup
- Standardized all AI calls through `_ai_9router_request`
- Restored POSIX `tr` (removed alias override)
- Removed compiled `.zwc` artifacts from version control
- Replaced hardcoded repository paths with `$DOTFILES_ROOT`

### Fixed

- Fixed gct to handle staged paths and UTF-8 safely
- Fixed 9Router response parsing (JSON, SSE, hybrid formats)
- Fixed 9Router timeout per operation (review=120s, gct=60s, health=10s)
- Fixed FZF FZF_CTRL_T_OPTS variable expansion
- Fixed zcompile_configs to compile shell/zsh/**/*.zsh
- Fixed FZF setup.zsh multi-path loader for cross-distro
- Fixed 4 dead links.conf entries for deleted platform function files
- Fixed install.sh to resolve DOTFILES_ROOT via BASH_SOURCE[0]
- Fixed loaders to use $DOTFILES_ROOT instead of hardcoded paths

### Security

- Secrets in ~/.zshenv.local (never versioned)
- No API keys in logs, README, or tracked files
- No network calls during Zsh startup
- Cleanup requires typed "sim" confirmation
- greset requires typed "RESET" confirmation
- AI commands authenticated via 9Router API key

### Known Limitations

- Fedora/CachyOS not yet validated on clean real machine
- Ghostty terminal not yet configured (planned for post-install)
- Some package strategies require network access
- 9Router depends on local private configuration
- Neovim may download plugins/LSPs on first run
- TPM/Zinit may download plugins on first run
- Graphical clipboard may not exist in server/SSH environments
- Final validation depends on target machine environment
