#!/usr/bin/env bash
# Valida que direnv está declarado no manifesto de pacotes.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
MANIFEST="$REPO_DIR/manifests/packages.conf"

if grep -Eq '^(all|arch|debian|fedora|suse)\|direnv\|native\|' "$MANIFEST"; then
  echo "OK: direnv declarado em manifests/packages.conf."
  exit 0
fi

echo "FALHA: direnv não declarado em manifests/packages.conf."
exit 1
