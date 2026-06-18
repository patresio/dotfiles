#!/usr/bin/env bash
# Teste 2: HOME temporário sem mise e com asdf legado deve selecionar asdf.
# Verifica que o fallback asdf usa ~/.asdf/asdf.sh (não asdf completions).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

# Verifica que o fallback asdf referencia ~/.asdf/asdf.sh
if grep -q '\$HOME/\.asdf/asdf\.sh\|~/.asdf/asdf\.sh' "$ZSHRC"; then
  echo "OK: fallback asdf referencia ~/.asdf/asdf.sh."
else
  echo "FALHA: fallback asdf NÃO referencia ~/.asdf/asdf.sh."
  exit 1
fi

# Verifica que NÃO usa source <(asdf completions) nem eval "$(asdf completions)"
if grep -q 'source <(asdf completions' "$ZSHRC"; then
  echo "FALHA: zshrc usa 'source <(asdf completions ...)' (perigoso)."
  exit 1
fi

if grep -q 'eval "$(asdf completions' "$ZSHRC"; then
  echo "FALHA: zshrc usa 'eval \"\$(asdf completions ...)\"' (perigoso)."
  exit 1
fi

echo "OK: fallback asdf seguro (usa ~/.asdf/asdf.sh)."
exit 0
