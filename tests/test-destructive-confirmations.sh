#!/usr/bin/env bash
# Teste: funções destrutivas continuam exigindo confirmação.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

FAIL=0

check_confirmation() {
  local file="$1"
  local func="$2"
  local label="$3"

  # Extrai a função e verifica se tem read -r
  if grep -A 30 "^${func}()" "$file" | grep -q "read -r\|read.*\?"; then
    echo "OK: $label tem confirmação."
  else
    echo "FALHA: $label NÃO tem confirmação."
    FAIL=1
  fi
}

# Docker
check_confirmation "$REPO_DIR/shell/zsh/functions/docker.zsh" "dcleanall" "dcleanall"
check_confirmation "$REPO_DIR/shell/zsh/functions/docker.zsh" "drmalli" "drmalli"

# Git
check_confirmation "$REPO_DIR/shell/zsh/functions/git.zsh" "gclni" "gclni"
check_confirmation "$REPO_DIR/shell/zsh/functions/git.zsh" "greset" "greset"

# Common — cleanup usa read para confirmação?
if grep -A 40 "^cleanup()" "$REPO_DIR/shell/zsh/functions/common.zsh" | grep -q "read -r\|read.*\?"; then
  echo "OK: cleanup tem confirmação."
else
  echo "FALHA: cleanup NÃO tem confirmação."
  FAIL=1
fi

exit "$FAIL"
