# ==============================================================================
# PACOTES — Arch/Manjaro/Endeavour (yay/pacman)
# ==============================================================================

pkg_update() {
  if command -v yay >/dev/null 2>&1; then
    yay -Syu --devel --timeupdate
  else
    df_sudo pacman -Syu
  fi
}

pkg_install() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_install <pacote...>"; return 1; }
  if command -v yay >/dev/null 2>&1; then
    yay -S --needed "$@"
  else
    df_sudo pacman -S --needed "$@"
  fi
}

pkg_remove() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_remove <pacote...>"; return 1; }
  if command -v yay >/dev/null 2>&1; then
    yay -Rns "$@"
  else
    df_sudo pacman -Rns "$@"
  fi
}

pkg_search() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_search <termo>"; return 1; }
  if command -v yay >/dev/null 2>&1; then
    yay -Ss "$*"
  else
    pacman -Ss "$*"
  fi
}

pkg_info() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_info <pacote>"; return 1; }
  if command -v yay >/dev/null 2>&1; then
    yay -Si "$1"
  else
    pacman -Si "$1"
  fi
}

pkg_cache_clean() {
  if command -v yay >/dev/null 2>&1; then
    yay -Sc --noconfirm || true
  else
    df_sudo pacman -Sc --noconfirm || true
  fi
}

pkg_remove_orphans() {
  local orphans
  orphans=$(pacman -Qtdq 2>/dev/null || true)
  if [[ -n "$orphans" ]]; then
    echo "$orphans" | df_sudo pacman -Rns --noconfirm -
  else
    echo "Nenhum pacote orfao encontrado."
  fi
}
