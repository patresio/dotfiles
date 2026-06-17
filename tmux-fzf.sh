#!/usr/bin/env bash
set -euo pipefail

if ! command -v fzf >/dev/null 2>&1; then
  tmux display-message "fzf não encontrado"
  exit 0
fi

selected=$(tmux list-windows -a -F '#S:#I #W #{?window_active,*, }' | fzf --prompt='tmux > ' --height=80% --layout=reverse --border=rounded)

[[ -z "${selected:-}" ]] && exit 0

target=${selected%% *}
tmux switch-client -t "$target"
