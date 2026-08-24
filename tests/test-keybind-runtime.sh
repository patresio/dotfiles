#!/usr/bin/env bash
# ==============================================================================
# test-keybind-runtime.sh — Valida os keybindings REAIS do zsh em runtime
# ==============================================================================
# Por que este teste existe:
#
# A suite anterior validava a SINTAXE dos arquivos (`zsh -n`) e a PRESENCA de
# strings (`grep 'bindkey'`). Nenhuma das duas coisas prova que a tecla funciona.
#
# Caso real que passou despercebido: `bindkey -v` faz o keymap `main` virar
# alias de `viins`, que nao herda nada do keymap emacs. Resultado: a tecla
# Delete ficou em `undefined-key` — o arquivo tinha sintaxe valida, o grep
# encontrava varios `bindkey`, e mesmo assim a tecla nao fazia nada.
#
# Este teste abre um zsh interativo de verdade e pergunta ao ZLE a que widget
# cada sequencia esta ligada. E a unica forma de detectar essa classe de bug.
# ==============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

PASS=0
FAIL=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

if ! command -v zsh >/dev/null 2>&1; then
  echo "zsh nao encontrado — teste ignorado."
  exit 0
fi

# Captura o mapa de teclas de um shell interativo real, uma unica vez.
BINDKEYS=$(zsh -i -c 'bindkey' 2>/dev/null)

if [[ -z "$BINDKEYS" ]]; then
  echo "AVISO: nao foi possivel capturar bindkey de um shell interativo."
  echo "Ambiente sem TTY? Teste ignorado."
  exit 0
fi

# assert_bound <sequencia> <descricao> [widget_esperado]
#   Falha se a sequencia estiver ausente ou ligada a `undefined-key`.
assert_bound() {
  local seq="$1" desc="$2" want="${3:-}"
  local line widget

  line=$(printf '%s\n' "$BINDKEYS" | grep -F "\"$seq\"" | head -1)

  if [[ -z "$line" ]]; then
    fail "$desc ($seq) — nao esta no keymap"
    return
  fi

  widget=${line#*\" }

  if [[ "$widget" == "undefined-key" ]]; then
    fail "$desc ($seq) — ligada a undefined-key (a tecla nao faz nada)"
    return
  fi

  if [[ -n "$want" && "$widget" != "$want" ]]; then
    fail "$desc ($seq) — esperado '$want', encontrado '$widget'"
    return
  fi

  ok "$desc ($seq) -> $widget"
}

echo "=== 1. Teclas de edicao que o vi-mode costuma quebrar ==="
# Estas sao exatamente as que estavam mortas antes da correcao.
assert_bound '^[[3~'   'Delete'            'delete-char'
assert_bound '^?'      'Backspace'
assert_bound '^A'      'Home (Ctrl+A)'     'beginning-of-line'
assert_bound '^E'      'End (Ctrl+E)'      'end-of-line'
assert_bound '^K'      'Kill line'         'kill-line'
assert_bound '^_'      'Undo'              'undo'

echo ""
echo "=== 2. Navegacao por palavra ==="
assert_bound '^[[1;5C' 'Ctrl+Right'        'forward-word'
assert_bound '^[[1;5D' 'Ctrl+Left'         'backward-word'
assert_bound '^[[1;3C' 'Alt+Right'         'forward-word'
assert_bound '^[[1;3D' 'Alt+Left'          'backward-word'
assert_bound '^[b'     'Alt+B'             'backward-word'
assert_bound '^[f'     'Alt+F'             'forward-word'

echo ""
echo "=== 3. Navegacao de linha e historico ==="
assert_bound '^[[H'    'Home'              'beginning-of-line'
assert_bound '^[[F'    'End'               'end-of-line'
assert_bound '^[[A'    'Seta cima'         'up-line-or-beginning-search'
assert_bound '^[[B'    'Seta baixo'        'down-line-or-beginning-search'
assert_bound '^[[5~'   'PageUp'            'up-line-or-beginning-search'
assert_bound '^[[6~'   'PageDown'          'down-line-or-beginning-search'

echo ""
echo "=== 4. Completacao ==="
assert_bound '^I'      'Tab'
assert_bound '^[[Z'    'Shift+Tab'         'reverse-menu-complete'

echo ""
echo "=== 5. Pickers (fzf deve vencer television e atuin no ^R/^T) ==="
# `tv init zsh` e `atuin init zsh` reivindicam ^R/^T. O zshrc os restaura
# DEPOIS, de proposito. Se alguem mover a ordem de carregamento, isto quebra.
assert_bound '^R'      'Ctrl+R historico'  'fzf-history-widget'
assert_bound '^T'      'Ctrl+T arquivos'   'fzf-file-widget'
assert_bound '^[c'     'Alt+C diretorios'  'fzf-cd-widget'

echo ""
echo "=== 6. Autosuggestions ==="
# NOTA: o zsh NORMALIZA control chars para maiusculo ao listar o keymap.
# `bindkey '^f' ...` aparece como "^F" em `bindkey`. Asserir '^f' falharia
# mesmo com o bind correto.
assert_bound '^F'      'Aceitar sugestao'  'autosuggest-accept'
assert_bound '^G'      'Toggle sugestao'   'autosuggest-toggle'

echo ""
echo "=== 7. Clipboard ==="
assert_bound '^[y'     'Copiar linha'      '_df_copy_line'
assert_bound '^[p'     'Colar clipboard'   '_df_paste_clip'
assert_bound '^[w'     'Copiar PWD'        '_df_copy_pwd'

echo ""
echo "=== 8. Navegacao vi preservada apos o init do atuin ==="
# `atuin init zsh` sobrescreve k/j/'/' no keymap vicmd. O zshrc restaura.
VICMD=$(zsh -i -c 'bindkey -M vicmd' 2>/dev/null)
for pair in "k:up-line-or-history" "j:down-line-or-history"; do
  key=${pair%%:*}
  want=${pair#*:}
  got=$(printf '%s\n' "$VICMD" | grep -F "\"$key\"" | head -1)
  got=${got#*\" }
  if [[ "$got" == "$want" ]]; then
    ok "vicmd '$key' -> $want"
  else
    fail "vicmd '$key' — esperado '$want', encontrado '${got:-ausente}'"
  fi
done

echo ""
echo "=============================="
echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -gt 0 ]]; then
  echo "RESULTADO: FALHA"
  exit 1
fi
echo "RESULTADO: SUCESSO"
