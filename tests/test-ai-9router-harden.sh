#!/usr/bin/env bash
# ==============================================================================
# Testes: Harden 9Router — alias immunity, SSE, timeouts, error dedup, ask safety
# ==============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
AI_FILE="$REPO_DIR/shell/zsh/functions/ai-9router.zsh"
ASK_FILE="$REPO_DIR/shell/zsh/functions/ai.zsh"

PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# ==============================================================================
# 1. Alias immunity — no cp -i, rm -I, grep --color in function bodies
# ==============================================================================
echo "=== 1. Alias immunity ==="

# Extract function bodies and check for dangerous aliases
request_body=$(awk '/^_ai_9router_request\(\)/,/^}/' "$AI_FILE")
health_body=$(awk '/^ai-health\(\)/,/^}/' "$AI_FILE")

if echo "$request_body" | grep -q 'cp -i'; then
  fail "_ai_9router_request contains cp -i"
else
  ok "_ai_9router_request no cp -i"
fi

if echo "$request_body" | grep -q 'rm -I'; then
  fail "_ai_9router_request contains rm -I"
else
  ok "_ai_9router_request no rm -I"
fi

if echo "$request_body" | grep -q 'grep --color'; then
  fail "_ai_9router_request contains grep --color"
else
  ok "_ai_9router_request no grep --color"
fi

if echo "$health_body" | grep -q 'cp -i'; then
  fail "ai-health contains cp -i"
else
  ok "ai-health no cp -i"
fi

if echo "$health_body" | grep -q 'rm -I'; then
  fail "ai-health contains rm -I"
else
  ok "ai-health no rm -I"
fi

# Check that format detection uses command head (alias-safe)
if echo "$request_body" | grep -q 'command head'; then
  ok "Format detection uses command head (alias-safe)"
else
  fail "Format detection does not use command head"
fi

# Check that jq uses command prefix (alias-safe)
if echo "$request_body" | grep -q 'command jq'; then
  ok "Response parsing uses command jq (alias-safe)"
else
  fail "Response parsing does not use command jq"
fi

# Non-streaming path: direct jq on tmp_body (no clean_body intermediary)
if echo "$request_body" | grep -q 'jq -e.*tmp_body'; then
  ok "Non-streaming validates JSON directly on tmp_body"
else
  fail "Non-streaming does not validate directly on tmp_body"
fi

# ==============================================================================
# 2. SSE parsing — concatenates all chunks, skips [DONE], handles empty choices
# ==============================================================================
echo ""
echo "=== 2. SSE parsing ==="

if echo "$request_body" | grep -q 'while IFS= read -r line'; then
  ok "SSE parses each data: line individually"
else
  fail "SSE does not parse data: lines individually"
fi

if echo "$request_body" | grep -q 'content+="$chunk"'; then
  ok "SSE concatenates content chunks"
else
  fail "SSE does not concatenate content"
fi

if echo "$request_body" | grep -q 'delta\.content'; then
  ok "SSE extracts delta.content from chunks"
else
  fail "SSE missing delta.content extraction"
fi

if echo "$request_body" | grep -q 'no clean_body'; then
  ok "No clean_body intermediary"
else
  # Check that clean_body is not used at all
  if ! echo "$request_body" | grep -q 'clean_body'; then
    ok "No clean_body intermediary"
  else
    fail "clean_body still present"
  fi
fi

if echo "$request_body" | grep -q '\[DONE\]'; then
  ok "SSE skips [DONE] terminator"
else
  fail "SSE does not skip [DONE]"
fi

# ==============================================================================
# 3. Configurable timeouts
# ==============================================================================
echo ""
echo "=== 3. Configurable timeouts ==="

if grep -q 'NINE_ROUTER_CONNECT_TIMEOUT' "$AI_FILE"; then
  ok "NINE_ROUTER_CONNECT_TIMEOUT defined"
else
  fail "NINE_ROUTER_CONNECT_TIMEOUT missing"
fi

if grep -q 'NINE_ROUTER_TIMEOUT' "$AI_FILE"; then
  ok "NINE_ROUTER_TIMEOUT defined"
else
  fail "NINE_ROUTER_TIMEOUT missing"
fi

if grep -q 'NINE_ROUTER_REVIEW_TIMEOUT' "$AI_FILE"; then
  ok "NINE_ROUTER_REVIEW_TIMEOUT defined"
else
  fail "NINE_ROUTER_REVIEW_TIMEOUT missing"
