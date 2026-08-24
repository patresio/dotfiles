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
if command -v tv >/dev/null 2>&1; then
  eval "$(tv init zsh)"
fi

# Fzf retoma bindings do Ctrl+R e Ctrl+T (television bind sobre ^R e ^T)
# ---------------------------------------------------------------------------
# O television init sobrescreve ^R (tv-shell-history) e ^T (tv-smart-autocomplete).
# Queremos fzf-history-widget e fzf-file-widget como padrão.
# Television continua acessível via comando `tv` direto ou bind custom.
bindkey '^R' fzf-history-widget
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

# Syntax highlighting deve ser o último a ser carregado para hookar widgets
# de edição corretamente e evitar artefatos visuais no prompt.
# Suprime warnings de widgets não definidos ainda (menu-search, recent-paths do zsh-autocomplete)
zinit light-mode lucid atinit='zicompinit; zpcdreplay' for zdharma-continuum/fast-syntax-highlighting 2>/dev/null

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
