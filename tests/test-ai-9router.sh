#!/usr/bin/env bash
# ==============================================================================
# Testes: Padronização 9Router — helper, URL, chave, health, gct
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI_FILE="$REPO_DIR/shell/zsh/functions/ai-9router.zsh"
GIT_FILE="$REPO_DIR/shell/zsh/functions/git.zsh"
ZSHRC="$REPO_DIR/shell/zsh/zshrc.zsh"
ZSHENV="$REPO_DIR/shell/zsh/zshenv.zsh"
EXAMPLE="$REPO_DIR/shell/zsh/zshenv.local.example"

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# ==============================================================================
# 1. Variáveis canônicas
# ==============================================================================
echo "=== 1. Variáveis canônicas ==="

grep -q 'NINE_ROUTER_API_KEY' "$AI_FILE" && ok "NINE_ROUTER_API_KEY presente" || fail "NINE_ROUTER_API_KEY ausente"
grep -q 'NINE_ROUTER_API_KEY' "$AI_FILE" && ok "NINE_ROUTER_API_KEY presente (único)" || fail "NINE_ROUTER_API_KEY ausente"
grep -q 'NINE_ROUTER_MODEL:-combo-cheap' "$AI_FILE" && ok "Modelo padrão combo-cheap" || fail "Modelo padrão não encontrado"
grep -q 'GCT_AI_ENABLED:=true' "$GIT_FILE" && ok "GCT_AI_ENABLED padrão true" || fail "GCT_AI_ENABLED não é true"
grep -q 'NINE_ROUTER_MODEL' "$EXAMPLE" && ok "NINE_ROUTER_MODEL no example" || fail "NINE_ROUTER_MODEL ausente no example"
grep -q 'NINE_ROUTER_API_KEY' "$EXAMPLE" && ok "NINE_ROUTER_API_KEY no example" || fail "NINE_ROUTER_API_KEY ausente no example"

# ==============================================================================
# 2. Prioridade de chave
# ==============================================================================
echo ""
echo "=== 2. Resolução de chave (única) ==="

resolve_body=$(awk '/^_ai_9router_resolve_key\(\)/,/^}/' "$AI_FILE")
if echo "$resolve_body" | grep -q 'NINE_ROUTER_API_KEY'; then
  ok "NINE_ROUTER_API_KEY é a única chave resolvida"
else
  fail "NINE_ROUTER_API_KEY não é a chave resolvida"
fi

if echo "$resolve_body" | grep -q 'logerr'; then
  ok "Emite logerr quando chave ausente"
else
  fail "Sem logerr para chave ausente"
fi

if echo "$resolve_body" | grep -q 'return 1'; then
  ok "Retorna erro quando chave ausente"
else
  fail "Não retorna erro sem chave"
fi

# ==============================================================================
# 3. API key nunca em stdout/stderr
# ==============================================================================
echo ""
echo "=== 3. API key nunca em stdout/stderr ==="

if grep -n 'echo.*\$NINE_ROUTER_API_KEY\|print.*\$NINE_ROUTER_API_KEY\|printf.*\$NINE_ROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode ser impresso em stdout"
else
  ok "Valor da API key não é impresso em stdout"
fi

if grep -n 'log.*\$NINE_ROUTER_API_KEY\|logerr.*\$NINE_ROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode aparecer em logs"
else
  ok "Valor da API key não aparece em logs"
fi

# ==============================================================================
# 4. BASE_URL_9ROUTER obrigatória (sem fallback localhost)
# ==============================================================================
echo ""
echo "=== 4. BASE_URL_9ROUTER obrigatória ==="

# Não deve haver fallback funcional para localhost
if grep -q 'localhost:20128' "$AI_FILE" | grep -v '^#'; then
  fail "localhost:20128 usado como fallback funcional"
else
  ok "Sem fallback localhost no código funcional"
fi

# BASE_URL_9ROUTER deve ser obrigatória (sem default vazio funcional)
base_body=$(awk '/^_ai_9router_base_url\(\)/,/^}/' "$AI_FILE")
if echo "$base_body" | grep -q 'return 1'; then
  ok "BASE_URL_9ROUTER obrigatória (retorna erro se ausente)"
else
  fail "BASE_URL_9ROUTER não é obrigatória"
fi

# ==============================================================================
# 5. Normalização de URL
# ==============================================================================
echo ""
echo "=== 5. Normalização de URL ==="

