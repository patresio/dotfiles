# ==============================================================================
# AI — Helper centralizado via 9Router (API OpenAI-compatible)
# ==============================================================================
# Variáveis canônicas (em ~/.zshenv.local):
#   BASE_URL_9ROUTER   — URL base do 9Router (com ou sem /v1, com ou sem /)
#   NINEROUTER_API_KEY — chave de API (canônica)
#   NINEROUTER_KEY     — fallback legado (NINEROUTER_API_KEY tem prioridade)
#   NINEROUTER_MODEL   — modelo (padrão: combo-cheap)
#   GCT_AI_ENABLED     — habilitar IA no gct (padrão: true)
#
# Este arquivo NÃO executa curl no startup — somente quando invocado.
# ==============================================================================

# --- Resolução de chave -------------------------------------------------------
# Retorna a chave ativa: NINEROUTER_API_KEY > NINEROUTER_KEY.
_ai_9router_resolve_key() {
  local key="${NINEROUTER_API_KEY:-${NINEROUTER_KEY:-}}"
  if [[ -z "$key" ]]; then
    logerr "NINEROUTER_API_KEY (ou NINEROUTER_KEY) não definido. Configure em ~/.zshenv.local"
    return 1
  fi
  printf '%s' "$key"
}

# --- Construção de base URL ---------------------------------------------------
# Deriva a origem canônica de BASE_URL_9ROUTER.
# Aceita qualquer formato e produz exatamente a raiz sem /v1 e sem barra final.
# A URL pode apontar para homelab, VPS, Tailscale ou domínio público.
# Exemplos de entrada → saída (comentar no .zshenv.local):
#   https://myhost:20128        → https://myhost:20128
#   https://myhost:20128/       → https://myhost:20128
#   https://myhost:20128/v1     → https://myhost:20128
#   https://myhost:20128/v1/    → https://myhost:20128
_ai_9router_base_url() {
  local raw="${BASE_URL_9ROUTER:-}"
  if [[ -z "$raw" ]]; then
    logerr "BASE_URL_9ROUTER não definido. Configure em ~/.zshenv.local"
    return 1
  fi
  # Remover barra final
  raw="${raw%/}"
  # Remover /v1 final (qualquer variação: /v1, /v1/)
  raw="${raw%/v1}"
  raw="${raw%/v1/}"
  printf '%s' "$raw"
}

# --- Resolução de modelo ------------------------------------------------------
_ai_9router_resolve_model() {
  printf '%s' "${NINEROUTER_MODEL:-combo-cheap}"
}

# --- Timeouts configuráveis ---------------------------------------------------
# Sobrescrever via env: NINEROUTER_CONNECT_TIMEOUT, NINEROUTER_TIMEOUT, etc.
: "${NINEROUTER_CONNECT_TIMEOUT:=3}"
: "${NINEROUTER_TIMEOUT:=15}"
: "${NINEROUTER_REVIEW_TIMEOUT:=120}"
: "${NINEROUTER_GCT_TIMEOUT:=60}"
: "${NINEROUTER_HEALTH_TIMEOUT:=10}"

