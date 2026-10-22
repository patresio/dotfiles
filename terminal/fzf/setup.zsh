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

# ---------------------------------------------------------------------------
# fzf-tab — preview em cada completion do Tab
# ---------------------------------------------------------------------------
# O plugin já estava carregado (zshrc), mas sem nenhum preview: o Tab abria o
# fzf com a lista crua. Cada zstyle abaixo diz o que mostrar à direita.
# `$realpath` e `$word` são preenchidos pelo fzf-tab para o item destacado.
if (( $+functions[enable-fzf-tab] )) || [[ -n ${FZF_TAB_HOME-} ]]; then
  zstyle ':completion:*:descriptions' format '[%d]'
  zstyle ':completion:*:git-checkout:*' sort false
  zstyle ':fzf-tab:*' switch-group '<' '>'
  zstyle ':fzf-tab:*' fzf-flags --color=hl:yellow,hl+:bright-yellow,pointer:bright-yellow --height=60%

  # Pastas e arquivos
  zstyle ':fzf-tab:complete:(cd|z|zi|__zoxide_z|pushd|eza|ls|ll|lt|tree):*' fzf-preview \
    'eza -1 --icons=always --color=always --group-directories-first $realpath 2>/dev/null'
  zstyle ':fzf-tab:complete:(nvim|vim|v|bat|cat|less|code|rm|cp|mv):*' fzf-preview \
    '[[ -d $realpath ]] && eza -1 --icons=always --color=always $realpath || bat --color=always --style=numbers --line-range=:200 $realpath 2>/dev/null'

  # Git: diff do arquivo, log da branch/commit
  zstyle ':fzf-tab:complete:git-(add|diff|restore|rm):*' fzf-preview \
    'git diff --color=always -- $word | delta 2>/dev/null || git diff --color=always -- $word'
  zstyle ':fzf-tab:complete:git-(checkout|switch|merge|rebase|log|branch):*' fzf-preview \
    'git log --oneline --graph --color=always -20 $word 2>/dev/null'
  zstyle ':fzf-tab:complete:git-show:*' fzf-preview 'git show --color=always $word | delta 2>/dev/null'

  # Processos, serviços, variáveis, comandos
  zstyle ':fzf-tab:complete:(kill|pkill):argument-rest' fzf-preview 'ps --pid=$word -o cmd --no-headers -w -w'
  zstyle ':fzf-tab:complete:(kill|pkill):argument-rest' fzf-flags --preview-window=down:3:wrap
  zstyle ':fzf-tab:complete:systemctl-*:*' fzf-preview 'SYSTEMD_COLORS=1 systemctl status $word 2>/dev/null'
  zstyle ':fzf-tab:complete:(-command-|-parameter-|-brace-parameter-|export|unset|expand):*' fzf-preview 'echo ${(P)word}'
  zstyle ':fzf-tab:complete:(man|tldr):*' fzf-preview 'tldr --color always $word 2>/dev/null || man $word 2>/dev/null | head -60'
  zstyle ':fzf-tab:complete:docker-(start|stop|restart|logs|exec|rm):*' fzf-preview 'docker ps -a --filter name=$word --format "{{.Names}}  {{.Status}}  {{.Image}}"'
fi
