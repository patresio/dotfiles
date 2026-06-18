#!/usr/bin/env bash
# Teste: df_sudo existe apenas em zsh_functions_platform.zsh.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
COMMON="$REPO_DIR/shell/zsh/functions/common.zsh"
PLATFORM="$REPO_DIR/shell/zsh/loaders/platform.zsh"

FAIL=0

# 1. df_sudo NÃO deve ter definição ou guard em zsh_functions_common.zsh
if grep -q "df_sudo()" "$COMMON" || grep -q "df_sudo()" "$COMMON"; then
  echo "FALHA: df_sudo ainda está definida em zsh_functions_common.zsh."
  FAIL=1
else
  echo "OK: df_sudo não está em zsh_functions_common.zsh."
fi

# 2. df_sudo DEVE estar definida em zsh_functions_platform.zsh
if grep -q "^df_sudo()" "$PLATFORM" || grep -q "^df_sudo ()" "$PLATFORM"; then
  echo "OK: df_sudo está em zsh_functions_platform.zsh."
else
  echo "FALHA: df_sudo NÃO está em zsh_functions_platform.zsh."
  FAIL=1
fi

# 3. Nenhuma outra definição de df_sudo em outros arquivos .zsh do repo
OTHER_DEFS=$(grep -rl "^df_sudo()\|^df_sudo ()" "$REPO_DIR"/*.zsh 2>/dev/null | grep -v "zsh_functions_platform.zsh" || true)
if [[ -n "$OTHER_DEFS" ]]; then
  echo "FALHA: df_sudo definida em outros arquivos: $OTHER_DEFS"
  FAIL=1
else
  echo "OK: df_sudo só existe em zsh_functions_platform.zsh."
fi

exit "$FAIL"
