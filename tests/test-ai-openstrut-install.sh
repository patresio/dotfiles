#!/usr/bin/env bash
# test-ai-openstrut-install.sh — validates OpenCode → OpenStrut install chain
set -euo pipefail

PASS=0
FAIL=0
WARN=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }
warn() { echo "  WARN: $1"; WARN=$((WARN + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
INSTALL_SH="$REPO_DIR/install.sh"

echo "=== test-ai-openstrut-install ==="

# 1. install.sh exists
if [[ -f "$INSTALL_SH" ]]; then
  ok "install.sh existe"
else
  fail "install.sh não encontrado"
  echo "RESULTADO: FALHA"
  exit 1
fi

# 2. install_ai_clis function exists
if grep -q "^install_ai_clis()" "$INSTALL_SH"; then
  ok "install_ai_clis() definido"
else
  fail "install_ai_clis() não encontrado"
fi

# 3. OpenCode install comes first
opencode_line=$(grep -n "npm install -g opencode-ai" "$INSTALL_SH" | head -1 | cut -d: -f1)
openstrut_line=$(grep -n "openstrut install --force" "$INSTALL_SH" | head -1 | cut -d: -f1)

if [[ -n "$opencode_line" && -n "$openstrut_line" ]]; then
  if [[ "$opencode_line" -lt "$openstrut_line" ]]; then
    ok "OpenCode install (line $opencode_line) precedes OpenStrut (line $openstrut_line)"
  else
    fail "OpenStrut install (line $openstrut_line) precedes OpenCode (line $opencode_line)"
  fi
else
  fail "Could not locate both install commands"
fi

# 4. OpenStrut uses npx github:patresio/openstrut
if grep -q "npx github:patresio/openstrut install --force" "$INSTALL_SH"; then
  ok "OpenStrut install uses 'npx github:patresio/openstrut install --force'"
else
  fail "OpenStrut install command not found or wrong source"
fi

# 5. --force flag present (idempotency)
if grep -q -- '--force' "$INSTALL_SH"; then
  ok "--force flag present (idempotent)"
else
  fail "--force flag missing"
fi

# 6. No post-install management of ~/.config/opencode
# Check that no code after the openstrut line writes to ~/.config/opencode
total_lines=$(wc -l < "$INSTALL_SH")
if [[ -n "$openstrut_line" ]]; then
  post_lines=$((total_lines - openstrut_line))
  post_content=$(tail -n "$post_lines" "$INSTALL_SH")
  if echo "$post_content" | grep -qE '~/.config/opencode/|opencode\.json|write.*opencode|cp.*opencode|mkdir.*opencode'; then
    fail "Post-install code manages ~/.config/opencode"
  else
    ok "No post-install management of ~/.config/opencode"
  fi
else
  warn "Cannot verify post-install behavior (openstrut line not found)"
fi

# 7. ai component is registered in bootstrap
if grep -q '\[ai\].*install_ai_clis' "$REPO_DIR/bootstrap/components.sh" 2>/dev/null; then
  ok "ai component registered in bootstrap → install_ai_clis"
else
  fail "ai component not registered in bootstrap"
fi

# 8. Syntax valid
if bash -n "$INSTALL_SH" 2>/dev/null; then
  ok "install.sh syntax valid"
else
  fail "install.sh syntax error"
fi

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
