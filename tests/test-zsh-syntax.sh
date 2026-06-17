#!/usr/bin/env bash
# Valida sintaxe de todos os arquivos .zsh no repositório.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

if ! command -v zsh >/dev/null 2>&1; then
  echo "FALHA: zsh não encontrado no PATH."
  exit 1
fi

FAIL=0
CHECKED=0

while IFS= read -r file; do
  CHECKED=$((CHECKED + 1))
  if ! zsh -n "$file" 2>/dev/null; then
    echo "FALHA: Erro de sintaxe em $file"
    FAIL=1
  fi
done < <(find . -name '*.zsh' -not -path './.git/*' -type f | sort)

if [[ "$CHECKED" -eq 0 ]]; then
  echo "FALHA: Nenhum arquivo .zsh encontrado para verificar."
  exit 1
fi

if [[ "$FAIL" -eq 0 ]]; then
  echo "OK: $CHECKED arquivos .zsh passam em zsh -n."
else
  echo "RESUMO: Um ou mais arquivos .zsh contêm erros de sintaxe."
fi

exit "$FAIL"