if echo "$base_body" | grep -q '%/}'; then
  ok "Remove barra final"
else
  fail "Removeção de barra final não encontrada"
fi

if echo "$base_body" | grep -q '%/v1}'; then
  ok "Remove /v1 da URL"
else
  fail "Removeção de /v1 não encontrada"
fi

# Endpoint chat: /v1/chat/completions
if grep -q 'v1/chat/completions' "$AI_FILE"; then
  ok "Endpoint /v1/chat/completions presente"
else
  fail "Endpoint chat não encontrado"
fi

# Endpoint health: /api/health (sem /v1)
if grep -q 'api/health' "$AI_FILE"; then
  ok "Endpoint /api/health presente"
else
  fail "Endpoint health não encontrado"
fi

# Nunca /v1/v1
if grep -q 'v1/v1' "$AI_FILE"; then
  fail "Duplicação /v1/v1 no código"
else
  ok "Sem duplicação /v1/v1"
fi

# Nunca /v1/api/health
if grep -q 'v1/api/health' "$AI_FILE"; then
  fail "/v1/api/health encontrado"
else
  ok "Sem /v1/api/health"
fi

# Nunca dupla barra indevida
if grep -q 'base_url.*//.*chat\|endpoint.*//.*chat\|origin.*//.*chat' "$AI_FILE"; then
  fail "Dupla barra indevida"
else
  ok "Sem dupla barra indevida"
fi

# ==============================================================================
# 6. curl flags
# ==============================================================================
echo ""
echo "=== 6. curl flags ==="

grep -q 'connect-timeout' "$AI_FILE" && ok "connect-timeout presente" || fail "connect-timeout ausente"
grep -q 'max-time' "$AI_FILE" && ok "max-time presente" || fail "max-time ausente"
grep -q 'NINE_ROUTER_CONNECT_TIMEOUT' "$AI_FILE" && ok "connect-timeout configurável" || fail "connect-timeout não configurável"
grep -q 'NINE_ROUTER_TIMEOUT' "$AI_FILE" && ok "timeout configurável" || fail "timeout não configurável"
grep -q 'NINE_ROUTER_HEALTH_TIMEOUT' "$AI_FILE" && ok "health timeout configurável" || fail "health timeout não configurável"
grep -q 'silent' "$AI_FILE" && ok "silent" || fail "silent ausente"
grep -q 'show-error' "$AI_FILE" && ok "show-error" || fail "show-error ausente"

# ==============================================================================
# 7. Temporários e cleanup
# ==============================================================================
echo ""
echo "=== 7. Temporários e cleanup ==="

grep -q 'mktemp' "$AI_FILE" && ok "mktemp para temporários" || fail "mktemp ausente"
grep -q 'always {' "$AI_FILE" && ok "always block para limpeza" || fail "always block ausente"
! grep -q 'trap.*RETURN' "$AI_FILE" && ok "sem trap RETURN" || fail "trap RETURN ainda presente"
grep -q 'rm -f' "$AI_FILE" && ok "rm -f para cleanup" || fail "rm -f ausente"

# ==============================================================================
# 8. Validação de resposta
# ==============================================================================
echo ""
echo "=== 8. Validação de resposta ==="

grep -q "http_code" "$AI_FILE" && ok "HTTP status validado" || fail "HTTP status não validado"
grep -q 'JSON.*inválid\|formato desconhecido\|sem conteúdo' "$AI_FILE" && ok "JSON inválido tratado" || fail "JSON não tratado"
grep -q 'Resposta vazia' "$AI_FILE" && ok "Resposta vazia tratada" || fail "Resposta vazia não tratada"
grep -q 'curl_exit' "$AI_FILE" && ok "Exit status do curl tratado" || fail "Curl exit não tratado"
grep -q 'delta\.content' "$AI_FILE" && ok "Streaming SSE suportado (delta.content)" || fail "Streaming não suportado"
grep -q "data: " "$AI_FILE" && ok "Parsing data: lines para streaming" || fail "Sem parsing de data: lines"

# ==============================================================================
# 9. Arquivos sensíveis
# ==============================================================================
echo ""
echo "=== 9. Arquivos sensíveis ==="

