# ==============================================================================
# LOADER DE FUNCOES — common + perfil de distro
# ==============================================================================

_df_source_functions_file() {
  local base="$1"

  if [[ -f "$HOME/.${base}" ]]; then
    # shellcheck disable=SC1090
    source "$HOME/.${base}"
    return 0
  fi

  if [[ -f "$HOME/minhas_configs_zsh/${base}.zsh" ]]; then
    # shellcheck disable=SC1091
    source "$HOME/minhas_configs_zsh/${base}.zsh"
    return 0
  fi

  return 1
}

_df_source_functions_file "zsh_functions_common" || true

case "${DOTFILES_DISTRO_PROFILE:-generic}" in
  arch)
    _df_source_functions_file "zsh_functions_arch" || true
    ;;
  debian)
    _df_source_functions_file "zsh_functions_debian" || true
    ;;
  fedora)
    _df_source_functions_file "zsh_functions_fedora" || true
    ;;
  suse)
    _df_source_functions_file "zsh_functions_suse" || true
    ;;
  *)
    ;;
esac