# --- Validação de dependências ------------------------------------------------
_ai_9router_check() {
  _ai_9router_base_url >/dev/null 2>&1 || return 1
  _ai_9router_resolve_key >/dev/null 2>&1 || return 1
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

  local base_url endpoint model key
  base_url=$(_ai_9router_base_url) || return 1
  key=$(_ai_9router_resolve_key) || return 1
  model=$(_ai_9router_resolve_model)
  endpoint="${base_url}/v1/chat/completions"

  local tmp_body tmp_http
  tmp_body=$(mktemp) || { logerr "Falha ao criar temporário."; return 1; }
  tmp_http=$(mktemp) || { rm -f "$tmp_body"; logerr "Falha ao criar temporário."; return 1; }

  {
    # Payload
    local payload
    payload=$(jq -nc \
      --arg model "$model" \
      --arg content "$prompt" \
      '{model:$model, messages:[{role:"user", content:$content}], temperature:0.2, max_tokens:256}')

    # Chamada HTTP
    local http_code
    http_code=$(curl \
      --connect-timeout "$NINEROUTER_CONNECT_TIMEOUT" \
      --max-time "$NINEROUTER_TIMEOUT" \
      --silent \
      --show-error \
      --output "$tmp_body" \
      --write-out '%{http_code}' \
      -H "Authorization: Bearer ${key}" \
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

    # --- Detectar formato da resposta ---
    local body_size first_line
    body_size=$(command wc -c < "$tmp_body" 2>/dev/null || echo 0)
    if [[ "$body_size" -eq 0 ]]; then
      logerr "Resposta vazia do servidor."
      return 1
    fi
    first_line=$(command head -1 "$tmp_body" 2>/dev/null)

    # --- Formato SSE: primeira linha começa com "data: " ---
    if [[ "$first_line" == data:\ * ]]; then
      local content="" chunk json
      while IFS= read -r line; do
        [[ "$line" == data:\ * ]] || continue
        json="${line#data: }"
        [[ "$json" == "[DONE]" || -z "$json" ]] && continue
        chunk=$(print -r -- "$json" | command jq -r '
          if (.choices | type) == "array" and (.choices | length) > 0
          then .choices[0].delta.content // empty
          else empty
          end' 2>/dev/null) || continue
        [[ -n "$chunk" ]] && content+="$chunk"
      done < "$tmp_body"

      if [[ -z "$content" ]]; then
        logerr "Resposta SSE sem conteúdo extraível."
        return 1
      fi
      printf '%s' "$content"
      return 0
    fi

    # --- Formato JSON normal: validar e extrair diretamente de tmp_body ---
    if command jq -e . "$tmp_body" >/dev/null 2>&1; then
      local content
      content=$(command jq -r '.choices[0].message.content // empty' "$tmp_body" 2>/dev/null)
      if [[ -z "$content" ]]; then
        logerr "Resposta JSON válida mas sem conteúdo."
        return 1
      fi
      printf '%s' "$content"
      return 0
    fi

    # --- Formato inválido: diagnóstico sanitizado ---
    local snippet
    snippet=$(command head -c 200 "$tmp_body" 2>/dev/null | command tr -cd '[:print:]\n' 2>/dev/null)
    logerr "Resposta com formato desconhecido (${body_size} bytes). Trecho: ${snippet:-<vazio>}"
    return 1
  } always {
    rm -f -- "$tmp_body" "$tmp_http"
  }
}

# --- Health check manual ------------------------------------------------------
# Uso: ai-health
# Consulta /api/health e informa status. Nunca vaza a chave.
# Chave é obrigatória — sem chave, não executa curl.
ai-health() {
  local origin key endpoint
  origin=$(_ai_9router_base_url) || return 1
  key=$(_ai_9router_resolve_key) || return 1
  endpoint="${origin}/api/health"

  local tmp_body tmp_http
  tmp_body=$(mktemp) || { logerr "Falha ao criar temporário."; return 1; }
  tmp_http=$(mktemp) || { rm -f "$tmp_body"; logerr "Falha ao criar temporário."; return 1; }

  {
    local http_code
    http_code=$(curl \
      --connect-timeout "$NINEROUTER_CONNECT_TIMEOUT" \
      --max-time "$NINEROUTER_HEALTH_TIMEOUT" \
      --silent \
      --show-error \
      --output "$tmp_body" \
      --write-out '%{http_code}' \
      -H "Authorization: Bearer ${key}" \
      "$endpoint" 2>"$tmp_http")

    local curl_exit=$?

    if [[ $curl_exit -ne 0 ]]; then
      local curl_err
      curl_err=$(<"$tmp_http")
      echo "❌ 9Router indisponível: ${curl_err:-timeout/erro de conexão}"
      return 1
    fi

    case "$http_code" in
      200)
        echo "✅ 9Router disponível (HTTP $http_code)"
        ;;
      401|403)
        echo "🔑 Erro de autenticação (HTTP $http_code). Verifique NINEROUTER_API_KEY."
        return 1
        ;;
      *)
        echo "⚠️  9Router respondeu com HTTP $http_code"
        if [[ -s "$tmp_body" ]]; then
          jq -r '.error.message // . // empty' "$tmp_body" 2>/dev/null
        fi
        return 1
        ;;
    esac
  } always {
    rm -f -- "$tmp_body" "$tmp_http"
  }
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
      if [[ "$basename_file" =~ $pat ]]; then
        return 0
      fi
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
  line=$(printf '%s' "$raw" | sed '/^```/,/^```/d')
  line=$(printf '%s\n' "$line" | while IFS= read -r l; do
    l="${l#"${l%%[![:space:]]*}"}"
    l="${l%"${l##*[![:space:]]}"}"
    [[ -z "$l" ]] && continue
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

  local line_count
  line_count=$(printf '%s' "$msg" | wc -l)
  [[ "$line_count" -ne 1 ]] && return 1

  [[ ${#msg} -gt 72 ]] && return 1

  [[ "$msg" =~ '```' ]] && return 1
  [[ "$msg" =~ ^[[:space:]]*\*{1,2} ]] && return 1

  [[ "$msg" =~ \.$ ]] && return 1

  local valid_types="${_GCT_VALID_TYPES}"
  if [[ ! "$msg" =~ ^($valid_types)(\(.+\))?\:\ .+ ]]; then
    return 1
  fi

  return 0
}
