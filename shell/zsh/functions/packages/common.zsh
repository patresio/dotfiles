# ==============================================================================
# PACOTES (base comum) — fallback quando distro nao suportada
# ==============================================================================

pkg_manager() {
  echo "${DOTFILES_PKG_MANAGER:-none}"
}

pkg_update() {
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_install() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_install <pacote...>"; return 1; }
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_remove() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_remove <pacote...>"; return 1; }
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_search() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_search <termo>"; return 1; }
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_info() {
  [[ $# -eq 0 ]] && { echo "Uso: pkg_info <pacote>"; return 1; }
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_cache_clean() {
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}

pkg_remove_orphans() {
  echo "Gerenciador de pacotes nao suportado neste sistema."
  return 1
}
