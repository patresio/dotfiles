#!/usr/bin/env bash
# Teste: bootstrap/ui.sh — mensagens e helpers
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"
source "$REPO_DIR/bootstrap/ui.sh"

PASS=0 FAIL=0

assert_contains() {
  local desc="$1" haystack="$2" needle="$3"
  if echo "$haystack" | grep -q "$needle"; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "FALHA: $desc (não encontrou '$needle')"
    FAIL=$((FAIL+1))
  fi
}

# --- Test 1: ui_banner produz saída ---
output=$(ui_banner 2>&1)
assert_contains "ui_banner contém ASCII" "$output" "dotfiles"

# --- Test 2: ui_system_info produz saída ---
output=$(ui_system_info 2>&1)
assert_contains "ui_system_info contém Platform" "$output" "Platform"

# --- Test 3: ui_profile_summary ---
profiles_resolve "desktop" > /dev/null 2>&1
output=$(ui_profile_summary 2>&1)
assert_contains "ui_profile_summary contém perfil" "$output" "Perfil"

# --- Test 4: ui_separator ---
output=$(ui_separator 2>&1)
assert_contains "ui_separator produz linha" "$output" "─"

# --- Test 5: ui_info ---
output=$(ui_info "teste info" 2>&1)
assert_contains "ui_info produz saída" "$output" "teste info"

# --- Test 6: ui_ok ---
output=$(ui_ok "teste ok" 2>&1)
assert_contains "ui_ok produz saída" "$output" "teste ok"

# --- Test 7: ui_warn ---
output=$(ui_warn "teste warn" 2>&1)
assert_contains "ui_warn produz saída" "$output" "teste warn"

# --- Test 8: ui_error ---
output=$(ui_error "teste error" 2>&1)
assert_contains "ui_error produz saída" "$output" "teste error"

# --- Test 9: ui_confirm --yes retorna 0 ---
CLI_YES=true
ui_confirm "Teste?" && { echo "OK: ui_confirm --yes retorna 0"; PASS=$((PASS+1)); } || { echo "FALHA: ui_confirm --yes retorna 0"; FAIL=$((FAIL+1)); }

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
