#!/usr/bin/env bash
# Teste: bootstrap/packages.sh — resolução de pacotes
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"
source "$REPO_DIR/bootstrap/ui.sh"
source "$REPO_DIR/bootstrap/components.sh"
source "$REPO_DIR/bootstrap/packages.sh"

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

# --- Test 1: packages_load funciona ---
packages_load "$REPO_DIR"
assert "packages_load OK" "$([ -n "$PACKAGES_FILE" ] && echo true || echo false)"

# --- Test 2: desktop resolve pacotes ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
count=$(packages_count)
assert "desktop tem pacotes ($count)" "$([ "$count" -ge 5 ] && echo true || echo false)"

# --- Test 3: minimal resolve poucos pacotes ---
profiles_resolve "minimal" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
count=$(packages_count)
assert "minimal tem poucos pacotes ($count)" "$([ "$count" -le 5 ] && echo true || echo false)"

# --- Test 4: server resolve pacotes ---
profiles_resolve "server" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
count=$(packages_count)
assert "server tem pacotes ($count)" "$([ "$count" -ge 5 ] && echo true || echo false)"

# --- Test 5: ghostty desabilitado no debian ---
# Simular plataforma debian
DETECT_PLATFORM=debian
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
ghostty_disabled=false
for d in "${PACKAGES_DISABLED[@]}"; do
  [[ "$d" == "ghostty" ]] && ghostty_disabled=true
done
assert "ghostty desabilitado no debian" "$ghostty_disabled"

# --- Test 6: component_packages retorna pacotes ---
profiles_resolve "desktop" > /dev/null 2>&1
DETECT_PLATFORM=arch
components_resolve > /dev/null 2>&1
packages_resolve
ai_pkgs=$(component_packages ai)
assert "ai tem pacote jq" "$(echo "$ai_pkgs" | grep -q jq && echo true || echo false)"
gh_pkgs=$(component_packages gh)
assert "gh usa github-cli no Arch" "$(echo "$gh_pkgs" | grep -q github-cli && echo true || echo false)"

# --- Test 7: packages_list retorna string ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
list=$(packages_list)
assert "packages_list não vazio" "$([ -n "$list" ] && echo true || echo false)"

# --- Test 8: packages_by_component existe ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
assert "PACKAGES_BY_COMPONENT tem chaves" "$([ ${#PACKAGES_BY_COMPONENT[@]} -gt 0 ] && echo true || echo false)"

# --- Test 9: builtin não gera pacotes ---
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_resolve
scripts_pkgs=$(component_packages scripts)
assert "scripts (builtin) não tem pacotes nativos" "$([ -z "$scripts_pkgs" ] && echo true || echo false)"

# --- Test 10: official-script entra em PACKAGES_SCRIPTS ---
herdr_script=false
for comp in "${PACKAGES_SCRIPTS[@]}"; do
  [[ "$comp" == "herdr" ]] && herdr_script=true
done
assert "herdr usa official-script" "$herdr_script"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
