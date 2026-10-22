#!/usr/bin/env bash
# =============================================================================
# test-docs-audit.sh — Validacao de documentacao e cheatsheet
# =============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0 FAIL=0

assert() {
  local desc="$1" cond="$2"
  if [[ "$cond" == "true" ]]; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "FALHA: $desc"
    FAIL=$((FAIL+1))
  fi
}

# =============================================================================
# 1. Arquivos existem
# =============================================================================
echo ""
echo "=== 1. Arquivos de documentacao ==="

for f in README.md docs/architecture.md docs/installation.md docs/profiles.md docs/platforms.md docs/components.md docs/secrets.md docs/updating.md docs/rollback.md docs/troubleshooting.md docs/commands.md; do
  assert "Arquivo $f existe" "$([ -f "$REPO_DIR/$f" ] && echo true || echo false)"
done

for f in docs/cheatsheet/index.html docs/cheatsheet/styles.css docs/cheatsheet/cheatsheet.css docs/cheatsheet/professional.css docs/cheatsheet/readability.css docs/cheatsheet/keymap.css docs/cheatsheet/app.js docs/cheatsheet/data.js docs/cheatsheet/learning.js docs/cheatsheet/data.json; do
  assert "Arquivo $f existe" "$([ -f "$REPO_DIR/$f" ] && echo true || echo false)"
done

# =============================================================================
# 2. data.json valido
# =============================================================================
echo ""
echo "=== 2. data.json validacao ==="

# 2.1: JSON valido
assert "data.json e JSON valido" "$(python3 -m json.tool "$REPO_DIR/docs/cheatsheet/data.json" >/dev/null 2>&1 && echo true || echo false)"

# 2.2: Contagem de comandos
cmd_count=$(python3 -c "import json; d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json')); print(len(d))")
assert "data.json tem comandos ($cmd_count)" "$([ "$cmd_count" -gt 50 ] && echo true || echo false)"