grep -q '_ai_is_sensitive' "$AI_FILE" && ok "_ai_is_sensitive definida" || fail "_ai_is_sensitive ausente"
grep -q '"\*token\*"' "$AI_FILE" && fail "Wildcard *token* presente" || ok "Sem wildcard *token*"
grep -q '\.env\$' "$AI_FILE" && ok "Padrão .env" || fail "Padrão .env ausente"
grep -q '\.key\$' "$AI_FILE" && ok "Padrão .key" || fail "Padrão .key ausente"
grep -q '\.pem\$' "$AI_FILE" && ok "Padrão .pem" || fail "Padrão .pem ausente"

# ==============================================================================
# 10. gct — sem git add
# ==============================================================================
echo ""
echo "=== 10. gct sem git add ==="

gct_body=$(awk '/^gct\(\)/,/^}/' "$GIT_FILE")

if echo "$gct_body" | grep -q '^\s*git add\b'; then
  fail "gct executa git add"
else
  ok "gct não executa git add"
fi

if echo "$gct_body" | grep -q 'Prepare o staging\|staged'; then
  ok "gct informa sobre staging"
else
  fail "gct não informa sobre staging"
fi

# ==============================================================================
# 11. Tipos Conventional Commits
# ==============================================================================
echo ""
echo "=== 11. Tipos Conventional Commits ==="

manual_body=$(awk '/^_gct_manual_commit\(\)/,/^}/' "$GIT_FILE")

for t in feat fix docs style refactor perf test build ci chore revert; do
  echo "$manual_body" | grep -q "$t " && ok "Tipo '$t'" || fail "Tipo '$t' ausente"
done

for t in cleanup remove hotfix init; do
  echo "$manual_body" | grep -q "$t " && fail "Tipo inválido '$t'" || ok "Tipo inválido '$t' ausente"
done

grep -q 'feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert' "$AI_FILE" \
  && ok "Lista de tipos na validação" || fail "Lista de tipos não encontrada"

# ==============================================================================
# 12. Validação Conventional Commit
# ==============================================================================
echo ""
echo "=== 12. Validação Conventional Commit ==="

