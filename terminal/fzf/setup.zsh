# FZF Setup — carrega key-bindings e completions UMA VEZ
# ---------------------------------------------------------------------------
# Estratégia:
#   1. Adiciona ~/.fzf/bin ao PATH (se existir — instalação manual do fzf)
#   2. Carrega key-bindings.zsh e completion.zsh do pacote fzf
#   3. NÃO executa `fzf --zsh` (que sobrescreveria bindings customizados)
#
# fzf_options.zsh define FZF_DEFAULT_OPTS e FZF_DEFAULT_COMMAND.
# Este arquivo define os bindings padrão (Ctrl+T, Ctrl+R, Alt+C, etc).
#
# Locais suportados:
#   ~/.fzf/shell/        — instalação via git (https://github.com/junegunn/fzf)
#   /usr/share/fzf/      — Arch, Fedora, Debian (pacote do sistema)
#   /usr/local/share/fzf/ — instalação manual local
# ---------------------------------------------------------------------------

typeset -g fzf_bin_dir="$HOME/.fzf/bin"
if [[ ! "$PATH" == *"${fzf_bin_dir}"* ]]; then
  PATH="${PATH:+${PATH}:}${fzf_bin_dir}"
fi
unset fzf_bin_dir

# Resolver diretório de shell files do fzf
# Fedora: /usr/share/fzf/shell/ | Arch/Debian: /usr/share/fzf/ | Manual: ~/.fzf/shell/
typeset -g _fzf_shell_dir=""
for dir in "$HOME/.fzf/shell" "/usr/share/fzf/shell" "/usr/share/fzf" "/usr/local/share/fzf/shell" "/usr/local/share/fzf"; do
  if [[ -f "$dir/key-bindings.zsh" ]]; then
    _fzf_shell_dir="$dir"
    break
  fi
done

# Key-bindings do pacote fzf (Ctrl+T, Ctrl+R, Alt+C, etc)
[[ -n "$_fzf_shell_dir" && -f "$_fzf_shell_dir/key-bindings.zsh" ]] && source "$_fzf_shell_dir/key-bindings.zsh"

# Completions do fzf (tab completion para variáveis, processos, etc)
[[ -n "$_fzf_shell_dir" && -f "$_fzf_shell_dir/completion.zsh" ]] && source "$_fzf_shell_dir/completion.zsh"

unset _fzf_shell_dir
