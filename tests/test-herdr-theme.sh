#!/usr/bin/env bash
# Herdr: Catppuccin Mocha/Latte, atalho de tema e workspaces. Não toca em
# sessões reais: o theme-toggle roda com HOME, config e estado temporários.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
CFG="$REPO_DIR/terminal/herdr/config.toml"
TOGGLE="$REPO_DIR/scripts/theme-toggle"
echo "=== test-herdr-theme ==="

grep -q 'name = "catppuccin" # theme-toggle:name' "$CFG" && ok "tema base Catppuccin Mocha" || fail "tema base"
grep -q '^auto_switch = false' "$CFG" && ok "auto_switch desligado (Ghostty reporta sempre claro)" || fail "auto_switch"
grep -q 'theme-toggle:begin' "$CFG" && grep -q 'theme-toggle:end' "$CFG" && ok "marcadores do bloco de cores" || fail "marcadores"
grep -q 'key = "prefix+t"' "$CFG" && grep -q 'theme-toggle' "$CFG" && ok "atalho prefix+t chama theme-toggle" || fail "atalho prefix+t"
grep -q 'key = "prefix+a"' "$CFG" && grep -q 'herdr-projects.open-popup' "$CFG" && ok "plugin herdr-projects preservado" || fail "herdr-projects"
grep -q 'vim-herdr-navigation' "$CFG" && ok "navegação ctrl+hjkl preservada" || fail "navegação"
grep -q 'switch_workspace = "ctrl+1..9"' "$CFG" && ok "ctrl+1..9 troca workspace" || fail "ctrl+1..9"
grep -q '^enabled = true' <(sed -n '/^\[ui.sound\]/,/^\[/p' "$CFG") && ok "preferência de som preservada" || fail "som"

if ! grep -qiE 'opencode|openstrut|opentrust' "$CFG" "$TOGGLE"; then ok "sem ferramentas descontinuadas"; else fail "ferramenta descontinuada"; fi

# ciclo real do theme-toggle em ambiente isolado
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/home/.config/herdr" "$T/state"
cp "$CFG" "$T/home/.config/herdr/config.toml"
run() { HOME="$T/home" XDG_STATE_HOME="$T/state" HERDR_CONFIG_PATH="$T/home/.config/herdr/config.toml" PATH="/usr/bin:/bin" bash "$TOGGLE" "$1" >/dev/null 2>&1; }

run light
c="$T/home/.config/herdr/config.toml"
grep -q 'name = "catppuccin-latte" # theme-toggle:name' "$c" && ok "light: Catppuccin Latte" || fail "light: nome"
grep -q 'sidebar_bg = "#ccd0da"' "$c" && ok "light: sidebar Latte" || fail "light: sidebar"
run dark
grep -q 'name = "catppuccin" # theme-toggle:name' "$c" && ok "dark: Catppuccin Mocha" || fail "dark: nome"
grep -q 'sidebar_bg = "#181825"' "$c" && ok "dark: sidebar Mocha" || fail "dark: sidebar"
[[ "$(grep -c 'theme-toggle:begin' "$c")" -eq 1 ]] && ok "bloco gerado sem duplicar" || fail "bloco duplicado"
[[ "$(cat "$T/state/theme/mode")" == "dark" ]] && ok "estado salvo em dark" || fail "estado"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
