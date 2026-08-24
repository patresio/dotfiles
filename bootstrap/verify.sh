#!/usr/bin/env bash
# =============================================================================
# bootstrap/verify.sh — Verificação pós-instalação
# =============================================================================
# Funções para verificar se as ferramentas configuradas estão disponíveis
# =============================================================================

# Verifica se um grupo de comandos está disponível
# Args: $1 = label, $@ = lista de comandos
verify_command_group() {
  local label="$1"
  shift

  if has_any_command "$@"; then
    log_success "OK: $label"
  else
    log_warn "Pendente: $label ($*)"
  fi
}

# Verifica se as ferramentas configuradas estão disponíveis
verify_bootstrap() {
  log_info "Verificando ferramentas configuradas..."

  verify_command_group "shell" zsh
  verify_command_group "git" git
  verify_command_group "curl/wget" curl wget

  component_is_active tmux && verify_command_group "tmux" tmux
  if component_is_active fzf; then
    verify_command_group "fzf" fzf
    verify_command_group "bat" bat batcat
    verify_command_group "fd" fd fdfind
    verify_command_group "ripgrep" rg
  fi
  component_is_active ai && verify_command_group "jq" jq
  component_is_active zoxide && verify_command_group "zoxide" zoxide
  component_is_active starship && verify_command_group "starship" starship
  component_is_active nvim && verify_command_group "neovim" nvim
  component_is_active direnv && verify_command_group "direnv" direnv
  component_is_active atuin && verify_command_group "atuin" atuin
  component_is_active gh && verify_command_group "GitHub CLI" gh
  component_is_active lazygit && verify_command_group "lazygit" lazygit
  component_is_active herdr && verify_command_group "herdr" herdr
  component_is_active yazi && verify_command_group "yazi" yazi
  component_is_active wiremix && verify_command_group "wiremix" wiremix
  component_is_active lazyjournal && verify_command_group "lazyjournal" lazyjournal
  component_is_active lazysql && verify_command_group "lazysql" lazysql
  component_is_active wrkflw && verify_command_group "wrkflw" wrkflw
  component_is_active ghgrab && verify_command_group "ghgrab" ghgrab
  component_is_active clin && verify_command_group "clin" clin
  component_is_active pi && verify_command_group "pi" pi
  component_is_active omp && verify_command_group "omp" omp
  if component_is_active pi || component_is_active omp; then
    verify_command_group "bun" bun
  fi

  if component_is_active mise; then
    if command -v mise >/dev/null 2>&1; then
      log_success "OK: version manager (mise)"
    elif command -v asdf >/dev/null 2>&1; then
      log_success "OK: version manager (asdf fallback)"
    else
      log_warn "Pendente: version manager (neither mise nor asdf found)"
    fi
  fi

  verify_command_group "clipboard" wl-copy xclip pbcopy clip.exe
  if [[ "$HAS_GUI" == true ]] && component_is_active alacritty; then
    verify_command_group "alacritty" alacritty
  fi
  if component_is_active gh-dash; then
    if command -v gh >/dev/null 2>&1 && gh extension list 2>/dev/null | grep -q "gh-dash"; then
      log_success "OK: gh-dash (gh extension)"
    else
      log_warn "Pendente: gh-dash (gh extension install dlvhdr/gh-dash)"
    fi
  fi
  if component_is_active tools; then
    log_info "Verificando ferramentas CLI extras..."
    verify_command_group "dust" dust
    verify_command_group "duf" duf
    verify_command_group "btm" btm
    verify_command_group "procs" procs
    verify_command_group "tldr" tldr
    verify_command_group "sd" sd
    verify_command_group "xh" xh
    verify_command_group "doggo" doggo
    verify_command_group "bandwhich" bandwhich
    verify_command_group "websocat" websocat
    verify_command_group "fx" fx
    verify_command_group "hyperfine" hyperfine
    verify_command_group "ouch" ouch
    verify_command_group "hexyl" hexyl
    verify_command_group "grex" grex
    verify_command_group "fastfetch" fastfetch
  fi
  if component_is_active ai; then
    log_info "Verificando CLIs de IA..."
    verify_command_group "opencode" opencode
    verify_command_group "claude" claude
    verify_command_group "crush" crush
    verify_command_group "aider" aider
  fi
}

# Avisa sobre grupo docker
warn_docker_group() {
  if ! command -v docker >/dev/null 2>&1; then
    return
  fi

  if id -nG "${USER:-$(whoami)}" 2>/dev/null | tr ' ' '\n' | grep -qx docker; then
    log_success "Usuário já está no grupo docker."
    return
  fi

  log_warn "Docker instalado, mas o usuário atual não está no grupo docker."
  log_info "Para usar docker sem sudo: sudo usermod -aG docker '${USER:-$(whoami)}'"
  log_info "Depois faça logout/login ou reinicie o WSL."
}