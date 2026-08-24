# FZF options com fallback multi-distro (fd/fdfind, bat/batcat, eza/exa/ls)
# ---------------------------------------------------------------------------
# Carregado ANTES de fzf_setup.zsh para definir variáveis que os bindings
# padrão do fzf respeitam (FZF_DEFAULT_OPTS, FZF_DEFAULT_COMMAND, etc).
# ---------------------------------------------------------------------------

# Popup do tmux
# ---------------------------------------------------------------------------
# `FZF_TMUX=1` era o mecanismo antigo (delegava ao script `fzf-tmux`).
# Desde o fzf 0.53 a flag nativa `--tmux` faz o mesmo dentro do próprio binary,
# sem processo intermediário. Confirmado em `fzf --help` (0.74.3):
#   --tmux[=OPTS]   Alias for --popup   (requires tmux 3.3+)
# Aplicamos via FZF_DEFAULT_OPTS mais abaixo, para valer em todos os pickers.
_fzf_tmux_opts=""
if [[ -n "${TMUX_PANE-}" ]]; then
  _fzf_tmux_opts="--tmux center,80%,70%"
fi

# --- Comando base de busca (fd → fdfind → find) -----------------------------
if command -v fd >/dev/null 2>&1; then
  export FZF_DEFAULT_COMMAND='fd --type f --hidden --follow --exclude .git --exclude node_modules --exclude target'
elif command -v fdfind >/dev/null 2>&1; then
  export FZF_DEFAULT_COMMAND='fdfind --type f --hidden --follow --exclude .git --exclude node_modules --exclude target'
else
  export FZF_DEFAULT_COMMAND='find . -type f -not -path "*/.git/*" -not -path "*/node_modules/*" -not -path "*/target/*"'
fi

# --- Preview command (diretório → eza/ls; arquivo → bat/sed) ----------------
_fzf_preview_cmd='
if [ -d {} ]; then
  if command -v eza >/dev/null 2>&1; then
    eza --icons --tree -L 2 --color=always {};
  elif command -v exa >/dev/null 2>&1; then
    exa --icons --tree -L 2 --color=always {};
  else
    ls -la {};
  fi
else
  if command -v bat >/dev/null 2>&1; then
    bat --color=always --style=numbers --line-range=:200 {};
  elif command -v batcat >/dev/null 2>&1; then
    batcat --color=always --style=numbers --line-range=:200 {};
  else
    sed -n "1,200p" {};
  fi
fi'

# --- Cores: respeitar fundo do terminal se possible -------------------------
# Se COLORTERM=truecolor ou 24bit está disponível, usar tema adaptativo.
# Caso contrário, usar cores seguras de 256 cores.
if [[ "${COLORTERM:-}" == "truecolor" || "${COLORTERM:-}" == "24bit" ]]; then
  _fzf_color_opts="--color=fg:-1,bg:-1,hl:#4fd2fd,fg+:-1,bg+:-1,hl+:#57e389
--color=info:#c061cb,prompt:#51a1ff,pointer:#ff5555
--color=marker:#57e389,spinner:#51a1ff,header:#f8e45c,border:#4fd2fd"
else
  _fzf_color_opts="--color=fg:252,bg:235,hl:81,fg+:252,bg+:236,hl+:114
--color=info:176,prompt:75,pointer:203
--color=marker:114,spinner:75,header:228,border:81"
fi

# --- FZF_DEFAULT_OPTS (respeitado por todos os bindings) ---------------------
# SEM preview aqui — preview só nos pickers de arquivo (Ctrl+T, Alt+C)
# para evitar erro silencioso em pickers de texto (gnewb, tmux sessions, pkg_search, URLs)
export FZF_DEFAULT_OPTS="
--height=80%
--layout=reverse
--border=rounded
--margin=1
--padding=1
--info=inline
--pointer='▶'
--marker='✓'
--cycle
--scroll-off=3
--bind='ctrl-space:toggle-preview'
--bind='alt-up:preview-half-page-up,alt-down:preview-half-page-down'
--bind='alt-k:preview-up,alt-j:preview-down'
--bind='alt-a:select-all,alt-t:toggle-all'
--bind='alt-w:toggle-wrap'
--bind='alt-e:execute(\${EDITOR:-nvim} {})+abort'
--bind='ctrl-y:execute-silent(if command -v wl-copy >/dev/null 2>&1; then printf \"%s\" {} | wl-copy; elif command -v xclip >/dev/null 2>&1; then printf \"%s\" {} | xclip -selection clipboard; elif command -v pbcopy >/dev/null 2>&1; then printf \"%s\" {} | pbcopy; elif command -v clip.exe >/dev/null 2>&1; then printf \"%s\" {} | clip.exe; fi)+abort'
${_fzf_tmux_opts}
${_fzf_color_opts}"

# --- Ctrl+T: buscar arquivos ------------------------------------------------
export FZF_CTRL_T_COMMAND="$FZF_DEFAULT_COMMAND"
export FZF_CTRL_T_OPTS="--preview '${_fzf_preview_cmd}' --preview-window=right:60%:wrap,border-rounded"

# --- Alt+C: navegar diretórios ----------------------------------------------
if command -v fd >/dev/null 2>&1; then
  export FZF_ALT_C_COMMAND='fd --type d --hidden --follow --exclude .git --exclude node_modules --exclude target'
elif command -v fdfind >/dev/null 2>&1; then
  export FZF_ALT_C_COMMAND='fdfind --type d --hidden --follow --exclude .git --exclude node_modules --exclude target'
else
  export FZF_ALT_C_COMMAND='find . -type d -not -path "*/.git/*" -not -path "*/node_modules/*" -not -path "*/target/*"'
fi
export FZF_ALT_C_OPTS="--preview '${_fzf_preview_cmd}' --preview-window=right:60%:wrap,border-rounded"

# Limpar variáveis de helper
unset _fzf_preview_cmd _fzf_color_opts _fzf_tmux_opts