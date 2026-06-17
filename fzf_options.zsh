# FZF options com fallback multi-distro (fd/fdfind, bat/batcat, eza/exa/ls)

# --- comando base de busca ----------------------------------------------------
if command -v fd >/dev/null 2>&1; then
  export FZF_DEFAULT_COMMAND='fd --type f --hidden --follow --exclude .git --exclude node_modules --exclude target'
elif command -v fdfind >/dev/null 2>&1; then
  export FZF_DEFAULT_COMMAND='fdfind --type f --hidden --follow --exclude .git --exclude node_modules --exclude target'
else
  export FZF_DEFAULT_COMMAND='find . -type f -not -path "*/.git/*" -not -path "*/node_modules/*" -not -path "*/target/*"'
fi

# --- preview command (diretório/arquivo) -------------------------------------
# Usa fallback em runtime para rodar em várias distros sem quebrar.
export FZF_DEFAULT_OPTS="
--height=80%
--layout=reverse
--border=rounded
--margin=1
--padding=1
--info=inline
--pointer='▶'
--marker='✓'
--preview '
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
fi
'
--preview-window=right:60%:wrap,border-rounded
--bind='ctrl-space:toggle-preview'
--bind='ctrl-u:preview-half-page-up,ctrl-d:preview-half-page-down'
--bind='alt-s:execute(code {})+abort'
--bind='alt-e:execute($EDITOR {})+abort'
--bind='ctrl-y:execute-silent(if command -v wl-copy >/dev/null 2>&1; then printf "%s" {} | wl-copy; elif command -v xclip >/dev/null 2>&1; then printf "%s" {} | xclip -selection clipboard; elif command -v pbcopy >/dev/null 2>&1; then printf "%s" {} | pbcopy; elif command -v clip.exe >/dev/null 2>&1; then printf "%s" {} | clip.exe; fi)+abort'
--color='fg:#abb2bf,bg:#282c34,hl:#61afef'
--color='fg+:#c8ccd4,bg+:#282c34,hl+:#98c379'
--color='info:#c678dd,prompt:#61afef,pointer:#e06c75'
--color='marker:#98c379,spinner:#61afef,header:#e5c07b,border:#3b4048'
"

export FZF_CTRL_T_COMMAND="$FZF_DEFAULT_COMMAND"
