#!/usr/bin/env bash
# Valida que verify_bootstrap inclui verificação de direnv.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL="$REPO_DIR/install.sh"

if grep -q 'verify_command_group.*direnv' "$INSTALL"; then
  echo "OK: verify_bootstrap inclui verificação de direnv."
  exit 0
else
  echo "FALHA: verify_bootstrap NÃO inclui verificação de direnv."
  exit 1
fi
