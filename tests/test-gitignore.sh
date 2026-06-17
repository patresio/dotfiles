#!/usr/bin/env bash
# Valida que .zshenv.local está no .gitignore do repositório.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

TEST_FILE=".zshenv.local"

if git check-ignore "$TEST_FILE" >/dev/null 2>&1; then
  echo "OK: '$TEST_FILE' está no .gitignore."
  exit 0
else
  echo "FALHA: '$TEST_FILE' NÃO está no .gitignore."
  echo "  Adicione '$TEST_FILE' ao .gitignore."
  exit 1
fi
