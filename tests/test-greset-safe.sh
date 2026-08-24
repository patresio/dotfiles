#!/usr/bin/env bash
# Teste: greset não é mais um alias (é uma função).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ALIASES="$REPO_DIR/shell/zsh/aliases/common.zsh"
FUNCS_GIT="$REPO_DIR/shell/zsh/functions/git.zsh"

FAIL=0

# 1. greset NÃO deve ser um alias
if grep -q "^alias greset=" "$ALIASES"; then
  echo "FALHA: greset ainda é um alias em shell/zsh/aliases/common.zsh."
  FAIL=1
else
  echo "OK: greset não é mais um alias."
fi

# 2. greset deve ser uma função em zsh_functions_git.zsh
if grep -q "^greset()" "$FUNCS_GIT" || grep -q "^greset ()" "$FUNCS_GIT"; then
  echo "OK: greset é uma função em zsh_functions_git.zsh."
else
  echo "FALHA: greset não é uma função em zsh_functions_git.zsh."
  FAIL=1
fi

# 3. greset NÃO deve conter 'git add .'
if grep -A 20 "^greset()" "$FUNCS_GIT" | grep -q "git add"; then
  echo "FALHA: greset contém 'git add'."
  FAIL=1
else
  echo "OK: greset não contém 'git add'."
fi

# 4. greset deve conter confirmação
if grep -A 20 "^greset()" "$FUNCS_GIT" | grep -q "read -r\|read.*RESET"; then
  echo "OK: greset tem confirmação."
else
  echo "FALHA: greset NÃO tem confirmação."
  FAIL=1
fi

# 5. greset deve exigir 'RESET'
if grep -A 20 "^greset()" "$FUNCS_GIT" | grep -q "RESET"; then
  echo "OK: greset exige 'RESET'."
else
  echo "FALHA: greset NÃO exige 'RESET'."
  FAIL=1
fi

exit "$FAIL"
