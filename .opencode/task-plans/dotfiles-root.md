# Task Plan: DOTFILES_ROOT

## ID: dotfiles-root
## Classification: refactoring
## Status: in_progress
## Approval: explicit (user approved)

## Objective
Remove all hardcoded `$HOME/minhas_configs_zsh` references. Establish `DOTFILES_ROOT` as single canonical root.

## Scope
- `zshenv.zsh`, `zshrc.zsh`, `zsh_functions.zsh`, `zsh_aliases.zsh`
- `zsh_functions_platform.zsh`, `zsh_functions_common.zsh`
- `install.sh`, `bootstrap/cli.sh`
- New test file: `tests/test-dotfiles-root.sh`

## Exclusions
- No file moves, no renames, no repo rename
- No alias/function behavioral changes
- No AI, FZF, Tmux, bootstrap package changes
- No version bump

## Microincrements

### 1. zshenv.zsh — define DOTFILES_ROOT
- Add `_df_resolve_dotfiles_root` helper
- Export `DOTFILES_ROOT` using `${0:A:h}` (Zsh real-path)
- Validate: must contain `zshenv.zsh` and `zshrc.zsh`
- Fail with clear message if invalid

### 2. install.sh — compute and export DOTFILES_ROOT
- Resolve from `BASH_SOURCE[0]` using `cd + pwd -P`
- Export for child processes
- Remove any `$HOME/minhas_configs_zsh` references

### 3. bootstrap/cli.sh — reuse DOTFILES_ROOT
- Use `$DOTFILES_ROOT` if already set
- Only compute if not set (standalone execution)

### 4. Zsh loaders — use $DOTFILES_ROOT
- `zsh_functions.zsh`: replace `$HOME/minhas_configs_zsh` with `$DOTFILES_ROOT`
- `zsh_aliases.zsh`: same
- `zsh_functions_platform.zsh`: same
- `zsh_functions_common.zsh`: `zcompile_configs()` uses `$DOTFILES_ROOT`

### 5. zshrc.zsh — update comments only

### 6. Tests
- `tests/test-dotfiles-root.sh`: resolution, hardcode absence, symlink, renamed repo

### 7. Validation
- zsh -n, bash -n, full suite, git diff --check
- Real env: renamed repo + temp HOME

## Evidence
- [ ] zsh -n clean
- [ ] bash -n clean
- [ ] All tests pass
- [ ] No `minhas_configs_zsh` in executable code
- [ ] Renamed repo works
- [ ] ai-health works
- [ ] review --cached works
- [ ] gct works
- [ ] install.sh --dry-run works
