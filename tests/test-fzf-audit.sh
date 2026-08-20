#!/usr/bin/env bash
# ==============================================================================
# TESTE: Auditoria funcional FZF — configuração, bindings, preview, portabilidade
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0
WARN=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

# ==============================================================================
# 1. ARQUIVOS E CARREGAMENTO
# ==============================================================================
echo ""
echo "=== 1. Arquivos e carregamento ==="

FZF_OPTIONS="$REPO_DIR/terminal/fzf/options.zsh"
FZF_SETUP="$REPO_DIR/terminal/fzf/setup.zsh"
FZF_PREVIEW="$REPO_DIR/terminal/fzf/scripts/preview"

for f in "$FZF_OPTIONS" "$FZF_SETUP" "$FZF_PREVIEW"; do
  if [[ -f "$f" ]]; then
    ok "$(basename "$f") existe"
  else
    fail "$(basename "$f") não encontrado"
  fi
done

# Syntax check
for f in "$FZF_OPTIONS" "$FZF_SETUP"; do
  if zsh -n "$f" 2>/dev/null; then
    ok "$(basename "$f") syntax válido"
  else
    fail "$(basename "$f") erro de sintaxe"
  fi
done

if bash -n "$FZF_PREVIEW" 2>/dev/null; then
  ok "preview syntax válido"
else
  fail "preview erro de sintaxe"
fi

# No network calls in startup files
for f in "$FZF_OPTIONS" "$FZF_SETUP"; do
  if grep -v '^\s*#' "$f" | grep -qE 'curl |wget |http://|https://' 2>/dev/null; then
    fail "$(basename "$f") contém chamada de rede"
  else
    ok "$(basename "$f") sem chamada de rede"
  fi
done

# Load order: options before setup
options_line=$(grep -n "fzf_options\|fzf_options.zsh" "$REPO_DIR/shell/zsh/zshrc.zsh" 2>/dev/null | head -1 | cut -d: -f1)
setup_line=$(grep -n "fzf.zsh\|fzf_setup" "$REPO_DIR/shell/zsh/zshrc.zsh" 2>/dev/null | head -1 | cut -d: -f1)
if [[ -n "$options_line" && -n "$setup_line" && "$options_line" -lt "$setup_line" ]]; then
  ok "Load order: options antes de setup"
else
  warn "Load order: não foi possível verificar (options=$options_line, setup=$setup_line)"
fi

# Symlinks exist
if [[ -L "$HOME/.fzf_options.zsh" && -L "$HOME/.fzf.zsh" ]]; then
  ok "Symlinks ~/.fzf_options.zsh e ~/.fzf.zsh existem"
else
  fail "Symlinks fzf não encontrados em HOME"
fi

# ==============================================================================
# 2. VARIÁVEIS FZF
# ==============================================================================
echo ""
echo "=== 2. Variáveis FZF ==="

# Load options in a subshell to inspect
eval "$(timeout 5 zsh -f -c "
  source '$FZF_OPTIONS' 2>/dev/null
  print -r -- \"FZF_DEFAULT_COMMAND=\\\"\$FZF_DEFAULT_COMMAND\\\"\"
  print -r -- \"FZF_CTRL_T_COMMAND=\\\"\$FZF_CTRL_T_COMMAND\\\"\"
  print -r -- \"FZF_CTRL_T_OPTS_LEN=\${#FZF_CTRL_T_OPTS}\"
  print -r -- \"FZF_ALT_C_COMMAND=\\\"\$FZF_ALT_C_COMMAND\\\"\"
  print -r -- \"FZF_DEFAULT_OPTS_LEN=\${#FZF_DEFAULT_OPTS}\"
" 2>/dev/null)"

# FZF_DEFAULT_COMMAND
if [[ -n "${FZF_DEFAULT_COMMAND:-}" ]]; then
  ok "FZF_DEFAULT_COMMAND definido"
  if echo "$FZF_DEFAULT_COMMAND" | grep -q "fd\|fdfind\|find"; then
    ok "FZF_DEFAULT_COMMAND usa fd/fdfind/find"
  else
    fail "FZF_DEFAULT_COMMAND não usa ferramenta conhecida"
  fi
  if echo "$FZF_DEFAULT_COMMAND" | grep -q "\-\-exclude\|not -path"; then
    ok "FZF_DEFAULT_COMMAND tem exclusões"
  else
    warn "FZF_DEFAULT_COMMAND sem exclusões (.git, node_modules)"
  fi
else
  fail "FZF_DEFAULT_COMMAND não definido"
