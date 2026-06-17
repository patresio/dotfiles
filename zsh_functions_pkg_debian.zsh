# ==============================================================================
# PACOTES — Ubuntu/Debian (apt)
# ==============================================================================

pkg_update() {
  df_sudo apt-get update && df_sudo apt-get upgrade -y && df_sudo apt-get dist-upgrade -y
}

pkg_install() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_install <pacote...>"; return 1; }
  df_sudo apt-get install -y "$@"
}

pkg_remove() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_remove <pacote...>"; return 1; }
  df_sudo apt-get remove --purge -y "$@"
}

pkg_search() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_search <termo>"; return 1; }
  apt-cache search "$*"
}

pkg_info() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_info <pacote>"; return 1; }
  apt-cache policy "$1"
}

pkg_cache_clean() {
  df_sudo apt-get autoremove -y || true
  df_sudo apt-get autoclean -y || true
}

pkg_remove_orphans() {
  df_sudo apt-get autoremove -y
}
