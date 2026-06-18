#!/usr/bin/env bash
# Teste 5: PATH necessário deve existir antes do bloco de ativação.
# ~/.local/bin deve estar no PATH no zshenv (antes do zshrc).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHENV="$REPO_DIR/shell/zsh/zshenv.zsh"

# Verifica que zshenv.zsh contém ~/.local/bin no PATH
if grep -q '\.local/bin' "$ZSHENV"; then
  echo "OK: ~/.local/bin está no zshenv.zsh."
else
  echo "FALHA: ~/.local/bin NÃO está no zshenv.zsh."
  exit 1
fi

# Verifica que zshenv.zsh usa typeset -U path (array path deduplicado)
if grep -q 'typeset.*-U.*path\|typeset.*-U.*PATH' "$ZSHENV"; then
  echo "OK: zshenv usa typeset -U path."
else
  echo "FALHA: zshenv NÃO usa typeset -U path."
  exit 1
fi

# Verifica que zshenv usa array path (não export PATH linear)
if grep -q '^path=' "$ZSHENV" || grep -q '^  path=' "$ZSHENV"; then
  echo "OK: zshenv usa array path."
else
  echo "FALHA: zshenv NÃO usa array path."
  exit 1
fi

echo "OK: PATH configurado corretamente no zshenv."
exit 0
