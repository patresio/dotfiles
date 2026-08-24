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
unsetopt INC_APPEND_HISTORY   # Desativa gravação imediata para usar INC_APPEND_HISTORY_TIME
setopt INC_APPEND_HISTORY_TIME # Grava após o comando, com duração correta (requer EXTENDED_HISTORY, sem SHARE_HISTORY)
unsetopt SHARE_HISTORY        # Desativado intencionalmente: cada terminal mantém histórico próprio.
                               # Busca global entre sessões é responsabilidade do Atuin.
setopt HIST_EXPIRE_DUPS_FIRST # Remove duplicatas antigas primeiro ao limpar o histórico
setopt HIST_IGNORE_DUPS       # Não grava comandos duplicados consecutivos
setopt HIST_IGNORE_ALL_DUPS   # Se o comando já existe no histórico, remove a entrada antiga
setopt HIST_FIND_NO_DUPS      # Não mostra duplicatas ao pesquisar o histórico (Cima/Baixo)
setopt HIST_IGNORE_SPACE      # Não salva no histórico comandos que começam com espaço
setopt HIST_SAVE_NO_DUPS      # Não salva duplicatas no arquivo de histórico
setopt HIST_REDUCE_BLANKS     # Remove espaços em branco extras antes de salvar o comando
setopt HIST_VERIFY            # Não executa o comando do histórico imediatamente, coloca no prompt para edição

# Filtro de escrita no histórico (man zshparam)
HISTORY_IGNORE='(ls|ll|cd|pwd|exit|clear|zshreload)'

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

# --- Teclas de navegação/edição (Home/End/Delete/Word/Page) ---
# man zshzle: com `bindkey -v`, o keymap `main` vira alias de `viins`, que NÃO
# herda nenhum bind do keymap emacs. Sem os binds abaixo, Delete, Ctrl+Setas,
# Alt+Setas, PgUp/PgDn e Shift+Tab caem em `undefined-key` (a tecla não faz nada).
# Aplicamos em viins E vicmd para que funcionem nos dois modos.
_df_bindkey_both() {
  bindkey -M viins "$1" "$2"
  bindkey -M vicmd "$1" "$2"
}

# Home / End — CSI (xterm), SS3 (aplicação) e terminfo (autoritativo)
for _k in '^[[H' '^[OH' '^[[1~' '^[[7~'; do _df_bindkey_both "$_k" beginning-of-line; done
for _k in '^[[F' '^[OF' '^[[4~' '^[[8~'; do _df_bindkey_both "$_k" end-of-line; done
[[ -n "${terminfo[khome]}" ]] && _df_bindkey_both "${terminfo[khome]}" beginning-of-line
[[ -n "${terminfo[kend]}"  ]] && _df_bindkey_both "${terminfo[kend]}"  end-of-line

# Delete (forward-delete) — a tecla mais sentida quando ausente
_df_bindkey_both '^[[3~' delete-char
[[ -n "${terminfo[kdch1]}" ]] && _df_bindkey_both "${terminfo[kdch1]}" delete-char

# Ctrl+Left / Ctrl+Right — navegação por palavra
for _k in '^[[1;5D' '^[[5D' '^[Od'; do _df_bindkey_both "$_k" backward-word; done
for _k in '^[[1;5C' '^[[5C' '^[Oc'; do _df_bindkey_both "$_k" forward-word;  done

# Alt+Left / Alt+Right e Alt+B / Alt+F — mesma navegação por palavra
for _k in '^[[1;3D' '^[b'; do _df_bindkey_both "$_k" backward-word; done
for _k in '^[[1;3C' '^[f'; do _df_bindkey_both "$_k" forward-word;  done

# Ctrl+Delete / Alt+Backspace — apagar palavra
_df_bindkey_both '^[[3;5~' kill-word
_df_bindkey_both '^[^?'    backward-kill-word

# PageUp / PageDown — busca no histórico por prefixo (definida mais abaixo)
_df_bindkey_both '^[[5~' up-line-or-beginning-search
_df_bindkey_both '^[[6~' down-line-or-beginning-search

# Shift+Tab — navegar para trás no menu de completação
_df_bindkey_both '^[[Z' reverse-menu-complete
[[ -n "${terminfo[kcbt]}" ]] && _df_bindkey_both "${terminfo[kcbt]}" reverse-menu-complete

unset _k
unfunction _df_bindkey_both

