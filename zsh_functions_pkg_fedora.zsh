# ==============================================================================
# PACOTES — Fedora/RHEL-like (dnf)
# ==============================================================================

pkg_update() {
  df_sudo dnf upgrade --refresh -y
}

pkg_install() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_install <pacote...>"; return 1; }
  df_sudo dnf install -y "$@"
}

pkg_remove() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_remove <pacote...>"; return 1; }
  df_sudo dnf remove -y "$@"
}

pkg_search() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_search <termo>"; return 1; }
  dnf search "$*"
}

pkg_info() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_info <pacote>"; return 1; }
  dnf info "$1"
}

pkg_cache_clean() {
  df_sudo dnf autoremove -y || true
  df_sudo dnf clean all || true
}

pkg_remove_orphans() {
  df_sudo dnf autoremove -y
}
