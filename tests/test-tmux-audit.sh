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
TMUX_COMMON="$REPO_DIR/terminal/tmux/tmux.common.conf"
SOCKET="dotfiles-audit-$$"

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

# tmux.conf faz `source-file ~/.tmux.*.conf`. Para não tocar na configuração
# real do usuário, o teste NUNCA sobrescreve: cria só os arquivos ausentes
# (copiados do repo) e remove, no fim, somente os que ele mesmo criou.
CREATED_FILES=()
ensure_home_file() {
  local src="$1" dest="$2"
  if [[ ! -e "$dest" && ! -L "$dest" ]]; then
    cp "$src" "$dest" && CREATED_FILES+=("$dest")
  fi
}

cleanup() {
  tmux -L "$SOCKET" kill-server 2>/dev/null || true
  local f
  for f in "${CREATED_FILES[@]+"${CREATED_FILES[@]}"}"; do rm -f -- "$f"; done
}
trap cleanup EXIT

ensure_home_file "$TMUX_COMMON" "$HOME/.tmux.common.conf"
ensure_home_file "$REPO_DIR/terminal/tmux/tmux.reset.conf" "$HOME/.tmux.reset.conf"
ensure_home_file "$REPO_DIR/terminal/tmux/sesh.conf" "$HOME/.tmux.sesh.conf"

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
  sleep 4  # TPM carrega plugins em background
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

# status-position — barra no topo, como no omerxx/dotfiles (catppuccin-tmux)
sp=$(tmux -L "$SOCKET" show-options -g status-position 2>/dev/null | awk '{print $2}')
if [[ "$sp" == "top" ]]; then
  ok "status-position = top"
else
  fail "status-position = $sp (esperado top)"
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

# Prefix bindings efetivos. C-l e C foram removidos: C-l é do
# vim-tmux-navigator; C era o Codex morto. w/e são window/project picker.
for binding in "w" "e" "f" "r" "a" "p" "P" "g" "u" "?" "I" "U" "D" "A" "C-y" "]" "b" "|" "-"; do
  if tmux -L "$SOCKET" list-keys -T prefix "$binding" >/dev/null 2>&1; then
    ok "Prefix + $binding existe"
  else
    fail "Prefix + $binding não encontrado"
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
  if tmux -L "$SOCKET" list-keys -T copy-mode-vi "$key" >/dev/null 2>&1; then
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
if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*r.*source-file"; then
  ok "Prefix + r → source-file (reload)"
else
  fail "Prefix + r → source-file não encontrado"
fi

# Synchronize panes
if echo "$ALL_KEYS" | grep -q "bind-key.*-T prefix.*a.*synchronize-panes\|bind.*-T prefix.*a.*set.*synchronize"; then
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
# Use word boundary to avoid matching "Right", "Left" etc.
prefix_nav=$(echo "$ALL_KEYS" | grep -E 'bind-key.*-r.*-T prefix.*[[:space:]]+(h|j|k|l)[[:space:]]+select-pane' | wc -l)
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

# Check plugin declarations (check both tmux.conf and tmux.common.conf)
for plugin in tpm tmux-resurrect tmux-continuum tmux-yank vim-tmux-navigator; do
  if grep -q "@plugin.*$plugin" "$TMUX_CONF" || grep -q "@plugin.*$plugin" "$TMUX_COMMON"; then
    ok "Plugin $plugin declarado"
  else
    fail "Plugin $plugin não declarado"
  fi
done

# Check no deprecated plugins
for plugin in tmux-copycat tmux-prefix-highlight tmux-sessionist; do
  if grep -q "@plugin.*$plugin" "$TMUX_CONF" || grep -q "@plugin.*$plugin" "$TMUX_COMMON"; then
    fail "Plugin deprecated $plugin ainda presente"
  else
    ok "Plugin deprecated $plugin removido"
  fi
done

# TPM: nada que ele precise ler (@plugin, opções @...) pode vir depois do run.
# Depois dele só cabem binds que sobrescrevem os dos plugins (cópia estilo vim
# acima do tmux-yank) — antes do run, o plugin os apagaria.
if ! grep -q "^run '~/.tmux/plugins/tpm/tpm'" "$TMUX_CONF"; then
  fail "TPM init ausente"
