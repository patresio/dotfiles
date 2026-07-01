#!/usr/bin/env bash
# tmux-project-sessions — cria sessões tmux para projetos locais

set -euo pipefail

project_roots=(
  "$HOME/code"
  "$HOME/projects"
  "/mnt/data/code"
  "/mnt/data/projects"
)

created=0

for dir in "${project_roots[@]}"; do
  [[ -d "$dir" ]] || continue

  for proj in "$dir"/*/; do
    [[ -d "$proj" ]] || continue

    proj_name=$(basename "$proj")
    [[ -n "$proj_name" && "$proj_name" != .* ]] || continue

    if ! tmux has-session -t "$proj_name" 2>/dev/null; then
      tmux new-session -d -s "$proj_name" -c "$proj" "$SHELL -l"
      created=$((created + 1))
    fi
  done
done

echo "Sessões criadas: $created"
tmux list-sessions -F "#S: #{session_windows} windows"