fi

# FZF_CTRL_T_COMMAND
if [[ -n "${FZF_CTRL_T_COMMAND:-}" ]]; then
  ok "FZF_CTRL_T_COMMAND definido"
else
  fail "FZF_CTRL_T_COMMAND não definido"
fi

# FZF_CTRL_T_OPTS — must have working preview (not literal ${_fzf_preview_cmd})
if [[ "${FZF_CTRL_T_OPTS_LEN:-0}" -gt 20 ]]; then
  ok "FZF_CTRL_T_OPTS tem conteúdo (${FZF_CTRL_T_OPTS_LEN} chars)"
  # Check preview is expanded (not literal variable reference)
  ctrl_t_opts_content=$(timeout 5 zsh -f -c "source '$FZF_OPTIONS' 2>/dev/null; print -r -- \"\$FZF_CTRL_T_OPTS\"" 2>/dev/null)
  if echo "$ctrl_t_opts_content" | grep -q "command -v eza\|command -v bat\|command -v sed"; then
    ok "FZF_CTRL_T_OPTS preview expandido corretamente"
  elif echo "$ctrl_t_opts_content" | grep -q '_fzf_preview_cmd'; then
    fail "FZF_CTRL_T_OPTS contém referência literal _fzf_preview_cmd (preview quebrado)"
  else
    ok "FZF_CTRL_T_OPTS preview presente"
  fi
else
  fail "FZF_CTRL_T_OPTS vazio ou muito curto"
fi

# FZF_ALT_C_COMMAND
if [[ -n "${FZF_ALT_C_COMMAND:-}" ]]; then
  ok "FZF_ALT_C_COMMAND definido"
  if echo "$FZF_ALT_C_COMMAND" | grep -q "\-\-type d\|type d"; then
    ok "FZF_ALT_C_COMMAND busca diretórios"
  else
    fail "FZF_ALT_C_COMMAND não busca diretórios"
  fi
else
  fail "FZF_ALT_C_COMMAND não definido"
fi

# FZF_DEFAULT_OPTS
if [[ "${FZF_DEFAULT_OPTS_LEN:-0}" -gt 50 ]]; then
  ok "FZF_DEFAULT_OPTS definido (${FZF_DEFAULT_OPTS_LEN} chars)"
else
  fail "FZF_DEFAULT_OPTS vazio ou muito curto"
fi

# No eval in options
if grep -q 'eval ' "$FZF_OPTIONS"; then
  fail "options.zsh contém eval"
else
  ok "options.zsh sem eval"
fi

# No hardcoded paths
if grep -qE '/home/[a-zA-Z]+' "$FZF_OPTIONS" 2>/dev/null; then
  fail "options.zsh contém caminho hardcoded"
else
  ok "options.zsh sem caminho hardcoded"
fi

# ==============================================================================
# 3. FALLBACKS MULTI-DISTRO
# ==============================================================================
echo ""
echo "=== 3. Fallbacks ==="

# fd → fdfind → find
if grep -q 'command -v fd' "$FZF_OPTIONS" && grep -q 'command -v fdfind' "$FZF_OPTIONS"; then
  ok "Fallback fd → fdfind implementado"
else
  fail "Fallback fd → fdfind ausente"
fi

if grep -q 'command -v eza' "$FZF_OPTIONS" && grep -q 'command -v exa' "$FZF_OPTIONS"; then
  ok "Fallback eza → exa implementado"
else
  fail "Fallback eza → exa ausente"
fi

if grep -q 'command -v bat' "$FZF_OPTIONS" && grep -q 'command -v batcat' "$FZF_OPTIONS"; then
  ok "Fallback bat → batcat implementado"
else
  fail "Fallback bat → batcat ausente"
fi

# Find fallback exists
if grep -q 'find . -type f' "$FZF_OPTIONS"; then
  ok "Find fallback (sem fd) implementado"
else
  fail "Find fallback ausente"
fi

# ==============================================================================
# 4. BINDINGS
# ==============================================================================
echo ""
echo "=== 4. Bindings ==="

# Key-bindings file exists in fzf package
FZF_KEY_BINDINGS=""
FZF_COMPLETION=""
for dir in "$HOME/.fzf/shell" "/usr/share/fzf" "/usr/share/doc/fzf/examples" "/usr/local/share/fzf"; do
  if [[ -f "$dir/key-bindings.zsh" ]]; then
    FZF_KEY_BINDINGS="$dir/key-bindings.zsh"
    break
  fi
