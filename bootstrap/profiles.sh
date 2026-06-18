#!/usr/bin/env bash
# =============================================================================
# bootstrap/profiles.sh — Validação e resolução de perfis e componentes
# =============================================================================
# Exports:
#   PROFILE_NAME         — nome do perfil selecionado
#   PROFILE_COMPONENTS   — array de componentes do perfil
#   COMPONENT_LIST       — todos os componentes declarados (component|desc|cat|gui)
# =============================================================================

# Carrega manifestos a partir da raiz do repositório
# Args: $1 = DOTFILES_ROOT
profiles_load() {
  local root="${1:?profiles_load requer DOTFILES_ROOT}"

  # --- Components ---
  COMPONENTS_FILE="$root/manifests/components.conf"
  PROFILES_FILE="$root/manifests/profiles.conf"

  if [[ ! -f "$COMPONENTS_FILE" ]]; then
    echo "ERRO: Manifesto de componentes não encontrado: $COMPONENTS_FILE" >&2
    return 1
  fi
  if [[ ! -f "$PROFILES_FILE" ]]; then
    echo "ERRO: Manifesto de perfis não encontrado: $PROFILES_FILE" >&2
    return 1
  fi

  # Ler componentes em array global
  # Formato: component|description|category|graphical
  COMPONENT_LIST=()
  while IFS= read -r line; do
    # Pular comentários e linhas vazias
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// /}" ]] && continue
    COMPONENT_LIST+=("$line")
  done < "$COMPONENTS_FILE"

  # Ler perfis em associative array global
  declare -gA PROFILES_MAP
  while IFS= read -r line; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// /}" ]] && continue
    local profile="${line%%|*}"
    local components="${line#*|}"
    PROFILES_MAP["$profile"]="$components"
  done < "$PROFILES_FILE"

  # Alias: workstation → desktop (com aviso de depreciação)
  if [[ -n "${PROFILES_MAP[workstation]:-}" ]]; then
    PROFILES_MAP[desktop]="${PROFILES_MAP[workstation]}"
    unset 'PROFILES_MAP[workstation]'
  fi
}

# Lista todos os perfis disponíveis
# Args: nenhuma
profiles_list() {
  local profile
  for profile in "${!PROFILES_MAP[@]}"; do
    echo "$profile"
  done | sort
}

# Lista todos os componentes declarados
# Args: nenhuma
components_list() {
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    echo "${comp%%|*}"
  done
}

# Retorna descrição de um componente
# Args: $1 = nome do componente
component_description() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    local cname="${comp%%|*}"
    if [[ "$cname" == "$name" ]]; then
      local rest="${comp#*|}"
      echo "${rest%%|*}"
      return 0
    fi
  done
  return 1
}

# Retorna categoria de um componente
# Args: $1 = nome do componente
component_category() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    local fields
    IFS='|' read -r _cname _cdesc _ccat _cgui <<< "$comp"
    if [[ "$_cname" == "$name" ]]; then
      echo "$_ccat"
      return 0
    fi
  done
  return 1
}

# Retorna se um componente é gráfico
# Args: $1 = nome do componente
component_is_graphical() {
  local name="${1:?}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    local fields
    IFS='|' read -r _cname _cdesc _ccat _cgui <<< "$comp"
    if [[ "$_cname" == "$name" ]]; then
      [[ "$_cgui" == "true" ]]
      return $?
    fi
  done
  return 1
}

# Valida um perfil e retorna seus componentes como array
# Args: $1 = nome do perfil
# Retorna: 0=ok, 1=perfil não existe
# Popula: PROFILE_NAME, PROFILE_COMPONENTS (array)
profiles_resolve() {
  local name="${1:?profiles_resolve requer nome do perfil}"

  # Normalizar: workstation → desktop
  if [[ "$name" == "workstation" ]]; then
    echo "AVISO: perfil 'workstation' está obsoleto. Use 'desktop'." >&2
    name="desktop"
  fi

  local raw="${PROFILES_MAP[$name]:-}"
  if [[ -z "$raw" ]]; then
    echo "ERRO: Perfil desconhecido: $name" >&2
    echo "Perfis disponíveis: $(profiles_list | tr '\n' ', ')" >&2
    return 1
  fi

  PROFILE_NAME="$name"
  PROFILE_COMPONENTS=()

  IFS=',' read -ra PROFILE_COMPONENTS <<< "$raw"

  # Validar que todos os componentes existem
  local comp
  for comp in "${PROFILE_COMPONENTS[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue
    local found=false
    local declared
    for declared in "${COMPONENT_LIST[@]}"; do
      local dname="${declared%%|*}"
      if [[ "$dname" == "$comp" ]]; then
        found=true
        break
      fi
    done
    if [[ "$found" == false ]]; then
      echo "ERRO: Componente '$comp' não existe em components.conf" >&2
      return 1
    fi
  done

  # Verificar duplicatas
  local -A seen
  for comp in "${PROFILE_COMPONENTS[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue
    if [[ -n "${seen[$comp]:-}" ]]; then
      echo "ERRO: Componente duplicado no perfil '$name': $comp" >&2
      return 1
    fi
    seen["$comp"]=1
  done

  return 0
}

# Conta componentes no perfil atual
profiles_count() {
  local count=0
  local comp
  for comp in "${PROFILE_COMPONENTS[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue
    ((count++))
  done
  echo "$count"
}

# Retorna componentes que NÃO estão no perfil (excluindo gráficos se sem GUI)
# Args: $1 = true|false (tem GUI)
profiles_missing() {
  local has_gui="${1:-false}"
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    IFS='|' read -r _cname _cdesc _ccat _cgui <<< "$comp"
    # Pular wsl-extras se não é WSL
    [[ "$_cname" == "wsl-extras" ]] && continue
    # Pular gráficos se sem GUI
    if [[ "$has_gui" == "false" && "$_cgui" == "true" ]]; then
      continue
    fi
    local in_profile=false
    local p
    for p in "${PROFILE_COMPONENTS[@]}"; do
      p="${p// /}"
      if [[ "$p" == "$_cname" ]]; then
        in_profile=true
        break
      fi
    done
    if [[ "$in_profile" == false ]]; then
      echo "$_cname"
    fi
  done
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  profiles_load "$ROOT"
  echo "=== Perfis ==="
  profiles_list
  echo ""
  echo "=== Componentes ==="
  components_list
fi