fi

if grep -q 'NINE_ROUTER_GCT_TIMEOUT' "$AI_FILE"; then
  ok "NINE_ROUTER_GCT_TIMEOUT defined"
else
  fail "NINE_ROUTER_GCT_TIMEOUT missing"
fi

if grep -q 'NINE_ROUTER_HEALTH_TIMEOUT' "$AI_FILE"; then
  ok "NINE_ROUTER_HEALTH_TIMEOUT defined"
else
  fail "NINE_ROUTER_HEALTH_TIMEOUT missing"
fi

# Check default values
if grep -q 'NINE_ROUTER_CONNECT_TIMEOUT:=3' "$AI_FILE"; then
  ok "NINE_ROUTER_CONNECT_TIMEOUT defaults to 3"
else
  fail "NINE_ROUTER_CONNECT_TIMEOUT default wrong"
fi

if grep -q 'NINE_ROUTER_TIMEOUT:=60' "$AI_FILE"; then
  ok "NINE_ROUTER_TIMEOUT defaults to 60"
else
  fail "NINE_ROUTER_TIMEOUT default wrong"
fi

if grep -q 'NINE_ROUTER_HEALTH_TIMEOUT:=10' "$AI_FILE"; then
  ok "NINE_ROUTER_HEALTH_TIMEOUT defaults to 10"
else
  fail "NINE_ROUTER_HEALTH_TIMEOUT default wrong"
fi

# Check that curl uses resolved variables (not hardcoded)
if echo "$request_body" | grep -q '"\$connect_timeout"'; then
  ok "curl connect-timeout uses resolved variable"
else
  fail "curl connect-timeout not using resolved variable"
fi

if echo "$request_body" | grep -q '"\$max_timeout"'; then
  ok "curl max-time uses resolved variable"
else
  fail "curl max-time not using resolved variable"
fi

if echo "$health_body" | grep -q '"\$health_timeout"'; then
  ok "health curl max-time uses resolved variable"
else
  fail "health curl max-time not using resolved variable"
fi

# Check operation-specific timeout resolution
if grep -q '_ai_9router_resolve_timeout' "$AI_FILE"; then
  ok "_ai_9router_resolve_timeout exists"
else
  fail "_ai_9router_resolve_timeout missing"
fi

if grep -q '_ai_9router_validate_timeout' "$AI_FILE"; then
  ok "_ai_9router_validate_timeout exists"
else
  fail "_ai_9router_validate_timeout missing"
fi

# Check operation-specific defaults in resolve function
resolve_body=$(awk '/^_ai_9router_resolve_timeout\(\)/,/^}/' "$AI_FILE")

if echo "$resolve_body" | grep -q 'review)'; then
  ok "resolve_timeout handles review operation"
else
  fail "resolve_timeout missing review"
fi

if echo "$resolve_body" | grep -q 'gct)'; then
  ok "resolve_timeout handles gct operation"
else
  fail "resolve_timeout missing gct"
fi

if echo "$resolve_body" | grep -q 'health)'; then
  ok "resolve_timeout handles health operation"
else
  fail "resolve_timeout missing health"
fi

# Check no hardcoded --max-time 15 remains
if grep -q '\-\-max-time 15' "$AI_FILE"; then
  fail "hardcoded --max-time 15 found"
else
  ok "no hardcoded --max-time 15"
fi

# Check no hardcoded --max-time 120 in _ai_9router_request (should use variable)
request_body=$(awk '/^_ai_9router_request\(\)/,/^}/' "$AI_FILE")
if echo "$request_body" | grep -q '\-\-max-time [0-9]'; then
  fail "_ai_9router_request has hardcoded max-time"
else
  ok "_ai_9router_request max-time uses variable"
fi

# Check _ai_9router_request accepts second parameter
if grep -q 'operation=.*2:-ask' "$AI_FILE" || grep -q 'operation=.*\${2:-ask}' "$AI_FILE"; then
  ok "_ai_9router_request accepts operation parameter"
else
  fail "_ai_9router_request missing operation parameter"
fi

# ==============================================================================
# 4. Error message deduplication
# ==============================================================================
echo ""
echo "=== 4. Error message deduplication ==="

# The transport layer (_ai_9router_request) should have the error messages
# Callers (ask, explain, review) should NOT duplicate them
ask_body=$(awk '/^ask\(\)/,/^}/' "$ASK_FILE")
explain_body=$(awk '/^explain\(\)/,/^}/' "$ASK_FILE")
review_body=$(awk '/^review\(\)/,/^}/' "$ASK_FILE")

