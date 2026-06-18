#!/usr/bin/env bash
# Teste 3: asdf que não suporta 'completions' não pode gerar erro.
# Verifica que o zshrc não executa asdf completions sem verificar suporte.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

# Não deve haver nenhuma chamada a 'asdf completions' no zshrc
if grep -q 'asdf completions' "$ZSHRC"; then
  echo "FALHA: zshrc contém 'asdf completions' (pode falhar em versões legadas)."
  exit 1
fi

# Não deve haver eval ou source com saída de asdf
if grep -q 'eval.*asdf\|source.*asdf' "$ZSHRC" | grep -v '\.asdf\.sh' | grep -v '#'; then
  echo "FALHA: zshrc avalia saída de asdf diretamente."
  exit 1
fi

echo "OK: zshrc não usa 'asdf completions'."
exit 0
