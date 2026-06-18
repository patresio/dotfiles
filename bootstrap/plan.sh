#!/usr/bin/env bash
# =============================================================================
# bootstrap/plan.sh — Geração de plano de instalação
# =============================================================================
# Depende de: detect.sh, profiles.sh, components.sh, packages.sh
# Exports:
#   PLAN_STEPS     — array de etapas no plano
#   PLAN_WARNINGS  — array de avisos
#   PLAN_BACKUPS   — array de backups necessários
# =============================================================================

declare -ga PLAN_STEPS=()
declare -ga PLAN_WARNINGS=()
declare -ga PLAN_BACKUPS=()

# Gera o plano completo de instalação
# Args: nenhuma (usa variáveis globais)
plan_generate() {
  PLAN_STEPS=()
  PLAN_WARNINGS=()
  PLAN_BACKUPS=()

  # 1. Verificar prerequisitos
  plan_check_prereqs

  # 2. Mapear etapas dos componentes
  plan_map_component_steps

  # 3. Verificar backups necessários
  plan_check_backups

  # 4. Gerar avisos
  plan_generate_warnings
}

# Verifica pré-requisitos do sistema
plan_check_prereqs() {
  # Verificar se DOTFILES_ROOT tem os arquivos necessários
  local required_files=("shell/zsh/zshenv.zsh" "shell/zsh/zshrc.zsh" "VERSION")
  local f
  for f in "${required_files[@]}"; do
    if [[ ! -f "$DOTFILES_ROOT/$f" ]]; then
      PLAN_WARNINGS+=("Arquivo obrigatório não encontrado: $f")
    fi
  done

  # Verificar se o manifesto de pacotes existe
  if [[ ! -f "$DOTFILES_ROOT/manifests/packages.conf" ]]; then
    PLAN_WARNINGS+=("Manifesto de pacotes não encontrado")
  fi
}

# Mapeia etapas dos componentes ativos
plan_map_component_steps() {
  local comp
  for comp in "${COMPONENT_FINAL[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue

    local steps="${COMPONENT_STEPS[$comp]:-}"
    if [[ -n "$steps" ]]; then
      for step in $steps; do
        PLAN_STEPS+=("$comp:$step")
      done
    else
      # Componente sem etapas legadas — registrar como etapa own
      PLAN_STEPS+=("$comp:own")
    fi
  done

  # Adicionar etapas obrigatórias (sempre executadas)
  local always_steps=(
    "core:ensure_path_helpers"
    "core:install_packages"
    "core:verify_bootstrap"
    "core:warn_docker_group"
  )
  local s
  for s in "${always_steps[@]}"; do
    PLAN_STEPS+=("$s")
  done
}

# Verifica quais arquivos podem ser sobrescritos (backups)
plan_check_backups() {
  local home_files=(
    ".zshenv" ".zshrc" ".zsh_aliases" ".zsh_functions"
    ".tmux.conf" ".config/starship.toml"
  )
  local f
  for f in "${home_files[@]}"; do
    if [[ -f "$HOME/$f" && ! -L "$HOME/$f" ]]; then
      PLAN_BACKUPS+=("$HOME/$f")
    fi
  done
}

# Gera avisos baseados no perfil e plataforma
plan_generate_warnings() {
  # Aviso para Ghostty em fedora (COPR necessário)
  if component_is_active "ghostty" && [[ "$DETECT_PLATFORM" == "fedora" ]]; then
    PLAN_WARNINGS+=("Ghostty no Fedora requer COPR: dnf copr enable pgdev/ghostty")
  fi

  # Aviso para Ghostty em debian/suse (build from source)
  if component_is_active "ghostty" && [[ "$DETECT_PLATFORM" == "debian" || "$DETECT_PLATFORM" == "suse" ]]; then
    PLAN_WARNINGS+=("Ghostty não está nos repos oficiais desta plataforma. Será necessário build from source.")
  fi

  # Aviso para eza no debian (não está nos repos padrão)
  if [[ "$DETECT_PLATFORM" == "debian" ]] && component_is_active "fzf"; then
    PLAN_WARNINGS+=("eza não está nos repos padrão do Debian. Será instalado via fallback.")
  fi

  # Aviso para zoxide no debian (pode não estar disponível)
  if [[ "$DETECT_PLATFORM" == "debian" ]] && component_is_active "zoxide"; then
    PLAN_WARNINGS+=("zoxide pode não estar disponível nos repos do Debian. Será instalado via fallback.")
  fi

  # Aviso para WSL
  if [[ "$DETECT_WSL" == "true" ]] && ! component_is_active "wsl-extras"; then
    PLAN_WARNINGS+=("Ambiente WSL detectado mas wsl-extras não está no perfil")
  fi

  # Aviso para componente desabilitado
  local disabled
  for disabled in "${PACKAGES_DISABLED[@]}"; do
    PLAN_WARNINGS+=("Componente '$disabled' desabilitado para esta plataforma")
  done
}