if echo "$ask_body" | grep -q 'Falha ao consultar 9Router'; then
  fail "ask() duplicates transport error message"
else
  ok "ask() no duplicate error message"
fi

if echo "$explain_body" | grep -q 'Falha ao consultar 9Router'; then
  fail "explain() duplicates transport error message"
else
  ok "explain() no duplicate error message"
fi

if echo "$review_body" | grep -q 'Falha ao consultar 9Router'; then
  fail "review() duplicates transport error message"
else
  ok "review() no duplicate error message"
fi

# Check callers pass operation parameter
if echo "$ask_body" | grep -q '_ai_9router_request.*ask'; then
  ok "ask() passes 'ask' operation"
else
  fail "ask() missing operation parameter"
fi

if echo "$explain_body" | grep -q '_ai_9router_request.*explain'; then
  ok "explain() passes 'explain' operation"
else
  fail "explain() missing operation parameter"
fi

if echo "$review_body" | grep -q '_ai_9router_request.*review'; then
  ok "review() passes 'review' operation"
else
  fail "review() missing operation parameter"
fi

# Check _gct_ai_commit passes gct operation
GIT_FILE="$REPO_DIR/shell/zsh/functions/git.zsh"
gct_body=$(awk '/^_gct_ai_commit\(\)/,/^}/' "$GIT_FILE")
if echo "$gct_body" | grep -q '_ai_9router_request.*gct'; then
  ok "_gct_ai_commit() passes 'gct' operation"
else
  fail "_gct_ai_commit() missing operation parameter"
fi

gct_suggest_body=$(awk '/^_gct_ai_commit_suggest\(\)/,/^}/' "$GIT_FILE")
if echo "$gct_suggest_body" | grep -q '_ai_9router_request.*gct'; then
  ok "_gct_ai_commit_suggest() passes 'gct' operation"
else
  fail "_gct_ai_commit_suggest() missing operation parameter"
fi

# Transport layer should have its own error messages
if echo "$request_body" | grep -q 'logerr'; then
  ok "Transport layer has error messages"
else
  fail "Transport layer missing error messages"
fi

# ==============================================================================
# 5. ask() safety
# ==============================================================================
echo ""
echo "=== 5. ask() safety ==="

if echo "$ask_body" | grep -q 'line_count'; then
  ok "ask() validates line count"
else
  fail "ask() missing line count validation"
fi

if echo "$ask_body" | grep -q 'wc -l'; then
  ok "ask() uses wc -l for line counting"
else
  fail "ask() missing wc -l"
fi

if echo "$ask_body" | grep -q '```'; then
  ok "ask() checks for markdown code fence"
else
  fail "ask() missing markdown fence check"
fi

if echo "$ask_body" | grep -q 'xclip\|xsel\|pbcopy'; then
  ok "ask() copies to clipboard"
else
  fail "ask() missing clipboard copy"
fi

if echo "$ask_body" | grep -q 'command -v xclip\|command -v xsel\|command -v pbcopy'; then
  ok "ask() uses command -v for clipboard detection"
else
  fail "ask() not using command -v for clipboard"
fi

# ask() must NOT use eval — external AI output cannot be passed to eval
if echo "$ask_body" | grep -q 'eval.*\$result'; then
  fail "ask() contains eval (security risk)"
else
  ok "ask() no eval (safe)"
fi

# ask() should NOT use bare $result (word splitting risk)
if echo "$ask_body" | grep -qP '^\s+\$result$'; then
  fail "ask() uses bare \$result (word splitting risk)"
else
  ok "ask() no bare \$result execution"
fi

# ==============================================================================
# 6. Non-streaming path safety
# ==============================================================================
echo ""
echo "=== 6. Non-streaming path ==="

# Non-streaming: direct jq on tmp_body, no clean_body intermediary
if echo "$request_body" | grep -q 'command jq -e.*tmp_body'; then
  ok "Non-streaming uses command jq directly on tmp_body"
else
  fail "Non-streaming does not use command jq on tmp_body"
fi

# Should not have bare cp in the function body (only command cp would be safe)
if echo "$request_body" | grep -qP '(?<!command )cp '; then
  fail "Function body contains bare cp (alias risk)"
else
  ok "No bare cp in function body"
fi

# Should not reference clean_body at all
if echo "$request_body" | grep -q 'clean_body'; then
  fail "clean_body still referenced"
