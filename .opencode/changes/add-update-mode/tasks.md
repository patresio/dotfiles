# Tasks: Add Update Mode

## Overview

Add `--update` flag to the dotfiles installer to enable automatic updates of all installed tools.

## Task 1: Add CLI Flag

**Objective**: Add `--update` flag to CLI argument parsing

**Files to modify**:
- `bootstrap/cli.sh`

**Changes**:
1. Add `CLI_UPDATE=false` variable initialization
2. Add `--update` case in argument parser
3. Add `--update` to help text

**Validation**:
- Run `./install.sh --help` and verify `--update` appears
- Run `./install.sh --dry-run --update` and verify no errors

## Task 2: Modify `_install_tool` Function

**Objective**: Add update path for cargo-based tools

**Files to modify**:
- `install.sh`

**Changes**:
1. Add `UPDATE_MODE` variable (set from `CLI_UPDATE`)
2. Modify `_install_tool` to check `UPDATE_MODE`
3. When `UPDATE_MODE=true` and tool exists, run `cargo install --locked --force`
4. Add dry-run logging

**Current code** (lines 779-787):
```bash
_install_tool() {
  local bin="$1" crate="$2" pkg="${3:-$1}"
  command -v "$bin" >/dev/null 2>&1 && return
  install_pkg "$pkg" 2>/dev/null || true
  command -v "$bin" >/dev/null 2>&1 && return
  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    run_cmd "cargo install '$crate'" || log_warn "Falha ao instalar $bin via cargo."
  fi
}
```

**New code**:
```bash
_install_tool() {
  local bin="$1" crate="$2" pkg="${3:-$1}"
  if command -v "$bin" >/dev/null 2>&1; then
    if [[ "$UPDATE_MODE" == true ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        log_info "[dry-run] Atualizaria: $bin via cargo"
        return 0
      fi
      if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
        log_info "Atualizando $bin via cargo..."
        run_cmd "cargo install --locked --force '$crate'" || log_warn "Falha ao atualizar $bin via cargo."
      fi
    fi
    return 0
  fi
  install_pkg "$pkg" 2>/dev/null || true
  command -v "$bin" >/dev/null 2>&1 && return
  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    run_cmd "cargo install --locked '$crate'" || log_warn "Falha ao instalar $bin via cargo."
  fi
}
```

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: dust via cargo"
- Run `./install.sh --profile desktop --update` and verify dust is updated

## Task 3: Modify `cargo_install_tool_if_missing`

**Objective**: Add update path for starship, zoxide, eza, delta, stylua, tree-sitter

**Files to modify**:
- `install.sh`

**Changes**:
1. Modify function to check `UPDATE_MODE`
2. When `UPDATE_MODE=true`, run `cargo install --locked --force`

**Current code** (lines 417-434):
```bash
cargo_install_tool_if_missing() {
  local bin_name="$1" crate_name="$2"
  command -v "$bin_name" >/dev/null 2>&1 && return
  if [[ "$SKIP_CARGO" == true ]]; then return; fi
  if ! command -v cargo >/dev/null 2>&1; then return; fi
  run_cmd "cargo install --locked '$crate_name'"
}
```

**New code**:
```bash
cargo_install_tool_if_missing() {
  local bin_name="$1" crate_name="$2"
  if command -v "$bin_name" >/dev/null 2>&1; then
    if [[ "$UPDATE_MODE" == true ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        log_info "[dry-run] Atualizaria: $bin_name via cargo"
        return 0
      fi
      if [[ "$SKIP_CARGO" == true ]]; then return; fi
      if ! command -v cargo >/dev/null 2>&1; then return; fi
      log_info "Atualizando $bin_name via cargo..."
      run_cmd "cargo install --locked --force '$crate_name'" || log_warn "Falha ao atualizar $bin_name via cargo."
    fi
    return 0
  fi
  if [[ "$SKIP_CARGO" == true ]]; then return; fi
  if ! command -v cargo >/dev/null 2>&1; then return; fi
  run_cmd "cargo install --locked '$crate_name'"
}
```

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: starship via cargo"

## Task 4: Modify `go_install_tool_if_missing`

**Objective**: Add update path for go-based tools

**Files to modify**:
- `install.sh`

**Changes**:
1. Modify function to check `UPDATE_MODE`
2. When `UPDATE_MODE=true`, re-run `go install`

**Current code** (lines 454-467):
```bash
go_install_tool_if_missing() {
  local bin_name="$1" package_name="$2"
  command -v "$bin_name" >/dev/null 2>&1 && return
  if ! command -v go >/dev/null 2>&1; then return; fi
  run_cmd "go install '$package_name'"
}
```

**New code**:
```bash
go_install_tool_if_missing() {
  local bin_name="$1" package_name="$2"
  if command -v "$bin_name" >/dev/null 2>&1; then
    if [[ "$UPDATE_MODE" == true ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        log_info "[dry-run] Atualizaria: $bin_name via go"
        return 0
      fi
      if ! command -v go >/dev/null 2>&1; then return; fi
      log_info "Atualizando $bin_name via go..."
      run_cmd "go install '$package_name'" || log_warn "Falha ao atualizar $bin_name via go."
    fi
    return 0
  fi
  if ! command -v go >/dev/null 2>&1; then return; fi
  run_cmd "go install '$package_name'"
}
```

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: lazygit via go"

