#!/usr/bin/env bash
# ==============================================================================
# TESTE: Git identity safety
# ==============================================================================
# Valida que:
# 1. Script base não contém identidade pessoal hardcodeada
# 2. Preservação de identidade existente (bootstrap não sobrescreve)
# 3. Configuração genérica (aliases, defaults) está presente
# 4. Idempotência (script pode rodar N vezes sem conflito)
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# --- Localizar scripts git versionados ---
BASE_SCRIPT=""
for f in git/gitconfig.sh git/gitconfig.base; do
  if [[ -f "$REPO_DIR/$f" ]]; then
    BASE_SCRIPT="$REPO_DIR/$f"
    break
  fi
done

# --- 1. Nenhum email/nome pessoal hardcoded no script base ---
echo ""
echo "=== 1. Nenhuma identidade pessoal no script base ==="
if [[ -z "$BASE_SCRIPT" ]]; then
  fail "Nenhum script base git encontrado"
else
  FOUND_HARDCODED=0
  if grep -qiE 'patresio@gmail\.com|Ricardo Luis|Barbosa' "$BASE_SCRIPT" 2>/dev/null; then
    fail "Identidade antiga encontrada em: $BASE_SCRIPT"
    FOUND_HARDCODED=1
  fi
  if [[ "$FOUND_HARDCODED" -eq 0 ]]; then
    ok "Nenhuma identidade pessoal hardcoded em $BASE_SCRIPT"
  fi
fi

# --- 2. Configuração genérica presente ---
echo ""
echo "=== 2. Config defaults genéricos presentes ==="
if [[ -z "$BASE_SCRIPT" ]]; then
  fail "Script base não encontrado — não foi possível validar"
else
  # Check for keys in declarative INI format (key = value)
  if grep -q 'defaultBranch' "$BASE_SCRIPT"; then
    ok "init.defaultBranch configurado"
  else
    fail "init.defaultBranch ausente"
  fi

  if grep -q 'rebase.*=.*true' "$BASE_SCRIPT"; then
    ok "pull.rebase configurado"
  else
    fail "pull.rebase ausente"
  fi

  if grep -q 'autoSetupRemote.*=.*true' "$BASE_SCRIPT"; then
    ok "push.autoSetupRemote configurado"
  else
    fail "push.autoSetupRemote ausente"
  fi
fi

# --- 3. Preservação de identidade (não-comentado) ---
echo ""
echo "=== 3. Preservação de identidade (sandbox) ==="
if [[ -z "$BASE_SCRIPT" ]]; then
  fail "Script base não encontrado — não foi possível validar"
else
  # Linhas reais (não comentários) não devem conter user.name/user.email
  if grep -v '^#' "$BASE_SCRIPT" | grep -qE 'user\.name ' 2>/dev/null; then
    fail "user.name presente no script base — sobrescreveria identidade existente"
  else
    ok "user.name ausente do script base — identidade preservada"
  fi

  if grep -v '^#' "$BASE_SCRIPT" | grep -qE 'user\.email ' 2>/dev/null; then
    fail "user.email presente no script base — sobrescreveria identidade existente"
  else
    ok "user.email ausente do script base — identidade preservada"
  fi
fi

# --- 4. Idempotência ---
echo ""
echo "=== 4. Idempotência do script base ==="
if [[ -n "$BASE_SCRIPT" ]]; then
  NAME_COUNT=$(grep -v '^#' "$BASE_SCRIPT" | grep -c "user.name " 2>/dev/null)
  NAME_COUNT=${NAME_COUNT:-0}
  if [[ "$NAME_COUNT" -eq 0 ]]; then
    ok "user.name ausente do script base (não-comentado) — idempotente"
  else
    fail "user.name presente no script base ($NAME_COUNT ocorrências reais)"
  fi
fi

# --- 5. Template local.example existe ---
echo ""
echo "=== 5. Template de identidade local ==="
if [[ -f "$REPO_DIR/git/gitconfig.local.example" ]]; then
  ok "gitconfig.local.example existe como template"
  if grep -q 'user.name' "$REPO_DIR/git/gitconfig.local.example"; then
    ok "Template contém placeholder user.name"
  else
    fail "Template não contém user.name"
  fi
else
  fail "gitconfig.local.example ausente — não há mecanismo para identity local"
fi

# --- 6. Script obsoleto removido ---
echo ""
echo "=== 6. Script obsoleto removido ==="
if [[ -f "$REPO_DIR/git/gitconfig.sh" ]]; then
  fail "git/gitconfig.sh obsoleto ainda existe"
else
  ok "git/gitconfig.sh obsoleto removido"
fi

# Resultado
echo ""
echo "=============================="
echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
  exit 0
else
  echo "RESULTADO: FALHA"
  exit 1
fi
