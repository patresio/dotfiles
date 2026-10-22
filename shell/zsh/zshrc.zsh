# ==============================================================================
# ~/.zshrc — Configuração principal do shell interativo
# Este arquivo é carregado SOMENTE em shells interativos.
# Todas as variáveis de ambiente estão em ~/.zshenv (symlink para DOTFILES_ROOT)
# ==============================================================================

# ------------------------------------------------------------------------------
# 1) Carrega o Zinit (Plugin Manager performático)
# ------------------------------------------------------------------------------
if [[ ! -f $HOME/.local/share/zinit/zinit.git/zinit.zsh ]]; then
  echo "Instalando Zinit..."
  command mkdir -p "$HOME/.local/share/zinit"
  command git clone https://github.com/zdharma-continuum/zinit "$HOME/.local/share/zinit/zinit.git"
fi

# Sem isso o Zinit cria `alias zi=zinit`, que esconde o `zi` interativo do
# zoxide (o erro "Missing a subcommand" vinha do zinit, não do zoxide).
typeset -gA ZINIT
ZINIT[NO_ALIASES]=1
source "$HOME/.local/share/zinit/zinit.git/zinit.zsh"
autoload -Uz _zinit
(( ${+_comps} )) && _comps[zinit]=_zinit

# Anexos úteis do Zinit
zinit light-mode for \
  zdharma-continuum/zinit-annex-as-monitor \
  zdharma-continuum/zinit-annex-bin-gem-node \
  zdharma-continuum/zinit-annex-patch-dl \
  zdharma-continuum/zinit-annex-rust

# ------------------------------------------------------------------------------
# Keymap e timeout ANTES dos plugins — para que eles registrem
# seus widgets no keymap correto (viins), não no emacs órfão.
# man zshzle: KEYTIMEOUT em centésimos de segundo (default 40 = 400ms).
# 20 (200ms) é o valor de consenso para vi-mode: responsivo sem quebrar
# sequências de escape multi-byte (setas, F-keys) em SSH/terminais lentos.
bindkey -v
KEYTIMEOUT=20

# ------------------------------------------------------------------------------
# 2) Plugins (Substituindo Oh My Zsh por Zinit Snippets)
# ------------------------------------------------------------------------------
#
# IMPORTANTE:
# Recursos ligados à linha de comando (history/autosuggest/highlight/completion)
# devem carregar de forma síncrona para funcionarem no primeiro prompt e evitar
# artefatos visuais ("letras fantasmas") em tmux/terminais rápidos.

# OMZ plugins utilitários (carregamento adiado)
zinit wait lucid for \
  OMZP::sudo

# Version manager: mise-first, asdf-fallback
if command -v mise >/dev/null 2>&1; then
  eval "$(mise activate zsh)"
elif command -v asdf >/dev/null 2>&1; then
  if [[ -f "$HOME/.asdf/asdf.sh" ]]; then
    source "$HOME/.asdf/asdf.sh"
  fi
  if [[ -f "$HOME/.asdf/completions/asdf.bash" ]]; then
    source "$HOME/.asdf/completions/asdf.bash"
  fi
fi

# History plugin — precisa estar pronto desde o primeiro comando
zinit light-mode lucid for OMZL::history.zsh

# Configuração determinística de LS_COLORS e tab-completion menu
typeset _dotfiles_lscolors_file="${XDG_DATA_HOME:-$HOME/.local/share}/lscolors.sh"

if [[ -r "$_dotfiles_lscolors_file" ]]; then
  source "$_dotfiles_lscolors_file"

  if [[ -n "${LS_COLORS-}" ]]; then
    zstyle ':completion:*' list-colors ${(s.:.)LS_COLORS}
  fi
fi

unset _dotfiles_lscolors_file

