# ==============================================================================
# AI — Helper centralizado via 9Router (API OpenAI-compatible)
# ==============================================================================
# Requer: BASE_URL_9ROUTER, NINEROUTER_API_KEY (em ~/.zshenv.local)
# Opcional: NINEROUTER_MODEL (padrão: combo-cheap)
#           GCT_AI_ENABLED (padrão: true)
#
# Este arquivo NÃO chamada curl no startup — somente quando invocado.
# ==============================================================================

# --- Validação de dependências ------------------------------------------------
_ai_9router_check() {
  if [[ -z "${BASE_URL_9ROUTER:-}" ]]; then
    logerr "BASE_URL_9ROUTER não definido. Configure em ~/.zshenv.local"
    return 1
  fi
  if [[ -z "${NINEROUTER_API_KEY:-}" ]]; then
    logerr "NINEROUTER_API_KEY não definido. Configure em ~/.zshenv.local"
    return 1
  fi
  if ! command -v curl >/dev/null 2>&1; then
    logerr "curl não encontrado."
    return 1
  fi
  if ! command -v jq >/dev/null 2>&1; then
    logerr "jq não encontrado."
    return 1
  fi
  return 0
}

# --- Helper genérico: prompt → texto -----------------------------------------
# Uso: _ai_9router_request "prompt"
# Retorna: conteúdo textual da resposta (ou retorna 1 em caso de falha).
# Este helper é genérico — não valida formato, não remove markdown,
# não seleciona linha. O caller é responsável por processar o resultado.
_ai_9router_request() {
  local prompt="${1:-}"
  if [[ -z "$prompt" ]]; then
    logerr "_ai_9router_request: prompt vazio."
    return 1
  fi

  _ai_9router_check || return 1

  # Normalizar URL: remover barra final
  local base_url="${BASE_URL_9ROUTER%/}"
  local endpoint="${base_url}/chat/completions"
  local model="${NINEROUTER_MODEL:-combo-cheap}"

  # Temporários com trap para limpeza
  local tmp_body tmp_http
  tmp_body=$(mktemp) || { logerr "Falha ao criar temporário."; return 1; }
  tmp_http=$(mktemp) || { rm -f "$tmp_body"; logerr "Falha ao criar temporário."; return 1; }
  trap "rm -f '$tmp_body' '$tmp_http'" RETURN

  # Payload
  local payload
  payload=$(jq -nc \
    --arg model "$model" \
    --arg content "$prompt" \
    '{model:$model, messages:[{role:"user", content:$content}], temperature:0.2, max_tokens:256}')

  # Chamada HTTP
  local http_code
  http_code=$(curl \
    --connect-timeout 3 \
    --max-time 15 \
    --silent \
    --show-error \
    --output "$tmp_body" \
    --write-out '%{http_code}' \
    -H "Authorization: Bearer ${NINEROUTER_API_KEY}" \
    -H "Content-Type: application/json" \
    -d "$payload" \
    "$endpoint" 2>"$tmp_http")

  local curl_exit=$?

  # Tratar falha de conexão/timeout do curl
  if [[ $curl_exit -ne 0 ]]; then
    local curl_err
    curl_err=$(<"$tmp_http")
    logerr "Falha na conexão: ${curl_err:-exit $curl_exit}"
    return 1
  fi

  # Tratar HTTP errors
  if [[ "$http_code" -ne 200 ]]; then
    logerr "HTTP $http_code: $(<"$tmp_body" | jq -r '.error.message // .error // "erro desconhecido"' 2>/dev/null)"
    return 1
  fi

  # Validar JSON e extrair conteúdo
  if ! jq . "$tmp_body" >/dev/null 2>&1; then
    logerr "Resposta JSON inválida."
    return 1
  fi

  local content
  content=$(jq -r '.choices[0].message.content // empty' "$tmp_body" 2>/dev/null)

  if [[ -z "$content" ]]; then
    logerr "Resposta vazia da API."
    return 1
  fi

  printf '%s' "$content"
}

# --- Detecção de arquivos sensíveis -------------------------------------------
# Uso: _ai_is_sensitive <file1> <file2> ...
# Retorna 0 se algum arquivo for sensível.
_ai_is_sensitive() {
  local patterns=(
    '\.env$' '\.env\.' 
    '\.key$' '\.pem$' '\.p12$' '\.pfx$' '\.keystore$'
    'id_rsa' 'id_ed25519' 'id_ecdsa'
    '\.ssh/' '\.aws/' '\.gnupg/'
    'credentials' 'secret\.json' 'service-account'
    '\.npmrc$' '\.pypirc$'
    'docker/config\.json$'
    'gcloud/credentials'
  )
  local file
  for file in "$@"; do
    local basename_file="${file##*/}"
    local dir_path="${file%/*}"
    for pat in "${patterns[@]}"; do
      # Checar contra basename (evita falsos positivos em paths)
      if [[ "$basename_file" =~ $pat ]]; then
        return 0
      fi
      # Checar contra path completo para padrões de diretório
      if [[ "$pat" == *"/" ]] && [[ "$file" =~ $pat ]]; then
        return 0
      fi
    done
  done
  return 1
}

# --- Normalização de mensagem Conventional Commit -----------------------------
# Uso: _gct_normalize_message <texto_bruto>
# Remove markdown, explicações, mantém somente a primeira linha válida.
_gct_normalize_message() {
  local raw="${1:-}"
  [[ -z "$raw" ]] && return 1

  local line
  # Remover blocos markdown ``` ... ```
  line=$(printf '%s' "$raw" | sed '/^```/,/^```/d')
  # Remover linhas que são só explicação (começam com #, >, ou são muito longas)
  # Pegar primeira linha que parece Conventional Commit
  line=$(printf '%s\n' "$line" | while IFS= read -r l; do
    l="${l#"${l%%[![:space:]]*}"}"  # trim leading
    l="${l%"${l##*[![:space:]]}"}"  # trim trailing
    [[ -z "$l" ]] && continue
    # Pular linhas de explicação
    [[ "$l" =~ ^[[:space:]]*# ]] && continue
    [[ "$l" =~ ^[[:space:]]*\> ]] && continue
    [[ ${#l} -gt 100 ]] && continue
    printf '%s' "$l"
    break
  done)

  [[ -z "$line" ]] && return 1
  printf '%s' "$line"
}

# --- Validação de mensagem Conventional Commit --------------------------------
# Uso: _gct_validate_message <message>
# Retorna 0 se válido, 1 se inválido.
_GCT_VALID_TYPES="feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert"

_gct_validate_message() {
  local msg="${1:-}"
  [[ -z "$msg" ]] && return 1

  # Exatamente uma linha
  local line_count
  line_count=$(printf '%s' "$msg" | wc -l)
  [[ "$line_count" -ne 1 ]] && return 1

  # Máximo 72 caracteres
  [[ ${#msg} -gt 72 ]] && return 1

  # Sem markdown
  [[ "$msg" =~ '```' ]] && return 1
  [[ "$msg" =~ ^[[:space:]]*\*{1,2} ]] && return 1

  # Sem ponto final
  [[ "$msg" =~ \.$ ]] && return 1

  # Formato Conventional Commit
  local valid_types="${_GCT_VALID_TYPES}"
  if [[ ! "$msg" =~ ^($valid_types)(\(.+\))?\:\ .+ ]]; then
    return 1
  fi

  return 0
}
