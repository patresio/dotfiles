#!/usr/bin/env bash
# =============================================================================
# bootstrap/components.sh — Resolução e validação de componentes
# =============================================================================
# Depende de: detect.sh, profiles.sh
# Exports:
#   COMPONENT_FINAL    — array final de componentes sem duplicatas
#   COMPONENT_GRAPHICAL — array de componentes gráficos no perfil
#   COMPONENT_STEPS    — associative array componente→etapas
# =============================================================================

# Mapeamento componente → etapas legadas do install.sh
# Cada etapa é um nome de função que pode ser chamada
declare -gA COMPONENT_STEPS=(
  [zsh]="install_zinit apply_dotfiles optimize_zsh maybe_set_default_shell generate_ls_colors"
  [git]="configure_git"
  [zsh-autocomplete]=""
  [fzf-tab]=""
  [trash-cli]=""
  [starship]=""
  [fzf]="install_tmux_helpers"
  [eza]="install_eza"
  [tmux]="install_tmux_helpers install_tmux_plugins"
  [mise]="install_mise ensure_cargo install_cargo_tools"
  [zoxide]=""
  [direnv]=""
  [ai]="install_ai_clis"
  [nvim]="sync_neovim_plugins"
  [alacritty]="install_alacritty"
  [ghostty]=""
  [lazygit]=""
  [scripts]=""
  [wsl-extras]=""
  [atuin]="install_atuin"
  [gh]="install_gh"
  [gh-dash]="install_gh_dash"
  [herdr]="install_herdr"
  [tools]="install_extra_tools"
  [television]="install_television"
  [yazi]="install_yazi"
  [wiremix]="install_wiremix"
  [lazyjournal]="install_lazyjournal"
  [lazysql]="install_lazysql"
  [wrkflw]="install_wrkflw"
  [sesh]="install_sesh"
  [worktrunk]="install_worktrunk"
  [workmux]="install_workmux"
  [ghgrab]="install_ghgrab"
  [clin]="install_clin"
  [pi]="install_pi"
  [omp]="install_omp install_pi_omp_9router_ext"
)

# Inicializa arrays de componentes
# Args: nenhuma
components_init() {
  COMPONENT_FINAL=()
  COMPONENT_GRAPHICAL=()
}

# Resolve componentes do perfil, valida e produz lista final
# Args: PROFILE_COMPONENTS (array global do profiles.sh)
# Popula: COMPONENT_FINAL, COMPONENT_GRAPHICAL
components_resolve() {
  components_init

  local comp
  for comp in "${PROFILE_COMPONENTS[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue

    # Verificar se componente existe no manifesto
    if ! _component_exists "$comp"; then
      ui_error "Componente desconhecido: $comp"
      return 1
    fi

    # Verificar se é gráfico e perfil não suporta
    if _component_is_graphical "$comp"; then
      if [[ "$DETECT_GUI" == "false" && "$PROFILE_NAME" != "desktop" ]]; then
        ui_warn "Componente gráfico '$comp' pulado (perfil=$PROFILE_NAME, GUI=$DETECT_GUI)"
        continue
      fi
      COMPONENT_GRAPHICAL+=("$comp")
    fi

    COMPONENT_FINAL+=("$comp")
  done

  # Eliminar duplicatas mantendo ordem
  local -A seen
  local deduped=()
  for comp in "${COMPONENT_FINAL[@]}"; do
    [[ -n "${seen[$comp]:-}" ]] && continue
    seen["$comp"]=1
    deduped+=("$comp")
  done
  COMPONENT_FINAL=("${deduped[@]}")

  return 0
}

# Verifica se componente existe no manifesto
_component_exists() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    local cname="${comp%%|*}"
    [[ "$cname" == "$name" ]] && return 0
  done
  return 1
}

# Retorna se componente é gráfico
_component_is_graphical() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    IFS='|' read -r _cname _cdesc _ccat _cgui <<< "$comp"
    if [[ "$_cname" == "$name" ]]; then
      [[ "$_cgui" == "true" ]]
      return $?
    fi
  done
  return 1
}

# Retorna etapas de um componente
# Args: $1 = nome do componente
component_steps() {
  local name="${1:?}"
  echo "${COMPONENT_STEPS[$name]:-}"
}

# Retorna quantidade de componentes
components_count() {
  echo "${#COMPONENT_FINAL[@]}"
}

# Retorna se um componente está ativo
# Args: $1 = nome do componente
component_is_active() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_FINAL[@]}"; do
    [[ "$comp" == "$name" ]] && return 0
  done
  return 1
}

# Retorna se um componente é opcional (pode falhar sem abortar)
# Args: $1 = nome do componente
component_is_optional() {
  local name="${1:?}"
  # Verificar estratégia no manifesto
  while IFS= read -r line; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// /}" ]] && continue
    IFS='|' read -r platform p_component strategy packages <<< "$line"
    p_component="${p_component// /}"
    strategy="${strategy// /}"
    if [[ "$p_component" == "$name" && "$strategy" == "optional" ]]; then
      return 0
    fi
  done < "$PACKAGES_FILE"
  return 1
}

# Lista componentes ativos como string separada por vírgula
components_list_active() {
  local IFS=','
  echo "${COMPONENT_FINAL[*]}"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  source "$ROOT/bootstrap/detect.sh"
  detect_load > /dev/null 2>&1
  source "$ROOT/bootstrap/profiles.sh"
  profiles_load "$ROOT"
  source "$ROOT/bootstrap/ui.sh"

  profiles_resolve "desktop" > /dev/null 2>&1
  components_resolve
  echo "Componentes ativos: $(components_list_active)"
  echo "Gráficos: ${COMPONENT_GRAPHICAL[*]:-nenhum}"
fi
