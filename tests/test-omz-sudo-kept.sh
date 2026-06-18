#!/usr/bin/env bash
# Teste 3: OMZP::sudo continua presente.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

if grep -q 'OMZP::sudo' "$ZSHRC"; then
  echo "OK: OMZP::sudo continua presente."
  exit 0
else
  echo "FALHA: OMZP::sudo foi removido acidentalmente."
  exit 1
fi
