#!/usr/bin/env bash

set -euo pipefail

DOTFILES_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_FILE="$DOTFILES_ROOT/shell/ls-colors/LS_COLORS"
OVERRIDES_FILE="$DOTFILES_ROOT/shell/ls-colors/OVERRIDES"
TARGET_DIR="${XDG_DATA_HOME:-$HOME/.local/share}"
TARGET_FILE="$TARGET_DIR/lscolors.sh"

if ! command -v dircolors >/dev/null 2>&1; then
  printf 'erro: GNU dircolors não encontrado\n' >&2
  exit 1
fi

if [[ ! -f "$SOURCE_FILE" ]]; then
  printf 'erro: fonte LS_COLORS não encontrada: %s\n' "$SOURCE_FILE" >&2
  exit 1
fi

if [[ ! -f "$OVERRIDES_FILE" ]]; then
  printf 'erro: arquivo de overrides não encontrado: %s\n' "$OVERRIDES_FILE" >&2
  exit 1
fi

dir_style="$(
  awk '
    /^[[:space:]]*#/ || /^[[:space:]]*$/ { next }
    $1 == "DIR" { print $2 }
  ' "$OVERRIDES_FILE"
)"

if [[ -z "$dir_style" || "$dir_style" == *$'\n'* ]]; then
  printf 'erro: OVERRIDES deve definir exatamente um valor DIR\n' >&2
  exit 1
fi

if [[ ! "$dir_style" =~ ^[0-9]+(\;[0-9]+)*$ ]]; then
  printf 'erro: valor DIR inválido: %s\n' "$dir_style" >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"

tmp_file="$(mktemp "$TARGET_DIR/.lscolors.sh.XXXXXX")"

cleanup() {
  rm -f -- "$tmp_file"
}
trap cleanup EXIT

awk -v dir_style="$dir_style" '
  BEGIN {
    replaced = 0
  }

  /^[[:space:]]*DIR[[:space:]]+/ {
    if (!replaced) {
      print "DIR " dir_style
      replaced = 1
    }
    next
  }

  {
    print
  }

  END {
    if (!replaced) {
      print "DIR " dir_style
    }
  }
' "$SOURCE_FILE" \
  | LC_ALL=C sort \
  | dircolors --bourne-shell - \
  > "$tmp_file"

bash -n "$tmp_file"
zsh -n "$tmp_file"

chmod 0644 "$tmp_file"
mv -f -- "$tmp_file" "$TARGET_FILE"

trap - EXIT

printf 'LS_COLORS gerado em %s\n' "$TARGET_FILE"
