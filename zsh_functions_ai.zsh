# ==============================================================================
# FUNÇÕES DE IA (Ollama)
# ==============================================================================
# Requer Ollama instalado e rodando.
# Modelo padrão: llama3 (pode ser alterado via env OLLAMA_MODEL)

# Define o modelo padrão se não estiver definido
export OLLAMA_MODEL="${OLLAMA_MODEL:=llama3}"

# --- ask: Gera comandos a partir de linguagem natural ---
# Uso: ask "listar arquivos por tamanho"
ask() {
    local query="$*"
    if [[ -z "$query" ]]; then
        echo "Uso: ask \"sua pergunta\""
        return 1
    fi

    echo -e "\033[1;34m🤖 Perguntando ao $OLLAMA_MODEL...\033[0m"

    local distro="${DOTFILES_DISTRO_ID:-linux}"
    local prompt="You are a command line assistant. Provide only the shell command to solve the following request for ${distro} Linux using zsh. Do not provide explanations, markdown formatting, or code blocks. Just the command. Request: $query"

    local cmd
    cmd=$(ollama run "$OLLAMA_MODEL" "$prompt")

    echo -e "\033[1;32m> $cmd\033[0m"

    # Nunca executar automaticamente em shell não interativo
    if [[ ! -t 0 || ! -t 1 ]]; then
        echo "(Shell não interativo — comando exibido mas não executado.)"
        return 0
    fi

    echo -n "Executar este comando? [y/N] "
    read -r answer
    if [[ "$answer" =~ ^[Yy]$ ]]; then
        print -s "$cmd"
        # shellcheck disable=SC2086
        $cmd
    else
        echo "Comando não executado."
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

    echo -e "\033[1;34m🤖 Analisando com $OLLAMA_MODEL...\033[0m"

    local prompt="Explain the following shell command concisely in Portuguese: '$cmd'"
    ollama run "$OLLAMA_MODEL" "$prompt"
}

# --- review: Revisa um arquivo ou o último comando ---
# Uso: review arquivo.py (ou apenas review para o último comando)
review() {
    if [[ -z "$1" ]]; then
        local last_cmd=$(fc -ln -1)
        echo -e "\033[1;34m🤖 Revisando último comando: $last_cmd\033[0m"
        local prompt="Review this shell command for potential issues or improvements in Portuguese: '$last_cmd'"
        ollama run "$OLLAMA_MODEL" "$prompt"
    else
        local file="$1"
        if [[ ! -f "$file" ]]; then
            echo "Arquivo não encontrado: $file"
            return 1
        fi
        echo -e "\033[1;34m🤖 Revisando $file...\033[0m"
        local content=$(cat "$file")
        local prompt="Review the following code for bugs, security issues, and improvements in Portuguese. Be concise:\n\n$content"
        ollama run "$OLLAMA_MODEL" "$prompt"
    fi
}
