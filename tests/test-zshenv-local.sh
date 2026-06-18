#!/usr/bin/env bash
# Valida o mecanismo de sourcing de ~/.zshenv.local.
# Cria um diretório HOME temporário para os testes.
# Não toca no $HOME real do usuário.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ZSHENV="$REPO_DIR/shell/zsh/zshenv.zsh"

# Pré-condição: zsh deve estar disponível
if ! command -v zsh >/dev/null 2>&1; then
  echo "FALHA: zsh não encontrado no PATH. Instale zsh para rodar este teste."
  exit 1
fi

# Pré-condição: zshenv.zsh deve existir
if [[ ! -f "$ZSHENV" ]]; then
  echo "FALHA: $ZSHENV não encontrado."
  exit 1
fi

FAIL=0

# --- Teste A: ~/.zshenv.local existe → deve ser carregado ---
TMPHOME=$(mktemp -d)
trap 'rm -rf "$TMPHOME" "${TMPHOME2:-}"' EXIT

cat > "$TMPHOME/.zshenv.local" <<'SECRETEOF'
export __ZSHENV_LOCAL_MARKER="loaded_successfully"
SECRETEOF

RESULT=$(HOME="$TMPHOME" zsh -c 'source '"$ZSHENV"'; echo "${__ZSHENV_LOCAL_MARKER:-NOT_FOUND}"' 2>/dev/null)

if [[ "$RESULT" == "loaded_successfully" ]]; then
  echo "OK: ~/.zshenv.local é carregado quando existe."
else
  echo "FALHA: Variável __ZSHENV_LOCAL_MARKER não encontrada após sourcing zshenv.zsh."
  echo "  Resultado obtido: '$RESULT'"
  FAIL=1
fi

# --- Teste B: ~/.zshenv.local ausente → shell deve funcionar ---
TMPHOME2=$(mktemp -d)
trap 'rm -rf "$TMPHOME" "$TMPHOME2"' EXIT

rm -f "$TMPHOME2/.zshenv.local"

RESULT2=$(HOME="$TMPHOME2" zsh -c 'source '"$ZSHENV"'; echo ok' 2>/dev/null)

if [[ "$RESULT2" == "ok" ]]; then
  echo "OK: Shell funciona sem ~/.zshenv.local."
else
  echo "FALHA: Shell quebra quando ~/.zshenv.local não existe."
  echo "  Resultado obtido: '$RESULT2'"
  FAIL=1
fi

rm -rf "$TMPHOME" "$TMPHOME2"
trap - EXIT

exit "$FAIL"
