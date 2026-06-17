#!/usr/bin/env bash
# Valida que install.sh contém estratégia de instalação do mise para cada distro.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
INSTALL="$REPO_DIR/install.sh"

FAIL=0

# Verifica que install_mise existe
if grep -q 'install_mise()' "$INSTALL"; then
  echo "OK: função install_mise definida."
else
  echo "FALHA: função install_mise NÃO definida."
  FAIL=1
fi

# Verifica que install_mise é chamada no fluxo principal
if grep -q 'install_mise' "$INSTALL"; then
  echo "OK: install_mise é referenciada no install.sh."
else
  echo "FALHA: install_mise NÃO é referenciada."
  FAIL=1
fi

# Verifica fallback: se mise não estiver disponível, tenta instalar
if grep -A 10 'install_mise()' "$INSTALL" | grep -q 'curl.*mise\|bash.*mise\|mise activate'; then
  echo "OK: install_mise contém lógica de instalação."
else
  echo "FALHA: install_mise parece estar vazia ou incompleta."
  FAIL=1
fi

if [[ "$FAIL" -eq 0 ]]; then
  echo "OK: estratégia de instalação do mise presente."
else
  echo "RESUMO: problemas na instalação do mise."
fi

exit "$FAIL"
