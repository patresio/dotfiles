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
# Validação: somente inteiros positivos; valores inválidos caem no padrão seguro.
_ai_9router_validate_timeout() {
  local val="${1:-}" default="${2:-}"
  [[ -z "$val" ]] && { printf '%s' "$default"; return; }
  [[ "$val" =~ ^[0-9]+$ ]] && [[ "$val" -gt 0 ]] && { printf '%s' "$val"; return; }
  printf '%s' "$default"
}
: "${NINEROUTER_CONNECT_TIMEOUT:=3}"
: "${NINEROUTER_TIMEOUT:=60}"
: "${NINEROUTER_REVIEW_TIMEOUT:=120}"
: "${NINEROUTER_GCT_TIMEOUT:=60}"
: "${NINEROUTER_HEALTH_TIMEOUT:=10}"
: "${NINEROUTER_MAX_TOKENS:=1024}"

# --- Resolução de timeout por operação ----------------------------------------
_ai_9router_resolve_timeout() {
  local operation="${1:-}"
  local val
  case "$operation" in
    review)  val=$(_ai_9router_validate_timeout "$NINEROUTER_REVIEW_TIMEOUT" 120) ;;
    gct)     val=$(_ai_9router_validate_timeout "$NINEROUTER_GCT_TIMEOUT" 60) ;;
    health)  val=$(_ai_9router_validate_timeout "$NINEROUTER_HEALTH_TIMEOUT" 10) ;;
    ask|explain|*) val=$(_ai_9router_validate_timeout "$NINEROUTER_TIMEOUT" 60) ;;
  esac
  printf '%s' "$val"
}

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
# Uso: _ai_9router_request "prompt" [operation]
# Operation: ask, explain, review, gct, health (default: ask)
# Retorna: conteúdo textual da resposta (ou retorna 1 em caso de falha).
# Este helper é genérico — não valida formato, não remove markdown,
# não seleciona linha. O caller é responsável por processar o resultado.
_ai_9router_request() {
  local prompt="${1:-}" operation="${2:-ask}"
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

  local connect_timeout max_timeout
  connect_timeout=$(_ai_9router_validate_timeout "$NINEROUTER_CONNECT_TIMEOUT" 3)
  max_timeout=$(_ai_9router_resolve_timeout "$operation")

  local tmp_body tmp_http
  tmp_body=$(mktemp) || { logerr "Falha ao criar temporário."; return 1; }
  tmp_http=$(mktemp) || { rm -f "$tmp_body"; logerr "Falha ao criar temporário."; return 1; }

  {
    # Payload
    local payload
    payload=$(jq -nc \
      --arg model "$model" \
      --arg content "$prompt" \
      --argjson max_tokens "$NINEROUTER_MAX_TOKENS" \
      '{model:$model, messages:[{role:"user", content:$content}], temperature:0.2, max_tokens:$max_tokens}')

    # Chamada HTTP
    local http_code
    http_code=$(curl \
      --connect-timeout "$connect_timeout" \
      --max-time "$max_timeout" \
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
    local body_size
    body_size=$(command wc -c < "$tmp_body" 2>/dev/null || echo 0)
    if [[ "$body_size" -eq 0 ]]; then
      logerr "Resposta vazia do servidor."
      return 1
    fi

    # Remover BOM UTF-8 se presente (ef ef bb bf)
    if command head -c 3 "$tmp_body" 2>/dev/null | command od -An -tx1 | command grep -q 'ef bb bf'; then
      command tail -c +4 "$tmp_body" > "${tmp_body}.nobom" 2>/dev/null && \
        command mv -- "${tmp_body}.nobom" "$tmp_body" 2>/dev/null
    fi

    # Remover sufixo SSE "data: [DONE]" se presente (pode estar na mesma linha do JSON)
    if command grep -q 'data: \[DONE\]' "$tmp_body" 2>/dev/null; then
      command sed 's/data: \[DONE\]//g' "$tmp_body" > "${tmp_body}.clean" 2>/dev/null && \
        command mv -- "${tmp_body}.clean" "$tmp_body" 2>/dev/null
    fi

    # 1) JSON completo válido — caminho direto
    if command jq -e 'type == "object"' "$tmp_body" >/dev/null 2>&1; then
      local content finish_reason
      content=$(command jq -r '.choices[0].message.content // empty' "$tmp_body" 2>/dev/null)
      finish_reason=$(command jq -r '.choices[0].finish_reason // empty' "$tmp_body" 2>/dev/null)
      if [[ -z "$content" ]]; then
        if [[ "$finish_reason" == "length" ]]; then
          logerr "Resposta truncada (finish_reason=length). Aumente NINEROUTER_MAX_TOKENS (atual: $NINEROUTER_MAX_TOKENS)."
        else
          logerr "Resposta JSON válida mas sem conteúdo."
        fi
        return 1
      fi
      printf '%s' "$content"
      return 0
    fi

    # 2) Híbrido — JSON seguido de lixo ([DONE], data:, etc.)
    #    Extrair o primeiro objeto JSON completo antes de tentar SSE puro
    local extracted
    extracted=$(command jq -c 'select(type == "object")' "$tmp_body" 2>/dev/null | command head -1)
    if [[ -n "$extracted" ]] && print -r -- "$extracted" | command jq -e 'type == "object"' >/dev/null 2>&1; then
      local content
      content=$(print -r -- "$extracted" | command jq -r '.choices[0].message.content // empty' 2>/dev/null)
      if [[ -n "$content" ]]; then
        printf '%s' "$content"
        return 0
      fi
    fi

    # 3) SSE puro — corpo contém linhas "data:" com chunks de delta ou message
    if command grep -q '^data:[[:space:]]' "$tmp_body" 2>/dev/null; then
      local content="" line json chunk
      while IFS= read -r line; do
        [[ "$line" == data:* ]] || continue
        json="${line#data: }"
        [[ "$json" == "[DONE]" || -z "$json" ]] && continue
        chunk=$(print -r -- "$json" | command jq -r '
          if (.choices | type) == "array" and (.choices | length) > 0
          then (.choices[0].delta.content // .choices[0].message.content // empty)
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

    # 4) Formato inválido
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

  local connect_timeout health_timeout
  connect_timeout=$(_ai_9router_validate_timeout "$NINEROUTER_CONNECT_TIMEOUT" 3)
  health_timeout=$(_ai_9router_resolve_timeout "health")

  local tmp_body tmp_http
  tmp_body=$(mktemp) || { logerr "Falha ao criar temporário."; return 1; }
  tmp_http=$(mktemp) || { rm -f "$tmp_body"; logerr "Falha ao criar temporário."; return 1; }

  {
    local http_code
    http_code=$(curl \
      --connect-timeout "$connect_timeout" \
      --max-time "$health_timeout" \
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

  # Count non-empty lines (wc -l returns 0 without trailing newline)
  local line_count
  line_count=$(printf '%s\n' "$msg" | command grep -c '.' 2>/dev/null || echo 0)
  [[ "$line_count" -ne 1 ]] && return 1

  [[ ${#msg} -gt 72 ]] && return 1

  [[ "$msg" =~ '```' ]] && return 1
  [[ "$msg" =~ "^[[:space:]]*\\*{1,2}" ]] && return 1
  [[ "$msg" =~ "\\."$ ]] && return 1

  local valid_types="${_GCT_VALID_TYPES}"
  if [[ ! "$msg" =~ ^($valid_types)(\(.+\))?\:\ .+ ]]; then
    return 1
  fi

  return 0
}
