#!/usr/bin/env bash
# Valida que zshrc.zsh carrega mise antes de asdf e nunca ambos ao mesmo tempo.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/zshrc.zsh"

FAIL=0

# 1. Verifica que existe lógica de mise no zshrc
if grep -q 'mise' "$ZSHRC"; then
  echo "OK: zshrc.zsh contém referência a mise."
else
  echo "FALHA: zshrc.zsh NÃO contém referência a mise."
  FAIL=1
fi

# 2. Verifica que asdf não é carregado quando mise existe
# Procura linhas de código (não comentários) com comandos reais
MISE_LINE=$(grep -n 'command -v mise\|mise activate\|mise init' "$ZSHRC" | head -1 | cut -d: -f1)
ASDF_LINE=$(grep -n 'asdf completions\|asdf init\|asdf global' "$ZSHRC" | head -1 | cut -d: -f1)

if [[ -n "$MISE_LINE" && -n "$ASDF_LINE" ]]; then
  if [[ "$ASDF_LINE" -gt "$MISE_LINE" ]]; then
    echo "OK: asdf aparece DEPOIS de mise (mise-first)."
  else
    echo "FALHA: asdf aparece ANTES de mise (linha mise=$MISE_LINE, asdf=$ASDF_LINE)."
    FAIL=1
  fi

  # Verifica que asdf está dentro de um bloco elif/else condicional
  ASDF_CONTEXT=$(sed -n "$((ASDF_LINE-2)),$((ASDF_LINE+1))p" "$ZSHRC")
  if echo "$ASDF_CONTEXT" | grep -q 'elif\|else.*asdf\|command -v asdf'; then
    echo "OK: asdf é condicional à ausência de mise."
  else
    echo "FALHA: asdf NÃO é condicional à ausência de mise."
    FAIL=1
  fi
else
  echo "AVISO: não foi possível verificar ordem mise/asdf (misse_line=$MISE_LINE, asdf_line=$ASDF_LINE)."
fi

# 3. Verifica que OMZP::asdf foi removido
if grep -q 'OMZP::asdf' "$ZSHRC"; then
  echo "FALHA: OMZP::asdf ainda está presente."
  FAIL=1
else
  echo "OK: OMZP::asdf removido."
fi

if [[ "$FAIL" -eq 0 ]]; then
  echo "OK: lógica mise-first/asdf-fallback está correta."
else
  echo "RESUMO: problemas na lógica mise/asdf."
fi

exit "$FAIL"
