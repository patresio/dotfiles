#!/usr/bin/env bash
# Teste 1: OMZL::git.zsh, OMZL::grep.zsh e OMZP::git não devem aparecer em zshrc.zsh.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

FAIL=0

for pattern in 'OMZL::git\.zsh' 'OMZL::grep\.zsh' 'OMZP::git'; do
  if grep -qE "$pattern" "$ZSHRC"; then
    echo "FALHA: $pattern ainda está em zshrc.zsh."
    FAIL=1
  else
    echo "OK: $pattern removido."
  fi
done

exit "$FAIL"
