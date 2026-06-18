#!/usr/bin/env bash
# =============================================================================
# bootstrap/cli.sh — Parse de argumentos CLI
# =============================================================================
# Exports (populados pelo parser):
#   CLI_DRY_RUN       — true|false
#   CLI_YES           — true|false
#   CLI_PROFILE       — nome do perfil (vazio = interativo)
#   CLI_LIST          — true|false (listar perfis/componentes)
#   CLI_VERSION       — true|false (mostrar versão)
#   CLI_COMPONENTS    — lista de componentes (overrides para --profile)
#   CLI_SKIP_PACKAGES — true|false
#   CLI_SKIP_CARGO    — true|false
#   CLI_SHOW_HELP     — true|false
# =============================================================================

cli_init() {
  CLI_DRY_RUN=false
  CLI_YES=false
  CLI_PROFILE=""
  CLI_LIST=false
  CLI_VERSION=false
  CLI_COMPONENTS=()
  CLI_SKIP_PACKAGES=false
  CLI_SKIP_CARGO=false
  CLI_SHOW_HELP=false
}

cli_help() {
  cat <<'USAGE'
Uso: ./install.sh [opções]

Opções:
  --profile <perfil>    Seleciona perfil (desktop, server, wsl, minimal)
  --list                Lista perfis e componentes disponíveis
  --version             Mostra versão e sai
  --dry-run             Simula sem executar nada
  --dry                 (deprecated) Use --dry-run
  --yes, -y             Não pergunta (modo automático)
  --skip-packages       Não instala pacotes do sistema
  --skip-cargo          Não faz bootstrap nem installs via cargo
  --help, -h            Mostra esta ajuda
USAGE
}

# --- Parser principal ---
# Args: todos os argumentos do script ($@)
cli_parse() {
  cli_init

  local has_profile=false
  local raw_args=("$@")
  local arg_count=$#

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --profile)
        [[ -z "${2:-}" ]] && { ui_error "Opção --profile requer um valor"; cli_help; exit 1; }
        CLI_PROFILE="$2"
        has_profile=true
        shift 2
        ;;
      --list)
        CLI_LIST=true
        shift
        ;;
      --version)
        CLI_VERSION=true
        shift
        ;;
      --dry-run)
        CLI_DRY_RUN=true
        shift
        ;;
      --dry)
        CLI_DRY_RUN=true
        _ui_init_colors 2>/dev/null || true
        printf "${_UI_YELLOW:-}  AVISO: --dry está obsoleto. Use --dry-run.${_UI_RESET:-}\n" >&2
        shift
        ;;
      --yes|-y)
        CLI_YES=true
        shift
        ;;
      --skip-packages)
        CLI_SKIP_PACKAGES=true
        shift
        ;;
      --skip-cargo)
        CLI_SKIP_CARGO=true
        shift
        ;;
      --help|-h)
        CLI_SHOW_HELP=true
        shift
        ;;
      *)
        ui_error "Opção desconhecida: $1"
        cli_help
        exit 1
        ;;
    esac
  done

  # --- Modos especiais (sai imediatamente) ---
  if [[ "$CLI_VERSION" == "true" ]]; then
    echo "${DOTFILES_VERSION:-dev}"
    exit 0
  fi

  if [[ "$CLI_LIST" == "true" ]]; then
    _cli_list
    exit 0
  fi

  if [[ "$CLI_SHOW_HELP" == "true" ]]; then
    cli_help
    exit 0
  fi
}

# --- Listar perfis e componentes ---
_cli_list() {
  echo "Perfis:"
  echo ""
  local sorted_profiles
  sorted_profiles=$(profiles_list)
  while IFS= read -r p; do
    local comps="${PROFILES_MAP[$p]:-}"
    printf "  %-14s %s\n" "$p" "$comps"
  done <<< "$sorted_profiles"

  echo ""
  echo "Componentes:"
  echo ""
  local comp
  for comp in "${COMPONENT_LIST[@]}"; do
    IFS='|' read -r _name _desc _cat _gui <<< "$comp"
    local gui_label=""
    [[ "$_gui" == "true" ]] && gui_label=" [GUI]"
    printf "  %-14s %-30s [%s] %s\n" "$_name" "$_desc" "$_cat" "$gui_label"
  done
}

# --- Resolver perfil ---
# Chama profiles_resolve ou entra em modo interativo
cli_resolve_profile() {
  # Se perfil já foi escolhido via --profile
  if [[ -n "$CLI_PROFILE" ]]; then
    profiles_resolve "$CLI_PROFILE" || exit 1
    return 0
  fi

  # Não-interativo → bloquear
  if [[ ! -t 0 ]]; then
    ui_error "Modo não-interativo requer --profile"
    echo "Perfis disponíveis: $(profiles_list | tr '\n' ', ')" >&2
    exit 1
  fi

  # Menu interativo
  local profiles_arr
  mapfile -t profiles_arr < <(profiles_list)
  ui_select_profile "${profiles_arr[@]}" || exit 1
  profiles_resolve "$PROFILE_NAME" || exit 1
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  DOTFILES_VERSION="0.1.0"
  DETECT_COLOR=true
  DOTFILES_ROOT="$(
    cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." &&
    pwd -P
  )"
  export DOTFILES_ROOT

  # Só source detect/profiles/ui se não foram carregados
  if [[ -z "${DETECT_LOADED:-}" ]]; then
    source "$(dirname "$0")/detect.sh"
    detect_load
  fi
  if [[ -z "${COMPONENTS_FILE:-}" ]]; then
    source "$(dirname "$0")/profiles.sh"
    profiles_load "$DOTFILES_ROOT"
  fi
  source "$(dirname "$0")/ui.sh"

  cli_parse "$@"
fi