done
for dir in "$HOME/.fzf/shell" "/usr/share/fzf" "/usr/share/doc/fzf/examples" "/usr/local/share/fzf"; do
  if [[ -f "$dir/completion.zsh" ]]; then
    FZF_COMPLETION="$dir/completion.zsh"
    break
  fi
done

if [[ -n "$FZF_KEY_BINDINGS" ]]; then
  ok "fzf key-bindings.zsh encontrado em $FZF_KEY_BINDINGS"
else
  warn "fzf key-bindings.zsh não encontrado no sistema; setup.zsh ignora com segurança"
fi

if [[ -n "$FZF_COMPLETION" ]]; then
  ok "fzf completion.zsh encontrado em $FZF_COMPLETION"
else
  warn "fzf completion.zsh não encontrado no sistema; setup.zsh ignora com segurança"
fi

# Check setup.zsh does NOT use fzf --zsh (which overwrites custom bindings)
if grep -v '^\s*#' "$FZF_SETUP" | grep -q 'fzf --zsh'; then
  fail "setup.zsh usa fzf --zsh (sobrescreve bindings)"
else
  ok "setup.zsh não usa fzf --zsh"
fi

# Check Ctrl+T, Ctrl+R, Alt+C are configured (via FZF_DEFAULT_OPTS or key-bindings)
if grep -q 'ctrl-t\|CTRL_T' "$FZF_OPTIONS" "$FZF_KEY_BINDINGS" 2>/dev/null; then
  ok "Ctrl+T binding configurado"
else
  warn "Ctrl+T binding não verificado"
fi

if grep -q 'ctrl-r\|CTRL_R' "$FZF_OPTIONS" "$FZF_KEY_BINDINGS" 2>/dev/null; then
  ok "Ctrl+R binding configurado"
else
  warn "Ctrl+R binding não verificado"
fi

if grep -q 'alt-c\|ALT_C' "$FZF_OPTIONS" "$FZF_KEY_BINDINGS" 2>/dev/null; then
  ok "Alt+C binding configurado"
else
  warn "Alt+C binding não verificado"
fi

# ==============================================================================
# 5. PREVIEW
# ==============================================================================
echo ""
echo "=== 5. Preview ==="

# Check preview command has all fallbacks
if grep -q 'command -v bat' "$FZF_OPTIONS" && grep -q 'command -v batcat' "$FZF_OPTIONS"; then
  ok "Preview: fallback bat → batcat"
else
  fail "Preview: fallback bat → batcat ausente"
fi

if grep -q 'command -v eza' "$FZF_OPTIONS" && grep -q 'command -v exa' "$FZF_OPTIONS"; then
  ok "Preview: fallback eza → exa"
else
  fail "Preview: fallback eza → exa ausente"
fi

if grep -q 'ls -la' "$FZF_OPTIONS"; then
  ok "Preview: fallback ls para diretórios"
else
  fail "Preview: fallback ls ausente"
fi

if grep -q 'sed -n' "$FZF_OPTIONS"; then
  ok "Preview: fallback sed para arquivos"
else
  fail "Preview: fallback sed ausente"
fi

# Preview handles directories
if grep -q '\[ -d' "$FZF_OPTIONS"; then
  ok "Preview: trata diretórios"
else
  fail "Preview: não trata diretórios"
fi

# Preview script has shebang and set -euo pipefail
if head -1 "$FZF_PREVIEW" | grep -qE '^#!/usr/bin/env bash'; then
  ok "preview shebang bash"
else
  fail "preview shebang incorreto"
fi

if grep -q 'set -euo pipefail' "$FZF_PREVIEW"; then
  ok "preview usa set -euo pipefail"
else
  fail "preview sem errexit"
fi

# Preview validates fzf
if grep -q 'command -v fzf' "$FZF_PREVIEW" 2>/dev/null || grep -q 'fzf --' "$FZF_PREVIEW"; then
  ok "preview invoca fzf"
else
  warn "preview não invoca fzf diretamente"
fi

# ==============================================================================
# 6. SEGURANÇA
# ==============================================================================
echo ""
echo "=== 6. Segurança ==="

# No eval
for f in "$FZF_OPTIONS" "$FZF_SETUP"; do
  if grep -q 'eval ' "$f"; then
    fail "$(basename "$f") contém eval"
  else
    ok "$(basename "$f") sem eval"
  fi
done

# No hardcoded secrets
for f in "$FZF_OPTIONS" "$FZF_SETUP" "$FZF_PREVIEW"; do
  if grep -qE '(password|secret|token|api.key)' "$f" 2>/dev/null; then
    fail "$(basename "$f") contém possível segredo"
  else
    ok "$(basename "$f") sem segredos"
  fi
done

# No exec in preview
if grep -q 'exec ' "$FZF_PREVIEW"; then
  fail "preview contém exec"
else
  ok "preview sem exec"
fi

# ==============================================================================
# 7. PORTABILIDADE
# ==============================================================================
echo ""
echo "=== 7. Portabilidade ==="

# Works without bat
if grep -q 'command -v bat' "$FZF_OPTIONS"; then
  ok "Funciona sem bat (usa batcat/sed)"
else
  warn "Depende de bat"
fi

# Works without eza
if grep -q 'command -v eza' "$FZF_OPTIONS"; then
  ok "Funciona sem eza (usa exa/ls)"
else
  warn "Depende de eza"
fi

# Works without fd
if grep -q 'command -v fd' "$FZF_OPTIONS"; then
  ok "Funciona sem fd (usa fdfind/find)"
else
  warn "Depende de fd"
fi

# No GUI dependencies
if grep -qE 'xdg-open|code |nautilus|dolphin' "$FZF_OPTIONS" "$FZF_SETUP" 2>/dev/null; then
  warn "Depende de ferramentas GUI"
else
  ok "Sem dependências GUI"
fi

# ==============================================================================
# 8. DEPENDÊNCIAS POR PLATAFORMA
# ==============================================================================
echo ""
echo "=== 8. Dependências ==="

for cmd in fzf; do
  if command -v "$cmd" >/dev/null 2>&1; then
    ok "$cmd disponível"
  else
    fail "$cmd não encontrado"
  fi
done

for cmd in fd fdfind bat batcat eza exa rg; do
  if command -v "$cmd" >/dev/null 2>&1; then
    ok "$cmd disponível"
  else
    warn "$cmd não instalado (fallback ativo)"
  fi
done

# =============================================================================
# 9. ZLE WIDGETS (regressão: unhandled ZLE widget warnings)
# =============================================================================

echo ""
echo "=== 9. ZLE Widget Validation ==="

# 9.1: key-bindings.zsh discoverable by setup.zsh
fzf_shell_found=false
for dir in "$HOME/.fzf/shell" "/usr/share/fzf/shell" "/usr/share/fzf" "/usr/local/share/fzf/shell" "/usr/local/share/fzf"; do
  if [[ -f "$dir/key-bindings.zsh" ]]; then
    fzf_shell_found=true
    break
  fi
done
if [[ "$fzf_shell_found" == true ]]; then
  ok "key-bindings.zsh discoverable by setup.zsh search path"
else
  fail "key-bindings.zsh NOT found in any search path"
fi

# 9.2: widgets registered in ZLE
widget_check=$(zsh -lic '
  zmodload zsh/zleparameter
  print "fzf-history=${widgets[fzf-history-widget]-MISSING}"
  print "fzf-file=${widgets[fzf-file-widget]-MISSING}"
' 2>&1)

if echo "$widget_check" | grep -q "fzf-history=user:"; then
  ok "fzf-history-widget registered in ZLE"
else
  fail "fzf-history-widget NOT registered (MISSING)"
fi

if echo "$widget_check" | grep -q "fzf-file=user:"; then
  ok "fzf-file-widget registered in ZLE"
else
  fail "fzf-file-widget NOT registered (MISSING)"
fi

# 9.3: no "unhandled ZLE widget" warnings
warnings=$(zsh -lic 'exit' 2>&1)
if echo "$warnings" | grep -q "unhandled ZLE widget"; then
  fail "zsh -lic produces 'unhandled ZLE widget' warnings"
else
  ok "zsh -lic clean — no unhandled ZLE widget warnings"
fi

# 9.4: Ctrl+R and Ctrl+T bound to fzf widgets
bind_output=$(zsh -lic 'bindkey | grep -E "\\^R|\\^T"' 2>&1)
if echo "$bind_output" | grep -q '^"\^R" fzf-history-widget'; then
  ok "Ctrl+R bound to fzf-history-widget"
else
  fail "Ctrl+R NOT bound to fzf-history-widget"
fi

if echo "$bind_output" | grep -q '^"\^T" fzf-file-widget'; then
  ok "Ctrl+T bound to fzf-file-widget"
else
  fail "Ctrl+T NOT bound to fzf-file-widget"
fi

# =============================================================================
# Resultado
# =============================================================================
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
