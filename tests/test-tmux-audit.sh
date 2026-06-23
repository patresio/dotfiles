#!/usr/bin/env bash
# ==============================================================================
# TESTE: Auditoria completa Tmux — configuração, bindings, scripts, plugins
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0
WARN=0
TMUX_CONF="$REPO_DIR/terminal/tmux/tmux.conf"
SOCKET="dotfiles-audit-$$"

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

cleanup() {
  tmux -L "$SOCKET" kill-server 2>/dev/null || true
}
trap cleanup EXIT

# --- Create isolated session --------------------------------------------------
echo ""
echo "=== Sessão isolada ==="

if ! command -v tmux >/dev/null 2>&1; then
  fail "tmux não encontrado"
  echo "RESULTADO: FALHA (tmux ausente)"
  exit 1
fi

TMUX_VERSION=$(tmux -V | grep -oE '[0-9]+\.[0-9]+' || echo "0.0")
if tmux -f "$TMUX_CONF" -L "$SOCKET" new-session -d -s audit 2>/dev/null; then
  ok "Sessão isolada criada (tmux $TMUX_VERSION)"
else
  fail "Falha ao criar sessão isolada"
  echo "RESULTADO: FALHA"
  exit 1
fi

# ==============================================================================
# 1. CONFIGURAÇÃO
# ==============================================================================
echo ""
echo "=== 1. Configuração ==="

# Prefix
prefix=$(tmux -L "$SOCKET" show-options -g prefix 2>/dev/null | awk '{print $2}')
if [[ "$prefix" == "C-a" ]]; then
  ok "Prefix = C-a"
else
  fail "Prefix = $prefix (esperado C-a)"
fi

# escape-time
esc=$(tmux -L "$SOCKET" show-options -g escape-time 2>/dev/null | awk '{print $2}')
if [[ "$esc" == "0" ]]; then
  ok "escape-time = 0"
else
  fail "escape-time = $esc (esperado 0)"
fi

# history-limit
hist=$(tmux -L "$SOCKET" show-options -g history-limit 2>/dev/null | awk '{print $2}')
if [[ "$hist" -ge 10000 ]]; then
  ok "history-limit = $hist"
else
  fail "history-limit = $hist (esperado >= 10000)"
fi

# mouse
mouse=$(tmux -L "$SOCKET" show-options -g mouse 2>/dev/null | awk '{print $2}')
if [[ "$mouse" == "on" ]]; then
  ok "mouse = on"
else
  fail "mouse = $mouse (esperado on)"
fi

# vi mode
vi_keys=$(tmux -L "$SOCKET" show-options -gw mode-keys 2>/dev/null | awk '{print $2}')
if [[ "$vi_keys" == "vi" ]]; then
  ok "mode-keys = vi"
else
  fail "mode-keys = $vi_keys (esperado vi)"
fi

# base-index
bi=$(tmux -L "$SOCKET" show-options -g base-index 2>/dev/null | awk '{print $2}')
if [[ "$bi" == "1" ]]; then
  ok "base-index = 1"
else
  fail "base-index = $bi (esperado 1)"
fi

# pane-base-index
pbi=$(tmux -L "$SOCKET" show-options -g pane-base-index 2>/dev/null | awk '{print $2}')
if [[ "$pbi" == "1" ]]; then
  ok "pane-base-index = 1"
else
  fail "pane-base-index = $pbi (esperado 1)"
fi

# renumber-windows
rw=$(tmux -L "$SOCKET" show-options -g renumber-windows 2>/dev/null | awk '{print $2}')
if [[ "$rw" == "on" ]]; then
  ok "renumber-windows = on"
else
  fail "renumber-windows = $rw (esperado on)"
fi

# focus-events
fe=$(tmux -L "$SOCKET" show-options -g focus-events 2>/dev/null | awk '{print $2}')
if [[ "$fe" == "on" ]]; then
  ok "focus-events = on"
else
  fail "focus-events = $fe (esperado on)"
