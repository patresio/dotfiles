#!/usr/bin/env bash
# Teste extra: zshrc.zsh não deve conter exports de PATH, LANG ou LC_CTYPE
# (devem estar em zshenv.zsh).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"

FAIL=0

# Verifica que não há 'export PATH=' no zshrc (após o header)
# Aceita apenas dentro de blocos condicionais curtos (como direnv)
EXPORT_PATH_COUNT=$(grep -c '^export PATH=' "$ZSHRC" || true)
if [[ "$EXPORT_PATH_COUNT" -gt 0 ]]; then
  echo "FALHA: zshrc contém $EXPORT_PATH_COUNT 'export PATH=' (deveria estar no zshenv)."
  FAIL=1
else
  echo "OK: zshrc sem 'export PATH=' solto."
fi

# Verifica que não há 'export LANG=' ou 'export LC_CTYPE=' no zshrc
if grep -q '^export LANG=' "$ZSHRC"; then
  echo "FALHA: zshrc contém 'export LANG=' (deveria estar no zshenv)."
  FAIL=1
else
  echo "OK: zshrc sem 'export LANG='."
fi

if grep -q '^export LC_CTYPE=' "$ZSHRC"; then
  echo "FALHA: zshrc contém 'export LC_CTYPE=' (deveria estar no zshenv)."
  FAIL=1
else
  echo "OK: zshrc sem 'export LC_CTYPE='."
fi

exit "$FAIL"
