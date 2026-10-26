#!/usr/bin/env bash
# Teste: Integração FZF + Tmux
# Valida: config, scripts, bindings, dependências, instalação
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FAIL=0

ok() { echo "OK: $1"; }
fail() { echo "FALHA: $1"; FAIL=1; }

# ==============================================================================
# 1. fzf_setup.zsh — não sobrescreve bindings
# ==============================================================================
echo ""
echo "=== 1. fzf_setup.zsh ==="

SETUP="$REPO_DIR/terminal/fzf/setup.zsh"

# Não deve conter `fzf --zsh` como comando (excluindo comentários)
if grep -v '^\s*#' "$SETUP" | grep -q 'fzf --zsh'; then
  fail "fzf_setup.zsh contém 'fzf --zsh' como comando (sobrescreve bindings)"
else
  ok "Sem 'fzf --zsh' como comando (bindings preservados)"
fi

# Deve carregar key-bindings.zsh
if grep -q 'key-bindings.zsh' "$SETUP"; then
  ok "Carrega key-bindings.zsh"
else
  fail "Não carrega key-bindings.zsh"
fi

# Deve carregar completion.zsh
if grep -q 'completion.zsh' "$SETUP"; then
  ok "Carrega completion.zsh"
else
  fail "Não carrega completion.zsh"
fi

# Não deve ter source <(fzf)
if grep -q 'source <(fzf' "$SETUP"; then
  fail "fzf_setup.zsh ainda usa source <(fzf ...)"
else
  ok "Sem source <(fzf ...)"
fi

# ==============================================================================
# 2. fzf_options.zsh — configuração completa
# ==============================================================================
echo ""
echo "=== 2. fzf_options.zsh ==="

OPTS="$REPO_DIR/terminal/fzf/options.zsh"

# Deve definir FZF_DEFAULT_OPTS
if grep -q 'FZF_DEFAULT_OPTS' "$OPTS"; then
  ok "FZF_DEFAULT_OPTS definido"
else
  fail "FZF_DEFAULT_OPTS não definido"
fi

# Deve definir FZF_DEFAULT_COMMAND
if grep -q 'FZF_DEFAULT_COMMAND' "$OPTS"; then
  ok "FZF_DEFAULT_COMMAND definido"
else
  fail "FZF_DEFAULT_COMMAND não definido"
fi

# Deve ter fallback para fd → fdfind → find
if grep -q 'command -v fd' "$OPTS" && grep -q 'command -v fdfind' "$OPTS"; then
  ok "Fallback fd → fdfind presente"
else
  fail "Fallback fd/fdfind ausente"
fi

# Deve ter fallback para bat → batcat → sed
if grep -q 'command -v bat' "$OPTS" && grep -q 'command -v batcat' "$OPTS"; then
  ok "Fallback bat → batcat presente"
else
  fail "Fallback bat/batcat ausente"
fi

# Deve ter fallback para eza → exa → ls
if grep -q 'command -v eza' "$OPTS" && grep -q 'command -v exa' "$OPTS"; then
  ok "Fallback eza → exa presente"
else
  fail "Fallback eza/exa ausente"
fi

# Deve ter FZF_CTRL_T_COMMAND
if grep -q 'FZF_CTRL_T_COMMAND' "$OPTS"; then
  ok "FZF_CTRL_T_COMMAND definido"
else
  fail "FZF_CTRL_T_COMMAND não definido"
fi

# Deve ter FZF_ALT_C_COMMAND
if grep -q 'FZF_ALT_C_COMMAND' "$OPTS"; then
  ok "FZF_ALT_C_COMMAND definido"
else
  fail "FZF_ALT_C_COMMAND não definido"
fi

# Cores devem ser adaptativas: nomes ANSI (seguem o tema do terminal, inclusive
# o theme-toggle claro/escuro) ou checagem de COLORTERM. Hex fixo no --color não.
if ! grep -E -- '--color=' "$OPTS" | grep -qE '#[0-9a-fA-F]{6}'; then
  ok "Cores adaptativas (nomes ANSI, sem hex fixo)"
elif grep -q 'COLORTERM' "$OPTS"; then
  ok "Cores adaptativas (COLORTERM check)"
