#!/usr/bin/env bash
# Documentação operacional não pode anunciar comandos removidos como disponíveis.
# Docs históricos (auditorias, referências) ficam de fora de propósito.
set -euo pipefail

PASS=0; FAIL=0
ok()   { echo "  OK: $1"; PASS=$((PASS + 1)); }
fail() { echo "  FALHA: $1"; FAIL=$((FAIL + 1)); }

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$REPO_DIR"
echo "=== test-retired-docs ==="

PATTERN='opencode|openstrut|opentrust'

# 1. Arquivos operacionais sem referências
files=(CHEATSHEET.md docs/commands.md docs/installation.md docs/components.md
  docs/cheatsheet/data.js docs/cheatsheet/data.json docs/cheatsheet/manual.json
  docs/cheatsheet/manual.md)
for f in "${files[@]}"; do
  if grep -qiE "$PATTERN" "$f"; then fail "$f referencia ferramenta descontinuada"; else ok "$f limpo"; fi
done

# 2. Comandos removidos não aparecem como entradas disponíveis
if grep -qE '^\| `?(oc|Prefix \+ O)`? \|' CHEATSHEET.md docs/commands.md docs/cheatsheet/manual.md; then
  fail "alias oc ou Prefix+O ainda listado"
else
  ok "alias oc e Prefix+O ausentes das tabelas"
fi

# 3. operacional.json não traz guia de instalação do OpenCode
if python3 - <<'PY'
import json,sys
d=json.load(open("docs/cheatsheet/operacional.json"))
sys.exit(1 if "installation_guide" in d else 0)
PY
then ok "operacional.json sem guia de instalação do OpenCode"; else fail "operacional.json ainda tem installation_guide"; fi

# 4. Comandos ativos continuam documentados
grep -q 'Prefix + A' CHEATSHEET.md && ok "Prefix + A (claude) documentado" || fail "Prefix + A ausente"

# 5. JSON válido
for f in docs/cheatsheet/data.json docs/cheatsheet/manual.json docs/cheatsheet/operacional.json; do
  python3 -c "import json,sys;json.load(open('$f'))" && ok "$f válido" || fail "$f inválido"
done

echo "Total: $((PASS + FAIL)) | Passou: $PASS | Falhou: $FAIL"
[[ $FAIL -eq 0 ]] && echo "RESULTADO: SUCESSO" || { echo "RESULTADO: FALHA"; exit 1; }
