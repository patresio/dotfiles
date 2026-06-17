#!/usr/bin/env bash
# ==============================================================================
# Testes: Padronização 9Router — helper, URL, chave, health, gct
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI_FILE="$REPO_DIR/zsh_functions_ai_9router.zsh"
GIT_FILE="$REPO_DIR/zsh_functions_git.zsh"
ZSHRC="$REPO_DIR/zshrc.zsh"
ZSHENV="$REPO_DIR/zshenv.zsh"
EXAMPLE="$REPO_DIR/zshenv.local.example"

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# ==============================================================================
# 1. Variáveis canônicas
# ==============================================================================
echo "=== 1. Variáveis canônicas ==="

grep -q 'NINEROUTER_API_KEY' "$AI_FILE" && ok "NINEROUTER_API_KEY presente" || fail "NINEROUTER_API_KEY ausente"
grep -q 'NINEROUTER_KEY' "$AI_FILE" && ok "NINEROUTER_KEY (fallback) presente" || fail "NINEROUTER_KEY ausente"
grep -q 'NINEROUTER_MODEL:-combo-cheap' "$AI_FILE" && ok "Modelo padrão combo-cheap" || fail "Modelo padrão não encontrado"
grep -q 'GCT_AI_ENABLED:=true' "$GIT_FILE" && ok "GCT_AI_ENABLED padrão true" || fail "GCT_AI_ENABLED não é true"
grep -q 'NINEROUTER_MODEL' "$EXAMPLE" && ok "NINEROUTER_MODEL no example" || fail "NINEROUTER_MODEL ausente no example"
grep -q 'NINEROUTER_KEY' "$EXAMPLE" && ok "NINEROUTER_KEY (legado) no example" || fail "NINEROUTER_KEY ausente no example"

# ==============================================================================
# 2. Prioridade de chave
# ==============================================================================
echo ""
echo "=== 2. Prioridade de chave ==="

# _ai_9router_resolve_key deve usar NINEROUTER_API_KEY > NINEROUTER_KEY
resolve_body=$(awk '/^_ai_9router_resolve_key\(\)/,/^}/' "$AI_FILE")
if echo "$resolve_body" | grep -q 'NINEROUTER_API_KEY:-.*NINEROUTER_KEY'; then
  ok "NINEROUTER_API_KEY tem prioridade sobre NINEROUTER_KEY"
else
  fail "Prioridade de chave não configurada corretamente"
fi

# Ausência das duas deve retornar erro
if echo "$resolve_body" | grep -q 'return 1'; then
  ok "Retorna erro quando ambas as chaves ausentes"
else
  fail "Não retorna erro sem chaves"
fi

# ==============================================================================
# 3. API key nunca em stdout/stderr
# ==============================================================================
echo ""
echo "=== 3. API key nunca em stdout/stderr ==="

if grep -n 'echo.*\$NINEROUTER_API_KEY\|print.*\$NINEROUTER_API_KEY\|printf.*\$NINEROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode ser impresso em stdout"
else
  ok "Valor da API key não é impresso em stdout"
fi

if grep -n 'log.*\$NINEROUTER_API_KEY\|logerr.*\$NINEROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode aparecer em logs"
else
  ok "Valor da API key não aparece em logs"
fi

# ==============================================================================
# 4. Normalização de URL
# ==============================================================================
echo ""
echo "=== 4. Normalização de URL ==="

base_body=$(awk '/^_ai_9router_base_url\(\)/,/^}/' "$AI_FILE")

# Deve remover barra final
if echo "$base_body" | grep -q '%/}'; then
  ok "Remove barra final"
else
  fail "Removeção de barra final não encontrada"
fi

# Deve remover /v1
if echo "$base_body" | grep -q '%/v1}'; then
  ok "Remove /v1 da URL"
else
  fail "Removeção de /v1 não encontrada"
fi

# Endpoint deve ser /v1/chat/completions
if grep -q 'v1/chat/completions' "$AI_FILE"; then
  ok "Endpoint /v1/chat/completions presente"
else
  fail "Endpoint não encontrado"
fi