else
  ok "No clean_body reference"
fi

# ==============================================================================
# 7. always block cleanup
# ==============================================================================
echo ""
echo "=== 7. Cleanup ==="

if echo "$request_body" | grep -q 'always {'; then
  ok "always block present for cleanup"
else
  fail "always block missing"
fi

# cleanup should use command rm (alias-safe)
if echo "$request_body" | grep -q 'command rm\|rm -f --'; then
  ok "Cleanup uses safe rm"
else
  fail "Cleanup may use unsafe rm"
fi

# No abandoned temp files — only tmp_body and tmp_http in always block
if echo "$request_body" | grep -A2 'always {' | grep -q 'tmp_body.*tmp_http'; then
  ok "always block cleans up tmp_body and tmp_http"
else
  fail "always block missing cleanup targets"
fi

# ==============================================================================
# 8. gct safety — no tr alias, NUL-safe, no rg injection
# ==============================================================================
echo ""
echo "=== 8. gct safety ==="

GIT_FILE="$REPO_DIR/shell/zsh/functions/git.zsh"
gct_fn=$(awk '/^gct\(\)/,/^}/' "$GIT_FILE")

# gct must NOT use tr command (aliased to eza in some sessions)
# Exclude comments (lines starting with #)
if echo "$gct_fn" | grep -v '^\s*#' | grep -qP '^\s+.*\btr\b'; then
  fail "gct() uses tr command"
else
  ok "gct() no tr command"
fi

# gct must use Zsh (@0) expansion for NUL-separated paths
if echo "$gct_fn" | grep -q '${(@0)'; then
  ok "gct() uses Zsh (@0) expansion"
else
  fail "gct() missing (@0) expansion"
fi

# gct must declare staged_files as array
if echo "$gct_fn" | grep -q 'local -a staged_files'; then
  ok "gct() declares staged_files as array"
else
  fail "gct() staged_files not an array"
fi

# gct must not pass \0 or \n as literal strings
if echo "$gct_fn" | grep -qP "['\"]\\\\0['\"]|['\"]\\\\n['\"]"; then
  fail "gct() passes literal \\0 or \\n"
else
  ok "gct() no literal \\0/\\n"
fi

# gct must not use while read <<< (NUL injection risk)
if echo "$gct_fn" | grep -q 'while IFS= read.*<<<'; then
  fail "gct() uses while read <<< (NUL risk)"
else
  ok "gct() no while read <<<"
fi

# _gct_ai_commit must not use tr command
gct_ai_fn=$(awk '/^_gct_ai_commit\(\)/,/^}/' "$GIT_FILE")
if echo "$gct_ai_fn" | grep -qP '^\s+.*\btr\b'; then
  fail "_gct_ai_commit() uses tr"
else
  ok "_gct_ai_commit() no tr"
fi

# _gct_ai_commit_suggest must not use tr command
gct_suggest_fn=$(awk '/^_gct_ai_commit_suggest\(\)/,/^}/' "$GIT_FILE")
if echo "$gct_suggest_fn" | grep -qP '^\s+.*\btr\b'; then
  fail "_gct_ai_commit_suggest() uses tr"
else
  ok "_gct_ai_commit_suggest() no tr"
fi

# _gct_interact_with_suggestion must handle Enter (empty string)
interact_fn=$(awk '/^_gct_interact_with_suggestion\(\)/,/^}/' "$GIT_FILE")
if echo "$interact_fn" | grep -q '""'; then
  ok "_gct_interact handles empty input (Enter)"
else
  fail "_gct_interact missing empty input handling"
fi

# gct must not run git add (only mention it in user-facing text)
# Exclude comments and echo/printf strings
if echo "$gct_fn" | grep -v '^\s*#' | grep -v 'echo\|printf\|print ' | grep -qP '^\s+.*\bgit add\b'; then
  fail "gct() runs git add"
else
  ok "gct() no git add execution"
fi

# gct must not run git push
# Exclude comments and echo/printf strings
if echo "$gct_fn" | grep -v '^\s*#' | grep -v 'echo\|printf\|print ' | grep -qP '^\s+.*\bgit push\b'; then
  fail "gct() runs git push"
else
  ok "gct() no git push execution"
fi

# gct must not use eval
if echo "$gct_fn" | grep -q 'eval'; then
  fail "gct() uses eval"
else
  ok "gct() no eval"
fi

# ==============================================================================
# Result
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
