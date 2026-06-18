#!/usr/bin/env bash
# Teste: bootstrap/cli.sh — parse de argumentos
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Carrega dependências (apenas para testes que NÃO chamam cli_parse com exit)
source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"
source "$REPO_DIR/bootstrap/ui.sh"
source "$REPO_DIR/bootstrap/cli.sh"

PASS=0 FAIL=0

assert_eq() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "FALHA: $desc (esperado='$expected' atual='$actual')"
    FAIL=$((FAIL+1))
  fi
}

# --- Test 1: Default values ---
cli_init
assert_eq "DRY_RUN default=false" "false" "$CLI_DRY_RUN"
assert_eq "YES default=false" "false" "$CLI_YES"
assert_eq "PROFILE default=vazio" "" "$CLI_PROFILE"
assert_eq "LIST default=false" "false" "$CLI_LIST"
assert_eq "VERSION default=false" "false" "$CLI_VERSION"
assert_eq "SKIP_PACKAGES default=false" "false" "$CLI_SKIP_PACKAGES"
assert_eq "SKIP_CARGO default=false" "false" "$CLI_SKIP_CARGO"

# --- Test 2: --dry ---
cli_init
cli_parse --dry 2>/dev/null || true
assert_eq "--dry set DRY_RUN=true" "true" "$CLI_DRY_RUN"

# --- Test 3: --yes ---
cli_init
cli_parse --yes 2>/dev/null || true
assert_eq "--yes set YES=true" "true" "$CLI_YES"

# --- Test 4: --profile ---
cli_init
cli_parse --profile desktop 2>/dev/null || true
assert_eq "--profile set PROFILE=desktop" "desktop" "$CLI_PROFILE"

# --- Test 5: --skip-packages ---
cli_init
cli_parse --skip-packages 2>/dev/null || true
assert_eq "--skip-packages set SKIP_PACKAGES=true" "true" "$CLI_SKIP_PACKAGES"

# --- Test 6: --skip-cargo ---
cli_init
cli_parse --skip-cargo 2>/dev/null || true
assert_eq "--skip-cargo set SKIP_CARGO=true" "true" "$CLI_SKIP_CARGO"

# --- Test 7: Flag abbreviations ---
cli_init
cli_parse -y --dry 2>/dev/null || true
assert_eq "-y --dry combina flags" "true" "$CLI_YES"
assert_eq "-y --dry combina dry" "true" "$CLI_DRY_RUN"

# --- Test 8: --version (exit 0 em subshell separado) ---
if bash -c "
  source '$REPO_DIR/bootstrap/detect.sh' && detect_load >/dev/null 2>&1
  source '$REPO_DIR/bootstrap/profiles.sh' && profiles_load '$REPO_DIR'
  source '$REPO_DIR/bootstrap/ui.sh'
  source '$REPO_DIR/bootstrap/cli.sh'
  DOTFILES_VERSION=0.1.0 cli_parse --version
" 2>/dev/null; then
  echo "OK: --version sai com 0"
  PASS=$((PASS+1))
else
  echo "FALHA: --version não sai com 0"
  FAIL=$((FAIL+1))
fi

# --- Test 9: --help (exit 0 em subshell separado) ---
if bash -c "
  source '$REPO_DIR/bootstrap/detect.sh' && detect_load >/dev/null 2>&1
  source '$REPO_DIR/bootstrap/profiles.sh' && profiles_load '$REPO_DIR'
  source '$REPO_DIR/bootstrap/ui.sh'
  source '$REPO_DIR/bootstrap/cli.sh'
  DETECT_COLOR=false cli_parse --help
" 2>/dev/null; then
  echo "OK: --help sai com 0"
  PASS=$((PASS+1))
else
  echo "FALHA: --help não sai com 0"
  FAIL=$((FAIL+1))
fi

# --- Test 10: Opção inválida sai com erro ---
if bash -c "
  source '$REPO_DIR/bootstrap/detect.sh' && detect_load >/dev/null 2>&1
  source '$REPO_DIR/bootstrap/profiles.sh' && profiles_load '$REPO_DIR'
  source '$REPO_DIR/bootstrap/ui.sh'
  source '$REPO_DIR/bootstrap/cli.sh'
  DETECT_COLOR=false cli_parse --invalid-flag
" 2>/dev/null; then
  echo "FALHA: opção inválida não retornou erro"
  FAIL=$((FAIL+1))
else
  echo "OK: opção inválida retorna erro"
  PASS=$((PASS+1))
fi

# --- Test 11: --list ---
(
  output=$(DOTFILES_VERSION=0.1.0 DETECT_COLOR=false cli_parse --list 2>&1)
  if echo "$output" | grep -q "Perfis:" && echo "$output" | grep -q "Componentes:"; then
    echo "OK: --list mostra perfis e componentes"
  else
    echo "FALHA: --list output incompleto"
    exit 1
  fi
)

# --- Test 12: --profile sem valor ---
if bash -c "
  source '$REPO_DIR/bootstrap/detect.sh' && detect_load >/dev/null 2>&1
  source '$REPO_DIR/bootstrap/profiles.sh' && profiles_load '$REPO_DIR'
  source '$REPO_DIR/bootstrap/ui.sh'
  source '$REPO_DIR/bootstrap/cli.sh'
  DETECT_COLOR=false cli_parse --profile
" 2>/dev/null; then
  echo "FALHA: --profile sem valor não retornou erro"
  FAIL=$((FAIL+1))
else
  echo "OK: --profile sem valor retorna erro"
  PASS=$((PASS+1))
fi

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
