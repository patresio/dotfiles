#!/usr/bin/env bash
# ==============================================================================
# Testes: Integração AI via 9Router + gct seguro
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI_FILE="$REPO_DIR/zsh_functions_ai_9router.zsh"
GIT_FILE="$REPO_DIR/zsh_functions_git.zsh"
ZSHRC="$REPO_DIR/zshrc.zsh"
EXAMPLE="$REPO_DIR/zshenv.local.example"

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# ==============================================================================
# 1. Variáveis de ambiente
# ==============================================================================
echo "=== 1. Variáveis de ambiente ==="

if grep -q 'BASE_URL_9ROUTER' "$AI_FILE"; then
  ok "BASE_URL_9ROUTER verificada no helper"
else
  fail "BASE_URL_9ROUTER não verificada"
fi

if grep -q 'NINEROUTER_API_KEY' "$AI_FILE"; then
  ok "NINEROUTER_API_KEY verificada no helper"
else
  fail "NINEROUTER_API_KEY não verificada"
fi

if grep -q 'combo-cheap' "$AI_FILE"; then
  ok "Modelo padrão combo-cheap definido"
else
  fail "Modelo padrão combo-cheap não encontrado"
fi

if grep -q 'NINEROUTER_MODEL:-combo-cheap' "$AI_FILE"; then
  ok "Override NINEROUTER_MODEL suportado"
else
  fail "Override NINEROUTER_MODEL não encontrado"
fi

if grep -q 'GCT_AI_ENABLED:=true' "$GIT_FILE"; then
  ok "GCT_AI_ENABLED padrão true"
else
  fail "GCT_AI_ENABLED padrão não é true"
fi

if grep -q 'NINEROUTER_MODEL' "$EXAMPLE"; then
  ok "NINEROUTER_MODEL em zshenv.local.example"
else
  fail "NINEROUTER_MODEL não está em zshenv.local.example"
fi

# ==============================================================================
# 2. API key nunca em stdout/stderr
# ==============================================================================
echo ""
echo "=== 2. API key nunca em stdout/stderr ==="

# Não deve haver echo/print da variável NINEROUTER_API_KEY (o valor, não o nome)
if grep -n 'echo.*\$NINEROUTER_API_KEY\|print.*\$NINEROUTER_API_KEY\|printf.*\$NINEROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode ser impresso em stdout"
else
  ok "Valor da API key não é impresso em stdout"
fi

# Não deve haver log do valor da key (apenas o nome da variável em erro é aceitável)
if grep -n 'log.*\$NINEROUTER_API_KEY\|logerr.*\$NINEROUTER_API_KEY' "$AI_FILE" >/dev/null 2>&1; then
  fail "Valor da API key pode aparecer em logs"
else
  ok "Valor da API key não aparece em logs"
fi

# ==============================================================================
# 3. URL normalizada
# ==============================================================================
echo ""
echo "=== 3. URL normalizada ==="

if grep -q 'BASE_URL_9ROUTER%/}' "$AI_FILE"; then
  ok "Barra final removida de BASE_URL_9ROUTER"
else
  fail "Normalização de URL não encontrada"
fi

if grep -q 'chat/completions' "$AI_FILE"; then
  ok "Endpoint /chat/completions presente"
else
  fail "Endpoint /chat/completions não encontrado"
fi

# ==============================================================================
# 4. curl flags
# ==============================================================================
echo ""
echo "=== 4. curl flags ==="

if grep -q 'connect-timeout 3' "$AI_FILE"; then
  ok "connect-timeout 3 presente"
else
  fail "connect-timeout 3 não encontrado"
fi

if grep -q 'max-time 15' "$AI_FILE"; then
  ok "max-time 15 presente"
else
  fail "max-time 15 não encontrado"
fi

if grep -q 'silent' "$AI_FILE"; then
  ok "silent presente"
else
  fail "silent não encontrado"
fi

if grep -q 'show-error' "$AI_FILE"; then
  ok "show-error presente"
else
  fail "show-error não encontrado"
fi

# ==============================================================================
# 5. Temporários e cleanup
# ==============================================================================
echo ""
echo "=== 5. Temporários e cleanup ==="

if grep -q 'mktemp' "$AI_FILE"; then
  ok "mktemp usado para temporários"
else
  fail "mktemp não encontrado"
fi

if grep -q 'trap.*RETURN' "$AI_FILE"; then
  ok "trap RETURN para limpeza"
else
  fail "trap RETURN não encontrado"
fi

if grep -q 'rm -f' "$AI_FILE"; then
  ok "Limpeza de temporários presente"
