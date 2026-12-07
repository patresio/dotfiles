#!/usr/bin/env bash
# Valida que nenhum arquivo rastreado contém credenciais reais.
# Não imprime conteúdo correspondente; somente nomes dos arquivos.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

FAIL=0

# Padrões de credenciais (case-insensitive para catches variados)
# Cada padrão é específico o suficiente para evitar falsos positivos
# em valores placeholder do zshenv.local.example (replace-with-your-*)
PATTERNS=(
  'AIzaSy[A-Za-z0-9_-]{20,}'       # Google API key (Gemini, etc.)
  'sk-[A-Za-z0-9_-]{20,}'          # OpenAI / generic secret key
  'ctx7sk-[A-Za-z0-9_-]{10,}'      # Context7 key
  'ghp_[A-Za-z0-9_-]{20,}'         # GitHub PAT
  'AKIA[A-Z0-9]{16}'              # AWS Access Key ID
)

# Lista TODOS os arquivos rastreados (sem filtro de extensão)
mapfile -d '' -t TRACKED < <(git ls-files -z)

FOUND_ANY=0

for pattern in "${PATTERNS[@]}"; do
  # Nomes com espaços são preservados; conteúdo sensível nunca vai ao log.
  MATCHES=$(printf '%s\0' "${TRACKED[@]}" | xargs -0 -r grep -lIE -- "$pattern" 2>/dev/null || true)
  if [[ -n "$MATCHES" ]]; then
    echo "FALHA: Padrão '$pattern' encontrado em:"
    echo "$MATCHES"
    FOUND_ANY=1
  fi
done

if [[ "$FOUND_ANY" -eq 1 ]]; then
  echo ""
  echo "RESUMO: Credenciais encontradas em arquivos rastreados."
  echo "Mova os valores para ~/.zshenv.local e remova do repositório."
  exit 1
fi

echo "OK: Nenhuma credencial encontrada em arquivos rastreados."
exit 0