# 2.3: Todos os IDs sao unicos
dup_ids=$(python3 -c "
import json
d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json'))
ids=[x['id'] for x in d]
dupes=[x for x in ids if ids.count(x)>1]
print(len(dupes))
")
assert "data.json: IDs unicos ($dup_ids duplicados)" "$([ "$dup_ids" -eq 0 ] && echo true || echo false)"

# 2.4: Categorias validas
invalid_cats=$(python3 -c "
import json
d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json'))
valid={'AI','Git','Docker','Filesystem','Packages','System','Editor','Network','SSH','Python','Navigation','Tmux','Neovim'}
bad=[x['category'] for x in d if x['category'] not in valid]
print(len(bad))
")
assert "data.json: categorias validas" "$([ "$invalid_cats" -eq 0 ] && echo true || echo false)"

# 2.5: Riscos validos
invalid_risks=$(python3 -c "
import json
d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json'))
bad=[x['id'] for x in d if x.get('risk','') not in ('safe','review','destructive')]
print(len(bad))
")
assert "data.json: riscos validos" "$([ "$invalid_risks" -eq 0 ] && echo true || echo false)"

# 2.6: Perfis validos
invalid_profiles=$(python3 -c "
import json
d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json'))
valid={'desktop','server','wsl','minimal'}
bad=0
for x in d:
  for p in x.get('profiles',[]):
    if p not in valid:
      bad+=1
print(bad)
")
assert "data.json: perfis validos" "$([ "$invalid_profiles" -eq 0 ] && echo true || echo false)"

# =============================================================================
# 3. Comandos documentados existem
# =============================================================================
echo ""
echo "=== 3. Comandos documentados existem ==="

# Verificar que funcoes/aliases principais existem nos arquivos do repo
declare -A CMD_FILES=(
  [ask]="shell/zsh/functions/ai.zsh"
  [explain]="shell/zsh/functions/ai.zsh"
  [review]="shell/zsh/functions/ai.zsh"
  [ai-health]="shell/zsh/functions/ai-9router.zsh"
  [gct]="shell/zsh/functions/git.zsh"
  [gnewb]="shell/zsh/functions/git.zsh"
  [gdone]="shell/zsh/functions/git.zsh"
  [gcob]="shell/zsh/functions/git.zsh"
  [greset]="shell/zsh/functions/git.zsh"
  [gclni]="shell/zsh/functions/git.zsh"
  [cleanup]="shell/zsh/functions/common.zsh"
  [sysupdate]="shell/zsh/functions/extra.zsh"
  [tdev]="shell/zsh/functions/common.zsh"
  [dstartch]="shell/zsh/functions/docker.zsh"
  [dcleanall]="shell/zsh/functions/docker.zsh"
  [dexin]="shell/zsh/functions/docker.zsh"
)

for cmd in "${!CMD_FILES[@]}"; do
  file="${CMD_FILES[$cmd]}"
  assert "Comando '$cmd' existe em $file" "$(grep -q "$cmd" "$REPO_DIR/$file" 2>/dev/null && echo true || echo false)"
done

# Verificar aliases
declare -A ALIAS_FILES=(
  [gs]="shell/zsh/aliases/common.zsh"
  [gadd]="shell/zsh/aliases/common.zsh"
  [lg]="shell/zsh/aliases/common.zsh"
  [co.]="shell/zsh/aliases/common.zsh"
  [meuip]="shell/zsh/aliases/common.zsh"
  [dps]="shell/zsh/aliases/common.zsh"
  [dcup]="shell/zsh/aliases/common.zsh"
  [zshreload]="shell/zsh/aliases/common.zsh"
)

for alias_name in "${!ALIAS_FILES[@]}"; do
  file="${ALIAS_FILES[$alias_name]}"
  assert "Alias '$alias_name' existe em $file" "$(grep -q "$alias_name" "$REPO_DIR/$file" 2>/dev/null && echo true || echo false)"
done

# =============================================================================
# 4. Ghostty documentado como implementado
# =============================================================================
echo ""
echo "=== 4. Ghostty status ==="

assert "Ghostty marcado como implementado em components.md" "$(grep -qi 'Status.*Implemented\|Implementado' "$REPO_DIR/docs/components.md" 2>/dev/null && echo true || echo false)"

# =============================================================================
# 5. Nenhum segredo aparece
# =============================================================================
echo ""
echo "=== 5. Seguranca ==="

# 5.1: Nenhuma API key hardcoded (usar word boundary para evitar falso positivo em "risk-safe")
api_key_hits=$(grep -rn --include='*.md' --include='*.json' --include='*.html' --include='*.js' --include='*.css' \
  -E '(sk-[a-zA-Z0-9]{20,}|api_key=["\x27]?.{10,}|NINEROUTER_API_KEY=["\x27]?.{10,})' "$REPO_DIR/docs/" 2>/dev/null | wc -l || true)
assert "Nenhuma API key hardcoded em docs/ ($api_key_hits hits)" "$([ "$api_key_hits" -eq 0 ] && echo true || echo false)"

# 5.2: Nenhuma URL privada em documentacao (exceto data.json que e dado de exemplo)
private_url_hits=$(grep -rn --include='*.md' --include='*.html' \
  -E 'localhost:[0-9]+|127\.0\.0\.1|192\.168\.' "$REPO_DIR/docs/" 2>/dev/null | wc -l || true)
assert "Nenhuma URL privada em docs/ ($private_url_hits hits)" "$([ "$private_url_hits" -eq 0 ] && echo true || echo false)"

# =============================================================================
# 6. HTML sem dependencia externa
# =============================================================================
echo ""
echo "=== 6. HTML offline ==="

# 6.1: Sem CDN
assert "index.html sem CDN" "$(grep -qi 'cdn\|googleapis\|jsdelivr\|unpkg' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo false || echo true)"

# 6.2: Sem chamadas de rede
assert "app.js sem fetch para URLs externas" "$(grep -qi 'fetch.*http' "$REPO_DIR/docs/cheatsheet/app.js" 2>/dev/null && echo false || echo true)"

# 6.3: data.js referenciado localmente
assert "data.js referenciado localmente" "$(grep -q 'data.js' "$REPO_DIR/docs/cheatsheet/app.js" "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"

# 6.4: CSS referenciado localmente
assert "styles.css referenciado localmente" "$(grep -q 'styles.css' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"
assert "professional.css referenciado localmente" "$(grep -q 'professional.css' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"
assert "readability.css referenciado localmente" "$(grep -q 'readability.css' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"
assert "keymap.css referenciado localmente" "$(grep -q 'keymap.css' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"

# 6.5: JS referenciado localmente
assert "app.js referenciado localmente" "$(grep -q 'app.js' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"
assert "learning.js referenciado localmente" "$(grep -q 'learning.js' "$REPO_DIR/docs/cheatsheet/index.html" 2>/dev/null && echo true || echo false)"

# 6.6: UX de aprendizado presente
assert "Hub possui modo Aprender" "$(grep -q 'data-mode="learn"' "$REPO_DIR/docs/cheatsheet/index.html" && echo true || echo false)"
assert "Hub possui modo Referencia" "$(grep -q 'data-mode="reference"' "$REPO_DIR/docs/cheatsheet/index.html" && echo true || echo false)"
assert "Hub possui mapa de teclas" "$(grep -q 'data-mode="keymap"' "$REPO_DIR/docs/cheatsheet/index.html" && echo true || echo false)"
assert "Hub possui busca global" "$(grep -q 'renderGlobalSearch' "$REPO_DIR/docs/cheatsheet/app.js" && echo true || echo false)"
assert "Hub diferencia origem oficial/custom/plugin" "$(grep -q 'sourceExplanation' "$REPO_DIR/docs/cheatsheet/app.js" && echo true || echo false)"

# 6.7: Atalhos auditados nao podem regredir para a configuracao antiga
assert "Cheatsheet usa Atuin no Ctrl+R" "$(grep -q "Ctrl+R'.*Busca fuzzy no histórico\|Ctrl+R'.*histórico (Atuin)\|Ctrl+R'.*History picker (Atuin)" "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"
assert "Ghostty documenta novo lider" "$(grep -q 'Ctrl+Alt+Space' "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"
assert "Ghostty nao documenta lider Ctrl+G antigo" "$(! grep -q 'Ctrl+G >\|Ctrl+G →' "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"
assert "Tmux documenta project picker Prefix+e" "$(grep -q "Prefix \\(+\\|→\\) e'.*Project picker" "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"
assert "Herdr documenta detach direto" "$(grep -q "Ctrl+Alt+Q'.*Detach direto" "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"
assert "Herdr explica detach vs stop" "$(grep -q 'Detach não é stop' "$REPO_DIR/docs/cheatsheet/data.js" && echo true || echo false)"

# =============================================================================
# 7. JS sem erro de sintaxe
# =============================================================================
echo ""
echo "=== 7. JavaScript sintaxe ==="

if command -v node >/dev/null 2>&1; then
  for js in data.js learning.js app.js; do
    node --check "$REPO_DIR/docs/cheatsheet/$js" 2>/dev/null
    assert "$js passa node --check" "$([ $? -eq 0 ] && echo true || echo false)"
  done
else
  assert "app.js sintaxe (node nao disponivel)" "true"
fi

# =============================================================================
# 8. README contem secoes essenciais
# =============================================================================
echo ""
echo "=== 8. README.md ==="

for section in "Install" "Configuration" "Use" "Documentation" "Platforms" "Structure"; do
  assert "README.md contem '$section'" "$(grep -qi "$section" "$REPO_DIR/README.md" 2>/dev/null && echo true || echo false)"
done

# =============================================================================
# 9. Links internos validos
# =============================================================================
echo ""
echo "=== 9. Links internos ==="

# Extrair links markdown do README
grep -oP '\[.*?\]\(((?!http)[^)]+)\)' "$REPO_DIR/README.md" 2>/dev/null | grep -oP '\(([^)]+)\)' | tr -d '()' | while read -r link; do
  [[ -z "$link" ]] && continue
  assert "Link interno '$link' existe" "$([ -e "$REPO_DIR/$link" ] && echo true || echo false)"
done

# =============================================================================
# 10. Nenhum comando removido aparece
# =============================================================================
echo ""
echo "=== 10. Comandos obsoletos ==="

# 'info' foi renomeado para 'info-pkg'
assert "Alias 'info' nao documentado (renomeado para info-pkg)" "$(grep -q '`info`' "$REPO_DIR/docs/commands.md" 2>/dev/null && echo false || echo true)"
assert "info-pkg documentado" "$(grep -q 'info-pkg' "$REPO_DIR/docs/commands.md" 2>/dev/null && echo true || echo false)"

# 'tr' nao e alias
assert "Alias 'tr' nao documentado (nao e alias)" "$(grep -q '`tr`' "$REPO_DIR/docs/commands.md" 2>/dev/null && echo false || echo true)"

# =============================================================================
# 11. data.json cobre comandos principais
# =============================================================================
echo ""
echo "=== 11. Cobertura de comandos ==="

essential_commands=("ask" "explain" "review" "gct" "gnewb" "gdone" "cleanup" "sysupdate" "zshreload" "dstartch" "dcleanall" "dexin")

for cmd in "${essential_commands[@]}"; do
  in_json=$(python3 -c "
import json
d=json.load(open('$REPO_DIR/docs/cheatsheet/data.json'))
print('yes' if any(x['id']=='$cmd' or x.get('command','').startswith('$cmd') for x in d) else 'no')
")
  assert "Comando '$cmd' esta em data.json" "$([ "$in_json" == "yes" ] && echo true || echo false)"
done

# =============================================================================
# RESULTADO
# =============================================================================
echo ""
echo "=============================="
echo "AUDITORIA DE DOCUMENTACAO"
echo "=============================="
echo "Passou: $PASS | Falhou: $FAIL"
echo ""

if [[ "$FAIL" -gt 0 ]]; then
  echo "RESULTADO: FALHA ($FAIL falhas)"
  exit 1
fi

echo "RESULTADO: SUCESSO"
exit 0
