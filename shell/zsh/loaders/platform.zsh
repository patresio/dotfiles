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

# --- Icone do OS para o prompt ------------------------------------------------
# Resolvido UMA VEZ aqui, e consumido pelo Starship via [env_var.DF_OS_ICON].
#
# Por que nao usar o modulo [os] nativo do Starship: ele custa 5-6ms POR PROMPT
# (medido com `starship timings` no Starship 1.26 - foi o modulo mais caro de
# todos, pois a crate os_info faz uma deteccao pesada). Como o sistema
# operacional nao muda no meio da sessao, pagar esse custo a cada Enter e
# desperdicio. Aqui reaproveitamos o /etc/os-release que JA foi lido acima.
#
# Bonus: o modulo [os] do Starship falha SILENCIOSAMENTE se qualquer chave de
# [os.symbols] for invalida (ex.: "OpenSUSE" em vez de "openSUSE") - a tabela
# inteira e descartada sem aviso. Esta abordagem nao tem essa classe de bug.
case "${DOTFILES_DISTRO_ID}" in
  cachyos)                     DF_OS_ICON=$'\uf385' ;;  # logo oficial (Symbols Nerd Font >= 3.4)
  arch)                        DF_OS_ICON=$'\uf303' ;;
  endeavouros)                 DF_OS_ICON=$'\uf322' ;;
  manjaro)                     DF_OS_ICON=$'\uf312' ;;
  artix)                       DF_OS_ICON=$'\uf31f' ;;
  garuda)                      DF_OS_ICON=$'\uf337' ;;
  fedora)                      DF_OS_ICON=$'\uf30a' ;;
  rhel|centos|rocky|almalinux) DF_OS_ICON=$'\uf316' ;;
  debian)                      DF_OS_ICON=$'\uf306' ;;
  ubuntu)                      DF_OS_ICON=$'\uf31c' ;;
  linuxmint)                   DF_OS_ICON=$'\uf30e' ;;
  pop)                         DF_OS_ICON=$'\uf32a' ;;
  kali)                        DF_OS_ICON=$'\uf327' ;;
  raspbian)                    DF_OS_ICON=$'\uf315' ;;
  opensuse*|sles|suse)         DF_OS_ICON=$'\uf314' ;;
  gentoo)                      DF_OS_ICON=$'\uf30d' ;;
  alpine)                      DF_OS_ICON=$'\uf300' ;;
  nixos)                       DF_OS_ICON=$'\uf313' ;;
  void)                        DF_OS_ICON=$'\uf32e' ;;
  darwin|macos)                DF_OS_ICON=$'\uf302' ;;
  *)                           DF_OS_ICON=$'\uf17c' ;;   # Tux generico
esac
# So em SSH: localmente o icone se repetia em todo prompt sem informar nada.
# Remoto, diz em que maquina voce esta. Sem a variavel, o Starship omite o
# modulo [env_var.DF_OS_ICON] sozinho (custo zero).
if [[ -n "${SSH_CONNECTION-}${SSH_TTY-}" ]]; then
  export DF_OS_ICON
else
  unset DF_OS_ICON
fi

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
