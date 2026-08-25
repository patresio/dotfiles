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

# Usar versões corrigidas do nosso dotfiles para evitar erro "can't change option: zle"
# As versões do sistema (/usr/share/fzf/) tentam restaurar a opção zle que falha no startup
typeset -g _fzf_patched_dir="${DOTFILES_ROOT}/shell/zsh/fzf-patched"

# Key-bindings do pacote fzf (Ctrl+T, Ctrl+R, Alt+C, etc) — VERSÃO CORRIGIDA
[[ -f "$_fzf_patched_dir/key-bindings.zsh" ]] && source "$_fzf_patched_dir/key-bindings.zsh"

# Completions do fzf (tab completion para variáveis, processos, etc) — VERSÃO CORRIGIDA
[[ -f "$_fzf_patched_dir/completion.zsh" ]] && source "$_fzf_patched_dir/completion.zsh"

unset _fzf_patched_dir