# Nunca produzir /v1/v1
if grep -q 'v1/v1' "$AI_FILE"; then
  fail "Possível duplicação /v1/v1 no código"
else
  ok "Sem duplicação /v1/v1"
fi

# Nunca produzir // (dupla barra indevida)
if grep -q 'base_url.*//.*chat\|endpoint.*//.*chat' "$AI_FILE"; then
  fail "Possível dupla barra indevida"
else
  ok "Sem dupla barra indevida"
fi

# ==============================================================================
# 5. curl flags
# ==============================================================================
echo ""
echo "=== 5. curl flags ==="

grep -q 'connect-timeout 3' "$AI_FILE" && ok "connect-timeout 3" || fail "connect-timeout 3 ausente"
grep -q 'max-time 15' "$AI_FILE" && ok "max-time 15" || fail "max-time 15 ausente"
grep -q 'silent' "$AI_FILE" && ok "silent" || fail "silent ausente"
grep -q 'show-error' "$AI_FILE" && ok "show-error" || fail "show-error ausente"

# ==============================================================================
# 6. Temporários e cleanup
# ==============================================================================
echo ""
echo "=== 6. Temporários e cleanup ==="

grep -q 'mktemp' "$AI_FILE" && ok "mktemp para temporários" || fail "mktemp ausente"
grep -q 'trap.*RETURN' "$AI_FILE" && ok "trap RETURN para limpeza" || fail "trap ausente"
grep -q 'rm -f' "$AI_FILE" && ok "rm -f para cleanup" || fail "rm -f ausente"

# ==============================================================================
# 7. Validação de resposta
# ==============================================================================
echo ""
echo "=== 7. Validação de resposta ==="

grep -q "http_code" "$AI_FILE" && ok "HTTP status validado" || fail "HTTP status não validado"
grep -q 'JSON inválida\|json.*inválid' "$AI_FILE" && ok "JSON inválido tratado" || fail "JSON não tratado"
grep -q 'Resposta vazia' "$AI_FILE" && ok "Resposta vazia tratada" || fail "Resposta vazia não tratada"
grep -q 'curl_exit' "$AI_FILE" && ok "Exit status do curl tratado" || fail "Curl exit não tratado"

# ==============================================================================
# 8. Arquivos sensíveis
# ==============================================================================
echo ""
echo "=== 8. Arquivos sensíveis ==="

grep -q '_ai_is_sensitive' "$AI_FILE" && ok "_ai_is_sensitive definida" || fail "_ai_is_sensitive ausente"
grep -q '"\*token\*"' "$AI_FILE" && fail "Wildcard *token* presente" || ok "Sem wildcard *token*"
grep -q '\.env\$' "$AI_FILE" && ok "Padrão .env" || fail "Padrão .env ausente"
grep -q '\.key\$' "$AI_FILE" && ok "Padrão .key" || fail "Padrão .key ausente"
grep -q '\.pem\$' "$AI_FILE" && ok "Padrão .pem" || fail "Padrão .pem ausente"

# ==============================================================================
# 9. gct — sem git add
# ==============================================================================
echo ""
echo "=== 9. gct sem git add ==="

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
# 10. Tipos Conventional Commits
# ==============================================================================
echo ""
echo "=== 10. Tipos Conventional Commits ==="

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
# 11. Validação Conventional Commit
# ==============================================================================
echo ""
echo "=== 11. Validação Conventional Commit ==="

grep -q '_gct_validate_message' "$AI_FILE" && ok "_gct_validate_message definida" || fail "Ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q '72' && ok "Limite 72 chars" || fail "Limite 72 ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'wc -l' && ok "Valida 1 linha" || fail "Validação 1 linha ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -qF '\.$' && ok "Sem ponto final" || fail "Validação ponto final ausente"
grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'markdown\|```' && ok "Sem markdown" || fail "Validação markdown ausente"

# ==============================================================================
# 12. Normalização de mensagem
# ==============================================================================
echo ""
echo "=== 12. Normalização de mensagem ==="