else
  fail "Limpeza de temporários não encontrada"
fi

# ==============================================================================
# 6. Validação de resposta
# ==============================================================================
echo ""
echo "=== 6. Validação de resposta ==="

if grep -q "http_code" "$AI_FILE" && grep -q '200' "$AI_FILE"; then
  ok "HTTP status validado"
else
  fail "HTTP status não validado"
fi

if grep -q 'JSON inválida\|json.*inválid' "$AI_FILE"; then
  ok "JSON inválido tratado"
else
  fail "JSON inválido não tratado"
fi

if grep -q 'Resposta vazia' "$AI_FILE"; then
  ok "Resposta vazia tratada"
else
  fail "Resposta vazia não tratada"
fi

if grep -q 'curl_exit' "$AI_FILE"; then
  ok "Exit status do curl tratado"
else
  fail "Exit status do curl não tratado"
fi

# ==============================================================================
# 7. Arquivos sensíveis
# ==============================================================================
echo ""
echo "=== 7. Arquivos sensíveis ==="

if grep -q '_ai_is_sensitive' "$AI_FILE"; then
  ok "Função _ai_is_sensitive definida"
else
  fail "Função _ai_is_sensitive não definida"
fi

# Não wildcard genérico *token*
if grep -q '"\*token\*"' "$AI_FILE"; then
  fail "Wildcard genérico *token* presente"
else
  ok "Sem wildcard genérico *token*"
fi

if grep -q '\.env\$' "$AI_FILE" && grep -q '\.key\$' "$AI_FILE" && grep -q '\.pem\$' "$AI_FILE"; then
  ok "Padrões .env, .key, .pem presentes"
else
  fail "Padrões de sensíveis incompletos"
fi

# ==============================================================================
# 8. gct — sem git add
# ==============================================================================
echo ""
echo "=== 8. gct sem git add ==="

# Extrair apenas a função gct (até a próxima função no nível superior)
gct_body=$(awk '/^gct\(\)/,/^}/' "$GIT_FILE")

# Verificar que não há execução de git add (apenas menção em texto)
if echo "$gct_body" | grep -q '^\s*git add\b'; then
  fail "gct contém execução de git add"
else
  ok "gct não executa git add"
fi

if echo "$gct_body" | grep -q 'Prepare o staging\|staged'; then
  ok "gct informa sobre staging"
else
  fail "gct não informa sobre staging"
fi

# ==============================================================================
# 9. Tipos Conventional Commits
# ==============================================================================
echo ""
echo "=== 9. Tipos Conventional Commits ==="

# Extrair função _gct_manual_commit
manual_body=$(awk '/^_gct_manual_commit\(\)/,/^}/' "$GIT_FILE")

for t in feat fix docs style refactor perf test build ci chore revert; do
  if echo "$manual_body" | grep -q "$t "; then
    ok "Tipo '$t' presente"
  else
    fail "Tipo '$t' ausente"
  fi
done

for t in cleanup remove hotfix init; do
  if echo "$manual_body" | grep -q "$t "; then
    fail "Tipo inválido '$t' presente"
  else
    ok "Tipo inválido '$t' ausente"
  fi
done

if grep -q 'feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert' "$AI_FILE"; then
  ok "Lista de tipos válidos na validação"
else
  fail "Lista de tipos válidos não encontrada"
fi

# ==============================================================================
# 10. Validação Conventional Commit
# ==============================================================================
echo ""
echo "=== 10. Validação Conventional Commit ==="

if grep -q '_gct_validate_message' "$AI_FILE"; then
  ok "Função _gct_validate_message definida"
else
  fail "Função _gct_validate_message não definida"
fi

if grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q '72'; then
  ok "Validação de 72 caracteres presente"
else
  fail "Validação de 72 caracteres não encontrada"
fi

if grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'wc -l'; then
  ok "Validação de uma linha presente"
else
  fail "Validação de uma linha não encontrada"
fi

# Ponto final — buscar o padrão regex literal no código
if grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -qF '\.$'; then
  ok "Validação sem ponto final presente"
else
  fail "Validação sem ponto final não encontrada"
fi

if grep -A 25 '_gct_validate_message' "$AI_FILE" | grep -q 'markdown\|```'; then
  ok "Validação sem markdown presente"
else
  fail "Validação sem markdown não encontrada"
fi

# ==============================================================================
# 11. Normalização de mensagem
# ==============================================================================
echo ""
echo "=== 11. Normalização de mensagem ==="

