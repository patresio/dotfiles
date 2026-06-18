#!/usr/bin/env bash
# ==============================================================================
# TESTE: Segurança de aliases — regressão
# ==============================================================================

set -uo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
PASS=0
FAIL=0

ok()  { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

# --- 1. tr NÃO deve ser alias ------------------------------------------------
echo ""
echo "=== 1. tr não é alias ==="

TR_CHECK=$(HOME=/tmp zsh -f -lic 'whence tr 2>/dev/null || echo "NOT_FOUND"' 2>/dev/null || echo "ZSH_FAILED")
if [[ "$TR_CHECK" == "tr" || "$TR_CHECK" == /* ]]; then
  ok "tr resolve para o comando real do sistema ($TR_CHECK)"
elif [[ "$TR_CHECK" == "NOT_FOUND" ]]; then
  ok "tr não encontrado (tr instalado no sistema)"
else
  fail "tr parece ser alias/função: $TR_CHECK"
fi

if grep -q '^alias tr=' "$REPO_DIR/shell/zsh/aliases/common.zsh" 2>/dev/null; then
  fail "common.zsh ainda contém 'alias tr='"
else
  ok "common.zsh não contém 'alias tr='"
fi

# --- 2. info NÃO deve ser alias (GNU info) -----------------------------------
echo ""
echo "=== 2. info não é alias (GNU info) ==="

if grep -rn '^alias info=' "$REPO_DIR/shell/zsh/" 2>/dev/null | grep -v 'info-pkg' | grep -q .; then
  fail "Encontrado 'alias info=' em arquivos Zsh"
else
  ok "Nenhum 'alias info=' encontrado"
fi

# --- 3. info-pkg DEVE existir ------------------------------------------------
echo ""
echo "=== 3. info-pkg existe ==="

if grep -q 'alias info-pkg=' "$REPO_DIR/shell/zsh/aliases/platform/arch.zsh" 2>/dev/null; then
  ok "info-pkg definido em arch.zsh"
else
  fail "info-pkg não encontrado em arch.zsh"
fi

if grep -q "alias info-pkg=" "$REPO_DIR/shell/zsh/loaders/aliases.zsh" 2>/dev/null; then
  ok "info-pkg definido no fallback do loader"
else
  fail "info-pkg não encontrado no fallback do loader"
fi

# --- 4. limpa-yay apenas no Arch ---------------------------------------------
echo ""
echo "=== 4. limpa-yay apenas no Arch ==="

ARCH_HAS=$(grep -c 'alias limpa-yay=' "$REPO_DIR/shell/zsh/aliases/platform/arch.zsh" 2>/dev/null || true)
DEBIAN_HAS=$(grep -c 'alias limpa-yay=' "$REPO_DIR/shell/zsh/aliases/platform/debian.zsh" 2>/dev/null || true)
FEDORA_HAS=$(grep -c 'alias limpa-yay=' "$REPO_DIR/shell/zsh/aliases/platform/fedora.zsh" 2>/dev/null || true)
SUSE_HAS=$(grep -c 'alias limpa-yay=' "$REPO_DIR/shell/zsh/aliases/platform/suse.zsh" 2>/dev/null || true)

ARCH_HAS=${ARCH_HAS:-0}
DEBIAN_HAS=${DEBIAN_HAS:-0}
FEDORA_HAS=${FEDORA_HAS:-0}
SUSE_HAS=${SUSE_HAS:-0}

if [[ "$ARCH_HAS" -ge 1 ]]; then
  ok "limpa-yay definido em arch.zsh"
else
  fail "limpa-yay não encontrado em arch.zsh"
fi

if [[ "$DEBIAN_HAS" -eq 0 && "$FEDORA_HAS" -eq 0 && "$SUSE_HAS" -eq 0 ]]; then
  ok "limpa-yay NÃO definido em debian/fedora/suse"
else
  fail "limpa-yay encontrado em não-Arch: debian=$DEBIAN_HAS fedora=$FEDORA_HAS suse=$SUSE_HAS"
fi

# --- 5. limpa-cache disponível ------------------------------------------------
echo ""
echo "=== 5. limpa-cache disponível ==="

for platform in arch debian fedora suse; do
  if grep -q 'alias limpa-cache=' "$REPO_DIR/shell/zsh/aliases/platform/${platform}.zsh" 2>/dev/null; then
    ok "limpa-cache definido em ${platform}.zsh"
  else
    fail "limpa-cache não encontrado em ${platform}.zsh"
  fi
done

# --- 6. Nenhum alias sobrescreve comandos POSIX perigosos --------------------
echo ""
echo "=== 6. Alias não sobrescrevem comandos perigosos ==="

for cmd in tr find sed awk curl wget jq df du; do
  if grep -rn "^alias ${cmd}=" "$REPO_DIR/shell/zsh/aliases/" 2>/dev/null | grep -q .; then
    fail "alias perigoso encontrado: $cmd"
  else
    ok "Comando $cmd sem alias perigoso"
  fi
done

# --- 7. Nenhum alias+function com mesmo nome ---------------------------------
echo ""
echo "=== 7. Sem conflito alias+function ==="

alias_names=$(grep -rh '^alias ' "$REPO_DIR/shell/zsh/aliases/" 2>/dev/null | sed 's/^alias //; s/=.*//' | grep -E '^[a-zA-Z_]' | sort -u)
func_names=$(grep -rh '^[a-zA-Z_][a-zA-Z_0-9]*()' "$REPO_DIR/shell/zsh/functions/" 2>/dev/null | sed 's/().*//; s/^[[:space:]]*//' | sort -u)

conflicts=""
for a in $alias_names; do
  if echo "$func_names" | grep -qx "$a" 2>/dev/null; then
    conflicts="$conflicts $a"
  fi
done

if [[ -z "$conflicts" ]]; then
  ok "Nenhum conflito alias+function"
else
  fail "Conflitos encontrados:$conflicts"
fi

# --- 8. Funções internas usam command para evitar aliases --------------------
echo ""
echo "=== 8. Funções internas usam command ==="

if grep -n 'command tr' "$REPO_DIR/shell/zsh/functions/ai-9router.zsh" 2>/dev/null | grep -q .; then
  ok "ai-9router.zsh usa 'command tr'"
else
  if grep -n '[^d]tr ' "$REPO_DIR/shell/zsh/functions/ai-9router.zsh" 2>/dev/null | grep -v 'command tr' | grep -v '#' | grep -q .; then
    fail "ai-9router.zsh usa 'tr' sem 'command'"
  else
    ok "ai-9router.zsh não usa tr diretamente"
  fi
fi

# --- 9. Nenhum arquivo vazio carregado ---------------------------------------
echo ""
echo "=== 9. Sem arquivos vazios carregados ==="

all_ok=true
for f in "$REPO_DIR"/shell/zsh/functions/*.zsh \
         "$REPO_DIR"/shell/zsh/aliases/*.zsh \
         "$REPO_DIR"/shell/zsh/aliases/platform/*.zsh \
         "$REPO_DIR"/shell/zsh/functions/packages/*.zsh; do
  if [[ -f "$f" ]]; then
    lines=$(wc -l < "$f")
    if [[ "$lines" -le 3 ]]; then
      fail "Arquivo quase vazio ($lines linhas): $(basename "$f")"
      all_ok=false
    fi
  fi
done
if $all_ok; then
  ok "Todos os arquivos carregados têm conteúdo"
fi

# --- 10. Nenhum caminho antigo ------------------------------------------------
echo ""
echo "=== 10. Sem caminhos antigos ==="

old_paths_ok=true
for f in "$REPO_DIR"/shell/zsh/*.zsh "$REPO_DIR"/shell/zsh/**/*.zsh; do
  if [[ -f "$f" ]] && grep -q 'zsh_aliases_arch\.zsh\|zsh_aliases_common\.zsh\|zsh_functions_common\.zsh' "$f" 2>/dev/null; then
    fail "Caminho antigo em $(basename "$f")"
    old_paths_ok=false
  fi
done
if $old_paths_ok; then
  ok "Nenhum caminho antigo encontrado"
fi

# --- Resultado ---------------------------------------------------------------
echo ""
echo "=============================="
echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
if [[ $FAIL -eq 0 ]]; then
  echo "RESULTADO: SUCESSO"
else
  echo "RESULTADO: FALHA"
fi
exit "$FAIL"