fi

# status-position
sp=$(tmux -L "$SOCKET" show-options -g status-position 2>/dev/null | awk '{print $2}')
if [[ "$sp" == "bottom" ]]; then
  ok "status-position = bottom"
else
  fail "status-position = $sp (esperado bottom)"
fi

# set-clipboard
sc=$(tmux -L "$SOCKET" show-options -g set-clipboard 2>/dev/null | awk '{print $2}')
if [[ "$sc" == "on" ]]; then
  ok "set-clipboard = on"
else
  warn "set-clipboard = $sc (pode afetar clipboard)"
fi

# terminal
term=$(tmux -L "$SOCKET" show-options -g default-terminal 2>/dev/null | awk '{print $2}')
if [[ "$term" == "tmux-256color" ]]; then
  ok "default-terminal = tmux-256color"
else
  fail "default-terminal = $term (esperado tmux-256color)"
fi

# popup style
pbs=$(tmux -L "$SOCKET" show-options -g popup-border-lines 2>/dev/null | awk '{print $2}')
if [[ "$pbs" == "rounded" ]]; then
  ok "popup-border-lines = rounded"
else
  warn "popup-border-lines = $pbs"
fi

# ==============================================================================
# 2. BINDINGS
# ==============================================================================
echo ""
echo "=== 2. Bindings ==="

ALL_KEYS=$(tmux -L "$SOCKET" list-keys 2>/dev/null)

# Prefix bindings
for binding in "C-l" "f" "r" "a" "p" "P" "g" "u" "?" "I" "U" "D" "C" "O" "A" "|" "-"; do
  if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*${binding} "; then
    ok "Prefix + $binding existe"
  else
    # Try without space
    if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*${binding}$"; then
      ok "Prefix + $binding existe"
    else
      fail "Prefix + $binding não encontrado"
    fi
  fi
done

# Pane navigation (with prefix)
for key in h j k l; do
  if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*${key}.*select-pane"; then
    ok "Prefix + $key → select-pane"
  else
    fail "Prefix + $key → select-pane não encontrado"
  fi
done

# Pane resize (with prefix)
for key in H J K L; do
  if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*${key}.*resize-pane"; then
    ok "Prefix + $key → resize-pane"
  else
    fail "Prefix + $key → resize-pane não encontrado"
  fi
done

# Copy mode vi bindings
for key in v y; do
  if echo "$ALL_KEYS" | grep -q "bind-key.*-T copy-mode-vi.*${key}"; then
    ok "copy-mode-vi + $key existe"
  else
    fail "copy-mode-vi + $key não encontrado"
  fi
done

# Splits
if echo "$ALL_KEYS" | grep -q 'bind-key.*-T prefix.*"'.*split-window; then
  ok "Prefix + \" → split-window"
else
  fail "Prefix + \" → split-window não encontrado"
fi

if echo "$ALL_KEYS" | grep -q 'bind-key.*-T prefix.*%.*split-window'; then
  ok "Prefix + % → split-window"
else
  fail "Prefix + % → split-window não encontrado"
fi

# Reload
if echo "$ALL_KEYS" | grep -q 'bind-key.*-T prefix.*r.*source-file'; then
  ok "Prefix + r → source-file (reload)"
else
  fail "Prefix + r → source-file não encontrado"
fi

# Synchronize panes
if echo "$ALL_KEYS" | grep -q 'bind-key.*-T prefix.*a.*synchronize-panes'; then
  ok "Prefix + a → synchronize-panes"
else
  fail "Prefix + a → synchronize-panes não encontrado"
fi

# ==============================================================================
# 3. CONFLITOS
# ==============================================================================
echo ""
echo "=== 3. Conflitos ==="

# Check vim-tmux-navigator (C-h/j/k/l without prefix)
nav_count=$(echo "$ALL_KEYS" | grep -c 'C-[hjkl].*select-pane' || true)
if [[ "$nav_count" -ge 4 ]]; then
  ok "vim-tmux-navigator C-h/j/k/l configurado"
