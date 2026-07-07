#!/usr/bin/env bash
# =============================================================================
# bootstrap/ui.sh — Banner, menus, confirmações, helpers de UI
# =============================================================================
# Depende de: detect.sh (DETECT_COLOR, DETECT_PLATFORM, etc)
#             profiles.sh (PROFILE_NAME, PROFILE_COMPONENTS, etc)
# =============================================================================

# --- Cores (ANSI only, sem gum/fzf) ---
_ui_init_colors() {
  if [[ "${DETECT_COLOR:-false}" == "true" ]]; then
    _UI_BOLD='\033[1m'
    _UI_DIM='\033[2m'
    _UI_RESET='\033[0m'
    _UI_GREEN='\033[32m'
    _UI_YELLOW='\033[33m'
    _UI_RED='\033[31m'
    _UI_CYAN='\033[36m'
    _UI_BLUE='\033[34m'
    _UI_GREEN_NEON='\033[38;5;46m'
    _UI_PURPLE='\033[38;5;141m'
    _UI_MAGENTA='\033[38;5;201m'
  else
    _UI_BOLD='' _UI_DIM='' _UI_RESET=''
    _UI_GREEN='' _UI_YELLOW='' _UI_RED='' _UI_CYAN='' _UI_BLUE=''
    _UI_GREEN_NEON='' _UI_PURPLE='' _UI_MAGENTA=''
  fi
}

# --- Banner ASCII art ---
ui_banner() {
  _ui_init_colors
  local version=""
  if [[ -n "${DOTFILES_VERSION:-}" ]]; then
    version=" v${DOTFILES_VERSION}"
  fi
  local git_info=""
  if command -v git >/dev/null 2>&1 && [[ -d "${DOTFILES_ROOT:-}/.git" ]]; then
    local sha
    sha=$(git -C "${DOTFILES_ROOT}" rev-parse --short HEAD 2>/dev/null || true)
    [[ -n "$sha" ]] && git_info=" ($sha)"
  fi

  printf "${_UI_CYAN}${_UI_BOLD}"
  cat <<'BANNER'
    ____             _           __  __  __      _
   / __ \____  _____(_)_________/ /_/ /_/ /_    (_)___
  / /_/ / __ \/ ___/ / ___/ ___/ __/ __/ __ \  / / __ \
 / ____/ /_/ (__  ) (__  |__  ) /_/ /_/ / / / / / / / /
/_/    \____/____/_/____/____/\__/\__/_/ /_/_/_/_/ /_/
BANNER
  printf "${_UI_RESET}"

  printf "${_UI_DIM}patrese dotfiles${version}${git_info}${_UI_RESET}\n"
}

# --- Info do sistema ---
ui_system_info() {
  _ui_init_colors
  local wsl_label=""
  [[ "${DETECT_WSL:-false}" == "true" ]] && wsl_label=" [WSL]"
  local gui_label=""
  [[ "${DETECT_GUI:-false}" == "true" ]] && gui_label=" [GUI]"

  printf "${_UI_DIM}"
  printf "  Platform: %-10s  Arch: %-10s%s%s\n" \
    "${DETECT_PLATFORM:-unknown}" "${DETECT_ARCH:-unknown}" "$wsl_label" "$gui_label"
  printf "  Variant:  %-20s  Pkg: %s\n" \
    "${DETECT_VARIANT:-unknown}" "${DETECT_PKG_MANAGER:-none}"
  printf "${_UI_RESET}"
}

# --- Resumo do perfil selecionado ---
ui_profile_summary() {
  _ui_init_colors
  local count
  count=$(profiles_count)
  printf "${_UI_GREEN}${_UI_BOLD}  Perfil:${_UI_RESET} ${_UI_BOLD}%s${_UI_RESET} " "${PROFILE_NAME:-nenhum}"
  printf "${_UI_DIM}(%d componentes)${_UI_RESET}\n" "${count:-0}"

  # Listar componentes com cores por categoria
  local comp
  for comp in "${PROFILE_COMPONENTS[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue
    local desc cat gui
    desc=$(component_description "$comp" 2>/dev/null || echo "?")
    cat=$(component_category "$comp" 2>/dev/null || echo "core")
    gui=$(component_is_graphical "$comp" 2>/dev/null && echo "true" || echo "false")

    local cat_color="$_UI_BLUE"
    case "$cat" in
      terminal) cat_color="$_UI_CYAN" ;;
      editor)   cat_color="$_UI_GREEN" ;;
      ai)       cat_color="$_UI_YELLOW" ;;
      extra)    cat_color="$_UI_DIM" ;;
    esac

    local gui_label=""
    [[ "$gui" == "true" ]] && gui_label=" ${_UI_YELLOW}[GUI]${_UI_RESET}"

    printf "    ${cat_color}%-12s${_UI_RESET} %s%s\n" "[$cat]" "$desc" "$gui_label"
  done
}

