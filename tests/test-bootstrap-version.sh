#!/usr/bin/env bash
# Teste: VERSION file
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION_FILE="$REPO_DIR/VERSION"

# --- Test 1: VERSION existe ---
if [[ -f "$VERSION_FILE" ]]; then
  echo "OK: VERSION file existe"
else
  echo "FALHA: VERSION file não encontrado"
  exit 1
fi

# --- Test 2: Versão tem formato válido ---
version=$(cat "$VERSION_FILE" | tr -d '[:space:]')
if [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "OK: Versão '$version' tem formato semver"
else
  echo "FALHA: Versão '$version' não é semver"
  exit 1
fi

# --- Test 3: Versão não é 0.0.0 ---
if [[ "$version" != "0.0.0" ]]; then
  echo "OK: Versão não é 0.0.0"
else
  echo "FALHA: Versão é 0.0.0"
  exit 1
fi

echo "OK: VERSION file válido ($version)"
exit 0