## Task 5: Modify NPM Install Functions

**Objective**: Add update path for npm-based tools

**Files to modify**:
- `install.sh`

**Changes**:
1. Modify `install_ghgrab` to check `UPDATE_MODE`
2. Modify `install_ai_clis` to check `UPDATE_MODE`
3. When `UPDATE_MODE=true`, re-run `npm install -g`

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: opencode via npm"

## Task 6: Modify Git Clone Functions

**Objective**: Add update path for git-based tools

**Files to modify**:
- `install.sh`

**Changes**:
1. Modify `install_zinit` to check `UPDATE_MODE`
2. Modify TPM installation to check `UPDATE_MODE`
3. When `UPDATE_MODE=true`, run `git pull --ff-only`

**Current code** (lines 847-859):
```bash
install_zinit() {
  local zinit_dir="$HOME_DIR/.local/share/zinit/zinit.git"
  if [[ -f "$zinit_dir/zinit.zsh" ]]; then
    log_info "zinit já instalado."
    return
  fi
  log_info "Instalando zinit..."
  run_cmd "mkdir -p '$(dirname "$zinit_dir")'"
  run_cmd "git clone https://github.com/zdharma-continuum/zinit.git '$zinit_dir'"
  log_success "zinit instalado."
}
```

**New code**:
```bash
install_zinit() {
  local zinit_dir="$HOME_DIR/.local/share/zinit/zinit.git"
  if [[ -f "$zinit_dir/zinit.zsh" ]]; then
    if [[ "$UPDATE_MODE" == true ]]; then
      if [[ "$DRY_RUN" == true ]]; then
        log_info "[dry-run] Atualizaria: zinit via git pull"
        return 0
      fi
      log_info "Atualizando zinit..."
      run_cmd "git -C '$zinit_dir' pull --ff-only" || log_warn "Falha ao atualizar zinit."
    fi
    return
  fi
  log_info "Instalando zinit..."
  run_cmd "mkdir -p '$(dirname "$zinit_dir")'"
  run_cmd "git clone https://github.com/zdharma-continuum/zinit.git '$zinit_dir'"
  log_success "zinit instalado."
}
```

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: zinit via git pull"

## Task 7: Modify Official Script Functions

**Objective**: Add update path for mise, uv, herdr

**Files to modify**:
- `install.sh`

**Changes**:
1. Modify `install_mise` to check `UPDATE_MODE`
2. Modify `install_uv` to check `UPDATE_MODE`
3. Modify `install_herdr` to check `UPDATE_MODE`
4. When `UPDATE_MODE=true`, re-run official install scripts

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify logs show "[dry-run] Atualizaria: mise via official script"

## Task 8: Add Main Update Orchestration

**Objective**: Add main update logic that calls individual update functions

**Files to modify**:
- `install.sh`

**Changes**:
1. Add `UPDATE_MODE` variable initialization
2. Add main update orchestration function
3. Call update functions based on active components

**New function**:
```bash
update_tools() {
  log_info "Modo update: verificando atualizações..."
  
  # Update cargo tools
  if [[ "$SKIP_CARGO" != true ]] && command -v cargo >/dev/null 2>&1; then
    log_info "Atualizando ferramentas cargo..."
    _install_tool dust du-dust dust
    _install_tool duf duf duf
    # ... etc
  fi
  
  # Update go tools
  if command -v go >/dev/null 2>&1; then
    log_info "Atualizando ferramentas go..."
    go_install_tool_if_missing lazygit github.com/jesseduffield/lazygit@latest
    # ... etc
  fi
  
  # Update npm tools
  if command -v npm >/dev/null 2>&1; then
    log_info "Atualizando ferramentas npm..."
    run_cmd "npm install -g opencode-ai"
    # ... etc
  fi
  
  # Update git clones
  install_zinit
  # ... TPM
  
  # Update official scripts
  install_mise
  install_uv
  install_herdr
  
  log_success "Atualizações concluídas."
}
```

**Validation**:
- Run `./install.sh --profile desktop --dry-run --update` and verify all tools show update logs

## Task 9: Update CLI Help Text

**Objective**: Document the new `--update` flag

**Files to modify**:
- `bootstrap/cli.sh`

**Changes**:
1. Add `--update` to help text
2. Update usage examples

**Validation**:
- Run `./install.sh --help` and verify `--update` is documented

## Task 10: Add Tests

**Objective**: Add tests for update mode

**Files to modify**:
- `tests/test-install-update.sh` (new file)

**Changes**:
1. Test that `--update` flag is recognized
2. Test that `--dry-run --update` shows update logs
3. Test that update mode doesn't run in install mode

**Validation**:
- Run `bash tests/test-install-update.sh` and verify all tests pass

## Task 11: Update Documentation

**Objective**: Document update mode in README and CHEATSHEET

**Files to modify**:
- `README.md`
- `CHEATSHEET.md`

**Changes**:
1. Add `--update` flag to installation section
2. Add update examples

**Validation**:
- Review documentation for accuracy
