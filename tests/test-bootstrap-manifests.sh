#!/usr/bin/env bash
# Teste: manifests — validação de integridade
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

# --- Test 1: components.conf existe ---
[[ -f "$REPO_DIR/manifests/components.conf" ]] && c=true || c=false
assert "components.conf existe" "$c"

# --- Test 2: profiles.conf existe ---
[[ -f "$REPO_DIR/manifests/profiles.conf" ]] && c=true || c=false
assert "profiles.conf existe" "$c"

# --- Test 3: components.conf tem cabeçalho ---
head -1 "$REPO_DIR/manifests/components.conf" | grep -q "^#" && c=true || c=false
assert "components.conf tem cabeçalho" "$c"

# --- Test 4: profiles.conf tem cabeçalho ---
head -1 "$REPO_DIR/manifests/profiles.conf" | grep -q "^#" && c=true || c=false
assert "profiles.conf tem cabeçalho" "$c"

# --- Test 5: Componentes obrigatórios existem ---
errors=0
for comp in zsh git starship fzf tmux nvim mise ai; do
  if ! grep -q "^${comp}|" "$REPO_DIR/manifests/components.conf"; then
    echo "FALHA: componente obrigatório '$comp' não encontrado"
    errors=$((errors+1))
  fi
done
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "componentes obrigatórios existem" "$c"

# --- Test 6: Perfil desktop tem todos os componentes mínimos ---
desktop_line=$(grep "^desktop|" "$REPO_DIR/manifests/profiles.conf" || true)
errors=0
for comp in zsh git starship fzf tmux nvim ai; do
  if ! echo "$desktop_line" | grep -q "$comp"; then
    echo "FALHA: desktop não inclui '$comp'"
    errors=$((errors+1))
  fi
done
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "desktop inclui componentes mínimos" "$c"

# --- Test 7: Formato válido (componentes) ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  fields=$(echo "$line" | awk -F'|' '{print NF}')
  if [[ "$fields" -ne 4 ]]; then
    echo "FALHA: linha inválida em components.conf: $line ($fields campos)"
    errors=$((errors+1))
  fi
done < "$REPO_DIR/manifests/components.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "components.conf formato válido (4 campos)" "$c"

# --- Test 8: Formato válido (perfis) ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  fields=$(echo "$line" | awk -F'|' '{print NF}')
  if [[ "$fields" -ne 2 ]]; then
    echo "FALHA: linha inválida em profiles.conf: $line ($fields campos)"
    errors=$((errors+1))
  fi
done < "$REPO_DIR/manifests/profiles.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "profiles.conf formato válido (2 campos)" "$c"

# --- Test 9: Nenhum componente duplicado ---
errors=0
declare -A seen=()
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  name="${line%%|*}"
  if [[ -n "${seen[$name]:-}" ]]; then
    echo "FALHA: componente duplicado: $name"
    errors=$((errors+1))
  fi
  seen["$name"]=1
done < "$REPO_DIR/manifests/components.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "nenhum componente duplicado" "$c"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