if grep -q '_gct_normalize_message' "$AI_FILE"; then
  ok "Função _gct_normalize_message definida"
else
  fail "Função _gct_normalize_message não definida"
fi

if grep -A 15 '_gct_normalize_message' "$AI_FILE" | grep -q 'sed'; then
  ok "Remove blocos markdown"
else
  fail "Removeção de markdown não encontrada"
fi

# ==============================================================================
# 12. GCT_AI_ENABLED
# ==============================================================================
echo ""
echo "=== 12. GCT_AI_ENABLED ==="

if echo "$gct_body" | grep -q 'GCT_AI_ENABLED'; then
  ok "gct verifica GCT_AI_ENABLED"
else
  fail "gct não verifica GCT_AI_ENABLED"
fi

# ==============================================================================
# 13. Fallback manual
# ==============================================================================
echo ""
echo "=== 13. Fallback manual ==="

if echo "$gct_body" | grep -q '_gct_manual_commit'; then
  ok "Fallback para _gct_manual_commit presente"
else
  fail "Fallback manual não encontrado"
fi

if echo "$gct_body" | grep -q 'manual'; then
  ok "Mensagem de fallback presente"
else
  fail "Mensagem de fallback não encontrada"
fi

# ==============================================================================
# 14. Loader
# ==============================================================================
echo ""
echo "=== 14. Loader ==="

if grep -q 'zsh_functions_ai_9router' "$ZSHRC"; then
  ok "Novo arquivo carregado no zshrc"
else
  fail "Novo arquivo não carregado no zshrc"
fi

# ==============================================================================
# 15. Segurança: sem execução automática
# ==============================================================================
echo ""
echo "=== 15. Segurança ==="

ai_commit_body=$(awk '/^_gct_ai_commit\(\)/,/^}/' "$GIT_FILE")

if echo "$ai_commit_body" | grep -q 'eval.*msg\|eval.*\$msg'; then
  fail "gct pode executar eval na mensagem"
else
  ok "gct não usa eval na mensagem"
fi

if grep -A 30 '_ai_9router_request' "$AI_FILE" | grep -q 'eval\b\|exec\b'; then
  fail "Helper pode executar resposta"
else
  ok "Helper não executa resposta"
fi

if echo "$gct_body" | grep -q 'git push'; then
  fail "gct contém git push"
else
  ok "gct não contém git push"
fi

# ==============================================================================
# 16. Preservação
# ==============================================================================
echo ""
echo "=== 16. Preservação ==="

if [[ -f "$REPO_DIR/zsh_functions_ai.zsh" ]]; then
  ok "zsh_functions_ai.zsh preservado"
else
  fail "zsh_functions_ai.zsh foi removido"
fi

if grep -q '^ask()' "$REPO_DIR/zsh_functions_ai.zsh"; then
  ok "ask() preservada"
else
  fail "ask() foi removida"
fi

if grep -q '^explain()' "$REPO_DIR/zsh_functions_ai.zsh"; then
  ok "explain() preservada"
else
  fail "explain() foi removida"
fi

if grep -q '^review()' "$REPO_DIR/zsh_functions_ai.zsh"; then
  ok "review() preservada"
else
  fail "review() foi removida"
fi

# ==============================================================================
# 17. Payload limitado
# ==============================================================================
echo ""
echo "=== 17. Payload limitado ==="

if grep -q 'GCT_AI_MAX_DIFF_BYTES' "$GIT_FILE"; then
  ok "GCT_AI_MAX_DIFF_BYTES definido"
else
  fail "GCT_AI_MAX_DIFF_BYTES não definido"
fi

if grep -q '12288' "$GIT_FILE"; then
  ok "Padrão 12288 bytes"
else
  fail "Padrão 12288 não encontrado"
fi

# ==============================================================================
# 18. Startup limpo
# ==============================================================================
echo ""
echo "=== 18. Startup limpo ==="

if grep -n 'curl' "$ZSHRC" >/dev/null 2>&1; then
  fail "curl encontrado no zshrc (startup)"
else
  ok "Nenhum curl no zshrc"
fi

if grep -n 'curl' "$REPO_DIR/zshenv.zsh" >/dev/null 2>&1; then
  fail "curl encontrado no zshenv (startup)"
else
  ok "Nenhum curl no zshenv"
fi

# Verificar que curl está dentro de uma função (lazy)
if awk '/^_ai_9router_request\(\)/,/^}/' "$AI_FILE" | grep -q 'curl'; then
  ok "curl dentro de função (lazy)"
else
  fail "curl pode estar no nível superior"
fi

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
