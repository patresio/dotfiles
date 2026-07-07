#!/usr/bin/env bash
# Teste: install.sh integração com bootstrap
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

PASS=0 FAIL=0

assert() {
  local desc="$1" cond="$2"
  if [[ "$cond" == "true" ]]; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "FALHA: $desc"
    FAIL=$((FAIL+1))
  fi
}

# --- Test 1: install.sh contém DOTFILES_ROOT ---
grep -q 'DOTFILES_ROOT=' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh define DOTFILES_ROOT" "$c"

# --- Test 2: install.sh contém DOTFILES_VERSION ---
grep -q 'DOTFILES_VERSION=' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh define DOTFILES_VERSION" "$c"

# --- Test 3: install.sh sourceia bootstrap modules ---
grep -q 'bootstrap/detect.sh' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh sourceia detect.sh" "$c"

grep -q 'bootstrap/profiles.sh' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh sourceia profiles.sh" "$c"

grep -q 'bootstrap/ui.sh' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh sourceia ui.sh" "$c"

grep -q 'bootstrap/cli.sh' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh sourceia cli.sh" "$c"

# --- Test 4: install.sh usa cli_parse ---
grep -q 'cli_parse' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh usa cli_parse" "$c"

# --- Test 5: install.sh usa cli_resolve_profile ---
grep -q 'cli_resolve_profile' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh usa cli_resolve_profile" "$c"

# --- Test 6: install.sh usa print_splash ---
grep -q 'print_splash' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh usa print_splash" "$c"

# --- Test 7: install.sh usa ui_system_info ---
grep -q 'ui_system_info' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh usa ui_system_info" "$c"

# --- Test 8: install.sh usa ui_profile_summary ---
grep -q 'ui_profile_summary' "$REPO_DIR/install.sh" && c=true || c=false
assert "install.sh usa ui_profile_summary" "$c"

# --- Test 9: --version funciona ---
output=$(bash "$REPO_DIR/install.sh" --version 2>&1)
if [[ "$output" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "OK: --version mostra $output"
  PASS=$((PASS+1))
else
  echo "FALHA: --version output='$output'"
  FAIL=$((FAIL+1))
fi

# --- Test 10: --list funciona ---
output=$(bash "$REPO_DIR/install.sh" --list 2>&1)
if echo "$output" | grep -q "Perfis:" && echo "$output" | grep -q "desktop"; then
  echo "OK: --list mostra perfis"
  PASS=$((PASS+1))
else
  echo "FALHA: --list não mostra perfis"
  FAIL=$((FAIL+1))
fi

# --- Test 11: --help funciona ---
output=$(bash "$REPO_DIR/install.sh" --help 2>&1)
if echo "$output" | grep -q "Uso:" && echo "$output" | grep -q "\-\-profile"; then
  echo "OK: --help mostra ajuda atualizada"
  PASS=$((PASS+1))
else
  echo "FALHA: --help não mostra ajuda"
  FAIL=$((FAIL+1))
fi

# --- Test 12: --dry sem profile não bloqueia ---
(
  set +e
  output=$(bash "$REPO_DIR/install.sh" --dry 2>&1)
  rc=$?
  if [[ "$rc" -ne 0 ]] && echo "$output" | grep -q "requer --profile"; then
    echo "OK: --dry sem profile bloqueia corretamente"
  else
    echo "FALHA: --dry sem profile não bloqueou"
    exit 1
  fi
)

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