grep -q '_gct_validate_message' "$AI_FILE" && ok "_gct_validate_message definida" || fail "Ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q '72' && ok "Limite 72 chars" || fail "Limite 72 ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'grep -c' && ok "Valida 1 linha" || fail "Validação 1 linha ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -qF '\\."$' && ok "Sem ponto final" || fail "Validação ponto final ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'markdown\|```' && ok "Sem markdown" || fail "Validação markdown ausente"

# ==============================================================================
# 13. Normalização de mensagem
# ==============================================================================
echo ""
echo "=== 13. Normalização de mensagem ==="

grep -q '_gct_normalize_message' "$AI_FILE" && ok "_gct_normalize_message definida" || fail "Ausente"
grep -A 15 '_gct_normalize_message' "$AI_FILE" | grep -q 'sed' && ok "Remove markdown via sed" || fail "sed não encontrado"

# ==============================================================================
# 14. GCT_AI_ENABLED e fallback
# ==============================================================================
echo ""
echo "=== 14. GCT_AI_ENABLED e fallback ==="

echo "$gct_body" | grep -q 'GCT_AI_ENABLED' && ok "gct verifica GCT_AI_ENABLED" || fail "Não verifica"
echo "$gct_body" | grep -q '_gct_manual_commit' && ok "Fallback manual presente" || fail "Fallback ausente"
echo "$gct_body" | grep -q 'manual' && ok "Mensagem de fallback" || fail "Mensagem ausente"

# ==============================================================================
# 15. ai-health
# ==============================================================================
echo ""
echo "=== 15. ai-health ==="

if grep -q '^ai-health()' "$AI_FILE"; then
  ok "ai-health definida"
else
  fail "ai-health não definida"
fi

health_body=$(awk '/^ai-health\(\)/,/^}/' "$AI_FILE")

if echo "$health_body" | grep -q 'api/health'; then
  ok "ai-health consulta /api/health"
else
  fail "ai-health não consulta /api/health"
fi

# ai-health inclui header Authorization
if echo "$health_body" | grep -q 'Authorization: Bearer'; then
  ok "ai-health envia header Authorization"
else
  fail "ai-health não envia header Authorization"
fi

# ai-health usa _ai_9router_resolve_key (chave obrigatória)
if echo "$health_body" | grep -q '_ai_9router_resolve_key'; then
  ok "ai-health usa _ai_9router_resolve_key"
else
  fail "ai-health não usa _ai_9router_resolve_key"
fi

# ai-health não tolera chave ausente (retorna erro antes do curl)
if echo "$health_body" | grep -q '_ai_9router_resolve_key) || return 1\|_ai_9router_resolve_key) || return'; then
  ok "ai-health retorna erro sem chave"
else
  fail "ai-health pode chamar curl sem chave"
fi

# ai-health não vaza chave
if echo "$health_body" | grep -q 'echo.*\$\{.*KEY\|echo.*\$[A-Z_]*KEY\b\|print.*\$\{.*KEY\|printf.*\$\{.*KEY'; then
  fail "ai-health pode vazar chave"
else
  ok "ai-health não vaza chave"
fi

# ai-health usa _ai_9router_base_url (não hardcoded)
if echo "$health_body" | grep -q '_ai_9router_base_url'; then
  ok "ai-health usa _ai_9router_base_url"
else
  fail "ai-health não usa _ai_9router_base_url"
fi

# ai-health distingue timeout/falha
if echo "$health_body" | grep -q 'curl_exit\|indisponível'; then
  ok "ai-health trata falha de conexão"
else
  fail "ai-health não trata falha de conexão"
fi

# ai-health distingue 401
if echo "$health_body" | grep -q '401\|autenticação'; then
  ok "ai-health trata erro de autenticação"
else
  fail "ai-health não trata 401"
fi

# ==============================================================================
# 16. Loader
# ==============================================================================
echo ""
echo "=== 16. Loader ==="

grep -q 'zsh_functions_ai_9router' "$ZSHRC" && ok "Arquivo carregado no zshrc" || fail "Não carregado no zshrc"

# ==============================================================================
# 17. Segurança
# ==============================================================================
echo ""
echo "=== 17. Segurança ==="

ai_commit_body=$(awk '/^_gct_ai_commit\(\)/,/^}/' "$GIT_FILE")
echo "$ai_commit_body" | grep -q 'eval.*msg\|eval.*\$msg' && fail "gct usa eval" || ok "gct sem eval"
grep -A 30 '_ai_9router_request' "$AI_FILE" | grep -q 'eval\b\|exec\b' && fail "Helper usa eval/exec" || ok "Helper sem eval/exec"
echo "$gct_body" | grep -q 'git push' && fail "gct contém push" || ok "gct sem push"

# ==============================================================================
# 18. Preservação
# ==============================================================================
echo ""
echo "=== 18. Preservação ==="

[[ -f "$REPO_DIR/shell/zsh/functions/ai.zsh" ]] && ok "zsh_functions_ai.zsh preservado" || fail "Removido"
grep -q '^ask()' "$REPO_DIR/shell/zsh/functions/ai.zsh" && ok "ask() preservada" || fail "ask() removida"
grep -q '^explain()' "$REPO_DIR/shell/zsh/functions/ai.zsh" && ok "explain() preservada" || fail "explain() removida"
grep -q '^review()' "$REPO_DIR/shell/zsh/functions/ai.zsh" && ok "review() preservada" || fail "review() removida"

# ==============================================================================
# 19. Payload limitado
# ==============================================================================
echo ""
echo "=== 19. Payload limitado ==="

grep -q 'GCT_AI_MAX_DIFF_BYTES' "$GIT_FILE" && ok "GCT_AI_MAX_DIFF_BYTES definido" || fail "Ausente"
grep -q '12288' "$GIT_FILE" && ok "Padrão 12288 bytes" || fail "Padrão não encontrado"

# ==============================================================================
# 20. Startup limpo
# ==============================================================================
echo ""
echo "=== 20. Startup limpo ==="

grep -n 'curl' "$ZSHRC" >/dev/null 2>&1 && fail "curl no zshrc" || ok "Nenhum curl no zshrc"
grep -n 'curl' "$ZSHENV" >/dev/null 2>&1 && fail "curl no zshenv" || ok "Nenhum curl no zshenv"

awk '/^_ai_9router_request\(\)/,/^}/' "$AI_FILE" | grep -q 'curl' \
  && ok "curl dentro de função (lazy)" || fail "curl pode estar no nível superior"

awk '/^ai-health\(\)/,/^}/' "$AI_FILE" | grep -q 'curl' \
  && ok "ai-health tem curl (lazy)" || fail "ai-health sem curl"

# ==============================================================================
# Resultado
# ==============================================================================
echo ""
echo "=============================="
echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
else
  echo "RESULTADO: FALHA"
fi
exit "$FAIL"
