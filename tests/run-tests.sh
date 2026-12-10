#!/usr/bin/env bash
# Executa todos os testes de validação.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TOTAL=0
FAILED=0

for test_file in "$SCRIPT_DIR"/test-*.sh; do
  TEST_NAME="$(basename "$test_file" .sh)"
  # DOTFILES_TEST_SKIP: nomes separados por espaço de testes que auditam o ambiente instalado (CI limpo não os satisfaz).
  case " ${DOTFILES_TEST_SKIP:-} " in *" $TEST_NAME "*) echo "=== $TEST_NAME === (ignorado: DOTFILES_TEST_SKIP)"; continue ;; esac
  TOTAL=$((TOTAL + 1))
  echo "=== $TEST_NAME ==="
  if bash "$test_file"; then
    echo "  → PASSOU"
  else
    echo "  → FALHOU"
    FAILED=$((FAILED + 1))
  fi
  echo ""
done

echo "=============================="
echo "Total: $TOTAL | Passou: $((TOTAL - FAILED)) | Falhou: $FAILED"

if [[ "$FAILED" -gt 0 ]]; then
  echo "RESULTADO: FALHA"
  exit 1
fi

echo "RESULTADO: SUCESSO"
exit 0
