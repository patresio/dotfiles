#!/usr/bin/env bash
# Teste 6: zsh -f (shell limpo) continua funcionando.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHENV="$REPO_DIR/shell/zsh/zshenv.zsh"

# zsh -f deve ser capaz de carregar zshenv sem erros
if zsh -f -c "source '$ZSHENV'" 2>/dev/null; then
  echo "OK: zsh -f carrega zshenv sem erros."
else
  echo "FALHA: zsh -f falha ao carregar zshenv."
  exit 1
fi

echo "OK: zsh -f funciona."
exit 0
