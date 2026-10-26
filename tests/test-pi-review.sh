#!/usr/bin/env bash
# pi-review: resposta ilegível do revisor deve virar null (fail-open), e as
# extensões do Pi devem passar no tsc estrito.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

ROOT="$(cd "$(dirname "$0")/.." && pwd -P)"
EXT="$ROOT/agents/pi/extensions"
echo "=== test-pi-review ==="

if ! command -v node >/dev/null 2>&1; then echo "  SKIP: node ausente"; exit 0; fi

T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
cat >"$T/t.mjs" <<J
import { parseVerdict } from "$EXT/pi-review.ts";
const cases = {
  pass: parseVerdict('{"verdict":"pass","summary":"ok"}')?.verdict,
  fail: parseVerdict('texto {"verdict":"fail","issues":[{"problem":"x"}]} fim')?.verdict,
  semJson: parseVerdict("nada aqui"),
  quebrado: parseVerdict("{verdict: pass"),
  invalido: parseVerdict('{"verdict":"talvez"}'),
  vazio: parseVerdict(""),
  issuesNaoLista: parseVerdict('{"verdict":"fail","issues":"x"}')?.issues?.length,
};
console.log(JSON.stringify(cases));
J

if out=$(node --experimental-strip-types --no-warnings "$T/t.mjs" 2>&1); then
  [[ "$out" == *'"pass":"pass"'* ]] && ok "veredito pass lido" || fail "pass: $out"
  [[ "$out" == *'"fail":"fail"'* ]] && ok "JSON dentro de texto é lido" || fail "fail: $out"
  [[ "$out" == *'"semJson":null'* && "$out" == *'"quebrado":null'* ]] && ok "sem JSON ou quebrado vira null" || fail "ilegível: $out"
  [[ "$out" == *'"invalido":null'* && "$out" == *'"vazio":null'* ]] && ok "veredito inválido ou vazio vira null" || fail "inválido: $out"
  [[ "$out" == *'"issuesNaoLista":0'* ]] && ok "issues que não é lista vira []" || fail "issues: $out"
else
  fail "node não executou o pi-review: $out"
fi

# limites e fail-open declarados na config
jq -e '.maxRounds == 5 and .maxIdleRounds == 2 and .reviewTimeoutMs > 0' "$EXT/pi-review.config.json" >/dev/null \
  && ok "limites de rodadas e timeout presentes" || fail "limites"
grep -q 'ctx.ui.notify("pi-review: resposta do revisor ilegível, revisão pulada."' "$EXT/pi-review.ts" \
  && ok "resposta ilegível pula a revisão" || fail "fail-open ilegível"
grep -q 'revisão pulada' "$EXT/pi-review.ts" && ok "falha do modelo pula a revisão" || fail "fail-open falha"

# tipos: só roda se as devDependencies estiverem instaladas
if [[ -x "$EXT/node_modules/.bin/tsc" ]]; then
  if (cd "$EXT" && ./node_modules/.bin/tsc -p tsconfig.json >"$T/tsc.log" 2>&1); then ok "tsc estrito sem erros"; else fail "tsc: $(head -3 "$T/tsc.log")"; fi
else
  echo "  SKIP: tsc (rode 'npm ci' em agents/pi/extensions)"
fi

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
