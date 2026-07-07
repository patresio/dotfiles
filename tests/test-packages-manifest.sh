#!/usr/bin/env bash
# Teste: manifests/packages.conf — validação de integridade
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

# --- Test 1: packages.conf existe ---
[[ -f "$REPO_DIR/manifests/packages.conf" ]] && c=true || c=false
assert "packages.conf existe" "$c"

# --- Test 2: Todas as linhas têm 4 campos ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  fields=$(echo "$line" | awk -F'|' '{print NF}')
  if [[ "$fields" -ne 4 ]]; then
    echo "FALHA: linha inválida ($fields campos): $line"
    errors=$((errors+1))
  fi
done < "$REPO_DIR/manifests/packages.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "todas as linhas têm 4 campos" "$c"

# --- Test 3: Plataformas são válidas ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  platform=$(echo "$line" | cut -d'|' -f1 | tr -d ' ')
  case "$platform" in
    all|arch|debian|fedora|suse) ;;
    *) echo "FALHA: plataforma inválida: $platform"; errors=$((errors+1)) ;;
  esac
done < "$REPO_DIR/manifests/packages.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "plataformas são válidas" "$c"

# --- Test 4: Estratégias são permitidas ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  strategy=$(echo "$line" | cut -d'|' -f3 | tr -d ' ')
  case "$strategy" in
    native|official-script|github-release|cargo-install|source|optional|disabled|builtin) ;;
    *) echo "FALHA: estratégia inválida: $strategy"; errors=$((errors+1)) ;;
  esac
done < "$REPO_DIR/manifests/packages.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "estratégias são permitidas" "$c"

# --- Test 5: Todos os componentes existem em components.conf ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  comp=$(echo "$line" | cut -d'|' -f2 | tr -d ' ')
  if ! grep -q "^${comp}|" "$REPO_DIR/manifests/components.conf"; then
    echo "FALHA: componente '$comp' não existe em components.conf"
    errors=$((errors+1))
  fi
done < "$REPO_DIR/manifests/packages.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "todos os componentes existem em components.conf" "$c"

# --- Test 6: all + plataforma cobrem todas as plataformas ---
errors=0
for platform in arch debian fedora suse; do
  if ! grep -q "^${platform}|" "$REPO_DIR/manifests/packages.conf"; then
    echo "FALHA: plataforma '$platform' não tem entradas"
    errors=$((errors+1))
  fi
done
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "todas as plataformas têm entradas" "$c"

# --- Test 7: Componentes desabilitados existem ---
errors=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  strategy=$(echo "$line" | cut -d'|' -f3 | tr -d ' ')
  if [[ "$strategy" == "disabled" ]]; then
    comp=$(echo "$line" | cut -d'|' -f2 | tr -d ' ')
    if ! grep -q "^${comp}|" "$REPO_DIR/manifests/components.conf"; then
      echo "FALHA: componente desabilitado '$comp' não existe"
      errors=$((errors+1))
    fi
  fi
done < "$REPO_DIR/manifests/packages.conf"
[[ "$errors" -eq 0 ]] && c=true || c=false
assert "componentes desabilitados existem" "$c"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
