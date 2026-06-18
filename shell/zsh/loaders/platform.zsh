# ==============================================================================
# PLATAFORMA / DISTRO COMPAT
# Detecta distro, expõe helpers e carrega funcoes de pacote por perfil.
# ==============================================================================

# Evita redefinir se ja carregado
if [[ -n "${DOTFILES_PLATFORM_LOADED:-}" ]]; then
  return
fi
export DOTFILES_PLATFORM_LOADED=1

# --- Detect distro -------------------------------------------------------------
export DOTFILES_DISTRO_ID="unknown"
export DOTFILES_DISTRO_LIKE=""
export DOTFILES_PKG_MANAGER="none"
export DOTFILES_DISTRO_PROFILE="generic"

if [[ -f /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  export DOTFILES_DISTRO_ID="${ID:-unknown}"
  export DOTFILES_DISTRO_LIKE="${ID_LIKE:-}"
fi

if command -v yay >/dev/null 2>&1; then
  export DOTFILES_PKG_MANAGER="yay"
elif command -v pacman >/dev/null 2>&1; then
  export DOTFILES_PKG_MANAGER="pacman"
elif command -v apt-get >/dev/null 2>&1; then
  export DOTFILES_PKG_MANAGER="apt"
elif command -v dnf >/dev/null 2>&1; then
  export DOTFILES_PKG_MANAGER="dnf"
elif command -v zypper >/dev/null 2>&1; then
  export DOTFILES_PKG_MANAGER="zypper"
fi

case "$DOTFILES_PKG_MANAGER" in
  yay|pacman)
    export DOTFILES_DISTRO_PROFILE="arch"
    ;;
  apt)
    export DOTFILES_DISTRO_PROFILE="debian"
    ;;
  dnf)
    export DOTFILES_DISTRO_PROFILE="fedora"
    ;;
  zypper)
    export DOTFILES_DISTRO_PROFILE="suse"
    ;;
  *)
    export DOTFILES_DISTRO_PROFILE="generic"
    ;;
esac

# --- Helpers ------------------------------------------------------------------
df_has() { command -v "$1" >/dev/null 2>&1; }
df_is_wsl() { grep -qi microsoft /proc/version 2>/dev/null; }

df_sudo() {
  if [[ $EUID -eq 0 ]]; then
    "$@"
  elif df_has sudo; then
    sudo "$@"
  else
    "$@"
  fi
}

# Retorna comando preferido (fd/fdfind, bat/batcat, eza/exa)
df_cmd_fd() {
  if df_has fd; then echo "fd"; elif df_has fdfind; then echo "fdfind"; else echo "find"; fi
}

df_cmd_bat() {
  if df_has bat; then echo "bat"; elif df_has batcat; then echo "batcat"; else echo "cat"; fi
}

df_cmd_ls_tree() {
  if df_has eza; then echo "eza"; elif df_has exa; then echo "exa"; else echo "ls"; fi
}

# --- Loader de funcoes de pacote ----------------------------------------------
_df_source_pkg_file() {
  local fname="$1"

  if [[ -f "$HOME/.${fname}" ]]; then
    # shellcheck disable=SC1090
    source "$HOME/.${fname}"
    return 0
  fi

  local short="${fname##zsh_functions_}"

  if [[ -f "$DOTFILES_ROOT/shell/zsh/functions/packages/${short##pkg_}" ]]; then
    # shellcheck disable=SC1091
    source "$DOTFILES_ROOT/shell/zsh/functions/packages/${short##pkg_}"
    return 0
  fi

  return 1
}

_df_source_pkg_file "zsh_functions_pkg_common.zsh" || true
case "$DOTFILES_DISTRO_PROFILE" in
  arch)
    _df_source_pkg_file "zsh_functions_pkg_arch.zsh" || true
    ;;
  debian)
    _df_source_pkg_file "zsh_functions_pkg_debian.zsh" || true
    ;;
  fedora)
    _df_source_pkg_file "zsh_functions_pkg_fedora.zsh" || true
    ;;
  suse)
    _df_source_pkg_file "zsh_functions_pkg_suse.zsh" || true
    ;;
  *)
    ;;
esac

# --- Clipboard helper ----------------------------------------------------------
copy_clipboard() {
  if df_has wl-copy; then
    cat | wl-copy
  elif df_has xclip; then
    cat | xclip -selection clipboard
  elif df_has pbcopy; then
    cat | pbcopy
  elif df_has clip.exe; then
    cat | clip.exe
  else
    echo "Nenhum utilitario de clipboard encontrado (wl-copy/xclip/pbcopy/clip.exe)."
    return 1
  fi
}
