#!/usr/bin/env bash
# Teste 2: Verifica que aliases e funções próprios existem nos arquivos fonte.
# (Teste estático mais confiável que shell interativo com HOME fake)
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ALIASES="$REPO_DIR/shell/zsh/aliases/common.zsh"
FUNCS_GIT="$REPO_DIR/shell/zsh/functions/git.zsh"

FAIL=0

# Verifica aliases nos arquivos fonte
check_in_file() {
  local file="$1"
  local pattern="$2"
  local label="$3"
  if grep -qE "$pattern" "$file"; then
    echo "OK: $label encontrado em $(basename "$file")."
  else
    echo "FALHA: $label NÃO encontrado em $(basename "$file")."
    FAIL=1
  fi
}

# Aliases que devem existir em zsh_aliases_common.zsh
check_in_file "$ALIASES" "^alias gs=" "alias gs"
check_in_file "$ALIASES" "^alias gst=" "alias gst"
check_in_file "$ALIASES" "grep.*--color=auto" "alias grep --color"

# Funções que devem existir em zsh_functions_git.zsh
check_in_file "$FUNCS_GIT" "^gct\(\)" "função gct"
check_in_file "$FUNCS_GIT" "^gcob\(\)" "função gcob"

# Verifica que grep --color está em aliases
if grep -q "alias grep='grep --color=auto'" "$ALIASES"; then
  echo "OK: grep --color=auto definido corretamente."
else
  echo "FALHA: grep --color=auto não encontrado no formato esperado."
  FAIL=1
fi

exit "$FAIL"
