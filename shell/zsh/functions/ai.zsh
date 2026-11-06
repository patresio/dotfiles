# ==============================================================================
# FUNÇÕES DE IA — Terminal (9Router)
# ==============================================================================
# Backend: 9Router (API OpenAI-compatible)
# Helper: _ai_9router_request (em zsh_functions_ai_9router.zsh)
# Modelo: NINE_ROUTER_MODEL (padrão: combo-cheap)
#
# Nenhuma chamada de rede ocorre durante startup.
# ==============================================================================

# --- pi: mensagens de ferramentas em inglês ---
# O pi-herdsman reconhece pasta sem git pela frase `not a git repository`. Em
# pt_BR o git responde `não é um repositório git`: o Pi trata isso como erro,
# sobe só com ferramentas de coordenação e passa a pedir o trabalho para o Pi
# de outro projeto via message_peer. LANGUAGE vale só para este processo e seus
# filhos; LANG segue pt_BR no restante do shell.
pi() {
    LANGUAGE=en command pi "$@"
}

# --- ask: Gera comandos a partir de linguagem natural ---
# Uso: ask "listar arquivos por tamanho"
#      ask                  (modo interativo)
ask() {
    local query="$*"

    # Modo interativo: sem argumentos, pedir entrada
    if [[ -z "$query" ]]; then
        if [[ ! -t 0 || ! -t 1 ]]; then
            echo "Uso: ask \"sua pergunta\""
            return 1
        fi
        echo -n "Pergunta: "
        read -r query
        [[ -z "$query" ]] && { echo "Cancelado."; return 1; }
    fi

    local distro="${DOTFILES_DISTRO_ID:-linux}"
    local prompt="You are a command line assistant. Provide only the shell command to solve the following request for ${distro} Linux using zsh. Do not provide explanations, markdown formatting, or code blocks. Just the command. Request: $query"

    local result
    result=$(_ai_9router_request "$prompt" ask) || return 1

    # Rejeitar saída multiline (a IA deve retornar apenas um comando)
    local line_count
    line_count=$(printf '%s' "$result" | wc -l)
    if [[ "$line_count" -gt 1 ]]; then
        echo "⚠️  Resposta da IA contém múltiplas linhas. Comando não executado."
        echo "$result"
        return 1
    fi

    # Rejeitar saída com markdown code fence
    if [[ "$result" == '```'* ]]; then
        echo "⚠️  Resposta da IA contém markdown. Comando não executado."
        echo "$result"
        return 1
    fi

    echo -e "\033[1;32m> $result\033[0m"

    # Copiar para clipboard se disponível
    if command -v xclip >/dev/null 2>&1; then
        printf '%s' "$result" | xclip -selection clipboard 2>/dev/null
    elif command -v xsel >/dev/null 2>&1; then
        printf '%s' "$result" | xsel --clipboard 2>/dev/null
    elif command -v pbcopy >/dev/null 2>&1; then
        printf '%s' "$result" | pbcopy 2>/dev/null
    fi

    # Nunca executar em shell não interativo
    if [[ ! -t 0 || ! -t 1 ]]; then
        echo "(Shell não interativo — comando exibido mas não executado.)"
        return 0
    fi

    echo -n "Adicionar ao histórico? [y/N] "
    read -r answer
    if [[ "$answer" =~ ^[Yy]$ ]]; then
        print -s "$result"
        echo "Comando adicionado ao histórico."
    else
        echo "Comando não adicionado."
    fi
}

# --- explain: Explica um comando ---
# Uso: explain "tar -xzvf file.tar.gz"
explain() {
    local cmd="$*"
    if [[ -z "$cmd" ]]; then
        echo "Uso: explain \"comando\""
        return 1
    fi

    local prompt="Explain the following shell command concisely in Portuguese. Highlight risks if it contains destructive operations (rm, reset, drop, delete, prune, force). Command: $cmd"

    _ai_9router_request "$prompt" explain || return 1
}

# --- review: Revisa diff de um repositório Git ---
# Uso: review           (git diff — unstaged)
#      review --cached  (git diff --cached — staged)
review() {
    local mode="unstaged"
    if [[ "${1:-}" == "--cached" ]]; then
        mode="cached"
        shift
    fi

    # Verificar se está em repositório Git
    if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
        echo "❌ Fora de um repositório Git."
        return 1
    fi

    # Coletar diff conforme modo
    local diff_content diff_stat diff_names
    if [[ "$mode" == "cached" ]]; then
        diff_content=$(git diff --cached)
        diff_stat=$(git diff --cached --stat)
        diff_names=$(git diff --cached --name-status)
    else
        diff_content=$(git diff)
        diff_stat=$(git diff --stat)
        diff_names=$(git diff --name-status)
    fi

    if [[ -z "$diff_content" ]]; then
        echo "Nenhuma alteração para revisar ($mode)."
        return 0
    fi

    # Detectar arquivos sensíveis
    local files
    if [[ "$mode" == "cached" ]]; then
        files=$(git diff --cached --name-only -z)
    else
        files=$(git diff --name-only -z)
    fi

    local file_array=()
    while IFS= read -r -d '' f; do
        [[ -n "$f" ]] && file_array+=("$f")
    done <<< "$files"

    if _ai_is_sensitive "${file_array[@]}"; then
        echo "⚠️  Arquivos sensíveis detectados no diff. Revisão manual recomendada."
        return 1
    fi

    # Limitar payload
    local max_bytes="${REVIEW_AI_MAX_DIFF_BYTES:=12288}"
    local total_bytes=${#diff_content}
    local truncated=""
    if [[ "$total_bytes" -gt "$max_bytes" ]]; then
        diff_content="${diff_content:0:$max_bytes}"
        truncated="(truncado — diff total: ${total_bytes} bytes)"
    fi

    local prompt="Review this git diff for bugs, security issues, and improvements. Be concise in Portuguese. Highlight any risks.

Diff stat:
${diff_stat}

Files changed:
${diff_names}

Diff content ${truncated}:
${diff_content}"

    _ai_9router_request "$prompt" review || return 1
}
