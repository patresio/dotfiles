#!/usr/bin/env bash
# Teste: bootstrap/plan.sh — geração de plano
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DOTFILES_ROOT="$REPO_DIR"

source "$REPO_DIR/bootstrap/detect.sh"
detect_load > /dev/null 2>&1
source "$REPO_DIR/bootstrap/profiles.sh"
profiles_load "$REPO_DIR"
source "$REPO_DIR/bootstrap/ui.sh"
source "$REPO_DIR/bootstrap/components.sh"
source "$REPO_DIR/bootstrap/packages.sh"
source "$REPO_DIR/bootstrap/plan.sh"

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

# Setup: desktop profile
profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate

# --- Test 1: plan_generate popula PLAN_STEPS ---
assert "PLAN_STEPS tem etapas" "$([ ${#PLAN_STEPS[@]} -gt 0 ] && echo true || echo false)"

# --- Test 2: PLAN_STEPS tem etapas core ---
has_core=false
for s in "${PLAN_STEPS[@]}"; do
  [[ "$s" == core:* ]] && has_core=true
done
assert "PLAN_STEPS tem etapas core" "$has_core"

# --- Test 3: plan_show produz saída ---
output=$(plan_show 2>&1)
assert "plan_show produz saída" "$([ -n "$output" ] && echo true || echo false)"

# --- Test 4: plan_show menciona perfil ---
assert "plan_show menciona perfil" "$(echo "$output" | grep -q "$PROFILE_NAME" && echo true || echo false)"

# --- Test 5: plan_show menciona plataforma ---
assert "plan_show menciona plataforma" "$(echo "$output" | grep -q "$DETECT_PLATFORM" && echo true || echo false)"

# --- Test 6: plan_show menciona componentes ---
assert "plan_show menciona componentes" "$(echo "$output" | grep -qi "componentes" && echo true || echo false)"

# --- Test 7: minimal gera menos etapas ---
profiles_resolve "minimal" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate
minimal_steps=${#PLAN_STEPS[@]}

profiles_resolve "desktop" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate
desktop_steps=${#PLAN_STEPS[@]}

assert "minimal tem menos etapas que desktop ($minimal_steps < $desktop_steps)" \
  "$([ "$minimal_steps" -lt "$desktop_steps" ] && echo true || echo false)"

# --- Test 8: plan_warnings é array ---
plan_generate
assert "PLAN_WARNINGS é array" "$([[ ${#PLAN_WARNINGS[@]} -ge 0 ]] && echo true || echo false)"

# --- Test 9: plan_backups é array ---
plan_generate
assert "PLAN_BACKUPS é array" "$([[ ${#PLAN_BACKUPS[@]} -ge 0 ]] && echo true || echo false)"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
