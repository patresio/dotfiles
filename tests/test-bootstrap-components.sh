#!/usr/bin/env bash
# Teste: bootstrap/components.sh — resolução e validação
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"
source "$REPO_DIR/bootstrap/ui.sh"
source "$REPO_DIR/bootstrap/components.sh"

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

# --- Test 1: desktop ativa componentes completos ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
assert "desktop tem >= 10 componentes" "$([ ${#COMPONENT_FINAL[@]} -ge 10 ] && echo true || echo false)"

# --- Test 2: server não ativa ghostty ---
profiles_resolve "server" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
ghostty_active=false
for c in "${COMPONENT_FINAL[@]}"; do
  [[ "$c" == "ghostty" ]] && ghostty_active=true
done
assert "server não ativa ghostty" "$([ "$ghostty_active" == false ] && echo true || echo false)"

# --- Test 3: minimal ativa somente zsh e git ---
profiles_resolve "minimal" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
minimal_ok=true
for c in "${COMPONENT_FINAL[@]}"; do
  case "$c" in
    zsh|git) ;;
    *) minimal_ok=false; echo "FALHA: minimal ativa '$c'" ;;
  esac
done
assert "minimal ativa somente zsh e git" "$minimal_ok"

# --- Test 4: workstation é alias de desktop ---
profiles_resolve "workstation" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
ws_count=${#COMPONENT_FINAL[@]}
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
dt_count=${#COMPONENT_FINAL[@]}
assert "workstation == desktop ($ws_count vs $dt_count)" "$([ "$ws_count" -eq "$dt_count" ] && echo true || echo false)"

# --- Test 5: component_is_active funciona ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
assert "component_is_active zsh" "$(component_is_active zsh && echo true || echo false)"
assert "! component_is_active fake_xyz" "$(! component_is_active fake_xyz && echo true || echo false)"

# --- Test 6: components_count ---
profiles_resolve "server" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
count=$(components_count)
assert "components_count > 0" "$([ "$count" -gt 0 ] && echo true || echo false)"

# --- Test 7: components_list_active ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
list=$(components_list_active)
assert "components_list_active não vazio" "$([ -n "$list" ] && echo true || echo false)"

# --- Test 8: graphical components check ---
profiles_resolve "desktop" > /dev/null 2>&1
DETECT_GUI=true
components_resolve > /dev/null 2>&1
gui_found=false
for c in "${COMPONENT_GRAPHICAL[@]}"; do
  [[ "$c" == "ghostty" ]] && gui_found=true
done
assert "desktop inclui ghostty como gráfico" "$gui_found"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