else
  fail "Cores hardcoded sem adaptatividade"
fi

# ==============================================================================
# 3. .tmux.conf — config válida
# ==============================================================================
echo ""
echo "=== 3. .tmux.conf ==="

TMUX_CONF="$REPO_DIR/terminal/tmux/tmux.conf"
TMUX_COMMON="$REPO_DIR/terminal/tmux/tmux.common.conf"

# Deve ter prefix C-a
if grep -q 'prefix C-a' "$TMUX_CONF"; then
  ok "Prefix C-a"
else
  fail "Prefix C-a ausente"
fi

# Deve ter mouse on (em tmux.common.conf)
if grep -q 'mouse on' "$TMUX_COMMON"; then
  ok "Mouse habilitado"
else
  fail "Mouse não habilitado"
fi

# Deve ter vi mode (em tmux.common.conf)
if grep -q 'mode-keys vi' "$TMUX_COMMON"; then
  ok "Vi mode"
else
  fail "Vi mode ausente"
fi

# Deve ter Ghostty terminal-features (em tmux.common.conf)
if grep -q 'ghostty' "$TMUX_COMMON"; then
  ok "Ghostty terminal-features"
else
  fail "Ghostty não configurado"
fi

# TPM: exatamente um `run ... tpm`, depois de todas as declarações @plugin
# de tmux.conf. Overrides de bindings podem vir depois (ex.: cópia estilo vim).
tpm_lines=$(grep -nE "^run(-shell)?[[:space:]].*tpm/tpm" "$TMUX_CONF" | cut -d: -f1)
last_plugin=$(grep -nE "^set -g @plugin " "$TMUX_CONF" | tail -1 | cut -d: -f1)
if [[ $(wc -w <<<"$tpm_lines") -eq 1 && -n "$last_plugin" && "$tpm_lines" -gt "$last_plugin" ]]; then
  ok "TPM init presente uma vez, depois das declarações de plugin"
else
  fail "TPM init ausente, duplicado ou antes de declarações @plugin"
fi

# ==============================================================================
# 4. .tmux.conf — bindings FZF
# ==============================================================================
echo ""
echo "=== 4. Bindings FZF no tmux ==="

# Prefix+w para tmux-fzf.sh
# Este bind ficava em C-l, mas o plugin vim-tmux-navigator registra C-l e o TPM
# carrega DEPOIS do tmux.conf, sobrescrevendo-o. Comprovado com:
#   tmux list-keys -T prefix | grep 'C-l'   ->   send-keys C-l
# Por isso o teste agora exige `w` (window), que nenhum plugin reivindica.
if grep -q 'bind w.*tmux-fzf.sh' "$TMUX_CONF"; then
  ok "Prefix+w para tmux-fzf.sh"
else
  fail "Binding Prefix+w para tmux-fzf.sh ausente"
fi

# f para fzf-preview
if grep -q "bind f.*fzf-preview" "$TMUX_CONF"; then
  ok "Prefix+f para fzf-preview"
else
  fail "Binding f para fzf-preview ausente"
fi

# Popups com verificação de dependências (if-shell)
popup_count=$(grep -c 'if-shell.*command -v' "$TMUX_CONF" || true)
if [[ "$popup_count" -ge 2 ]]; then
  ok "Popups com verificação de dependências ($popup_count)"
else
  fail "Popups sem verificação de dependências ($popup_count)"
fi

# ==============================================================================
# 5. .tmux.conf — plugins
# ==============================================================================
echo ""
echo "=== 5. Plugins TPM ==="

# NÃO deve ter tmux-copycat (deprecated)
if grep -q 'tmux-copycat' "$TMUX_CONF"; then
  fail "tmux-copycat ainda presente (deprecated)"
else
  ok "tmux-copycat removido"
fi

# NÃO deve ter tmux-prefix-highlight (redundante com #{pane_in_mode})
if grep -q 'tmux-prefix-highlight' "$TMUX_CONF"; then
  fail "tmux-prefix-highlight ainda presente (redundante)"
else
  ok "tmux-prefix-highlight removido"
fi