# Compleções (compinit) — carrega no startup para completar imediatamente
#
# PERFORMANCE: `zpcompinit` chama compinit sem `-C`, o que dispara `compaudit`
# — uma varredura de permissões em TODOS os diretórios do $fpath. Medido com
# zprof: compaudit rodava 2x, somando 9,5% do tempo de startup.
#
# Estratégia adotada: auditar de verdade UMA VEZ por dia e, no resto das vezes,
# usar o cache com `-C`. Assim mantemos a checagem de segurança (que existe para
# detectar diretórios de completion com permissão de escrita para terceiros)
# sem pagá-la a cada shell aberto.
_df_compinit() {
  # Completions de CLIs instaladas fora do sistema (ex.: grok) entram no fpath
  # ANTES do compinit — o instalador do grok anexava um 2º compinit no fim.
  [[ -d "$HOME/.grok/completions/zsh" ]] && fpath=("$HOME/.grok/completions/zsh" $fpath)
  autoload -Uz compinit
  local zcd="${ZDOTDIR:-$HOME}/.zcompdump"
  # glob qualifier N.mh-24 = existe (N), arquivo comum (.), modificado há menos
  # de 24 horas (mh-24). Ver `man zshexpn`, seção Glob Qualifiers.
  if [[ -n "$zcd"(N.mh-24) ]]; then
    compinit -C -d "$zcd"      # cache quente: pula compaudit
  else
    compinit -d "$zcd"         # 1x/dia: auditoria completa
    # Recompila o dump para .zwc — carga mais rápida nos próximos shells
    [[ -s "$zcd" && ( ! -s "${zcd}.zwc" || "$zcd" -nt "${zcd}.zwc" ) ]] && zcompile -R -- "${zcd}.zwc" "$zcd"
  fi
}
zinit light-mode lucid atinit='_df_compinit; zpcdreplay' for zsh-users/zsh-completions

# Autosuggestions assíncrono costuma causar redraw glitches em alguns terminais
typeset -g ZSH_AUTOSUGGEST_USE_ASYNC=0
zinit light-mode lucid for zsh-users/zsh-autosuggestions

# zsh-autocomplete — autocompletar em tempo real (deve vir antes do fzf)
zinit light-mode lucid for marlonrichert/zsh-autocomplete

# Fix: zsh-autocomplete binda setas no keymap 'main' para up-line-or-search,
# que dispara completion durante navegação de histórico (erro "no matching...").
# Rebind explícito nos keymaps corretos APÓS o plugin carregar.
# Seta para cima fica com o Atuin (atuin-up-search, ligado em `atuin init`); só ↓ é rebindado aqui.
zinit ice wait'0' lucid atload'
  # viins (modo insert do vi) - keymap ativo após bindkey -v
  bindkey -M viins "^[[B" down-line-or-beginning-search
  bindkey -M viins "^[OB" down-line-or-beginning-search
  # emacs keymap (fallback)
  bindkey -M emacs "^[[B" down-line-or-beginning-search
  bindkey -M emacs "^[OB" down-line-or-beginning-search
  # main keymap (onde zsh-autocomplete fez os binds problemáticos)
  bindkey -M main "^[[B" down-line-or-beginning-search
  bindkey -M main "^[OB" down-line-or-beginning-search
' zinit light zdharma-continuum/null

# fzf-tab — preview de completions com fzf
zinit light-mode lucid for Aloxaf/fzf-tab

# ------------------------------------------------------------------------------
# 3) FZF (deve ser carregado ANTES de funções e aliases)
# ------------------------------------------------------------------------------
[ -f ~/.fzf_options.zsh ] && source ~/.fzf_options.zsh
[ -f ~/.fzf.zsh ] && source ~/.fzf.zsh

# ------------------------------------------------------------------------------
# 4) Zoxide (Substituto inteligente do cd)
# ------------------------------------------------------------------------------
eval "$(zoxide init zsh)"

# sesh — Alt+s abre o seletor de sessões tmux/projetos (dentro ou fora do tmux).
# Roda como comando normal (não dentro do widget) para o picker ter o terminal.
if command -v sesh >/dev/null 2>&1; then
  _df_sesh_picker() { BUFFER="sesh picker -i -d"; zle accept-line; }
  zle -N _df_sesh_picker
  bindkey -M viins '\es' _df_sesh_picker
  bindkey -M vicmd '\es' _df_sesh_picker
fi

# worktrunk — função `wt` que consegue mudar o diretório do shell (wt switch).
# Gerado com `wt config shell init`, não com `install` (este arquivo é symlink do
# dotfiles e o install escreveria nele).
command -v wt >/dev/null 2>&1 && eval "$(wt config shell init zsh)"

