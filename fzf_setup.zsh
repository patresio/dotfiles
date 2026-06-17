# FZF Setup — carrega key-bindings e completions UMA VEZ
# ---------------------------------------------------------------------------
# Estratégia:
#   1. Adiciona ~/.fzf/bin ao PATH (se existir — instalação manual do fzf)
#   2. Carrega key-bindings.zsh e completion.zsh do pacote fzf
#   3. NÃO executa `fzf --zsh` (que sobrescreveria bindings customizados)
#
# fzf_options.zsh define FZF_DEFAULT_OPTS e FZF_DEFAULT_COMMAND.
# Este arquivo define os bindings padrão (Ctrl+T, Ctrl+R, Alt+C, etc).
# ---------------------------------------------------------------------------

local fzf_bin_dir="$HOME/.fzf/bin"
if [[ ! "$PATH" == *"${fzf_bin_dir}"* ]]; then
  PATH="${PATH:+${PATH}:}${fzf_bin_dir}"
fi
unset fzf_bin_dir

# Key-bindings do pacote fzf (Ctrl+T, Ctrl+R, Alt+C, etc)
[[ -f "$HOME/.fzf/shell/key-bindings.zsh" ]] && source "$HOME/.fzf/shell/key-bindings.zsh"

# Completions do fzf (tab completion para variáveis, processos, etc)
[[ -f "$HOME/.fzf/shell/completion.zsh" ]] && source "$HOME/.fzf/shell/completion.zsh"
