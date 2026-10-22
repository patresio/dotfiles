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
THEME_FILE="$REPO_DIR/terminal/ghostty/themes/ayu"

if [[ -f "$THEME_FILE" ]]; then
  ok "Tema ayu existe no repositório"
else
  fail "Tema ayu ausente"
fi

if grep -q "terminal/ghostty/themes/ayu:\$HOME/.config/ghostty/themes/ayu" "$REPO_DIR/manifests/links.conf"; then
  ok "Entrada do tema ayu no links.conf"
else
  fail "Entrada do tema ayu ausente no links.conf"
fi

if [[ -f "$REPO_DIR/terminal/ghostty/themes/cyberdream" ]]; then
  ok "Tema fallback cyberdream também disponível no repositório"
else
  warn "Tema fallback cyberdream ausente (opcional)"
fi

echo ""
echo "=== 2. Configurações essenciais (config.ghostty) ==="
# As asserções abaixo liam local.ghostty, que era uma CÓPIA byte-a-byte do
# config.ghostty — toda a config (86 keybinds inclusive) era parseada 2x a cada
# abertura do terminal. local.ghostty voltou a ser o que o nome diz: overrides
# por máquina, não-versionado e normalmente vazio. A fonte da verdade é o
# config.ghostty, e é ele que este teste deve auditar.
LOCAL_FILE="$REPO_DIR/terminal/ghostty/config.ghostty"

# Catppuccin Mocha por padrão; o Latte vem do include do theme-toggle.
if grep -q "^theme = Catppuccin Mocha" "$LOCAL_FILE" && grep -q "^config-file = ?~/.local/state/theme/ghostty.conf" "$LOCAL_FILE"; then
  ok "theme = Catppuccin Mocha + include do theme-toggle"
else
  fail "theme não configurado corretamente (esperado: Catppuccin Mocha + include do theme-toggle)"
fi

# 0.88: efeito acrílico (nvim e tmux com fundo transparente por cima).
if grep -q "^background-opacity = 0.88" "$LOCAL_FILE"; then
  ok "background-opacity = 0.88"
else
  fail "background-opacity não é 0.88"
fi

if grep -q "^unfocused-split-opacity = 0.9" "$LOCAL_FILE"; then
  ok "unfocused-split-opacity = 0.9"
else
  fail "unfocused-split-opacity não é 0.9"
fi

if grep -q "^font-family = JetBrainsMono Nerd Font" "$LOCAL_FILE"; then
  ok "font-family = JetBrainsMono Nerd Font"
else
  fail "font-family não é JetBrainsMono Nerd Font"
fi

# Ghostty 1.3 aceita boolean ou intensidade inteira na mesma chave. Valores
# positivos ativam blur; a config usa 20. No KDE a intensidade é ignorada e o
# compositor aplica seu valor global.
if grep -qE '^background-blur = (true|[1-9][0-9]*)$' "$LOCAL_FILE"; then
  ok "background-blur está ativo"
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

# Opções mortas/legadas encontradas na auditoria do Ghostty 1.3.1 Linux.
if grep -qE '^font-thicken(-strength)?[[:space:]]*=' "$LOCAL_FILE"; then
  fail "font-thicken é macOS-only e não deve estar na config compartilhada"
else
  ok "font-thicken macOS-only ausente"
fi
if grep -qE '^background-blur-radius[[:space:]]*=' "$LOCAL_FILE"; then
  fail "background-blur-radius legado presente; use background-blur = <int>"
else
  ok "background-blur-radius legado ausente"
fi
if grep -qE '^clipboard-write[[:space:]]*=' "$LOCAL_FILE"; then
  fail "clipboard-write não existe na config efetiva do Ghostty 1.3.1"
else
  ok "clipboard-write legado ausente"
fi
if grep -qE '^command[[:space:]]*=[[:space:]]*/usr/bin/zsh' "$LOCAL_FILE"; then
  fail "shell hardcoded em /usr/bin/zsh"
else
  ok "shell não está hardcoded"
fi
if grep -q '^clipboard-read = ask$' "$LOCAL_FILE"; then
  ok "leitura OSC 52 exige confirmação"
else
  fail "clipboard-read deve ser ask"
fi

echo ""
echo "=== 3. Validação da paleta do tema ayu ==="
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

echo ""
echo "=== 4. Detecção de configuração Ghostty legada (obsoleta) ==="
# Quando a arquitetura ativa usa config.ghostty → local.ghostty,
# um arquivo solto ~/.config/ghostty/config conflita e pode confundir
# auditorias futuras (já aconteceu — valores diverge: theme=catppuccin,
# opacity=0.85 vs local.ghostty theme=ayu, opacity=0.95)
LEGACY_CONFIG="$HOME/.config/ghostty/config"
if [[ -f "$LEGACY_CONFIG" ]]; then
  fail "Arquivo legado ~/.config/ghostty/config existe — conflito potencial"
else
  ok "Nenhum arquivo ~/.config/ghostty/config legado (cadeia ativa única)"
fi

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
