#!/usr/bin/env bash
# =============================================================================
# bootstrap/packages.sh — Resolução de pacotes por plataforma e componente
# =============================================================================
# Depende de: detect.sh, components.sh
# Exports:
#   PACKAGES_TO_INSTALL  — array de pacotes nativos a instalar
#   PACKAGES_BY_COMPONENT — associative array componente→pacotes
#   PACKAGES_SCRIPTS     — array de ferramentas via official-script
#   PACKAGES_DISABLED    — array de componentes desabilitados
#   PACKAGES_SKIPPED     — array de pacotes pulados (não disponíveis)
# =============================================================================

declare -ga PACKAGES_TO_INSTALL=()
declare -gA PACKAGES_BY_COMPONENT=()
declare -ga PACKAGES_SCRIPTS=()
declare -ga PACKAGES_DISABLED=()
declare -ga PACKAGES_SKIPPED=()

# Carrega manifesto de pacotes
# Args: $1 = DOTFILES_ROOT
packages_load() {
  local root="${1:?packages_load requer DOTFILES_ROOT}"
  local pkgs_file="$root/manifests/packages.conf"

  if [[ ! -f "$pkgs_file" ]]; then
    ui_error "Manifesto de pacotes não encontrado: $pkgs_file"
    return 1
  fi

  PACKAGES_FILE="$pkgs_file"
}

# Resolve pacotes para todos os componentes ativos
# Args: COMPONENT_FINAL (array global), DETECT_PLATFORM (detect.sh)
# Popula: PACKAGES_TO_INSTALL, PACKAGES_BY_COMPONENT, PACKAGES_SCRIPTS, PACKAGES_DISABLED
packages_resolve() {
  PACKAGES_TO_INSTALL=()
  PACKAGES_SCRIPTS=()
  PACKAGES_DISABLED=()
  PACKAGES_SKIPPED=()
  local -A all_packages=()

  local comp
  for comp in "${COMPONENT_FINAL[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue

    local comp_packages=()
    local comp_strategy=""

    # Buscar entradas que correspondem a este componente
    # 1. Entradas 'all' para o componente
    # 2. Entradas específicas da plataforma para o componente
    while IFS= read -r line; do
      [[ "$line" =~ ^[[:space:]]*# ]] && continue
      [[ -z "${line// /}" ]] && continue

      IFS='|' read -r platform p_component strategy packages <<< "$line"
      platform="${platform// /}"
      p_component="${p_component// /}"
      strategy="${strategy// /}"

      # Só processar este componente
      [[ "$p_component" != "$comp" ]] && continue

      # Só processar plataforma 'all' ou a plataforma detectada
      if [[ "$platform" != "all" && "$platform" != "$DETECT_PLATFORM" ]]; then
        continue
      fi

      # Se já temos uma entrada mais específica (plataforma), ignorar 'all'
      if [[ "$platform" == "all" && -n "$comp_strategy" ]]; then
        continue
      fi

      comp_strategy="$strategy"

      case "$strategy" in
        native)
          # Adicionar pacotes
          for pkg in $packages; do
            pkg="${pkg// /}"
            [[ -z "$pkg" ]] && continue
            comp_packages+=("$pkg")
          done
          ;;
        official-script|github-release|source)
          # Ferramentas instaladas por script oficial
          PACKAGES_SCRIPTS+=("$comp")
          ;;
        optional)
          # Opcional: tentar instalar mas não falhar
          for pkg in $packages; do
            pkg="${pkg// /}"
            [[ -z "$pkg" ]] && continue
            comp_packages+=("$pkg")
          done
          ;;
        disabled)
          # Desabilitado: não instalar
          PACKAGES_DISABLED+=("$comp")
          ;;
        builtin)
          # Interno: não precisa de pacote
          ;;
        *)
          ui_warn "Estratégia desconhecida: $strategy para $comp"
          ;;
      esac
    done < "$PACKAGES_FILE"

    # Registrar pacotes do componente
    if [[ ${#comp_packages[@]} -gt 0 ]]; then
      PACKAGES_BY_COMPONENT["$comp"]="${comp_packages[*]}"
      # Adicionar à lista global, deduplicando
      for pkg in "${comp_packages[@]}"; do
        [[ -z "${all_packages[$pkg]:-}" ]] && {
          all_packages["$pkg"]=1
          PACKAGES_TO_INSTALL+=("$pkg")
        }
      done
    fi
  done
}

# Retorna pacotes de um componente
# Args: $1 = nome do componente
component_packages() {
  local name="${1:?}"
  echo "${PACKAGES_BY_COMPONENT[$name]:-}"
}

# Retorna pacotes de um componente como array
component_packages_array() {
  local name="${1:?}"
  local raw="${PACKAGES_BY_COMPONENT[$name]:-}"
  echo "$raw"
}

# Retorna quantidade total de pacotes a instalar
packages_count() {
  echo "${#PACKAGES_TO_INSTALL[@]}"
}

# Retorna se um componente tem pacotes nativos
component_has_packages() {
  local name="${1:?}"
  [[ -n "${PACKAGES_BY_COMPONENT[$name]:-}" ]]
}

# Retorna lista de pacotes como string
packages_list() {
  local IFS=','
  echo "${PACKAGES_TO_INSTALL[*]}"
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

  profiles_resolve "desktop" > /dev/null 2>&1
  components_resolve
  packages_load "$ROOT"
  packages_resolve

  echo "Platform: $DETECT_PLATFORM"
  echo "Pacotes (${#PACKAGES_TO_INSTALL[@]}): $(packages_list)"
  echo "Scripts: ${PACKAGES_SCRIPTS[*]:-nenhum}"
  echo "Desabilitados: ${PACKAGES_DISABLED[*]:-nenhum}"
fi
