#!/usr/bin/env bash
# Extensões locais do Pi: testes node:test (guarda destrutiva, yolo padrão) e
# tsc estrito. Substitui o antigo test-pi-review.sh.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
PI="$ROOT/agents/pi"
EXT="$PI/extensions"
echo "=== test-pi-extensions ==="

if ! command -v node >/dev/null 2>&1; then echo "  SKIP: node ausente"; exit 0; fi

T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT

for t in "$PI"/tests/*.test.mjs; do
  name="$(basename "$t")"
  if node --test "$t" >"$T/out.log" 2>&1; then ok "$name"; else fail "$name: $(grep -m3 -E 'not ok|Error' "$T/out.log")"; fi
done

# O pacote de yolo padrão precisa vir antes do pi-nolo para valer na 1ª sessão.
if jq -e '[.packages[] | (if type == "object" then .source else . end)] as $p | ($p | map(endswith("/nolo-default-yolo.ts")) | index(true)) < ($p | map(endswith("/pi-nolo")) | index(true))' "$ROOT/agents/workspace/pi/settings.json" >/dev/null; then
  ok "nolo-default-yolo carrega antes do pi-nolo"
else
  fail "nolo-default-yolo precisa vir antes de pi-nolo em agents/workspace/pi/settings.json"
fi

# tipos: só roda se as devDependencies estiverem instaladas
if [[ -x "$EXT/node_modules/.bin/tsc" ]]; then
  if (cd "$EXT" && ./node_modules/.bin/tsc -p tsconfig.json >"$T/tsc.log" 2>&1); then ok "tsc estrito sem erros"; else fail "tsc: $(head -3 "$T/tsc.log")"; fi
else
  echo "  SKIP: tsc (rode 'npm ci' em agents/pi/extensions)"
fi

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
