#!/usr/bin/env bash
# Teste: ask() não contém eval da saída da IA.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI="$REPO_DIR/zsh_functions_ai.zsh"

FAIL=0

# 1. ask() não deve conter eval "$cmd" ou eval "$..."
if grep -A 30 "^ask()" "$AI" | grep -q 'eval.*\$cmd\|eval.*"\$'; then
  echo "FALHA: ask() contém eval da saída da IA."
  FAIL=1
else
  echo "OK: ask() não contém eval da saída da IA."
fi

# 2. ask() deve ter confirmação antes de executar
if grep -A 30 "^ask()" "$AI" | grep -q "read -r"; then
  echo "OK: ask() tem confirmação."
else
  echo "FALHA: ask() NÃO tem confirmação."
  FAIL=1
fi

# 3. ask() deve verificar se é interativo
if grep -A 30 "^ask()" "$AI" | grep -q "tty\|interactive\|\-t \|isatty\|test -t\|\[\[ -t"; then
  echo "OK: ask() verifica ambiente interativo."
else
  echo "FALHA: ask() NÃO verifica ambiente interativo."
  FAIL=1
fi

# 4. explain() e review() não devem ser alterados (devem existir)
if grep -q "^explain()" "$AI" && grep -q "^review()" "$AI"; then
  echo "OK: explain() e review() preservados."
else
  echo "FALHA: explain() ou review() foram removidos."
  FAIL=1
fi

exit "$FAIL"