# Deve ter tpm, yank, resurrect, continuum, vim-tmux-navigator
for plugin in tpm tmux-yank tmux-resurrect tmux-continuum vim-tmux-navigator; do
  if grep -q "$plugin" "$TMUX_CONF" || grep -q "$plugin" "$TMUX_COMMON"; then
    ok "Plugin $plugin presente"
  else
    fail "Plugin $plugin ausente"
  fi
done

# ==============================================================================
# 6. .tmux.conf — sem conflitos
# ==============================================================================
echo ""
echo "=== 6. Sem conflitos ==="

# bind -r h/j/k/l NÃO deve ser sobrescrito por vim-tmux-navigator
# vim-tmux-navigator usa C-h/j/k/l (sem prefix), nossos usam prefix + h/j/k/l
if grep -q 'bind -r h select-pane' "$TMUX_CONF" || grep -q 'bind -r h select-pane' "$TMUX_COMMON"; then
  ok "bind -r h/j/k/l preservados (com prefix)"
else
  fail "bind -r h/j/k/l ausentes"
fi

# ==============================================================================
# 7. Scripts — existência e executabilidade
# ==============================================================================
echo ""
echo "=== 7. Scripts ==="

for script in terminal/fzf/scripts/preview terminal/tmux/tmux-fzf.sh terminal/tmux/tmux-git-branch; do
  if [[ -f "$REPO_DIR/$script" ]]; then
    ok "Script $script existe"
    if [[ -x "$REPO_DIR/$script" ]]; then
      ok "Script $script é executável"
    else
      fail "Script $script NÃO é executável"
    fi
  else
    fail "Script $script não encontrado"
  fi
done

# ==============================================================================
# 8. Scripts — shebang correto
# ==============================================================================
echo ""
echo "=== 8. Shebangs ==="

for script in terminal/fzf/scripts/preview terminal/tmux/tmux-fzf.sh terminal/tmux/tmux-git-branch; do
  if head -1 "$REPO_DIR/$script" | grep -qE '^#!/bin/(ba)?sh|^#!/usr/bin/env (ba)?sh'; then
    ok "$script tem shebang POSIX"
  else
    fail "$script sem shebang POSIX"
  fi
done

# ==============================================================================
# 9. Scripts — sem caminhos hardcoded de usuário
# ==============================================================================
echo ""
echo "=== 9. Sem caminhos hardcoded ==="

for script in terminal/fzf/scripts/preview terminal/tmux/tmux-fzf.sh terminal/tmux/tmux-git-branch; do
  if grep -qE '/home/[a-zA-Z]+' "$REPO_DIR/$script"; then
    fail "$script contém caminho hardcoded de usuário"
  else
    ok "$script sem caminho hardcoded"
  fi
done

# ==============================================================================
# 10. install.sh — instalação de helpers
# ==============================================================================
echo ""
echo "=== 10. install.sh ==="

INSTALL="$REPO_DIR/install.sh"

# Deve verificar fzf antes de instalar fzf-preview
if grep -A5 'fzf-preview' "$INSTALL" | grep -q 'command -v fzf'; then
  ok "install.sh verifica fzf antes de fzf-preview"
else
  fail "install.sh NÃO verifica fzf antes de fzf-preview"
fi

# Deve verificar fzf+tmux antes de instalar tmux-fzf.sh
if grep -A5 'tmux-fzf.sh' "$INSTALL" | grep -q 'command -v fzf.*command -v tmux\|command -v tmux.*command -v fzf'; then
  ok "install.sh verifica fzf+tmux antes de tmux-fzf.sh"
else
  fail "install.sh NÃO verifica fzf+tmux antes de tmux-fzf.sh"
fi

# Deve ter eza/exa no verify_bootstrap quando tools estiver ativo
VERIFY="$REPO_DIR/bootstrap/verify.sh"
if grep -q 'eza/exa' "$INSTALL" || grep -q 'component_is_active tools' "$INSTALL" || \
   grep -q 'eza/exa' "$VERIFY" || grep -q 'component_is_active tools' "$VERIFY"; then
  ok "verify_bootstrap inclui checagem condicional de ferramentas extras"