# --- Vi mode: restaura navegação emacs essencial dentro do viins ---
# man zshzle: keymaps são independentes; viins não herda binds do emacs.
# bindkey -v e KEYTIMEOUT já definidos no topo do ~/.zshrc (antes dos plugins).
bindkey -M viins '^A' beginning-of-line
bindkey -M viins '^E' end-of-line
bindkey -M viins '^K' kill-line
bindkey -M viins '^Y' yank
bindkey -M viins '^_' undo
# Backspace sobre texto pré-existente (bug clássico do vi mode)
bindkey -M viins '^?' backward-delete-char
bindkey -M viins '^H' backward-delete-char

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

# Autosuggestion binds
# ^F aceita a sugestão inteira; ^] aceita apenas a próxima palavra.
# NOTA: ^G foi liberado para o Ghostty NÃO ser necessário como líder de sequência
# (ver terminal/ghostty/config.ghostty — o líder migrou para ctrl+b).
bindkey '^f' autosuggest-accept          # Ctrl+F — aceita sugestão completa
bindkey '^]' forward-word                # Ctrl+] — aceita só a próxima palavra
bindkey '^g' autosuggest-toggle          # Ctrl+G — liga/desliga sugestões
bindkey '^x' autosuggest-execute         # Ctrl+X — aceita e executa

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

# --- Flow control: libera Ctrl+S e Ctrl+Q ---
# Por padrão o TTY usa XON/XOFF: Ctrl+S congela a saída do terminal (parece
# travamento) e Ctrl+Q descongela. Desligar libera Ctrl+S para uso em apps
# (save no nvim) e evita o "terminal morto" clássico.
# Só faz sentido em TTY real — em pipes/CI o stty falha.
if [[ -o interactive && -t 0 ]]; then
  stty -ixon 2>/dev/null
fi
unsetopt FLOW_CONTROL

# --- Clipboard do sistema no prompt (copy/paste sem mouse) ---
# Detecta o backend uma vez (Wayland → X11 → macOS → WSL) e expõe widgets.
_df_clip_copy() {
  if   (( $+commands[wl-copy] ));  then wl-copy
  elif (( $+commands[xclip] ));    then xclip -selection clipboard
  elif (( $+commands[xsel] ));     then xsel --clipboard --input
  elif (( $+commands[pbcopy] ));   then pbcopy
  elif (( $+commands[clip.exe] )); then clip.exe
  else cat >/dev/null
  fi
}
_df_clip_paste() {
  if   (( $+commands[wl-paste] )); then wl-paste --no-newline
  elif (( $+commands[xclip] ));    then xclip -selection clipboard -o
  elif (( $+commands[xsel] ));     then xsel --clipboard --output
  elif (( $+commands[pbpaste] ));  then pbpaste
  elif (( $+commands[powershell.exe] )); then powershell.exe -NoProfile -Command Get-Clipboard 2>/dev/null | tr -d '\r'
  fi
}

# Alt+Y — copia a linha inteira do prompt para o clipboard do sistema
_df_copy_line() {
  print -rn -- "$BUFFER" | _df_clip_copy
  zle -M "✔ linha copiada para o clipboard"
}
zle -N _df_copy_line
bindkey -M viins '^[y' _df_copy_line
bindkey -M vicmd '^[y' _df_copy_line

# Alt+P — cola o clipboard do sistema no cursor
_df_paste_clip() {
  local content
  content="$(_df_clip_paste)"
  LBUFFER+="$content"
}
zle -N _df_paste_clip
bindkey -M viins '^[p' _df_paste_clip
bindkey -M vicmd '^[p' _df_paste_clip

# Alt+W — copia o diretório atual ($PWD) para o clipboard
_df_copy_pwd() {
  print -rn -- "$PWD" | _df_clip_copy
  zle -M "✔ $PWD"
}
zle -N _df_copy_pwd
bindkey -M viins '^[w' _df_copy_pwd
bindkey -M vicmd '^[w' _df_copy_pwd

# Alt+O — copia a saída do último comando executado
_df_copy_last_output() {
  if [[ -n "$TMUX" ]]; then
    tmux capture-pane -p -S -2000 | _df_clip_copy
    zle -M "✔ saída do pane copiada"
  else
    zle -M "⚠ requer tmux"
  fi
}
zle -N _df_copy_last_output
bindkey -M viins '^[o' _df_copy_last_output
bindkey -M vicmd '^[o' _df_copy_last_output
