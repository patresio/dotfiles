#!/usr/bin/env bash
# =============================================================================
# bootstrap/detect.sh — Detecção de plataforma, variante, WSL, GUI, arquitetura
# =============================================================================
# Exports (todas as variáveis são read-only após load):
#   DETECT_PLATFORM     — arch | debian | fedora | suse | unknown
#   DETECT_VARIANT      — nome da distro (cachyos, ubuntu, fedora, etc)
#   DETECT_PLATFORM_LIKE — ID_LIKE do /etc/os-release
#   DETECT_ARCH         — x86_64 | aarch64 | armv7l | etc
#   DETECT_WSL          — true | false
#   DETECT_GUI          — true | false
#   DETECT_PKG_MANAGER  — yay | pacman | apt | dnf | zypper | none
#   DETECT_SUDO         — sudo | (vazio)
#   DETECT_IS_ROOT      — true | false
#   DETECT_COLOR        — true | false (suporte a ANSI)
# =============================================================================

detect_load() {
  # Evitar reload
  [[ "${DETECT_LOADED:-}" == "1" ]] && return 0
  DETECT_LOADED=1

  # --- OS release ---
  local os_id="" os_id_like="" os_name="" os_version=""
  if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    source /etc/os-release
    os_id="${ID:-unknown}"
    os_id_like="${ID_LIKE:-}"
    os_name="${NAME:-unknown}"
    os_version="${VERSION_ID:-}"
  fi

  # --- Plataforma ---
  DETECT_PLATFORM="unknown"
  DETECT_VARIANT="$os_id"
  DETECT_PLATFORM_LIKE="$os_id_like"

  case "$os_id" in
    fedora|rhel|centos|rocky|alma)
      DETECT_PLATFORM="fedora"
      ;;
    arch|manjaro|endeavouros|garuda|cachyos)
      DETECT_PLATFORM="arch"
      ;;
    debian|ubuntu|pop|linuxmint|zorin|elementary|kali)
      DETECT_PLATFORM="debian"
      ;;
    opensuse*|suse|sles)
      DETECT_PLATFORM="suse"
      ;;
    *)
      # Tentar detectar via ID_LIKE
      case "$os_id_like" in
        *fedora*)  DETECT_PLATFORM="fedora" ;;
        *arch*)    DETECT_PLATFORM="arch" ;;
        *debian*)  DETECT_PLATFORM="debian" ;;
        *suse*)    DETECT_PLATFORM="suse" ;;
        *)
          # Último recurso: verificar ferramentas
          if command -v pacman >/dev/null 2>&1; then
            DETECT_PLATFORM="arch"
          elif command -v apt-get >/dev/null 2>&1; then
            DETECT_PLATFORM="debian"
          elif command -v dnf >/dev/null 2>&1; then
            DETECT_PLATFORM="fedora"
          elif command -v zypper >/dev/null 2>&1; then
            DETECT_PLATFORM="suse"
          fi
          ;;
      esac
      ;;
  esac

  # --- Arquitetura ---
  DETECT_ARCH="$(uname -m 2>/dev/null || echo unknown)"

  # --- WSL ---
  DETECT_WSL=false
  if grep -qi microsoft /proc/version 2>/dev/null; then
    DETECT_WSL=true
  fi

  # --- GUI ---
  DETECT_GUI=false
  if [[ -n "${DISPLAY:-}" || -n "${WAYLAND_DISPLAY:-}" ]]; then
    DETECT_GUI=true
  fi

  # --- Root ---
  DETECT_IS_ROOT=false
  DETECT_SUDO=""
  if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
    DETECT_IS_ROOT=true
  else
    if command -v sudo >/dev/null 2>&1; then
      DETECT_SUDO="sudo"
    fi
  fi

  # --- Package manager ---
  DETECT_PKG_MANAGER="none"
  if command -v yay >/dev/null 2>&1; then
    DETECT_PKG_MANAGER="yay"
  elif command -v pacman >/dev/null 2>&1; then
    DETECT_PKG_MANAGER="pacman"
  elif command -v apt-get >/dev/null 2>&1; then
    DETECT_PKG_MANAGER="apt"
  elif command -v dnf >/dev/null 2>&1; then
    DETECT_PKG_MANAGER="dnf"
  elif command -v zypper >/dev/null 2>&1; then
    DETECT_PKG_MANAGER="zypper"
  fi

  # --- Color support ---
  DETECT_COLOR=false
  if [[ -t 1 ]] && command -v tput >/dev/null 2>&1; then
    local colors
    colors=$(tput colors 2>/dev/null || echo 0)
    if [[ "$colors" -ge 8 ]]; then
      DETECT_COLOR=true
    fi
  fi

  # Exportar (read-only)
  export DETECT_PLATFORM DETECT_VARIANT DETECT_PLATFORM_LIKE DETECT_ARCH
  export DETECT_WSL DETECT_GUI DETECT_PKG_MANAGER DETECT_SUDO
  export DETECT_IS_ROOT DETECT_COLOR
}

# Permite source ou execução direta
if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  detect_load
  echo "platform=$DETECT_PLATFORM"
  echo "variant=$DETECT_VARIANT"
  echo "arch=$DETECT_ARCH"
  echo "wsl=$DETECT_WSL"
  echo "gui=$DETECT_GUI"
  echo "pkg=$DETECT_PKG_MANAGER"
  echo "color=$DETECT_COLOR"
fi
