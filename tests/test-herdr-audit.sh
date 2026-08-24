#!/usr/bin/env bash
# Valida config e lifecycle do Herdr sem iniciar/matar sessões.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$ROOT/terminal/herdr/config.toml"
PASS=0 FAIL=0 SKIP=0
ok(){ echo "OK: $1"; PASS=$((PASS+1)); }
fail(){ echo "FALHA: $1"; FAIL=$((FAIL+1)); }
skip(){ echo "IGNORADO: $1"; SKIP=$((SKIP+1)); }

echo "=== Herdr config ==="
[[ -f "$CONF" ]] && ok "config existe" || fail "config ausente"

if command -v herdr >/dev/null 2>&1; then
  version=$(herdr --version 2>/dev/null | head -1)
  ok "$version instalado"
  if HERDR_CONFIG_PATH="$CONF" herdr config check >/dev/null 2>&1; then
    ok "config aceita pela versão instalada"
  else
    fail "config rejeitada por herdr config check"
  fi
else
  skip "Herdr não instalado; validação runtime indisponível"
fi

echo "=== Lifecycle ==="
grep -q '^detach = "ctrl+alt+q"' "$CONF" && ok "detach direto Ctrl+Alt+Q" || fail "detach direto ausente"
grep -q '^prefix = "ctrl+b"' "$CONF" && ok "prefix Ctrl+B explícito" || fail "prefix ausente"
grep -q '^confirm_close = true' "$CONF" && ok "confirma fechamento destrutivo" || fail "confirm_close deve estar ativo"

for fn in hstatus hdetach hstop hclean; do
  if grep -q "^${fn}()" "$ROOT/shell/zsh/functions/extra.zsh"; then ok "helper $fn definido"; else fail "helper $fn ausente"; fi
done

# Nunca usar kill bruto para lifecycle do Herdr.
if grep -E 'pkill.*herdr|kill(all)? .*herdr' "$ROOT/shell/zsh/functions/extra.zsh" >/dev/null; then
  fail "helper usa kill bruto"
else
  ok "lifecycle usa CLI oficial, sem kill bruto"
fi

echo "=== Custom commands ==="
for cmd in lazygit btop yazi; do
  grep -q "command = \"$cmd\"" "$CONF" && ok "popup $cmd configurado" || fail "popup $cmd ausente"
done

echo "=============================="
echo "Total: $((PASS+FAIL+SKIP)) | Passou: $PASS | Falhou: $FAIL | Ignorados: $SKIP"
(( FAIL == 0 )) || exit 1
echo "RESULTADO: SUCESSO"
