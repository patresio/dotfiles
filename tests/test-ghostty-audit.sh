#!/usr/bin/env bash
# ==============================================================================
# TESTE: Auditoria funcional Ghostty
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0
WARN=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

echo "=== 1. Arquivos e links ==="
THEME_FILE="$REPO_DIR/terminal/ghostty/themes/cyberdream"

if [[ -f "$THEME_FILE" ]]; then
  ok "Tema fallback cyberdream existe no repositório"
else
  fail "Tema fallback cyberdream ausente"
fi

if grep -q "terminal/ghostty/themes/cyberdream:\$HOME/.config/ghostty/themes/cyberdream" "$REPO_DIR/manifests/links.conf"; then
  ok "Entrada do tema fallback cyberdream no links.conf"
else
  fail "Entrada do tema fallback cyberdream ausente no links.conf"
fi

if [[ -f "/usr/share/ghostty/themes/Synthwave" ]]; then
  ok "/usr/share/ghostty/themes/Synthwave existe"
else
  fail "/usr/share/ghostty/themes/Synthwave ausente"
fi

echo ""
echo "=== 2. Configurações essenciais (local.ghostty) ==="
LOCAL_FILE="$REPO_DIR/terminal/ghostty/local.ghostty"

if grep -q "^theme = Synthwave" "$LOCAL_FILE"; then
  ok "theme = Synthwave"
else
  fail "theme não configurado corretamente"
fi

if grep -q "^background-opacity = 0.85" "$LOCAL_FILE"; then
  ok "background-opacity = 0.85"
else
  fail "background-opacity não é 0.85"
fi

if grep -q "^font-family = JetBrainsMono Nerd Font" "$LOCAL_FILE"; then
  ok "font-family = JetBrainsMono Nerd Font"
else
  fail "font-family não é JetBrainsMono Nerd Font"
fi

if grep -q "^background-blur = true" "$LOCAL_FILE"; then
  ok "background-blur = true"
else
  fail "background-blur não está ativo"
fi

if grep -q "^window-show-tab-bar = never" "$LOCAL_FILE"; then
  ok "window-show-tab-bar = never"
else
  fail "window-show-tab-bar incorreto"
fi

if grep -q "^gtk-titlebar-style = native" "$LOCAL_FILE"; then
  ok "gtk-titlebar-style = native"
else
  fail "gtk-titlebar-style incorreto"
fi

if grep -q "background-opacity-cells = true" "$LOCAL_FILE"; then
  fail "background-opacity-cells explícito (proibido)"
else
  ok "background-opacity-cells ausente (correto)"
fi

echo ""
echo "=== 3. Validação da paleta do tema fallback (cyberdream) ==="
if grep -q "^palette = 0=" "$THEME_FILE" && grep -q "^palette = 15=" "$THEME_FILE"; then
  ok "Paleta ANSI completa detectada"
else
  fail "Paleta ANSI ausente ou incompleta"
fi

for prop in background foreground cursor-color; do
  if grep -q "^${prop} = " "$THEME_FILE"; then
    ok "Propriedade $prop definida"
  else
    fail "Propriedade $prop ausente"
  fi
done

echo ""
echo "=============================="
TOTAL=$((PASS + FAIL + WARN))
echo "Total: $TOTAL | Passou: $PASS | Falhou: $FAIL | Avisos: $WARN"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
else
  echo "RESULTADO: FALHA"
fi

exit "$FAIL"
