#!/usr/bin/env bash
# ==============================================================================
# test-tmux-bind-conflicts.sh — Config vs plugins: quem realmente vence?
# ==============================================================================
# O tmux.conf e lido ANTES do `run '~/.tmux/plugins/tpm/tpm'` (ultima linha).
# Consequencia: se um plugin registra a mesma tecla que nos, o PLUGIN VENCE —
# silenciosamente. O bind fica no arquivo, com comentario explicando o que
# deveria fazer, e nunca executa.
#
# Casos reais encontrados neste repo:
#
#   Prefix + C-l  -> tmux.conf apontava para tmux-fzf.sh, mas vim-tmux-navigator
#                    registra C-l. `tmux list-keys` mostrava `send-keys C-l`.
#                    O comentario no arquivo ate afirmava "NAO conflita".
#   Prefix + p    -> tmux.conf apontava para ~/.local/bin/tmux-floax.sh (arquivo
#                    que nem existe) enquanto o plugin tmux-floax registrava `p`.
#   Prefix + y/Y  -> tmux-yank ja fornece ambos com a mesma semantica.
#
# Este teste sobe um servidor tmux ISOLADO (socket proprio, sem interferir na
# sessao do usuario), carrega a config completa com plugins, e compara o que
# esta ESCRITO no tmux.conf com o que EXISTE de fato em `list-keys`.
# ==============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
TMUX_CONF="$REPO_DIR/terminal/tmux/tmux.conf"

PASS=0
FAIL=0
SKIP=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
skip() { echo "  IGNORADO: $1"; SKIP=$((SKIP + 1)); }

if ! command -v tmux >/dev/null 2>&1; then
  echo "tmux nao instalado — teste ignorado."
  exit 0
fi

SOCKET="dfbindtest$$"
cleanup() { tmux -L "$SOCKET" kill-server 2>/dev/null || true; }
trap cleanup EXIT

# ~/.tmux.conf precisa existir porque tmux.conf faz `source-file ~/.tmux.common.conf`
if [[ ! -e "$HOME/.tmux.common.conf" ]]; then
  echo "~/.tmux.common.conf ausente (rode ./install.sh) — teste ignorado."
  exit 0
fi

if ! tmux -L "$SOCKET" -f "$TMUX_CONF" new-session -d -s audit 2>/dev/null; then
  echo "Nao foi possivel iniciar servidor tmux de teste — ignorado."
  exit 0
fi

# Da tempo do TPM carregar os plugins (ele roda em background).
sleep 4

KEYS=$(tmux -L "$SOCKET" list-keys -T prefix 2>/dev/null)

if [[ -z "$KEYS" ]]; then
  echo "list-keys vazio — teste ignorado."
  exit 0
fi

# bind_action <tecla> -> imprime a acao efetiva daquela tecla no prefix table
bind_action() {
  printf '%s\n' "$KEYS" \
    | grep -P "^bind-key\s+(-r\s+)?-T prefix\s+\Q$1\E\s" \
    | head -1 \
    | sed -E 's/^bind-key\s+(-r )?-T prefix\s+\S+\s+//'
}

echo "=== 1. Binds do tmux.conf sobrevivem ao carregamento dos plugins? ==="
# Extrai as teclas que o nosso tmux.conf declara e confere se cada uma ainda
# aponta para algo nosso (script em ~/.local/bin, popup, if-shell) e nao para
# um caminho dentro de ~/.tmux/plugins/.
while IFS= read -r key; do
  [[ -z "$key" ]] && continue
  action=$(bind_action "$key")

  if [[ -z "$action" ]]; then
    fail "Prefix+$key declarado no tmux.conf mas AUSENTE em list-keys"
  elif [[ "$action" == *".tmux/plugins/"* ]]; then
    plugin=$(printf '%s' "$action" | grep -oE '\.tmux/plugins/[^/]+' | head -1)
    fail "Prefix+$key declarado no tmux.conf mas SOBRESCRITO por ${plugin##*/}"
  else
    ok "Prefix+$key preservado"
  fi
done < <(
  grep -E "^bind(-key)? +(-r +)?[A-Za-z?/'\"]|^bind(-key)? +C-[a-z]" "$TMUX_CONF" \
    | sed -E 's/^bind(-key)? +//; s/^-r +//' \
    | awk '{print $1}' \
    | grep -vE '^-' \
    | sort -u
)

echo ""
echo "=== 2. Nenhum bind aponta para script inexistente ==="
# Pega caminhos ~/.local/bin/... citados no tmux.conf e confere se existem.
found_missing=0
while IFS= read -r script; do
  [[ -z "$script" ]] && continue
  expanded="${script/#\~/$HOME}"
  expanded="${expanded/#\$\{HOME\}/$HOME}"
  expanded="${expanded/#\$HOME/$HOME}"
  if [[ ! -e "$expanded" ]]; then
    fail "tmux.conf referencia script inexistente: $script"
    found_missing=1
  fi
done < <(
  grep -oE '(~|\$\{HOME\}|\$HOME)/\.local/bin/[A-Za-z0-9._-]+' "$TMUX_CONF" | sort -u
)
[[ $found_missing -eq 0 ]] && ok "todos os scripts referenciados existem"

echo ""
echo "=== 3. Binds que invocam binarios tem guarda de existencia ==="
# Um `split-window ... 'ferramenta'` sem guarda cria um pane que morre na hora
# se a ferramenta nao estiver instalada, levando junto a mensagem de erro.
# Caso real: Prefix+C abria `codex`, que nao esta instalado neste ambiente.
unguarded=0
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  # Ignora linhas que ja usam if-shell (a guarda correta)
  printf '%s' "$line" | grep -q 'if-shell' && continue
  tool=$(printf '%s' "$line" | grep -oE "split-window[^\"']*[\"'][a-z][a-z0-9_-]*[\"']\s*$" | grep -oE "[a-z][a-z0-9_-]*[\"']\s*$" | tr -d "\"' ")
  [[ -z "$tool" ]] && continue
  if ! command -v "$tool" >/dev/null 2>&1; then
    fail "bind abre '$tool' sem if-shell e o binario nao existe"
    unguarded=1
  fi
done < <(grep -E '^bind' "$TMUX_CONF")
[[ $unguarded -eq 0 ]] && ok "binds que abrem ferramentas tem guarda ou a ferramenta existe"

echo ""
echo "=== 4. Config carrega sem erros de sintaxe ==="
errs=$(tmux -L "$SOCKET" show-messages 2>/dev/null | grep -iE "unknown command|invalid|bad |syntax error" | grep -v "unknown variable" || true)
if [[ -z "$errs" ]]; then
  ok "nenhum erro de sintaxe reportado pelo tmux"
else
  fail "tmux reportou: $(printf '%s' "$errs" | head -2 | tr '\n' ' ')"
fi

echo ""
echo "=============================="
echo "Total: $((PASS + FAIL + SKIP)) | Passou: $PASS | Falhou: $FAIL | Ignorados: $SKIP"
if [[ $FAIL -gt 0 ]]; then
  echo "RESULTADO: FALHA"
  exit 1
fi
echo "RESULTADO: SUCESSO"
