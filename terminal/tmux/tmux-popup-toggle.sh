#!/usr/bin/env bash
# tmux-popup-toggle — popup persistente com sessão dedicada

set -euo pipefail

if [[ -z "${TMUX:-}" ]]; then
  echo "tmux-popup-toggle precisa rodar dentro do tmux" >&2
  exit 1
fi

current_path="${1:-${PWD:-$HOME}}"
session="_popup"

if tmux has-session -t "$session" 2>/dev/null; then
  tmux display-popup -E -w 85% -h 85% -d "$current_path" "tmux attach-session -t '$session'"
else
  tmux display-popup -E -w 85% -h 85% -d "$current_path" "tmux new-session -s '$session' -c '$current_path'"
fi
