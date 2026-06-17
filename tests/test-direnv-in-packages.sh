#!/usr/bin/env bash
# Valida que direnv está nas listas de pacotes de todas as distros.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL="$REPO_DIR/install.sh"

FAIL=0

for distro in 'yay|pacman' 'apt' 'dnf' 'zypper'; do
  if grep -A 20 ".*$distro)" "$INSTALL" | grep -q 'direnv'; then
    echo "OK: direnv encontrado para $distro"
  else
    echo "FALHA: direnv NÃO encontrado para $distro"
    FAIL=1
  fi
done

if [[ "$FAIL" -eq 0 ]]; then
  echo "OK: direnv presente em todas as distros."
else
  echo "RESUMO: direnv ausente em uma ou mais distros."
fi

exit "$FAIL"
