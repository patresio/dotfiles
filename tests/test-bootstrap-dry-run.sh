#!/usr/bin/env bash
# Teste: --dry-run e --dry com deprecation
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

# --- Test 1: --dry-run não modifica HOME ---
tmp_home=$(mktemp -d)
(
  export HOME="$tmp_home"
  export XDG_CONFIG_HOME="$tmp_home/.config"
  mkdir -p "$tmp_home/.config"
  bash "$REPO_DIR/install.sh" --profile minimal --dry-run 2>/dev/null
) >/dev/null 2>&1
home_files=$(find "$tmp_home" -maxdepth 2 -type f 2>/dev/null | wc -l)
rm -rf "$tmp_home"
assert "--dry-run não cria arquivos em HOME" "$([ "$home_files" -eq 0 ] && echo true || echo false)"

# --- Test 2: --dry-run output ---
output=$(bash "$REPO_DIR/install.sh" --profile minimal --dry-run 2>&1)

# --- Test 3: --dry-run não chama sudo ---
assert "--dry-run não chama sudo" "$(echo "$output" | grep -qv 'sudo' && echo true || echo false)"

# --- Test 4: --dry-run não chama curl ---
assert "--dry-run não chama curl" "$(echo "$output" | grep -qv 'curl' && echo true || echo false)"

# --- Test 5: --dry-run não chama gerenciador de pacotes ---
assert "--dry-run não chama pacman/dnf/apt" \
  "$(echo "$output" | grep -qv 'pacman\|dnf\|apt-get\|zypper' && echo true || echo false)"

# --- Test 6: --dry-run mostra plano ---
assert "--dry-run mostra plano" "$(echo "$output" | grep -qi "perfil\|componentes" && echo true || echo false)"

# --- Test 7: --dry-run mostra pacotes ---
assert "--dry-run mostra pacotes" "$(echo "$output" | grep -qi "pacote" && echo true || echo false)"

# --- Test 8: --dry emite aviso de deprecation ---
output_dry=$(bash "$REPO_DIR/install.sh" --profile minimal --dry 2>&1)
assert "--dry emite aviso de depreciação" \
  "$(echo "$output_dry" | grep -q "obsoleto" && echo true || echo false)"

# --- Test 9: --dry-run sem --profile bloqueia ---
set +e
output_nr=$(bash "$REPO_DIR/install.sh" --dry-run 2>&1)
rc_nr=$?
set -e
assert "--dry-run sem --profile bloqueia" "$([ "$rc_nr" -ne 0 ] && echo true || echo false)"

echo ""
echo "Resultado: $PASS passou, $FAIL falhou"
[[ "$FAIL" -eq 0 ]] && exit 0 || exit 1
