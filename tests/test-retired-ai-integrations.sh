#!/usr/bin/env bash
# Garante que OpenCode, OpenTrust e OpenStrut não voltam ao fluxo ativo.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$REPO_DIR"
echo "=== test-retired-ai-integrations ==="

PATTERN='opencode|openstrut|opentrust'

# 1. Arquivos ativos não referenciam as ferramentas descontinuadas
active=(install.sh bootstrap manifests shell terminal editors scripts zshenv.local.example)
hits=$(grep -rniE "$PATTERN" "${active[@]}" --exclude='*.zwc' --exclude='*.bak*' 2>/dev/null || true)
if [[ -z "$hits" ]]; then
  ok "nenhuma referência ativa às ferramentas descontinuadas"
else
  fail "referências ativas encontradas:"; echo "$hits"
fi

# 2. Dry-run não agenda instalação descontinuada em nenhum perfil
for profile in desktop server wsl minimal; do
  out=$(./install.sh --profile "$profile" --dry-run --yes 2>&1 || true)
  if grep -qiE "$PATTERN" <<<"$out"; then
    fail "dry-run do perfil $profile agenda ferramenta descontinuada"
  else
    ok "dry-run do perfil $profile sem ferramentas descontinuadas"
  fi
done

# 3. Comandos ativos preservados
grep -q 'bind A if-shell "command -v claude' terminal/tmux/tmux.conf \
  && ok "atalho tmux Prefix+A (claude) preservado" || fail "atalho tmux claude ausente"
grep -q '^install_ai_clis()' install.sh \
  && ok "install_ai_clis preservado" || fail "install_ai_clis ausente"
[[ -f editors/nvim/lua/plugins/snacks-qol.lua ]] \
  && ok "snacks.nvim independente preservado" || fail "snacks-qol.lua ausente"
grep -q 'claude' bootstrap/verify.sh \
  && ok "verify claude preservado" || fail "verify claude ausente"

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
