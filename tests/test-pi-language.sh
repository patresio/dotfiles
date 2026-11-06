#!/usr/bin/env bash
# Garante que o Pi roda com mensagens em inglês: o pi-herdsman depende do texto
# em inglês do git para reconhecer pastas sem repositório.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FILE="$ROOT/shell/zsh/functions/ai.zsh"

out=$(zsh -fc 'source "$1"; command() { print -r -- "LANGUAGE=$LANGUAGE $*"; }; pi --version' -- "$FILE")

if [[ "$out" != "LANGUAGE=en pi --version" ]]; then
  echo "FALHOU: pi() deveria repassar LANGUAGE=en. Saída: $out" >&2
  exit 1
fi

echo "OK: pi() roda com LANGUAGE=en."
