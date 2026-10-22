#!/usr/bin/env bash
# ==============================================================================
# TESTE: Auditoria funcional Starship — configuração, módulos, desempenho
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0
WARN=0
TMPDIR="${TMPDIR:-/tmp}"

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

# ==============================================================================
# 1. ARQUIVOS E CARREGAMENTO
# ==============================================================================
echo ""
echo "=== 1. Arquivos e carregamento ==="

STARSHIP_TOML="$REPO_DIR/terminal/starship/starship.toml"
STARSHIP_PWSH="$REPO_DIR/terminal/starship/starship-powershell.toml"

for f in "$STARSHIP_TOML" "$STARSHIP_PWSH"; do
  if [[ -f "$f" ]]; then
    ok "$(basename "$f") existe"
  else
    fail "$(basename "$f") não encontrado"
  fi
done

# TOML syntax (python3 tomllib)
if command -v python3 >/dev/null 2>&1; then
  if python3 -c "
import tomllib
with open('$STARSHIP_TOML', 'rb') as f:
    tomllib.load(f)
" 2>/dev/null; then
    ok "starship.toml TOML válido"
  else
    fail "starship.toml TOML inválido"
  fi

  if python3 -c "
import tomllib
with open('$STARSHIP_PWSH', 'rb') as f:
    tomllib.load(f)
" 2>/dev/null; then
    ok "starship-powershell.toml TOML válido"
  else
    fail "starship-powershell.toml TOML inválido"
  fi
else
  warn "python3 ausente — pulando validação TOML"
fi

# Symlink
if [[ -L "$HOME/.config/starship.toml" ]]; then
  ok "Symlink ~/.config/starship.toml existe"
else
  fail "Symlink ~/.config/starship.toml não encontrado"
fi

# Schema reference
if grep -q '"$schema"' "$STARSHIP_TOML"; then
  ok "Schema reference presente"
else
  warn "Schema reference ausente"
fi

# No network calls
if grep -qE 'curl |wget ' "$STARSHIP_TOML" 2>/dev/null; then
  fail "starship.toml contém chamada de rede"
else
  ok "starship.toml sem chamada de rede"
fi

# ==============================================================================
# 2. STARSHIP CLI
# ==============================================================================
echo ""
echo "=== 2. Starship CLI ==="

