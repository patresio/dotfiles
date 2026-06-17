# ==============================================================================
# ALIASES — WSL/Windows
# ==============================================================================

if command -v explorer.exe >/dev/null 2>&1; then
  alias explorer='explorer.exe .'
fi

if command -v clip.exe >/dev/null 2>&1; then
  alias pbcopy='clip.exe'
fi
