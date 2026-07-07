# ==============================================================================
# ARQUIVO DE OPÇÕES AVANÇADAS DO ZSH (~/.zsh_config.zsh)
# ==============================================================================
# Este arquivo deve ser carregado pelo ~/.zshrc para configurar o
# comportamento do shell, como histórico, autocompletar e navegação.
# ==============================================================================

# --- Configurações do Histórico de Comandos ---
SAVEHIST=10000
HISTSIZE=10000
setopt BANG_HIST              # Permite usar '!' para eventos de histórico (ex: !!)
setopt EXTENDED_HISTORY       # Grava timestamps no histórico
setopt INC_APPEND_HISTORY     # Salva o histórico a cada comando (grava imediatamente)
unsetopt SHARE_HISTORY        # Compartilha o histórico entre todos os terminais abertos
setopt HIST_EXPIRE_DUPS_FIRST # Remove duplicatas antigas primeiro ao limpar o histórico
setopt HIST_IGNORE_DUPS       # Não grava comandos duplicados consecutivos
setopt HIST_IGNORE_ALL_DUPS   # Se o comando já existe no histórico, remove a entrada antiga
setopt HIST_FIND_NO_DUPS      # Não mostra duplicatas ao pesquisar o histórico (Cima/Baixo)
setopt HIST_IGNORE_SPACE      # Não salva no histórico comandos que começam com espaço
setopt HIST_SAVE_NO_DUPS      # Não salva duplicatas no arquivo de histórico
setopt HIST_REDUCE_BLANKS     # Remove espaços em branco extras antes de salvar o comando
setopt HIST_VERIFY            # Não executa o comando do histórico imediatamente, coloca no prompt para edição

# --- Configurações de Autocompletar e Edição ---
setopt auto_list              # Lista opções automaticamente em uma completação ambígua
setopt auto_menu              # Mostra um menu de completação que pode ser navegado
setopt always_to_end          # Move o cursor para o final da palavra ao autocompletar
# setopt correct_all            # Tenta corrigir a ortografia de comandos e argumentos

# --- Configurações de Navegação ---
setopt auto_cd                # Entra em um diretório apenas digitando seu nome
setopt AUTO_PUSHD             # Mantém um "stack" de diretórios (use 'dirs -v' para ver)
setopt PUSHD_SILENT           # Não imprime o stack de diretórios a cada 'cd'

# --- Produtividade ---
setopt NOBEEP                 # Desativa o beep do terminal

# --- Bindkeys (Home/End) ---
# Garante que Home e End funcionem corretamente em todos os terminais
bindkey '^[[H' beginning-of-line
bindkey '^[[F' end-of-line
# Fallback para terminais que usam ^[OH / ^[OF
bindkey '^[[OH' beginning-of-line
bindkey '^[[OF' end-of-line

# --- Vi mode ---
bindkey -v

zle-keymap-select() {
  case "$KEYMAP" in
    vicmd) print -n -- $'\e[1 q' ;;
    viins|main) print -n -- $'\e[5 q' ;;
  esac
  zle reset-prompt
}

zle-line-init() {
  print -n -- $'\e[5 q'
}

zle -N zle-keymap-select
zle -N zle-line-init

# Autosuggestion binds (OmerXX style — sem conflito com atalhos padrão)
bindkey '^f' autosuggest-accept    # Ctrl+F (no lugar de ^e que é end-of-line)
bindkey '^g' autosuggest-toggle    # Ctrl+G (no lugar de ^u que é kill-whole-line)
bindkey '^x' autosuggest-execute   # Ctrl+X (no lugar de ^w que é backward-kill-word)

# jj/jk — escape rápido do insert mode (OmerXX style)
bindkey -M viins 'jj' vi-cmd-mode
bindkey -M viins 'jk' vi-cmd-mode

# --- History Search por prefixo (seta cima/baixo) ---
# Exemplo: digite "git" e aperte ↑ para navegar apenas comandos iniciados por "git"
autoload -Uz up-line-or-beginning-search down-line-or-beginning-search
zle -N up-line-or-beginning-search
zle -N down-line-or-beginning-search
bindkey '^[[A' up-line-or-beginning-search
bindkey '^[[B' down-line-or-beginning-search
[[ -n "${terminfo[kcuu1]}" ]] && bindkey "${terminfo[kcuu1]}" up-line-or-beginning-search
[[ -n "${terminfo[kcud1]}" ]] && bindkey "${terminfo[kcud1]}" down-line-or-beginning-search