# --- Menu interativo de perfil ---
# Args: $1..n = nomes dos perfis disponíveis
# Retorna: PROFILE_NAME selecionado via variável global
ui_select_profile() {
  local profiles=("$@")
  [[ ${#profiles[@]} -eq 0 ]] && { echo "ERRO: Nenhum perfil disponível" >&2; return 1; }

  _ui_init_colors

  # Se não é TTY, bloquear — não pode mostrar menu
  if [[ ! -t 0 ]]; then
    printf "${_UI_RED}ERRO:${_UI_RESET} Modo não-interativo requer --profile.\n" >&2
    printf "Uso: ./install.sh --profile <perfil>\n" >&2
    printf "Perfis disponíveis: %s\n" "$(IFS=', '; echo "${profiles[*]}")" >&2
    return 1
  fi

  echo ""
  printf "${_UI_BOLD}Selecione um perfil:${_UI_RESET}\n\n"

  local i=1
  local p
  for p in "${profiles[@]}"; do
    local comps=""
    if [[ -n "${PROFILES_MAP[$p]:-}" ]]; then
      comps="${PROFILES_MAP[$p]}"
    fi
    printf "  ${_UI_CYAN}%d)${_UI_RESET} ${_UI_BOLD}%-12s${_UI_RESET} ${_UI_DIM}%s${_UI_RESET}\n" \
      "$i" "$p" "$comps"
    ((i++))
  done

  echo ""
  printf "${_UI_DIM}  Perfil(s): %d-%d${_UI_RESET}\n" 1 "${#profiles[@]}"
  echo ""

  # Seleção numérica via printf — sem gum, sem fzf
  local choice=""
  while true; do
    printf "  Opção [1-%d]: " "${#profiles[@]}"
    read -r choice </dev/tty 2>/dev/null || { echo ""; return 1; }

    # Validar: número entre 1 e ${#profiles[@]}
    if [[ "$choice" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= ${#profiles[@]} )); then
      PROFILE_NAME="${profiles[$((choice - 1))]}"
      break
    fi

    printf "${_UI_RED}  Opção inválida.${_UI_RESET}\n"
  done

  echo ""
  return 0
}

# --- Confirmação sim/não ---
# Args: $1 = mensagem
# Retorna: 0=sim, 1=não
# Em modo --yes: sempre retorna 0
ui_confirm() {
  local msg="${1:?ui_confirm requer mensagem}"
  local force="${CLI_YES:-false}"

  if [[ "$force" == "true" ]]; then
    return 0
  fi

  if [[ ! -t 0 ]]; then
    return 0
  fi

  _ui_init_colors
  printf "${_UI_YELLOW}  %s [S/n]: ${_UI_RESET}" "$msg"
  local answer=""
  read -r answer </dev/tty 2>/dev/null || answer=""
  case "${answer,,}" in
    s|sim|y|yes|"") return 0 ;;
    *) return 1 ;;
  esac
}

# --- Mensagens ---
ui_info()    { _ui_init_colors; printf "${_UI_CYAN}  -> %s${_UI_RESET}\n" "$1"; }
ui_ok()      { _ui_init_colors; printf "${_UI_GREEN}  ✓ %s${_UI_RESET}\n" "$1"; }
ui_warn()    { _ui_init_colors; printf "${_UI_YELLOW}  ⚠ %s${_UI_RESET}\n" "$1"; }
ui_error()   { _ui_init_colors; printf "${_UI_RED}  ✗ %s${_UI_RESET}\n" "$1" >&2; }
ui_step()    { _ui_init_colors; printf "\n${_UI_BOLD}${_UI_BLUE}[%s]${_UI_RESET}\n" "$1"; }

# --- Cyberpunk Log Tags ---
ui_ok_tag()  { _ui_init_colors; printf "${_UI_GREEN_NEON}  [  OK  ] %s${_UI_RESET}\n" "$1"; }
ui_apex()    { _ui_init_colors; printf "${_UI_CYAN}  [ APEX ] %s${_UI_RESET}\n" "$1"; }
ui_rig()     { _ui_init_colors; printf "${_UI_PURPLE}  [ RIG  ] %s${_UI_RESET}\n" "$1"; }
ui_skip()    { _ui_init_colors; printf "${_UI_YELLOW}  [ SKIP ] %s${_UI_RESET}\n" "$1"; }
ui_pit()     { _ui_init_colors; printf "${_UI_MAGENTA}  [ PIT  ] %s${_UI_RESET}\n" "$1"; }
ui_fail()    { _ui_init_colors; printf "${_UI_RED}  [ FAIL ] %s${_UI_RESET}\n" "$1" >&2; }

# --- Linha separadora ---
ui_separator() {
  _ui_init_colors
  printf "${_UI_DIM}%s${_UI_RESET}\n" "$(printf '%.0s─' {1..60})"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  DETECT_COLOR=true DETECT_PLATFORM=arch DETECT_VARIANT=cachyos DETECT_ARCH=x86_64 DETECT_WSL=false DETECT_GUI=true DETECT_PKG_MANAGER=yay
  DETECT_VERSION="0.1.0"
  DOTFILES_VERSION="0.1.0"
  _ui_init_colors
  ui_banner
  ui_system_info
  echo ""
  ui_separator
  echo ""
  ui_info "Teste de mensagem"
  ui_ok "Tudo certo"
  ui_warn "Atenção"
  ui_error "Erro"
fi
