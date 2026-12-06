#!/usr/bin/env bash
# Herdr no estilo do gist do victor-falcon, adaptado ao Linux/Ghostty:
# teclas, sidebar, tema que herda o Ghostty e theme-toggle sem efeitos reais.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
CFG="$REPO_DIR/terminal/herdr/config.toml"
GHOSTTY="$REPO_DIR/terminal/ghostty/config.ghostty"
TOGGLE="$REPO_DIR/scripts/theme-toggle"
echo "=== test-herdr-theme ==="

has() { grep -qE "$1" "$2"; }

# --- tema: herda o Ghostty, sem arquivo gerado ---------------------------------
has '^name = "terminal"' "$CFG" && ok "theme.name = terminal (herda o Ghostty)" || fail "theme.name"
has '^auto_switch = false' "$CFG" && ok "auto_switch desligado" || fail "auto_switch"
has '^panel_bg = "reset"' "$CFG" && ok "panel_bg reset (opacidade e blur do Ghostty)" || fail "panel_bg"
if ! has 'theme-toggle:(begin|end|name)' "$CFG"; then ok "config.toml sem marcadores gerados"; else fail "marcadores de tema no arquivo versionado"; fi

# --- teclas do gist -----------------------------------------------------------
has '^previous_workspace = "ctrl\+shift\+k"' "$CFG" && has '^next_workspace = "ctrl\+shift\+j"' "$CFG" && ok "workspace: ctrl+shift+k/j" || fail "workspace"
has '^previous_tab = "ctrl\+shift\+h"' "$CFG" && has '^next_tab = "ctrl\+shift\+l"' "$CFG" && ok "aba: ctrl+shift+h/l" || fail "aba"
has '^switch_tab = "prefix\+1\.\.9"' "$CFG" && ok "prefix+1..9 troca de aba" || fail "switch_tab"
has '^workspaces = "ctrl"' "$CFG" && has '^agents = "ctrl\+shift"' "$CFG" && ok "indexed: ctrl+1..9 e ctrl+shift+1..9" || fail "indexed"
has '^new_worktree = "prefix\+n"' "$CFG" && has '^remove_worktree = "prefix\+d"' "$CFG" && ok "worktree: prefix+n / prefix+d" || fail "worktree"
has '^previous_agent = "prefix\+,"' "$CFG" && has '^next_agent = "prefix\+\."' "$CFG" && ok "agente: prefix+, e prefix+." || fail "agente"
has '^directory = "/backup/workingtrees"' "$CFG" && ok "worktrees em /backup/workingtrees" || fail "worktrees"
has '^copy_on_select = true' "$CFG" && ok "copy_on_select" || fail "copy_on_select"
has 'key = "prefix\+ctrl\+g"' "$CFG" && has 'key = "prefix\+shift\+c"' "$CFG" && ok "popups: lazygit e shell" || fail "popups"
has 'key = "prefix\+t"' "$CFG" && ok "atalho de tema prefix+t" || fail "prefix+t"

# --- aparência: painéis independentes -----------------------------------------
has '^pane_borders = "always"' "$CFG" && has '^pane_gaps = true' "$CFG" && has '^pane_outer_borders = true' "$CFG" && ok "painéis com moldura e vão" || fail "painéis"
has '^hide_tab_bar_when_single_tab = false' "$CFG" && has '^tab_bar_position = "top"' "$CFG" && ok "barra de abas sempre visível" || fail "barra de abas"
has '^open_notification_target = "prefix\+o"' "$CFG" && ok "prefix+o abre o alvo da notificação" || fail "open_notification_target"

# --- sidebar compacta ---------------------------------------------------------
has 'rows = \[\["state_icon", "agent", "workspace"\], \["terminal_title_stripped"' "$CFG" && ok "sidebar de agentes compacta" || fail "agentes"
has 'rows = \[\["state_icon", "workspace", "branch", "git_status"\]\]' "$CFG" && ok "sidebar de projetos: nome, branch e git" || fail "projetos"

# --- recursos preservados -----------------------------------------------------
for k in vim-herdr-navigation herdr-file-viewer persiyanov.reviewr; do
  has "$k" "$CFG" && ok "plugin $k preservado" || fail "plugin $k"
done
if ! has "herdr-projects" "$CFG"; then ok "plugin removido sem referência residual"; else fail "herdr-projects residual"; fi
sed -n '/^\[ui.sound\]/,/^\[/p' "$CFG" | grep -q '^enabled = true' && ok "preferência de som preservada" || fail "som"
if ! grep -qiE 'opencode|openstrut|opentrust' "$CFG" "$TOGGLE" "$GHOSTTY"; then ok "sem ferramentas descontinuadas"; else fail "ferramenta descontinuada"; fi

# --- Ghostty sem conflito com o herdr -----------------------------------------
for d in h j k l; do has "^keybind = ctrl\+shift\+$d=unbind" "$GHOSTTY" || { fail "ctrl+shift+$d livre no Ghostty"; continue; }; done
has '^keybind = performable:ctrl\+h=goto_split:left' "$GHOSTTY" && ok "Ghostty: ctrl+hjkl performable" || fail "ctrl+hjkl"
if command -v ghostty >/dev/null 2>&1; then
  out=$(ghostty +list-keybinds 2>/dev/null || true)
  if grep -qE 'ctrl\+shift\+[hjkl]=goto_split' <<<"$out"; then fail "Ghostty ainda usa ctrl+shift+hjkl"; else ok "Ghostty não captura ctrl+shift+hjkl"; fi
fi

# --- theme-toggle sem efeitos reais -------------------------------------------
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/home" "$T/state" "$T/bin"
# espiões: qualquer pkill/kill/tmux/herdr chamado pelo script fica registrado
for cmd in pkill kill pgrep tmux herdr; do
  printf '#!/bin/sh\necho "%s $*" >> "%s/calls.log"\nexit 0\n' "$cmd" "$T" >"$T/bin/$cmd"
  chmod +x "$T/bin/$cmd"
done
before=$(git -C "$REPO_DIR" status --porcelain -- terminal scripts | sort)
run() { HOME="$T/home" XDG_STATE_HOME="$T/state" THEME_TOGGLE_NO_SIGNALS=1 PATH="$T/bin:/usr/bin:/bin" bash "$TOGGLE" "$1" >/dev/null 2>&1; }

run light
[[ "$(cat "$T/state/theme/mode")" == "light" ]] && ok "light grava o estado" || fail "estado light"
grep -q 'Catppuccin Latte' "$T/state/theme/ghostty.conf" && ok "light: Ghostty Latte" || fail "ghostty light"
run dark
grep -q 'Catppuccin Mocha' "$T/state/theme/ghostty.conf" && ok "dark: Ghostty Mocha" || fail "ghostty dark"
[[ ! -s "$T/calls.log" ]] && ok "nenhum sinal, tmux ou herdr chamado (NO_SIGNALS)" || { fail "chamadas reais:"; cat "$T/calls.log"; }
after=$(git -C "$REPO_DIR" status --porcelain -- terminal scripts | sort)
[[ "$before" == "$after" ]] && ok "alternar o tema não altera arquivos versionados" || fail "Git sujo após alternar"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