if command -v starship >/dev/null 2>&1; then
  ok "starship disponível"
  STARSHIP_VERSION=$(starship --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' || echo "0.0.0")
  ok "Versão: $STARSHIP_VERSION"
else
  fail "starship não encontrado"
fi

# Prompt works
if timeout 5 starship prompt --status 0 >/dev/null 2>&1; then
  ok "starship prompt funciona"
else
  fail "starship prompt falhou"
fi

# Prompt in non-git dir
PROMPT_OUTPUT=$(cd /tmp && timeout 5 starship prompt --status 0 2>/dev/null || true)
if [[ -n "$PROMPT_OUTPUT" ]]; then
  ok "starship prompt em /tmp funciona"
else
  fail "starship prompt vazio em /tmp"
fi

# Prompt in git dir
PROMPT_GIT=$(cd "$REPO_DIR" && timeout 5 starship prompt --status 0 2>/dev/null || true)
if [[ -n "$PROMPT_GIT" ]]; then
  ok "starship prompt em repo git funciona"
else
  fail "starship prompt vazio em repo git"
fi

# Prompt with error status
PROMPT_ERR=$(timeout 5 starship prompt --status 1 2>/dev/null)
if [[ -n "$PROMPT_ERR" ]]; then
  ok "starship prompt com status erro funciona"
else
  fail "starship prompt com status erro vazio"
fi

# ==============================================================================
# 3. MÓDULOS
# ==============================================================================
echo ""
echo "=== 3. Módulos ==="

# Parse format string to find referenced modules
FORMAT=$(grep -A1 '^format' "$STARSHIP_TOML" | tr -d '\n' | sed 's/format = //')
# Módulos efetivamente usados pelo format atual.
for mod in directory git_branch git_state git_status python bun nodejs golang rust kubernetes shell cmd_duration jobs status character; do
  if grep -q "^\[$mod\]" "$STARSHIP_TOML"; then
    ok "Módulo [$mod] definido"
  else
    fail "Módulo [$mod] ausente"
  fi
done

# O ícone do OS usa env_var em vez de [os]: medido em <1ms contra 5-6ms do
# módulo os nativo no Starship 1.26.
if grep -q '^\[env_var\.DF_OS_ICON\]' "$STARSHIP_TOML"; then
  ok "Módulo [env_var.DF_OS_ICON] definido"
else
  fail "Módulo [env_var.DF_OS_ICON] ausente"
fi

# Único custom intencional: Docker com detect_files + command vazio (zero fork).
if grep -q '^\[custom\.docker_project\]' "$STARSHIP_TOML"; then
  ok "Custom module [docker_project] definido"
else
  fail "Custom module [docker_project] ausente"
fi
if grep -q '^\[custom\.ssh_origin\]' "$STARSHIP_TOML"; then
  fail "custom.ssh_origin voltou — use username/hostname nativos (zero fork)"
else
  ok "custom.ssh_origin ausente (username/hostname nativos)"
fi

# Palette
# A paleta ativa (hoje "terminal", cores ANSI que seguem o tema do terminal)
# precisa estar definida em [palettes.<nome>].
active_palette=$(sed -n 's/^palette = "\(.*\)"$/\1/p' "$STARSHIP_TOML" | head -1)
if [[ -n "$active_palette" ]] && grep -q "^\[palettes\.${active_palette}\]" "$STARSHIP_TOML"; then
  ok "Palette $active_palette referenciada e definida"
else
  fail "Palette não referenciada ou não definida"
fi

if grep -q '\[palettes.ayu_mirage\]' "$STARSHIP_TOML"; then
  ok "Palette ayu_mirage definida"
else
  fail "Palette ayu_mirage ausente"
fi

if grep -Fq '[palettes.cyberdream]' "$STARSHIP_TOML"; then
  fail "Bloco Cyberdream antigo ainda presente"
else
  ok "Bloco Cyberdream antigo ausente"
fi

# No undefined module refs in format
if command -v python3 >/dev/null 2>&1; then
  UNDEFINED=$(python3 -c "
import tomllib, re
with open('$STARSHIP_TOML', 'rb') as f:
    cfg = tomllib.load(f)
fmt = cfg.get('format','')
refs = re.findall(r'\\\$\{?(\w+)\}?', fmt)
defined = set(cfg.keys()) | {'all_status','ahead_behind'}
missing = [r for r in refs if r not in defined]
if missing:
    print(' '.join(missing))
" 2>/dev/null)
  if [[ -z "$UNDEFINED" ]]; then
    ok "Nenhum módulo indefinido no format"
  else
    fail "Módulos indefinidos no format: $UNDEFINED"
  fi
fi

# ==============================================================================
# 4. TIMEOUTS
# ==============================================================================
echo ""
echo "=== 4. Timeouts ==="

# Ancorar no início evita capturar os números citados nos comentários de
# performance (que antes produziam "500\n500" e erro aritmético no [[ ]]).
CMD_TIMEOUT=$(grep -E '^command_timeout[[:space:]]*=' "$STARSHIP_TOML" | grep -oE '[0-9]+' | head -1)
SCAN_TIMEOUT=$(grep -E '^scan_timeout[[:space:]]*=' "$STARSHIP_TOML" | grep -oE '[0-9]+' | head -1)

if [[ -n "$CMD_TIMEOUT" ]]; then
  if [[ "$CMD_TIMEOUT" -ge 300 && "$CMD_TIMEOUT" -le 1000 ]]; then
    ok "command_timeout = ${CMD_TIMEOUT}ms (adequado; 500ms é o padrão upstream)"
  elif [[ "$CMD_TIMEOUT" -lt 300 ]]; then
    warn "command_timeout = ${CMD_TIMEOUT}ms (pode ser baixo)"
  else
    warn "command_timeout = ${CMD_TIMEOUT}ms (pode ser alto)"
  fi
else
  fail "command_timeout ausente"
fi

if [[ -n "$SCAN_TIMEOUT" ]]; then
  if [[ "$SCAN_TIMEOUT" -ge 10 && "$SCAN_TIMEOUT" -le 200 ]]; then
    ok "scan_timeout = ${SCAN_TIMEOUT}ms (adequado)"
  elif [[ "$SCAN_TIMEOUT" -lt 10 ]]; then
    warn "scan_timeout = ${SCAN_TIMEOUT}ms (pode ser baixo)"
  else
    warn "scan_timeout = ${SCAN_TIMEOUT}ms (pode ser alto)"
  fi
else
  fail "scan_timeout ausente"
fi

# ==============================================================================
# 5. SEGURANÇA
# ==============================================================================
echo ""
echo "=== 5. Segurança ==="

# No eval in toml (shouldn't be, but check)
if grep -q 'eval ' "$STARSHIP_TOML" 2>/dev/null; then
  fail "starship.toml contém eval"
else
  ok "starship.toml sem eval"
fi

# No hardcoded secrets
if grep -qE '(password|secret|token|api.key)' "$STARSHIP_TOML" 2>/dev/null; then
  fail "starship.toml contém possível segredo"
else
  ok "starship.toml sem segredos"
fi

# No hardcoded paths
if grep -qE '/home/[a-zA-Z]+' "$STARSHIP_TOML" 2>/dev/null; then
  fail "starship.toml contém caminho hardcoded"
else
  ok "starship.toml sem caminho hardcoded"
fi

# ==============================================================================
# 6. DESEMPENHO
# ==============================================================================
echo ""
echo "=== 6. Desempenho ==="

# Measure prompt generation time (cold)
COLD_START=$( { time timeout 10 starship prompt --status 0 >/dev/null 2>&1; } 2>&1 | grep real | grep -oE '[0-9]+\.[0-9]+' || echo "0")
if [[ -n "$COLD_START" ]]; then
  ok "Prompt cold start: ${COLD_START}s"
else
  warn "Não foi possível medir cold start"
fi

# Measure prompt in large-ish repo (this repo)
REPO_START=$( { time (cd "$REPO_DIR" && timeout 10 starship prompt --status 0 >/dev/null 2>&1); } 2>&1 | grep real | grep -oE '[0-9]+\.[0-9]+' || echo "0")
if [[ -n "$REPO_START" ]]; then
  ok "Prompt em repo git: ${REPO_START}s"
else
  warn "Não foi possível medir prompt em repo"
fi

# Measure in /tmp (non-git)
TMP_START=$( { time (cd /tmp && timeout 10 starship prompt --status 0 >/dev/null 2>&1); } 2>&1 | grep real | grep -oE '[0-9]+\.[0-9]+' || echo "0")
if [[ -n "$TMP_START" ]]; then
  ok "Prompt em /tmp (non-git): ${TMP_START}s"
else
  warn "Não foi possível medir prompt em /tmp"
fi

# Check no slow modules (kubernetes detection)
if grep -q 'disabled = false' "$STARSHIP_TOML" | head -1; then
  ok "Módulo kubernetes habilitado (detecção por arquivo)"
else
  warn "Verificar se kubernetes está habilitado"
fi

# ==============================================================================
# 7. POWERSHELL (análise estática)
# ==============================================================================
echo ""
echo "=== 7. PowerShell (análise ==="

# Check PowerShell config has equivalent modules
for mod in username hostname directory git_branch git_status python bun nodejs golang rust kubernetes os shell character; do
  if grep -q "^\[$mod\]" "$STARSHIP_PWSH"; then
    ok "PowerShell: [$mod] definido"
  else
    warn "PowerShell: [$mod] ausente"
  fi
done

# Check PowerShell-specific modules
for mod in direnv conda terraform helm aws gcloud container; do
  if grep -q "^\[$mod\]" "$STARSHIP_PWSH"; then
    ok "PowerShell: [$mod] presente"
  else
    warn "PowerShell: [$mod] ausente"
  fi
done

# PowerShell has git_metrics (not in zsh config)
if grep -q 'git_metrics' "$STARSHIP_PWSH"; then
  ok "PowerShell: git_metrics presente"
else
  warn "PowerShell: git_metrics ausente"
fi

# ==============================================================================
# 8. CONSISTÊNCIA
# ==============================================================================
echo ""
echo "=== 8. Consistência ==="

# No duplicate module sections
DUPES=$(grep '^\[' "$STARSHIP_TOML" | sort | uniq -d)
if [[ -z "$DUPES" ]]; then
  ok "Sem seções duplicadas"
else
  fail "Seções duplicadas: $DUPES"
fi

# No invalid symbols (basic check for non-ASCII in symbol fields)
if grep -q 'symbol = ""' "$STARSHIP_TOML" 2>/dev/null; then
  warn "Símbolo vazio encontrado"
else
  ok "Sem símbolos vazios óbvios"
fi

# Format string is multi-line
if grep -q "^[[:space:]]*\${" "$STARSHIP_TOML"; then
  ok "Format string multi-linha"
else
  warn "Format string pode ser mono-linha"
fi

# No trailing whitespace
TRAILING=$(grep -n ' $' "$STARSHIP_TOML" 2>/dev/null | wc -l)
if [[ "$TRAILING" -eq 0 ]]; then
  ok "Sem espaços trailing"
else
  warn "$TRAILING linhas com espaços trailing"
fi

# ==============================================================================
# 9. PALETA AYU MIRAGE E SÍMBOLOS PROTEGIDOS
# ==============================================================================
echo ""
echo "=== 9. Paleta Ayu Mirage e Símbolos ==="

for expected in \
  'muted = "#686868"' \
  'red = "#f28779"' \
  'green = "#87d96c"' \
  'yellow = "#facc6e"' \
  'orange = "#ffd173"' \
  'blue = "#73d0ff"' \
  'cyan = "#95e6cb"' \
  'magenta = "#dabafa"' \
  'purple = "#dfbfff"'
do
  if grep -Fqx "$expected" "$STARSHIP_TOML"; then
    ok "Declaração Ayu Mirage presente: $expected"
  else
    fail "Declaração Ayu Mirage ausente: $expected"
  fi
done

for alias in \
  bracket grey spark frost nova \
  runtime_py runtime_bun runtime_node runtime_go runtime_rust \
  docker kube ssh lime ember iris text
do
  if grep -Eq "^[[:space:]]*${alias}[[:space:]]*=" "$STARSHIP_TOML"; then
    fail "Definição antiga encontrada: $alias"
  else
    ok "Definição antiga ausente: $alias"
  fi
done

for alias in \
  bracket grey spark frost nova \
  runtime_py runtime_bun runtime_node runtime_go runtime_rust \
  lime ember iris
do
  if grep -Eq "(fg:|bold[[:space:]]+)${alias}([^[:alnum:]_]|$)" "$STARSHIP_TOML"; then
    fail "Referência antiga encontrada: $alias"
  else
    ok "Referência antiga ausente: $alias"
  fi
done

# Sem espaço no símbolo: o formato do módulo já põe um (antes saía duplo).
for expected in \
  "success_symbol = '[❯](bold green)'" \
  "error_symbol = '[❯](bold red)'" \
  "vimcmd_symbol = '[❮](bold green)'" \
  "vimcmd_visual_symbol = '[❮](bold yellow)'" \
  "vimcmd_replace_symbol = '[❮](bold purple)'"
do
  if grep -Fqx "$expected" "$STARSHIP_TOML"; then
    ok "Linha do character preservada: $expected"
  else
    fail "Linha do character ausente ou alterada: $expected"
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