else
  warn "vim-tmux-navigator pode não estar funcionando ($nav_count bindings)"
fi

# Check prefix+h/j/k/l don't conflict with navigator
prefix_nav=$(echo "$ALL_KEYS" | grep -E 'bind-key.*-r.*-T prefix.*[hjkl].*select-pane' | wc -l)
if [[ "$prefix_nav" -eq 4 ]]; then
  ok "Prefix+h/j/k/l (com -r) não conflita com navigator"
else
  warn "Prefix+h/j/k/l pode ter conflito ($prefix_nav found)"
fi

# ==============================================================================
# 4. SCRIPTS
# ==============================================================================
echo ""
echo "=== 4. Scripts ==="

# tmux-fzf.sh
TMUX_FZF="$REPO_DIR/terminal/tmux/tmux-fzf.sh"
if [[ -f "$TMUX_FZF" ]]; then
  ok "tmux-fzf.sh existe"
  # Check shebang
  if head -1 "$TMUX_FZF" | grep -qE '^#!/usr/bin/env bash'; then
    ok "tmux-fzf.sh shebang bash"
  else
    fail "tmux-fzf.sh shebang incorreto"
  fi
  # Check set -euo pipefail
  if grep -q 'set -euo pipefail' "$TMUX_FZF"; then
    ok "tmux-fzf.sh usa set -euo pipefail"
  else
    fail "tmux-fzf.sh sem set -euo pipefail"
  fi
  # Check fzf validation
  if grep -q 'command -v fzf' "$TMUX_FZF"; then
    ok "tmux-fzf.sh valida fzf"
  else
    fail "tmux-fzf.sh não valida fzf"
  fi
  # Check no eval
  if grep -q 'eval ' "$TMUX_FZF"; then
    fail "tmux-fzf.sh contém eval"
  else
    ok "tmux-fzf.sh sem eval"
  fi
  # Check no hardcoded paths
  if grep -qE '/home/[a-zA-Z]+' "$TMUX_FZF"; then
    fail "tmux-fzf.sh contém caminho hardcoded"
  else
    ok "tmux-fzf.sh sem caminho hardcoded"
  fi
  # Check empty selection handling
  if grep -q 'selected.*-z\|\[\[ -z' "$TMUX_FZF"; then
    ok "tmux-fzf.sh trata seleção vazia"
  else
    fail "tmux-fzf.sh não trata seleção vazia"
  fi
  # Syntax check
  if bash -n "$TMUX_FZF" 2>/dev/null; then
    ok "tmux-fzf.sh syntax válido"
  else
    fail "tmux-fzf.sh erro de sintaxe"
  fi
else
  fail "tmux-fzf.sh não encontrado"
fi

# tmux-git-branch
TMUX_GIT="$REPO_DIR/terminal/tmux/tmux-git-branch"
if [[ -f "$TMUX_GIT" ]]; then
  ok "tmux-git-branch existe"
  # Check shebang
  if head -1 "$TMUX_GIT" | grep -qE '^#!/bin/sh'; then
    ok "tmux-git-branch shebang POSIX"
  else
    fail "tmux-git-branch shebang incorreto"
  fi
  # Check git validation
  if grep -q 'rev-parse.*is-inside-work-tree' "$TMUX_GIT"; then
    ok "tmux-git-branch valida repositório git"
  else
    fail "tmux-git-branch não valida repositório git"
  fi
  # Check no eval
  if grep -q 'eval ' "$TMUX_GIT"; then
    fail "tmux-git-branch contém eval"
  else
    ok "tmux-git-branch sem eval"
  fi
  # Check no hardcoded paths
  if grep -qE '/home/[a-zA-Z]+' "$TMUX_GIT"; then
    fail "tmux-git-branch contém caminho hardcoded"
  else
    ok "tmux-git-branch sem caminho hardcoded"
  fi
  # Syntax check
  if sh -n "$TMUX_GIT" 2>/dev/null; then
    ok "tmux-git-branch syntax válido"
  else
    fail "tmux-git-branch erro de sintaxe"
  fi
  # Test outside git repo
  result=$(cd /tmp && bash "$TMUX_GIT" /tmp 2>/dev/null || true)
  if [[ -z "$result" ]]; then
    ok "tmux-git-branch funciona fora de repositório git"
  else
    fail "tmux-git-branch retorna dados fora de git: $result"
  fi
