#!/usr/bin/env bash
# ==============================================================================
# TESTE: Blur My Shell lifecycle patch
# ==============================================================================
# Valida que a instalação ativa do Blur My Shell contém o patch de lifecycle
# idempotent para Coverflow Alt-Tab, evitando o crash "already disposed".
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PATCH_FILE="$REPO_DIR/patches/blur-my-shell/coverflow-alt-tab-lifecycle.patch"
PASS=0
FAIL=0

ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# 1. Patch versionado existe
echo ""
echo "=== 1. Patch versionado ==="
if [[ -f "$PATCH_FILE" ]]; then
  ok "patch lifecycle versionado em patches/blur-my-shell/"
else
  fail "patch lifecycle não versionado em $PATCH_FILE"
fi

# 2. Blur My Shell instalado (local ou sistema)
echo ""
echo "=== 2. Instalação Blur My Shell ==="
BLUR_PATH=""
# GNOME prioriza ~/.local/share sobre /usr/share
for base in \
  "$HOME/.local/share/gnome-shell/extensions/blur-my-shell@aunetx" \
  "/usr/share/gnome-shell/extensions/blur-my-shell@aunetx"; do
  if [[ -d "$base" ]]; then
    BLUR_PATH="$base"
    ok "Blur My Shell encontrado: $base"
    break
  fi
done

if [[ -z "$BLUR_PATH" ]]; then
  fail "Blur My Shell não instalado (nem local nem sistema)"
  echo "=============================="
  echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
  exit "$FAIL"
fi

# 3. Versão válida
echo ""
echo "=== 3. Versão ==="
META="$BLUR_PATH/metadata.json"
if [[ -f "$META" ]]; then
  VERSION=$(python3 -c "import json; print(json.load(open('$META')).get('version', '0'))" 2>/dev/null)
  if [[ -n "$VERSION" ]] && [[ "$VERSION" != "0" ]]; then
    ok "Versão Blur My Shell: $VERSION"
  else
    fail "metadata.json sem versão legível"
  fi
else
  fail "metadata.json não encontrado"
fi

# 4. Patch de lifecycle aplicado no arquivo ativo
echo ""
echo "=== 4. Patch de lifecycle aplicado ==="
TARGET="$BLUR_PATH/components/coverflow_alt_tab.js"
if [[ ! -f "$TARGET" ]]; then
  fail "coverflow_alt_tab.js não encontrado em $BLUR_PATH"
else
  # Marker específico do patch: destroy listener + idempotent flag
  if grep -q '_bms_coverflow_destroyed' "$TARGET"; then
    ok "Lifecycle guard (_bms_coverflow_destroyed) presente no arquivo ativo"
  else
    fail "Lifecycle guard ausente — patch NÃO aplicado no arquivo ativo"
  fi

  if grep -q 'background_managers.indexOf' "$TARGET"; then
    ok "Idempotency (indexOf/splice) presente"
  else
    fail "Idempotency ausente — versão sem patch"
  fi

  if grep -q '_child_added_id' "$TARGET"; then
    ok "Child-added listener tracking presente"
  else
    fail "Child-added listener tracking ausente"
  fi
fi

# 5. Extensão ativa no GNOME
echo ""
echo "=== 5. Extensão ativa ==="
if command -v gnome-extensions >/dev/null 2>&1; then
  if gnome-extensions list --enabled 2>/dev/null | grep -q 'blur-my-shell@aunetx'; then
    ok "blur-my-shell@aunetx ativa no GNOME"
  else
    fail "blur-my-shell@aunetx não está ativa"
  fi
else
  ok "gnome-extensions CLI não disponível — validação runtime omitida"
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