# ------------------------------------------------------------------------------
# 5) Atuin (Shell History Aprimorado)
# ------------------------------------------------------------------------------
if command -v atuin >/dev/null 2>&1; then
  eval "$(atuin init zsh)"
  # Atuin sobrescreve k/j/'/' no vicmd; restaura navegação vi nativa.
  # ^R (viins/emacs) continua no Atuin — é o binding que queremos dele.
  bindkey -M vicmd 'k' up-line-or-history
  bindkey -M vicmd 'j' down-line-or-history
  bindkey -M vicmd '/' vi-history-search-backward
fi

# ------------------------------------------------------------------------------
# 6) Television (Picker TUI multi-channel)
# ------------------------------------------------------------------------------
# Carregado via zinit lazy para evitar erro "can't change option: zle" durante
# o startup — o atload executa os keybinds somente depois do ZLE ativo.
if command -v tv >/dev/null 2>&1; then
  zinit ice wait'0' lucid \
    atload'
      zle -N tv-smart-autocomplete _tv_smart_autocomplete
      zle -N tv-shell-history _tv_shell_history
      bindkey "^T" tv-smart-autocomplete
      bindkey "^R" tv-shell-history
    ' \
    atinit'
      # Widgets usados pelos keybinds do television (inline completion)
      _disable_bracketed_paste() {
        if [[ -n $zle_bracketed_paste ]]; then
          print -nr ${zle_bracketed_paste[2]} >${TTY:-/dev/tty}
        fi
      }
      _enable_bracketed_paste() {
        if [[ -n $zle_bracketed_paste ]]; then
          print -nr ${zle_bracketed_paste[1]} >${TTY:-/dev/tty}
        fi
      }
      __tv_path_completion() {
        local base lbuf suffix tail dir leftover matches
        base=$1
        lbuf=$2
        suffix=""
        tail=" "
        eval "base=$base" 2> /dev/null || return
        [[ $base = *"/"* ]] && dir="$base"
        while [ 1 ]; do
          if [[ -z "$dir" || -d ${dir} ]]; then
            leftover=${base/#"$dir"}
            leftover=${leftover/#\/}
            [ -z "$dir" ] && dir='.'
            [ "$dir" != "/" ] && dir="${dir/%\//}"
            zle -I
            matches=$(
              shift
              tv "$dir" --autocomplete-prompt "$lbuf" --inline --no-status-bar --input "$leftover" < /dev/tty | while read -r item; do
                item="${item%$suffix}$suffix"
                dirP="$dir/"
                [[ $dirP = "./" ]] && dirP=""
                echo -n -E "$dirP${(q)item} "
              done
            )
            matches=${matches% }
            if [ -n "$matches" ]; then
              LBUFFER="$lbuf$matches$tail"
            fi
            zle reset-prompt
            break
          fi
          dir=$(dirname "$dir")
          dir=${dir%/}/
        done
      }
      _tv_smart_autocomplete() {
        _disable_bracketed_paste
        local tokens prefix trigger lbuf
        setopt localoptions noshwordsplit noksh_arrays noposixbuiltins
        tokens=(${(z)LBUFFER})
        if [ ${#tokens} -lt 1 ]; then
          zle ${fzf_default_completion:-expand-or-complete}
          return
        fi
        [[ ${LBUFFER[-1]} == " " ]] && tokens+=("")
        if [[ ${LBUFFER} = *"${tokens[-2]-}${tokens[-1]}" ]]; then
          tokens[-2]="${tokens[-2]-}${tokens[-1]}"
          tokens=(${tokens[0,-2]})
        fi
        lbuf=$LBUFFER
        prefix=${tokens[-1]}
        [ -n "${tokens[-1]}" ] && lbuf=${lbuf:0:-${#tokens[-1]}}
        __tv_path_completion "$prefix" "$lbuf"
        _enable_bracketed_paste
      }
      _tv_shell_history() {
        emulate -L zsh
        zle -I
        _disable_bracketed_paste
        local current_prompt
        current_prompt=$LBUFFER
        local output
        output=$(history -n -1 0 | tv --no-status-bar --input "$current_prompt" --inline $*)
        zle reset-prompt
        if [[ -n $output ]]; then
          RBUFFER=""
          LBUFFER=$(echo "$output")
        fi
        _enable_bracketed_paste
      }
    ' \
    from"local" \
    src"shell/zsh/completions/_tv" \
    light zdharma-continuum/null
fi

# Fzf/Atuin retêm bindings do Ctrl+R e Ctrl+T (television bind sobre ^R e ^T no atload)
# ---------------------------------------------------------------------------
# O television atload sobrescreve ^R (tv-shell-history) e ^T (tv-smart-autocomplete).
# Queremos fzf-history-widget/atuin-search e fzf-file-widget como padrão.
# Television continua acessível via comando `tv` direto ou bind custom.
bindkey '^R' atuin-search
bindkey '^T' fzf-file-widget

# ------------------------------------------------------------------------------
# 7) Configurações personalizadas (mantidas na pasta de dotfiles)
# ------------------------------------------------------------------------------
# Nota: ~/.zshenv já é carregado automaticamente pelo zsh antes do ~/.zshrc.
#       Aqui carregamos apenas os arquivos de configuração complementares.
[ -f ~/.zsh_config.zsh ] && source ~/.zsh_config.zsh

# Plataforma/distro (wrappers de pacote e compatibilidade)
[ -f ~/.zsh_functions_platform ] && source ~/.zsh_functions_platform

# Aliases
[ -f ~/.zsh_aliases ] && source ~/.zsh_aliases

# Funções personalizadas
[ -f ~/.zsh_functions ] && source ~/.zsh_functions
[ -f ~/.zsh_functions_git ] && source ~/.zsh_functions_git
[ -f ~/.zsh_functions_docker ] && source ~/.zsh_functions_docker
[ -f ~/.zsh_functions_extra.zsh ] && source ~/.zsh_functions_extra.zsh
[ -f ~/.zsh_functions_ai.zsh ] && source ~/.zsh_functions_ai.zsh
[ -f ~/.zsh_functions_ai_9router.zsh ] && source ~/.zsh_functions_ai_9router.zsh

# ------------------------------------------------------------------------------
# 7) Prompt (Starship) — deixe por último para evitar conflitos de redraw
# ------------------------------------------------------------------------------
eval "$(starship init zsh)"

# Prompt transitório: ao apertar Enter, o prompt de 2 linhas do comando enviado
# vira só `❯ comando`. O scrollback fica limpo (principalmente com agentes) e o
# prompt completo aparece só na linha atual. O Starship não oferece isso no
# zsh (só fish/PowerShell/cmd), daí o hook de zle.
_df_starship_prompt=$PROMPT
_df_starship_rprompt=$RPROMPT
_df_transient_prompt() {
  PROMPT='%F{magenta}❯%f '
  RPROMPT=''
  zle .reset-prompt
}
_df_restore_prompt() {
  PROMPT=$_df_starship_prompt
  RPROMPT=$_df_starship_rprompt
}
autoload -Uz add-zle-hook-widget
add-zle-hook-widget zle-line-finish _df_transient_prompt
precmd_functions+=(_df_restore_prompt)

# Syntax highlighting deve ser o último a ser carregado para hookar widgets
# de edição corretamente e evitar artefatos visuais no prompt.
# Suprime warnings de widgets não definidos ainda (menu-search, recent-paths do zsh-autocomplete)
# Sem `zicompinit` aqui: o compinit (com cache) já rodou em _df_compinit.
# Repeti-lo sem -C disparava compaudit a cada shell (medido com zprof).
zinit light-mode lucid atinit='zpcdreplay' for zdharma-continuum/fast-syntax-highlighting 2>/dev/null

# ------------------------------------------------------------------------------
# 8) Finalização
# ------------------------------------------------------------------------------
# O compinit já é tratado pelo snippet 'zpcompinit' no bloco do zinit acima.
# Não execute compinit aqui novamente para evitar lentidão.

# --- Direnv (opcional — carrega apenas se instalado) ---
if command -v direnv >/dev/null 2>&1; then
  eval "$(direnv hook zsh)"
fi

# Garante retorno 0 mesmo se algum arquivo opcional não existir
true

# --- FIM DO ~/.zshrc ---

# x-cmd é opcional; quando instalado, carrega seus aliases/funções.
[[ ! -f "$HOME/.x-cmd.root/X" ]] || source "$HOME/.x-cmd.root/X"

# NOTA: OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS foi movido para zshenv.zsh,
# junto das demais variáveis OPENCODE_*. Variáveis de ambiente não pertencem ao
# zshrc (que só roda em shell interativo) — assim o opencode também enxerga a
# flag quando invocado por scripts, hooks de git ou pelo editor.

# PATH do usuário
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac
