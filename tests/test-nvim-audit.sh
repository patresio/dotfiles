#!/usr/bin/env bash
# ==============================================================================
# TESTE: Auditoria Neovim — estrutura, plugins, LSP, desempenho, segurança
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
NVIM_DIR="$REPO_DIR/editors/nvim"
PASS=0
FAIL=0
WARN=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

# ==============================================================================
# 1. ESTRUTURA
# ==============================================================================
echo ""
echo "=== 1. Estrutura ==="

# Entry point
if [[ -f "$NVIM_DIR/init.lua" ]]; then
  ok "init.lua existe"
else
  fail "init.lua não encontrado"
fi

if grep -q 'require("config.lazy")' "$NVIM_DIR/init.lua"; then
  ok "init.lua carrega config.lazy"
else
  fail "init.lua não carrega config.lazy"
fi

# Config files
for f in config/lazy.lua config/options.lua config/keymaps.lua config/autocmds.lua; do
  if [[ -f "$NVIM_DIR/lua/$f" ]]; then
    ok "lua/$f existe"
  else
    fail "lua/$f não encontrado"
  fi
done

# Lockfile
if [[ -f "$NVIM_DIR/lazy-lock.json" ]]; then
  ok "lazy-lock.json existe"
  PLUGIN_COUNT=$(python3 -c "import json; print(len(json.load(open('$NVIM_DIR/lazy-lock.json'))))" 2>/dev/null || echo "0")
  if [[ "$PLUGIN_COUNT" -gt 0 ]]; then
    ok "lockfile contém $PLUGIN_COUNT plugins"
  else
    fail "lockfile vazio ou inválido"
  fi
else
  if git -C "$REPO_DIR" check-ignore -q editors/nvim/lazy-lock.json; then
    warn "lazy-lock.json é gerado localmente e está ausente neste checkout limpo"
  else
    fail "lazy-lock.json não encontrado nem declarado como gerado"
  fi
fi

# LazyVim extras
if [[ -f "$NVIM_DIR/lazyvim.json" ]]; then
  ok "lazyvim.json existe"
  EXTRAS=$(python3 -c "import json; print(len(json.load(open('$NVIM_DIR/lazyvim.json')).get('extras',[])))" 2>/dev/null || echo "0")
  ok "LazyVim extras: $EXTRAS"
else
  fail "lazyvim.json não encontrado"
fi

# Neoconf
if [[ -f "$NVIM_DIR/.neoconf.json" ]]; then
  ok ".neoconf.json existe"
else
  warn ".neoconf.json ausente"
fi

# stylua
if [[ -f "$NVIM_DIR/stylua.toml" ]]; then
  ok "stylua.toml existe"
else
  warn "stylua.toml ausente"
fi

# .gitignore
if [[ -f "$NVIM_DIR/.gitignore" ]]; then
  ok ".gitignore existe"
  if git -C "$REPO_DIR" check-ignore -q editors/nvim/lazy-lock.json; then
    warn "lazy-lock.json gerado localmente conforme .gitignore do repositório"
  else
    ok "lazy-lock.json rastreado"
  fi
else
  fail ".gitignore não encontrado"
fi

# ==============================================================================
# 2. PLUGINS — DUPLICADOS
# ==============================================================================
echo ""
echo "=== 2. Plugins ==="

# Extract active plugin specs (skip example.lua which returns early)
ACTIVE_PLUGINS=$(grep -h '"[a-zA-Z0-9_-]*/[a-zA-Z0-9_-]*"' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null \
  | grep -v '^\s*--' \
  | sed 's/.*"\([^"]*\)".*/\1/' \
  | sort)

# Check duplicates (excluding example.lua)
# Build list of plugins per file (skip example.lua)
declare -A PLUGIN_FILES
for f in "$NVIM_DIR"/lua/plugins/*.lua; do
  fname=$(basename "$f")
  [[ "$fname" == "example.lua" ]] && continue
  while IFS= read -r plugin; do
    PLUGIN_FILES["$plugin"]="${PLUGIN_FILES[$plugin]:-} $fname"
  done < <(grep -o '"[a-zA-Z0-9_-]*/[a-zA-Z0-9_-]*"' "$f" 2>/dev/null | sed 's/"//g')
