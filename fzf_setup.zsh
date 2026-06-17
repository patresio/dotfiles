# Setup fzf
# ---------
local fzf_bin_dir="$HOME/.fzf/bin"
if [[ ! "$PATH" == *"${fzf_bin_dir}"* ]]; then
  PATH="${PATH:+${PATH}:}${fzf_bin_dir}"
fi
unset fzf_bin_dir

[[ -f "$HOME/.fzf/shell/key-bindings.zsh" ]] && source "$HOME/.fzf/shell/key-bindings.zsh"
[[ -f "$HOME/.fzf/shell/completion.zsh" ]] && source "$HOME/.fzf/shell/completion.zsh"

source <(fzf --zsh)
