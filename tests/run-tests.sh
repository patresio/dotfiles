#!/usr/bin/env bash
# Executa todos os testes de validação.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TOTAL=0
FAILED=0

for test_file in "$SCRIPT_DIR"/test-*.sh; do
  TOTAL=$((TOTAL + 1))
  TEST_NAME="$(basename "$test_file" .sh)"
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
