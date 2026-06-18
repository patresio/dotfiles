# ==============================================================================
# LOADER DE ALIASES — common + perfil de distro + WSL
# ==============================================================================

_df_source_alias_file() {
  local base="$1"

  if [[ -f "$HOME/.${base}" ]]; then
    # shellcheck disable=SC1090
    source "$HOME/.${base}"
    return 0
  fi

  if [[ -f "$DOTFILES_ROOT/shell/zsh/aliases/${base##zsh_aliases_}.zsh" ]]; then
    # shellcheck disable=SC1091
    source "$DOTFILES_ROOT/shell/zsh/aliases/${base##zsh_aliases_}.zsh"
    return 0
  fi

  if [[ -f "$DOTFILES_ROOT/shell/zsh/aliases/platform/${base##zsh_aliases_}.zsh" ]]; then
    # shellcheck disable=SC1091
    source "$DOTFILES_ROOT/shell/zsh/aliases/platform/${base##zsh_aliases_}.zsh"
    return 0
  fi

  return 1
}

# Common sempre
_df_source_alias_file "zsh_aliases_common" || true

# Perfil de distro (definido em ~/.zsh_functions_platform)
case "${DOTFILES_DISTRO_PROFILE:-generic}" in
  arch)
    _df_source_alias_file "zsh_aliases_arch" || true
    ;;
  debian)
    _df_source_alias_file "zsh_aliases_debian" || true
    ;;
  fedora)
    _df_source_alias_file "zsh_aliases_fedora" || true
    ;;
  suse)
    _df_source_alias_file "zsh_aliases_suse" || true
    ;;
  *)
    # fallback seguro: atalhos de pacotes via wrappers multi-distro
    alias atualiza='pkg_update'
    alias instala='pkg_install'
    alias remove='pkg_remove'
    alias busca='pkg_search'
    alias info='pkg_info'
    alias limpa-yay='pkg_cache_clean'
    alias limpa-pkg='pkg_cache_clean'
    ;;
esac

# WSL opcional
if typeset -f df_is_wsl >/dev/null 2>&1; then
  if df_is_wsl; then
    _df_source_alias_file "zsh_aliases_wsl" || true
  fi
elif grep -qi microsoft /proc/version 2>/dev/null; then
  _df_source_alias_file "zsh_aliases_wsl" || true
fi
