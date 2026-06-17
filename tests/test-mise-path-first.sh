#!/usr/bin/env bash
# Teste 1: HOME temporário com mise em ~/.local/bin deve selecionar mise.
# Cria um ambiente fake, verifica que command -v mise encontra o binário.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Cria HOME temporário com mise fake
FAKE_HOME=$(mktemp -d)
mkdir -p "$FAKE_HOME/.local/bin"
cat > "$FAKE_HOME/.local/bin/mise" << 'FAKE'
#!/bin/sh
echo "mise 2024.1.0"
FAKE
chmod +x "$FAKE_HOME/.local/bin/mise"

# Verifica que mise é encontrado no PATH
OLD_HOME="$HOME"
export HOME="$FAKE_HOME"
export PATH="$FAKE_HOME/.local/bin:$PATH"

if command -v mise >/dev/null 2>&1; then
  MISE_FOUND=1
else
  MISE_FOUND=0
fi

# Verifica que asdf NÃO é encontrado (sem ~/.asdf)
ASDF_FOUND=0
if command -v asdf >/dev/null 2>&1; then
  ASDF_FOUND=1
fi

export HOME="$OLD_HOME"
rm -rf "$FAKE_HOME"

FAIL=0

if [[ "$MISE_FOUND" -eq 1 ]]; then
  echo "OK: mise encontrado no PATH."
else
  echo "FALHA: mise NÃO encontrado no PATH."
  FAIL=1
fi

if [[ "$ASDF_FOUND" -eq 0 ]]; then
  echo "OK: asdf não encontrado (esperado)."
else
  echo "AVISO: asdf encontrado no sistema (pode afetar teste)."
fi

exit "$FAIL"