elif sed -n "/^run '~\/.tmux\/plugins\/tpm\/tpm'/,\$p" "$TMUX_CONF" | tail -n +2 | grep -Eq '^[[:space:]]*set(-option)?[[:space:]]+-g[[:space:]]+@'; then
  fail "Opção/plugin @ depois do run do TPM (o TPM não a enxerga)"
else
  ok "TPM init depois de todos os @plugin e opções @"
fi

# Check resurrect config (in common)
if grep -q '@resurrect-capture-pane-contents' "$TMUX_COMMON"; then
  ok "resurrect-capture-pane-contents configurado"
else
  fail "resurrect-capture-pane-contents não configurado"
fi

# Check continuum config (in common)
if grep -q '@continuum-save-interval' "$TMUX_COMMON"; then
  ok "continuum-save-interval configurado"
else
  fail "continuum-save-interval não configurado"
fi

# Check continuum-restore is off (safe default)
if grep -q "@continuum-restore 'off'" "$TMUX_COMMON"; then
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
for cmd in fzf lazygit tmux git xdg-open claude; do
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
# 11. PALETA AYU MIRAGE
# ==============================================================================
# O tmux usava a paleta Adwaita/GNOME (#1d1d20, #ff9b5c, #c061cb) enquanto o
# Starship usava ayu_mirage e o Ghostty o tema ayu — as tres camadas visiveis
# ao mesmo tempo, com paletas diferentes. Agora as tres compartilham ayu mirage.
echo ""
echo "=== 11. Paleta ayu mirage ==="

# Procura a cor em tmux.conf/tmux.common.conf IGNORANDO comentarios.
# Sem o filtro de comentarios, seria impossivel documentar no proprio arquivo
# de que paleta viemos ("antes era #ff9b5c...") sem reprovar o teste.
# NOTA: monta o conteudo numa variavel ANTES de filtrar. Com `set -o pipefail`
# (ativo no topo deste arquivo), um `grep -q` no fim do pipe fecha a saida cedo,
# o `sed` a montante recebe SIGPIPE e o pipefail transforma isso em falha do
# comando inteiro — fazendo cores presentes serem reportadas como ausentes.
check_color() {
  # Um único awk, sem pipeline e sem grep -q: determinístico sob pipefail.
  # Linhas de comentário são ignoradas; comentários inline após `# ` também.
  awk -v color="$1" '
    /^[[:space:]]*#/ { next }
    {
      line = $0
      sub(/#[[:space:]].*$/, "", line)
      if (index(tolower(line), tolower(color))) found = 1
    }
    END { exit(found ? 0 : 1) }
  ' "$TMUX_CONF" "$TMUX_COMMON"
}

# Cores que DEVEM estar presentes (ayu mirage — iguais as do starship.toml).
# No desktop a barra agora é do catppuccin-tmux; a paleta ayu segue no
# tmux.common.conf (perfil server, copy-mode, popups). #87d96c só existia na
# status-left ayu do desktop, removida junto com ela.
for color in "#1f2430" "#cbccc6" "#707a8c" "#ffd173" "#73d0ff" "#facc6e" "#f28779"; do
  if check_color "$color"; then
    ok "Cor ayu mirage $color presente"
  else
    fail "Cor ayu mirage $color ausente"
  fi
done

# Cores de paletas anteriores que NAO devem reaparecer.
# Inclui a Adwaita (#1d1d20...), que era a paleta ate a unificacao, e as
# catppuccin/cyberdream de migracoes mais antigas.
for color in "#1d1d20" "#c0bfbc" "#241f31" "#ff9b5c" "#c061cb" "#57e389" "#4fd2fd" "#51a1ff" "#f8e45c" "#e05b5b" \
             "#16181a" "#7b8496" "#3c4048" "#5eff6c" "#5ef1ff" "#5ea1ff" "#bd5eff" "#f1ff5e" \
             "#1e1e2e" "#cdd6f4" "#a6e3a1" "#89b4fa" "#585b70" "#45475a" "#cba6f7" "#f9e2af"; do
  if check_color "$color"; then
    fail "Cor de paleta antiga $color ainda presente"
  else
    ok "Cor de paleta antiga $color ausente"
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