else
  fail "verify_bootstrap sem checagem condicional de ferramentas extras"
fi

# ==============================================================================
# 11. Sem chamadas de rede no startup do Zsh
# ==============================================================================
echo ""
echo "=== 11. Startup limpo ==="

for file in terminal/fzf/setup.zsh terminal/fzf/options.zsh; do
  if grep -q 'curl\|wget' "$REPO_DIR/$file"; then
    fail "$file contém chamada de rede"
  else
    ok "$file sem chamadas de rede"
  fi
done

# ==============================================================================
# 12. fzf-preview — usa fallbacks
# ==============================================================================
echo ""
echo "=== 12. fzf-preview ==="

PREVIEW="$REPO_DIR/terminal/fzf/scripts/preview"

# Deve ter fallback bat → batcat → sed
if grep -q 'command -v bat' "$PREVIEW" && grep -q 'command -v batcat' "$PREVIEW"; then
  ok "fzf-preview tem fallback bat/batcat"
else
  fail "fzf-preview sem fallback bat/batcat"
fi

# Deve ter fallback eza → exa → ls
if grep -q 'command -v eza' "$PREVIEW" && grep -q 'command -v exa' "$PREVIEW"; then
  ok "fzf-preview tem fallback eza/exa"
else
  fail "fzf-preview sem fallback eza/exa"
fi

# Deve usar EDITOR com fallback para nvim
if grep -q 'EDITOR.*nvim' "$PREVIEW"; then
  ok "fzf-preview usa EDITOR com fallback nvim"
else
  fail "fzf-preview sem fallback EDITOR"
fi

# ==============================================================================
# 13. tmux-fzf.sh — verificação de fzf
# ==============================================================================
echo ""
echo "=== 13. tmux-fzf.sh ==="

TMUX_FZF="$REPO_DIR/terminal/tmux/tmux-fzf.sh"

if grep -q 'command -v fzf' "$TMUX_FZF"; then
  ok "tmux-fzf.sh verifica fzf"
else
  fail "tmux-fzf.sh não verifica fzf"
fi

if grep -q 'tmux display-message' "$TMUX_FZF"; then
  ok "tmux-fzf.sh mostra mensagem de erro"
else
  fail "tmux-fzf.sh sem mensagem de erro"
fi

# ==============================================================================
# 14. Zsh syntax check (arquivos .zsh)
# ==============================================================================
echo ""
echo "=== 14. Zsh syntax ==="

ZSH_FILES=$(find "$REPO_DIR" -maxdepth 1 -name '*.zsh' -type f)
ZSH_OK=true
for f in $ZSH_FILES; do
  if ! zsh -n "$f" 2>/dev/null; then
    fail "Erro de sintaxe em: $(basename "$f")"
    ZSH_OK=false
  fi
done
if [[ "$ZSH_OK" == true ]]; then
  ok "Todos os arquivos .zsh passam em zsh -n"
fi

# ==============================================================================
# 15. tmux -f (validação da config)
# ==============================================================================
echo ""
echo "=== 15. tmux config ==="

if command -v tmux >/dev/null 2>&1; then
  if tmux -L "dotfiles-test-$$" -f "$TMUX_CONF" start-server \; kill-server 2>/dev/null; then
    ok "tmux -f .tmux.conf carrega sem erro"
  else
    # tmux start-server + kill-server pode falhar em ambientes sem terminal
    # Mas se tmux -f não dá erro de parse, está ok
    if tmux -L "dotfiles-test-$$" -f "$TMUX_CONF" new-session -d 2>/dev/null; then
      ok "tmux -f .tmux.conf carrega sem erro"
      tmux -L "dotfiles-test-$$" kill-server 2>/dev/null || true
    else
      fail "tmux -f .tmux.conf falhou"
    fi
  fi
else
  echo "AVISO: tmux não encontrado, pulando validação"
fi

# ==============================================================================
# Resultado
# ==============================================================================
echo ""
echo "=============================="
echo "Total: 15 seções | Falhas: $FAIL"
if [[ "$FAIL" -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
  echo "  → PASSOU"
else
  echo "RESULTADO: FALHA"
fi

exit "$FAIL"