else
  fail "tmux-git-branch não encontrado"
fi

# ==============================================================================
# 5. PLUGINS
# ==============================================================================
echo ""
echo "=== 5. Plugins ==="

# Check plugin declarations
for plugin in tpm tmux-resurrect tmux-continuum tmux-yank vim-tmux-navigator; do
  if grep -q "@plugin.*$plugin" "$TMUX_CONF"; then
    ok "Plugin $plugin declarado"
  else
    fail "Plugin $plugin não declarado"
  fi
done

# Check no deprecated plugins
for plugin in tmux-copycat tmux-prefix-highlight tmux-sessionist; do
  if grep -q "@plugin.*$plugin" "$TMUX_CONF"; then
    fail "Plugin deprecated $plugin ainda presente"
  else
    ok "Plugin deprecated $plugin removido"
  fi
done

# Check TPM is last
if tail -1 "$TMUX_CONF" | grep -q 'run.*tpm'; then
  ok "TPM init é última linha"
else
  fail "TPM init não é última linha"
fi

# Check resurrect config
if grep -q '@resurrect-capture-pane-contents' "$TMUX_CONF"; then
  ok "resurrect-capture-pane-contents configurado"
else
  fail "resurrect-capture-pane-contents não configurado"
fi

# Check continuum config
if grep -q '@continuum-save-interval' "$TMUX_CONF"; then
  ok "continuum-save-interval configurado"
else
  fail "continuum-save-interval não configurado"
fi

# Check continuum-restore is off (safe default)
if grep -q "@continuum-restore 'off'" "$TMUX_CONF"; then
  ok "continuum-restore = off (seguro)"
else
  warn "continuum-restore pode não ser off"
fi

# ==============================================================================
# 6. DEPENDÊNCIAS POR PERFIL
# ==============================================================================
echo ""
echo "=== 6. Dependências ==="

# Commands used in tmux.conf
for cmd in fzf lazygit tmux git xdg-open codex opencode claude; do
  if grep -q "$cmd" "$TMUX_CONF"; then
    if command -v "$cmd" >/dev/null 2>&1; then
      ok "Comando $cmd disponível"
    else
      warn "Comando $cmd referenciado mas não instalado"
    fi
  fi
done

# ==============================================================================
# 7. SEGURANÇA
# ==============================================================================
echo ""
echo "=== 7. Segurança ==="

# No eval in tmux.conf
if grep -q 'eval ' "$TMUX_CONF"; then
  fail "tmux.conf contém eval"
else
  ok "tmux.conf sem eval"
fi

# No hardcoded secrets
if grep -qE '(password|secret|token|api.key)' "$TMUX_CONF" 2>/dev/null; then
  fail "tmux.conf contém possível segredo"
else
  ok "tmux.conf sem segredos hardcoded"
fi

  # Scripts have proper error handling
  for script in tmux-fzf.sh tmux-git-branch; do
    script_path="$REPO_DIR/terminal/tmux/$script"
    if [[ -f "$script_path" ]]; then
      if grep -q 'set -e\|set -euo\|set -o errexit\|| exit' "$script_path"; then
        ok "$script usa errexit"
      else
        fail "$script sem errexit"
      fi
    fi
  done

# ==============================================================================
# 8. SESSÃO REAL — testes funcionais
# ==============================================================================
echo ""
echo "=== 8. Sessão funcional ==="