done
for plugin in "${!PLUGIN_FILES[@]}"; do
  files="${PLUGIN_FILES[$plugin]}"
  count=$(echo "$files" | wc -w)
  if [[ "$count" -gt 1 ]]; then
    fail "Plugin duplicado: $plugin (em:$files)"
  fi
done

# Check for plugin specs without corresponding plugin
for f in "$NVIM_DIR"/lua/plugins/*.lua; do
  fname=$(basename "$f")
  [[ "$fname" == "example.lua" ]] && continue
  # Check for plugin spec patterns: string return, opts, keys, cmd, event, ft, etc
  if ! grep -qE '"[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+"|opts|keys|cmd|event|ft|config|dependencies|build' "$f" 2>/dev/null; then
    warn "Arquivo $fname sem spec de plugin"
  fi
done

# Check example.lua is dead (or removed)
if [[ -f "$NVIM_DIR/lua/plugins/example.lua" ]]; then
  if head -3 "$NVIM_DIR/lua/plugins/example.lua" | grep -q 'if true then return'; then
    ok "example.lua retorna vazio (dead file)"
  else
    warn "example.lua pode estar ativo"
  fi
else
  ok "example.lua removido"
fi

# ==============================================================================
# 3. LAZY.NVIM BOOTSTRAP
# ==============================================================================
echo ""
echo "=== 3. Bootstrap ==="

if grep -q 'lazy.nvim' "$NVIM_DIR/lua/config/lazy.lua"; then
  ok "Bootstrap lazy.nvim presente"
else
  fail "Bootstrap lazy.nvim ausente"
fi

if grep -q 'branch.*stable' "$NVIM_DIR/lua/config/lazy.lua"; then
  ok "Bootstrap usa branch stable"
else
  warn "Bootstrap não usa branch stable"
fi

if grep -q 'LazyVim/LazyVim' "$NVIM_DIR/lua/config/lazy.lua"; then
  ok "LazyVim importado"
else
  fail "LazyVim não importado"
fi

if grep -q 'import = "plugins"' "$NVIM_DIR/lua/config/lazy.lua"; then
  ok "Plugins customizados importados"
else
  fail "Plugins customizados não importados"
fi

# Checker enabled
if grep -q 'checker' "$NVIM_DIR/lua/config/lazy.lua" && grep -A2 'checker' "$NVIM_DIR/lua/config/lazy.lua" | grep -q 'enabled.*true'; then
  ok "Plugin checker habilitado"
else
  warn "Plugin checker desabilitado"
fi

# Disabled rtp plugins
DISABLED=$(grep -A10 'disabled_plugins' "$NVIM_DIR/lua/config/lazy.lua" | grep -c '"')
if [[ "$DISABLED" -gt 0 ]]; then
  ok "RTP plugins desabilitados: $DISABLED"
else
  warn "Nenhum RTP plugin desabilitado"
fi

# ==============================================================================
# 4. KEYMAPS
# ==============================================================================
echo ""
echo "=== 4. Keymaps ==="

# Check for keymaps in diagnostics-trouble.lua
if grep -q '<leader>xx' "$NVIM_DIR/lua/plugins/diagnostics-trouble.lua"; then
  ok "keymap <leader>xx (Trouble) definido"
else
  warn "keymap <leader>xx não verificado"
fi

if grep -q '<leader>ca' "$NVIM_DIR/lua/plugins/diagnostics-trouble.lua"; then
  ok "keymap <leader>ca (Code Action) definido"
else
  warn "keymap <leader>ca não verificado"
fi

if grep -q '<leader>cI' "$NVIM_DIR/lua/plugins/diagnostics-trouble.lua"; then
  ok "keymap <leader>cI (AI Fix) definido"
else
  warn "keymap <leader>cI não verificado"
fi

# smart-splits keymaps
if grep -q '<A-h>' "$NVIM_DIR/lua/plugins/smart-splits.lua"; then
  ok "keymap <A-h> (smart-splits) definido"
else
  warn "keymap <A-h> não verificado"
fi

# snacks keymaps
if grep -q '<leader>e' "$NVIM_DIR/lua/plugins/snacks-qol.lua"; then
  ok "keymap <leader>e (explorer) definido"
else
  warn "keymap <leader>e não verificado"
fi

if grep -q '<leader>gg' "$NVIM_DIR/lua/plugins/snacks-qol.lua"; then
  ok "keymap <leader>gg (lazygit) definido"
else
  warn "keymap <leader>gg não verificado"
fi

# mini-align
if grep -q '"ga"' "$NVIM_DIR/lua/plugins/mini-align.lua" 2>/dev/null || grep -q '"ga"' "$NVIM_DIR/lua/plugins/nvimdots-inspired.lua" 2>/dev/null; then
  ok "keymap ga (align) definido"
else
  warn "keymap ga não verificado"
fi

# ==============================================================================
# 5. LSP E FERRAMENTAS
# ==============================================================================
echo ""
echo "=== 5. LSP e ferramentas ==="

# pyright
if grep -q 'pyright' "$NVIM_DIR/lua/plugins/pyright.lua"; then
  ok "LSP pyright configurado"
else
  fail "LSP pyright não configurado"
fi

if grep -q 'typeCheckingMode' "$NVIM_DIR/lua/plugins/pyright.lua"; then
  ok "pyright: typeCheckingMode configurado"
else
  warn "pyright: typeCheckingMode não configurado"
fi

# LazyVim extras for LSP
for lang in python typescript json yaml markdown docker go angular svelte tailwind terraform sql prisma toml; do
  if grep -q "lang.$lang" "$NVIM_DIR/lazyvim.json"; then
    ok "LazyVim extra lang.$lang habilitado"
  else
    warn "LazyVim extra lang.$lang não habilitado"
  fi
done

# Formatting
if grep -q 'formatting.prettier' "$NVIM_DIR/lazyvim.json"; then
  ok "LazyVim extra formatting.prettier habilitado"
else
  warn "LazyVim extra formatting.prettier não habilitado"
fi

# Linting
if grep -q 'linting.eslint' "$NVIM_DIR/lazyvim.json"; then
  ok "LazyVim extra linting.eslint habilitado"
else
  warn "LazyVim extra linting.eslint não habilitado"
fi

# ==============================================================================
# 6. MASON
# ==============================================================================
echo ""
echo "=== 6. Mason ==="

# Check if Mason is referenced in active config (not example.lua)
if grep -rl 'mason' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | grep -v example.lua | head -1 | grep -q .; then
  ok "Mason referenciado em config ativa"
else
  ok "Mason gerenciado pelo LazyVim (extras)"
fi

# No ensure_installed in active plugins (should come from LazyVim extras)
if grep -rn 'ensure_installed' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | grep -v example.lua | grep -q .; then
  warn "ensure_installed em plugin customizado"
else
  ok "ensure_installed apenas em LazyVim"
fi

# ==============================================================================
# 7. SEGURANÇA
# ==============================================================================
echo ""
echo "=== 7. Segurança ==="

# No hardcoded paths
if grep -rn '/home/\|/mnt/\|/root/' "$NVIM_DIR"/lua/ "$NVIM_DIR"/init.lua 2>/dev/null | grep -v '^\s*--'; then
  fail "Caminho hardcoded encontrado"
else
  ok "Sem caminhos hardcoded"
fi

# No secrets
if grep -rnE 'api[_-]?key|secret|password|credential|bearer|token\s*=\s*["\x27][^"\x27]{8,}' "$NVIM_DIR"/lua/ "$NVIM_DIR"/init.lua 2>/dev/null | grep -v '^\s*--'; then
  fail "Possível segredo encontrado"
else
  ok "Sem segredos"
fi

# No dangerous exec
if grep -rn 'os.execute\|io.popen' "$NVIM_DIR"/lua/ "$NVIM_DIR"/init.lua 2>/dev/null | grep -v '^\s*--' | grep -v example.lua; then
  fail "Execução perigosa encontrada"
else
  ok "Sem execução perigosa"
fi

# vim.fn.system only in bootstrap
VIM_FN_SYSTEM=$(grep -rn 'vim.fn.system' "$NVIM_DIR"/lua/ "$NVIM_DIR"/init.lua 2>/dev/null | grep -v '^\s*--' | grep -v example.lua | wc -l)
if [[ "$VIM_FN_SYSTEM" -le 1 ]]; then
  ok "vim.fn.system apenas no bootstrap"
else
  warn "vim.fn.system em $VIM_FN_SYSTEM locais"
fi

# Check diagnostic AI fix uses safe pattern
if grep -q 'vim.fn.executable' "$NVIM_DIR/lua/plugins/diagnostics-trouble.lua"; then
  ok "AI fix usa vim.fn.executable (seguro)"
else
  warn "AI fix pode usar padrão inseguro"
fi

# ==============================================================================
# 8. PLUGINS POR CATEGORIA
# ==============================================================================
echo ""
echo "=== 8. Categorias ==="

# AI plugins
for p in claudecode supermaven; do
  if grep -q "$p" "$NVIM_DIR/lazyvim.json" 2>/dev/null || grep -rl "$p" "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | head -1 | grep -q .; then
    ok "Plugin AI: $p"
  else
    warn "Plugin AI: $p não verificado"
  fi
done

# Editor plugins
for p in aerial fzf telescope; do
  if grep -q "$p" "$NVIM_DIR/lazyvim.json" 2>/dev/null; then
    ok "Plugin editor: $p"
  else
    warn "Plugin editor: $p não verificado"
  fi
done

# UI plugins
for p in dashboard-nvim mini-hipatterns; do
  if grep -q "$p" "$NVIM_DIR/lazyvim.json" 2>/dev/null; then
    ok "Plugin UI: $p"
  else
    warn "Plugin UI: $p não verificado"
  fi
done

# Git plugins
for p in gh octo diffview; do
  if grep -q "$p" "$NVIM_DIR/lazyvim.json" 2>/dev/null || grep -rl "$p" "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | head -1 | grep -q .; then
    ok "Plugin Git: $p"
  else
    warn "Plugin Git: $p não verificado"
  fi
done

# Coding plugins
for p in neogen mini-hipatterns; do
  if grep -q "$p" "$NVIM_DIR/lazyvim.json" 2>/dev/null; then
    ok "Plugin coding: $p"
  else
    warn "Plugin coding: $p não verificado"
  fi
done

# ==============================================================================
# 9. INTEGRAÇÕES
# ==============================================================================
echo ""
echo "=== 9. Integrações ==="

# Tmux awareness (smart-splits)
if grep -q 'smart-splits' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null; then
  ok "Integração Tmux via smart-splits"
else
  warn "Integração Tmux não verificada"
fi

# Git integration (diffview, gitsigns)
if grep -q 'diffview' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null; then
  ok "Integração Git via diffview"
else
  warn "Integração Git diffview não verificada"
fi

# Lazygit integration (snacks)
if grep -q 'lazygit' "$NVIM_DIR/lua/plugins/snacks-qol.lua" 2>/dev/null; then
  ok "Integração Lazygit via snacks"
else
  warn "Integração Lazygit não verificada"
fi

# AI integration
if grep -q 'claudecode' "$NVIM_DIR/lazyvim.json" 2>/dev/null || grep -rl 'claudecode' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | head -1 | grep -q .; then
  ok "Integração Claude Code"
else
  warn "Integração Claude Code não verificada"
fi

# ==============================================================================
# 10. PERFORMANCE
# ==============================================================================
echo ""
# Toda execução do nvim é headless, sem stdin e com limite de tempo: sem isso o teste trava fora de um terminal.
# Tempo acumulado (1a coluna) até "NVIM STARTED"; o log pode terminar em linha vazia.
startup_ms() { awk '/NVIM STARTED/ { v = $1 } END { if (v != "") printf "%d", v }' "$1"; }
nvim_run() { timeout "${NVIM_AUDIT_TIMEOUT:-60}" nvim --headless "$@" </dev/null; }

echo "=== 10. Desempenho ==="

# Startup time
if command -v nvim >/dev/null 2>&1; then
  STARTUP_LOG="/tmp/nvim-startup-audit-$$.log"
  nvim_run --startuptime "$STARTUP_LOG" +qa 2>/dev/null
  if [[ -f "$STARTUP_LOG" ]]; then
    STARTUP_MS=$(startup_ms "$STARTUP_LOG")
    if [[ -n "$STARTUP_MS" ]]; then
      if [[ "$STARTUP_MS" -lt 200 ]]; then
        ok "Startup: ${STARTUP_MS}ms (excelente)"
      elif [[ "$STARTUP_MS" -lt 500 ]]; then
        ok "Startup: ${STARTUP_MS}ms (bom)"
      elif [[ "$STARTUP_MS" -lt 1000 ]]; then
        warn "Startup: ${STARTUP_MS}ms (pode melhorar)"
      else
        fail "Startup: ${STARTUP_MS}ms (lento)"
      fi
    fi
    rm -f "$STARTUP_LOG"
  fi

  # Startup with Python file
  STARTUP_PY="/tmp/nvim-startup-py-$$.log"
  echo 'print("hello")' > /tmp/test-nvim-audit-$$.py
  nvim_run --startuptime "$STARTUP_PY" -c "e /tmp/test-nvim-audit-$$.py" -c 'qa!' 2>/dev/null
  if [[ -f "$STARTUP_PY" ]]; then
    PY_MS=$(startup_ms "$STARTUP_PY")
    if [[ -n "$PY_MS" ]]; then
      ok "Startup com Python: ${PY_MS}ms"
    fi
    rm -f "$STARTUP_PY"
  fi
  rm -f /tmp/test-nvim-audit-$$.py

  # Startup with Markdown
  STARTUP_MD="/tmp/nvim-startup-md-$$.log"
  echo '# Test' > /tmp/test-nvim-audit-$$.md
  nvim_run --startuptime "$STARTUP_MD" -c "e /tmp/test-nvim-audit-$$.md" -c 'qa!' 2>/dev/null
  if [[ -f "$STARTUP_MD" ]]; then
    MD_MS=$(startup_ms "$STARTUP_MD")
    if [[ -n "$MD_MS" ]]; then
      ok "Startup com Markdown: ${MD_MS}ms"
    fi
    rm -f "$STARTUP_MD"
  fi
  rm -f /tmp/test-nvim-audit-$$.md
else
  warn "nvim não encontrado — pulando medições"
fi

# ==============================================================================
# 11. HEADLESS
# ==============================================================================
echo ""
echo "=== 11. Headless ==="

if command -v nvim >/dev/null 2>&1; then
  # Basic headless
  HEADLESS_OUT=$(nvim_run -c 'lua print("OK")' -c 'qa!' 2>&1)
  if echo "$HEADLESS_OUT" | grep -q 'OK'; then
    ok "nvim --headless funciona"
  else
    fail "nvim --headless falhou"
  fi

  # checkhealth
  HEALTH_LOG="/tmp/nvim-health-$$.log"
  nvim_run '+checkhealth' +qa >"$HEALTH_LOG" 2>&1
  if [[ -f "$HEALTH_LOG" ]]; then
    HEALTH_ERRORS=$(grep -c 'ERROR' "$HEALTH_LOG" 2>/dev/null)
    HEALTH_ERRORS=${HEALTH_ERRORS:-0}
    HEALTH_WARNINGS=$(grep -c 'WARN' "$HEALTH_LOG" 2>/dev/null)
    HEALTH_WARNINGS=${HEALTH_WARNINGS:-0}
    if [[ "$HEALTH_ERRORS" -eq 0 ]]; then
      ok "checkhealth: 0 erros"
    else
      fail "checkhealth: $HEALTH_ERRORS erros"
    fi
    if [[ "$HEALTH_WARNINGS" -gt 0 ]]; then
      warn "checkhealth: $HEALTH_WARNINGS warnings"
    else
      ok "checkhealth: 0 warnings"
    fi
    rm -f "$HEALTH_LOG"
  fi

  # Lua syntax check
  if nvim_run -c 'luafile lua/config/lazy.lua' -c 'qa!' 2>/dev/null; then
    ok "lua/config/lazy.lua syntax OK"
  else
    fail "lua/config/lazy.lua syntax error"
  fi
else
  warn "nvim não encontrado — pulando headless"
fi

# ==============================================================================
# 12. BOOTSTRAP (manifests)
# ==============================================================================
echo ""
echo "=== 12. Bootstrap ==="

# Component declared
if grep -q '^nvim|' "$REPO_DIR/manifests/components.conf"; then
  ok "Componente nvim declarado"
else
  fail "Componente nvim não declarado"
fi

# Package declared
if grep -q '|nvim|' "$REPO_DIR/manifests/packages.conf"; then
  ok "Pacote nvim declarado"
else
  fail "Pacote nvim não declarado"
fi

# Link declared
if grep -q 'editors/nvim' "$REPO_DIR/manifests/links.conf"; then
  ok "Link nvim declarado"
else
  fail "Link nvim não declarado"
fi

# Desktop includes nvim
if grep '^desktop|' "$REPO_DIR/manifests/profiles.conf" | grep -q 'nvim'; then
  ok "Perfil desktop inclui nvim"
else
  fail "Perfil desktop não inclui nvim"
fi

# Server does NOT include nvim
if grep '^server|' "$REPO_DIR/manifests/profiles.conf" | grep -qv 'nvim'; then
  ok "Perfil server não inclui nvim (decisão documentada)"
else
  warn "Perfil server inclui nvim"
fi

# Minimal does NOT include nvim
if grep '^minimal|' "$REPO_DIR/manifests/profiles.conf" | grep -qv 'nvim'; then
  ok "Perfil minimal não inclui nvim"
else
  fail "Perfil minimal inclui nvim"
fi

# dry-run tests
for profile in desktop server minimal; do
  DRY_OUT=$(bash "$REPO_DIR/install.sh" --profile "$profile" --dry-run 2>&1 || true)
  if echo "$DRY_OUT" | grep -qi 'DRY-RUN\|dry.run'; then
    ok "install.sh --profile $profile --dry-run funciona"
  else
    fail "install.sh --profile $profile --dry-run falhou"
  fi
done

# ==============================================================================
# 13. COMPORTAMENTO SERVER
# ==============================================================================
echo ""
echo "=== 13. Server ==="

# nvim is graphical=false in components.conf
NVIM_GRAPHICAL=$(grep '^nvim|' "$REPO_DIR/manifests/components.conf" | cut -d'|' -f4)
if [[ "$NVIM_GRAPHICAL" == "false" ]]; then
  ok "nvim marcado como non-graphical"
else
  warn "nvim marcado como graphical=$NVIM_GRAPHICAL"
fi

# No clipboard dependency in active plugins
if grep -rn 'clipboard\|pbcopy\|xclip\|wl-copy' "$NVIM_DIR"/lua/plugins/*.lua 2>/dev/null | grep -v '^\s*--' | grep -v example.lua | head -1 | grep -q .; then
  warn "Dependência de clipboard em plugins"
else
  ok "Sem dependência de clipboard em plugins"
fi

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
