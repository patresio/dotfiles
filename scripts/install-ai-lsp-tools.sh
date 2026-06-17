#!/usr/bin/env bash
set -euo pipefail

echo "==> Installing base packages"

if command -v pacman >/dev/null 2>&1; then
  sudo pacman -S --needed nodejs npm python python-pipx
elif command -v apt >/dev/null 2>&1; then
  sudo apt update
  sudo apt install -y nodejs npm python3 python3-pip pipx
else
  echo "ERROR: Unsupported package manager. Install nodejs, npm, python and pipx manually."
  exit 1
fi

echo
echo "==> Installing Language Servers with npm"

npm install -g \
  pyright \
  typescript \
  typescript-language-server \
  vscode-langservers-extracted \
  @tailwindcss/language-server \
  yaml-language-server \
  dockerfile-language-server-nodejs \
  bash-language-server

echo
echo "==> Validating installed LSPs"

check_cmd() {

  local cmd="$1"
  if command -v "$cmd" >/dev/null 2>&1; then
    echo "OK: $cmd -> $(command -v "$cmd")"

  else
    echo "MISSING: $cmd"
  fi
}

check_cmd pyright
check_cmd typescript-language-server
check_cmd vscode-json-language-server
check_cmd vscode-html-language-server
check_cmd vscode-css-language-server
check_cmd tailwindcss-language-server
check_cmd yaml-language-server

check_cmd docker-langserver
check_cmd bash-language-server

echo
echo "==> Done"
echo

echo "OpenCode should show:"
echo "  LSPs will activate as files are read"
echo

echo "If needed, set in ~/.config/opencode/opencode.json:"
echo '  "lsp": true'
