#!/usr/bin/env bash
# Teste 4: mise e asdf não podem ser ativados simultaneamente.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

# Procura o bloco de version manager
VM_BLOCK=$(sed -n '/mise activate/,/^fi$/p' "$ZSHRC")

if [[ -z "$VM_BLOCK" ]]; then
  echo "FALHA: bloco de version manager não encontrado."
  exit 1
fi

# Verifica que tem if/elif/fi (mutuamente exclusivo)
if echo "$VM_BLOCK" | grep -q 'elif.*asdf'; then
  echo "OK: blocos if/elif mutualmente exclusivos."
else
  echo "FALHA: blocos NÃO são mutualmente exclusivos."
  exit 1
fi

# Verifica que não há dois eval/source de version manager fora do if
MISE_EVALS=$(grep -c 'mise activate' "$ZSHRC" || true)
ASDF_SOURCES=$(grep -c '\.asdf\.sh' "$ZSHRC" || true)

if [[ "$MISE_EVALS" -le 1 && "$ASDF_SOURCES" -le 1 ]]; then
  echo "OK: apenas uma ativação de version manager por caminho."
else
  echo "FALHA: múltiplas ativações de version manager (mise=$MISE_EVALS, asdf=$ASDF_SOURCES)."
  exit 1
fi

echo "OK: exclusividade mise/asdf preservada."
exit 0