grep -q '_gct_normalize_message' "$AI_FILE" && ok "_gct_normalize_message definida" || fail "Ausente"
grep -A 15 '_gct_normalize_message' "$AI_FILE" | grep -q 'sed' && ok "Remove markdown via sed" || fail "sed não encontrado"

# ==============================================================================
# 13. GCT_AI_ENABLED e fallback
# ==============================================================================
echo ""
echo "=== 13. GCT_AI_ENABLED e fallback ==="

echo "$gct_body" | grep -q 'GCT_AI_ENABLED' && ok "gct verifica GCT_AI_ENABLED" || fail "Não verifica"
echo "$gct_body" | grep -q '_gct_manual_commit' && ok "Fallback manual presente" || fail "Fallback ausente"
echo "$gct_body" | grep -q 'manual' && ok "Mensagem de fallback" || fail "Mensagem ausente"

# ==============================================================================
# 14. ai-health
# ==============================================================================
echo ""
echo "=== 14. ai-health ==="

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

# ai-health não vaza chave (valor, não nome da variável em mensagem)
if echo "$health_body" | grep -q 'echo.*\$\{.*KEY\|echo.*\$[A-Z_]*KEY\b\|print.*\$\{.*KEY\|printf.*\$\{.*KEY'; then
  fail "ai-health pode vazar chave"
else
  ok "ai-health não vaza chave"
fi

# ai-health usa helper de URL/chave
if echo "$health_body" | grep -q '_ai_9router_base_url\|_ai_9router_resolve_key'; then
  ok "ai-health usa helpers reutilizáveis"
else
  fail "ai-health não usa helpers"
fi

# ==============================================================================
# 15. Loader
# ==============================================================================
echo ""
echo "=== 15. Loader ==="

grep -q 'zsh_functions_ai_9router' "$ZSHRC" && ok "Arquivo carregado no zshrc" || fail "Não carregado no zshrc"

# ==============================================================================
# 16. Segurança
# ==============================================================================
echo ""
echo "=== 16. Segurança ==="

ai_commit_body=$(awk '/^_gct_ai_commit\(\)/,/^}/' "$GIT_FILE")
echo "$ai_commit_body" | grep -q 'eval.*msg\|eval.*\$msg' && fail "gct usa eval" || ok "gct sem eval"
grep -A 30 '_ai_9router_request' "$AI_FILE" | grep -q 'eval\b\|exec\b' && fail "Helper usa eval/exec" || ok "Helper sem eval/exec"
echo "$gct_body" | grep -q 'git push' && fail "gct contém push" || ok "gct sem push"

# ==============================================================================
# 17. Preservação
# ==============================================================================
echo ""
echo "=== 17. Preservação ==="

[[ -f "$REPO_DIR/zsh_functions_ai.zsh" ]] && ok "zsh_functions_ai.zsh preservado" || fail "Removido"
grep -q '^ask()' "$REPO_DIR/zsh_functions_ai.zsh" && ok "ask() preservada" || fail "ask() removida"
grep -q '^explain()' "$REPO_DIR/zsh_functions_ai.zsh" && ok "explain() preservada" || fail "explain() removida"
grep -q '^review()' "$REPO_DIR/zsh_functions_ai.zsh" && ok "review() preservada" || fail "review() removida"

# ==============================================================================
# 18. Payload limitado
# ==============================================================================
echo ""
echo "=== 18. Payload limitado ==="

grep -q 'GCT_AI_MAX_DIFF_BYTES' "$GIT_FILE" && ok "GCT_AI_MAX_DIFF_BYTES definido" || fail "Ausente"
grep -q '12288' "$GIT_FILE" && ok "Padrão 12288 bytes" || fail "Padrão não encontrado"

# ==============================================================================
# 19. Startup limpo
# ==============================================================================
echo ""
echo "=== 19. Startup limpo ==="

grep -n 'curl' "$ZSHRC" >/dev/null 2>&1 && fail "curl no zshrc" || ok "Nenhum curl no zshrc"
grep -n 'curl' "$ZSHENV" >/dev/null 2>&1 && fail "curl no zshenv" || ok "Nenhum curl no zshenv"

# curl dentro de função (lazy)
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