# Exibe o plano formatado
plan_show() {
  ui_step "Plano de Instalação"

  # Cabeçalho
  printf "  ${_UI_BOLD}Perfil:${_UI_RESET}      %s\n" "$PROFILE_NAME"
  printf "  ${_UI_BOLD}Plataforma:${_UI_RESET}  %s (%s)\n" "$DETECT_PLATFORM" "$DETECT_VARIANT"
  printf "  ${_UI_BOLD}Arquitetura:${_UI_RESET} %s\n" "$DETECT_ARCH"
  printf "  ${_UI_BOLD}WSL:${_UI_RESET}         %s\n" "$DETECT_WSL"
  printf "  ${_UI_BOLD}GUI:${_UI_RESET}         %s\n" "$DETECT_GUI"
  echo ""

  # Componentes
  ui_separator
  printf "  ${_UI_BOLD}Componentes (${#COMPONENT_FINAL[@]}):${_UI_RESET}\n"
  local comp
  for comp in "${COMPONENT_FINAL[@]}"; do
    local desc
    desc=$(component_description "$comp" 2>/dev/null || echo "$comp")
    local gui_label=""
    if _component_is_graphical "$comp"; then
      gui_label=" ${_UI_YELLOW}[GUI]${_UI_RESET}"
    fi
    printf "    ${_UI_GREEN}✓${_UI_RESET} %-12s %s%s\n" "$comp" "$desc" "$gui_label"
  done
  echo ""

  # Pacotes nativos
  ui_separator
  printf "  ${_UI_BOLD}Pacotes nativos (${#PACKAGES_TO_INSTALL[@]}):${_UI_RESET}\n"
  if [[ ${#PACKAGES_TO_INSTALL[@]} -gt 0 ]]; then
    local pkg_str
    pkg_str=$(packages_list)
    printf "    %s\n" "$pkg_str"
  else
    printf "    ${_UI_DIM}(nenhum)${_UI_RESET}\n"
  fi
  echo ""

  # Ferramentas por script
  if [[ ${#PACKAGES_SCRIPTS[@]} -gt 0 ]]; then
    printf "  ${_UI_BOLD}Instalação via script:${_UI_RESET}\n"
    local script
    for script in "${PACKAGES_SCRIPTS[@]}"; do
      printf "    ${_UI_CYAN}→${_UI_RESET} %s\n" "$script"
    done
    echo ""
  fi

  # Etapas
  ui_separator
  printf "  ${_UI_BOLD}Etapas previstas (${#PLAN_STEPS[@]}):${_UI_RESET}\n"
  local step
  for step in "${PLAN_STEPS[@]}"; do
    local comp_name="${step%%:*}"
    local step_name="${step#*:}"
    if [[ "$step_name" == "own" ]]; then
      printf "    ${_UI_DIM}  %-12s (implementação própria)${_UI_RESET}\n" "$comp_name"
    else
      printf "    ${_UI_CYAN}→${_UI_RESET} %-12s %s\n" "$comp_name" "$step_name"
    fi
  done
  echo ""

  # Backups
  if [[ ${#PLAN_BACKUPS[@]} -gt 0 ]]; then
    printf "  ${_UI_BOLD}Backups necessários:${_UI_RESET}\n"
    local bak
    for bak in "${PLAN_BACKUPS[@]}"; do
      printf "    ${_UI_YELLOW}⚠${_UI_RESET} %s\n" "$bak"
    done
    echo ""
  fi

  # Avisos
  if [[ ${#PLAN_WARNINGS[@]} -gt 0 ]]; then
    printf "  ${_UI_BOLD}Avisos:${_UI_RESET}\n"
    local warn
    for warn in "${PLAN_WARNINGS[@]}"; do
      printf "    ${_UI_YELLOW}⚠${_UI_RESET} %s\n" "$warn"
    done
    echo ""
  fi

  # Componentes desabilitados
  if [[ ${#PACKAGES_DISABLED[@]} -gt 0 ]]; then
    printf "  ${_UI_BOLD}Componentes desabilitados:${_UI_RESET}\n"
    local dis
    for dis in "${PACKAGES_DISABLED[@]}"; do
      printf "    ${_UI_RED}✗${_UI_RESET} %s\n" "$dis"
    done
    echo ""
  fi
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  source "$ROOT/bootstrap/detect.sh"
  detect_load > /dev/null 2>&1
  source "$ROOT/bootstrap/profiles.sh"
  profiles_load "$ROOT"
  source "$ROOT/bootstrap/ui.sh"
  source "$ROOT/bootstrap/components.sh"
  source "$ROOT/bootstrap/packages.sh"
  source "$ROOT/bootstrap/plan.sh"

  profiles_resolve "desktop" > /dev/null 2>&1
  components_resolve
  packages_load "$ROOT"
  packages_resolve
  plan_generate
  plan_show
fi
