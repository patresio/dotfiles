# ==============================================================================
# PACOTES — openSUSE/SLE (zypper)
# ==============================================================================

pkg_update() {
  df_sudo zypper --non-interactive refresh && df_sudo zypper --non-interactive update
}

pkg_install() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_install <pacote...>"; return 1; }
  df_sudo zypper --non-interactive install "$@"
}

pkg_remove() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_remove <pacote...>"; return 1; }
  df_sudo zypper --non-interactive remove "$@"
}

pkg_search() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_search <termo>"; return 1; }
  zypper search "$*"
}

pkg_info() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_info <pacote>"; return 1; }
  zypper info "$1"
}

pkg_cache_clean() {
  df_sudo zypper --non-interactive clean --all || true
}

pkg_remove_orphans() {
  echo "No openSUSE, revise orfaos com: zypper packages --orphaned"
}