# Test window creation
if tmux -L "$SOCKET" new-window -t audit -n test-window 2>/dev/null; then
  ok "Criação de janela"
else
  fail "Falha ao criar janela"
fi

# Test split
if tmux -L "$SOCKET" split-window -h -t audit 2>/dev/null; then
  ok "Split horizontal"
else
  fail "Falha no split horizontal"
fi

if tmux -L "$SOCKET" split-window -v -t audit 2>/dev/null; then
  ok "Split vertical"
else
  fail "Falha no split vertical"
fi

# Test pane selection
if tmux -L "$SOCKET" select-pane -t audit:1.1 2>/dev/null; then
  ok "Seleção de painel"
else
  fail "Falha na seleção de painel"
fi

# Test copy mode
if tmux -L "$SOCKET" copy-mode -t audit 2>/dev/null; then
  ok "Copy mode"
  tmux -L "$SOCKET" send-keys -t audit Escape 2>/dev/null
else
  fail "Falha ao entrar no copy mode"
fi

# Test status bar
status_left=$(tmux -L "$SOCKET" display-message -p '#{status-left}' 2>/dev/null)
if [[ -n "$status_left" ]]; then
  ok "Status bar funciona"
else
  warn "Status bar pode estar vazia"
fi

# Test git branch in status
git_branch=$(tmux -L "$SOCKET" display-message -p '#{pane_current_path}' 2>/dev/null)
if [[ -n "$git_branch" ]]; then
  ok "pane_current_path funciona"
else
  fail "pane_current_path falhou"
fi

# ==============================================================================
# 9. POPUPS
# ==============================================================================
echo ""
echo "=== 9. Popups ==="

# Check popup options are set
popup_border=$(tmux -L "$SOCKET" show-options -g popup-border-style 2>/dev/null | awk '{print $2}')
if [[ -n "$popup_border" ]]; then
  ok "popup-border-style definido"
else
  warn "popup-border-style não definido"
fi

popup_bg=$(tmux -L "$SOCKET" show-options -g popup-style 2>/dev/null | awk '{print $2}')
if [[ -n "$popup_bg" ]]; then
  ok "popup-style definido"
else
  warn "popup-style não definido"
fi

# ==============================================================================
# 10. HARDcoded paths
# ==============================================================================
echo ""
echo "=== 10. Caminhos hardcoded ==="

# Check for /mnt/data in tmux.conf
if grep -q '/mnt/data' "$TMUX_CONF"; then
  warn "tmux.conf contém /mnt/data (pode não existir em todos os sistemas)"
else
  ok "Sem /mnt/data hardcoded"
fi

# Check for ~/.local/bin references
if grep -q '~/.local/bin' "$TMUX_CONF"; then
  ok "Referência a ~/.local/bin (esperado)"
else
  ok "Sem referência a ~/.local/bin"
fi

# ==============================================================================
# 11. PALETA ADWAITA DARK
# ==============================================================================
echo ""
echo "=== 11. Paleta Adwaita Dark ==="

for color in "#1d1d20" "#ffffff" "#5e5c64" "#c0bfbc" "#241f31" "#57e389" "#51a1ff" "#4fd2fd" "#c061cb" "#f8e45c"; do
  if grep -Fqi "$color" "$TMUX_CONF"; then
    ok "Cor Adwaita Dark $color presente"
  else
    fail "Cor Adwaita Dark $color ausente"
  fi
done

for color in "#16181a" "#7b8496" "#3c4048" "#5eff6c" "#5ef1ff" "#5ea1ff" "#bd5eff" "#f1ff5e" "#1e1e2e" "#cdd6f4" "#a6e3a1" "#89b4fa" "#585b70" "#45475a" "#cba6f7" "#f9e2af"; do
  if grep -Fqi "$color" "$TMUX_CONF"; then
    fail "Cor antiga $color ainda presente"
  else
    ok "Cor antiga $color ausente"
  fi
done

# ==============================================================================
# Resultado
# ==============================================================================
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
