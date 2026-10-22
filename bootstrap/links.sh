#!/usr/bin/env bash
# =============================================================================
# bootstrap/links.sh — Gerenciamento de symlinks e templates
# =============================================================================
# Funções para aplicar symlinks dos dotfiles, templates e configs específicas
# =============================================================================

# Determina se uma origem deve ser linkada baseada no componente ativo
# Args: $1 = source_rel (caminho relativo à raiz do repo)
should_link_source() {
  local source_rel="$1"

  case "$source_rel" in
    shell/*)
      return 0
      ;;
    terminal/fzf/*)
      component_is_active fzf
      return $?
      ;;
    terminal/tmux/*)
      component_is_active tmux
      return $?
      ;;
    terminal/atuin/*)
      component_is_active atuin
      return $?
      ;;
    terminal/gh-dash/*)
      component_is_active gh-dash
      return $?
      ;;
    terminal/herdr/*)
      component_is_active herdr
      return $?
      ;;
    terminal/ghostty/*)
      component_is_active ghostty
      return $?
      ;;
    terminal/starship/*)
      component_is_active starship
      return $?
      ;;
    terminal/yazi/*)
      component_is_active yazi
      return $?
      ;;
    terminal/wiremix/*)
      component_is_active wiremix
      return $?
      ;;
    terminal/clin/*)
      component_is_active clin
      return $?
      ;;
    terminal/television/*)
      component_is_active television
      return $?
      ;;
    agents/pi/*)
      component_is_active pi
      return $?
      ;;
    terminal/sesh/*)
      component_is_active sesh
      return $?
      ;;
    terminal/worktrunk/*)
      component_is_active worktrunk
      return $?
      ;;
    terminal/workmux/*)
      component_is_active workmux
      return $?
      ;;
    editors/nvim*)
      component_is_active nvim
      return $?
      ;;
    *)
      return 0
      ;;
  esac
}

# Aplica symlinks dos dotfiles baseados em manifests/links.conf
apply_dotfiles() {
  log_info "Aplicando symlinks dos dotfiles..."

  local pair source_rel dest_path source_path
  for pair in "${LINKS[@]}"; do
    source_rel="${pair%%:*}"
    dest_path="${pair#*:}"
    if ! should_link_source "$source_rel"; then
      continue
    fi
    if [[ "$PROFILE_NAME" == "server" && "$source_rel" == "terminal/tmux/tmux.conf" ]]; then
      source_rel="terminal/tmux/tmux.server.conf"
    fi
    source_path="$SCRIPT_DIR/$source_rel"

    if [[ -e "$source_path" || -L "$source_path" ]]; then
      link_with_backup "$source_path" "$dest_path"
    else
      log_warn "Origem não encontrada, pulando: $source_path"
    fi
  done

  for pair in "${files_to_copy[@]}"; do
    source_rel="${pair%%:*}"
    dest_path="${pair#*:}"
    source_path="$SCRIPT_DIR/$source_rel"

    if [[ -f "$source_path" ]]; then
      copy_template_if_missing "$source_path" "$dest_path"
    else
      log_warn "Template de origem não encontrado, pulando: $source_path"
    fi
  done
}

# Instala configuração do Alacritty (platform-aware)
install_alacritty() {
  if [[ "$HAS_GUI" == false ]]; then
    log_info "Ambiente sem GUI detectado; Alacritty será ignorado."
    return
  fi

  local alacritty_dest="$HOME_DIR/.config/alacritty/alacritty.toml"
  local alacritty_src

  if [[ "$IS_WSL" == true ]]; then
    alacritty_src="$DOTFILES_ROOT/terminal/alacritty/alacritty-wsl.toml"
    log_info "Alacritty WSL: usando config com wsl.exe"
  else
    alacritty_src="$DOTFILES_ROOT/terminal/alacritty/alacritty.toml"
    log_info "Alacritty Linux: usando config nativo"
  fi

  if [[ ! -f "$alacritty_src" ]]; then
    log_warn "Alacritty config não encontrado: $alacritty_src"
    return
  fi

  link_with_backup "$alacritty_src" "$alacritty_dest"
}

# Configuração Git via include (declarative, idempotent)
configure_git() {
  component_is_active git || return 0

  local base_src="$DOTFILES_ROOT/git/gitconfig.base"
  local base_dst="$HOME_DIR/.config/git/config.base"

  run_cmd "mkdir -p '$(dirname "$base_dst")'"
  link_with_backup "$base_src" "$base_dst"

  # Idempotent: git config --get returns the path if already exists
  if ! run_cmd "git config --global --get-all include.path 2>/dev/null | grep -qx '$base_dst'"; then
    run_cmd "git config --global --add include.path '$base_dst'"
    log_success "Git config base incluído via [include]"
  else
    log_info "Git config base já incluído"
  fi
}