#!/usr/bin/env bash
# Instalador de dotfiles multi-distro (Arch/Ubuntu/Debian/Fedora/openSUSE)
# - Instala pacotes essenciais de terminal
# - Cria symlinks com backup
# - Instala zinit (plugins zsh)
# - Instala TPM (tmux)
# - Faz bootstrap de cargo/rustup quando necessário
# - Instala ferramentas via cargo/go como fallback

set -euo pipefail

# ==============================
# Dotfiles root & version
# ==============================
DOTFILES_ROOT="$(
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &&
  pwd -P
)"
export DOTFILES_ROOT
DOTFILES_VERSION="$(cat "$DOTFILES_ROOT/VERSION" 2>/dev/null | tr -d '[:space:]')"

# ==============================
# Bootstrap modules
# ==============================
source "$DOTFILES_ROOT/bootstrap/detect.sh"
source "$DOTFILES_ROOT/bootstrap/profiles.sh"
source "$DOTFILES_ROOT/bootstrap/ui.sh"
source "$DOTFILES_ROOT/bootstrap/cli.sh"
source "$DOTFILES_ROOT/bootstrap/components.sh"
source "$DOTFILES_ROOT/bootstrap/packages.sh"
source "$DOTFILES_ROOT/bootstrap/plan.sh"

detect_load
profiles_load "$DOTFILES_ROOT"

# ==============================
# CLI parse (replaces legacy arg loop)
# ==============================
cli_parse "$@"

# Map CLI vars to legacy vars used by existing functions
DRY_RUN="$CLI_DRY_RUN"
ASSUME_YES="$CLI_YES"
SKIP_PACKAGES="$CLI_SKIP_PACKAGES"
SKIP_CARGO="$CLI_SKIP_CARGO"
CLI_YES="$CLI_YES"   # ui_confirm also reads this

# ==============================
# Logging (kept for backward compat)
# ==============================
log_info()    { ui_info "$1"; }
log_success() { ui_ok "$1"; }
log_warn()    { ui_warn "$1"; }
log_error()   { ui_error "$1"; }

# ── Cyberpunk Log Tags ──────────────────────────────────────
log_ok()   { ui_ok_tag "$1"; }
log_apex() { ui_apex "$1"; }
log_rig()  { ui_rig "$1"; }
log_skip() { ui_skip "$1"; }
log_pit()  { ui_pit "$1"; }
log_fail() { ui_fail "$1"; }

# ── PATRESE Splash Screen ──────────────────────────────────
print_splash() {
  _ui_init_colors
  local GN="\033[38;5;46m"
  local P1="\033[38;5;201m"
  local P2="\033[38;5;171m"
  local P3="\033[38;5;141m"
  local P4="\033[38;5;135m"
  local P5="\033[38;5;99m"
  local P6="\033[38;5;57m"
  local CY="\033[1;36m"
  local WH="\033[1;37m"
  local GR="\033[1;30m"
  local RS="\033[0m"

  echo ""
  printf "${P1}    ▄▄██████▄▄     ${GN}██████████▄▄             ${P1}▄████       ▄▄██████▄▄     ${RS}\n"
  printf "${P2}  ▄███████▀▀       ${GN}█████  ▀████▄          ${P2}▄████▀          ▀▀███████▄    ${CY}~ dotfiles${RS}\n"
  printf "${P3}▄███████▀          ${GN}████████████▀        ${P3}▄████▀              ▀███████▄   ${GR}────────────────────────────────────────${RS}\n"
  printf "${P4}▀███████▄          ${GN}██████▀▀           ${P4}▄████▀                ▄███████▀   ${WH}[ SENIOR SOFTWARE ENGINEER ]${RS}\n"
  printf "${P5}  ▀███████▄▄       ${GN}██████           ${P5}▄████▀                ▄▄███████▀    ${WH}STATUS: ${CY}Bootstrapping Workstation Rig${RS}\n"
  printf "${P6}    ▀▀██████▀▀     ${GN}██████         ${P6}█████▀                   ▀▀██████▀▀   ${WH}WEB:    ${CY}dotfiles.patrese.com.br${RS}\n"
  echo ""
  printf "${GR}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${RS}\n"
}

run_cmd() {
  local cmd="$1"
  if [[ "$DRY_RUN" == true ]]; then
    log_info "[DRY RUN] $cmd"
  else
    eval "$cmd"
  fi
}

installer_cache_dir() {
  local dir="$HOME_DIR/.cache/dotfiles-installer"
  run_cmd "mkdir -p '$dir' '$HOME_DIR/.local/bin'"
  printf '%s' "$dir"
}

cargo_env_prefix() {
  local cache_dir
  cache_dir=$(installer_cache_dir)
  printf 'CARGO_TARGET_DIR=%q ' "$cache_dir/cargo-target"
}

go_env_prefix() {
  local cache_dir
  cache_dir=$(installer_cache_dir)
  printf 'GOCACHE=%q GOMODCACHE=%q ' "$cache_dir/go-build" "$HOME_DIR/go/pkg/mod"
}

ask_yes_no() {
  local prompt="$1"
  local default_yes="${2:-true}"

  if [[ "$ASSUME_YES" == true ]]; then
    return 0
  fi

  local answer
  if [[ "$default_yes" == true ]]; then
    read -r -p "$prompt [Y/n]: " answer
    [[ -z "$answer" || "$answer" =~ ^[Yy]$ ]]
  else
    read -r -p "$prompt [y/N]: " answer
    [[ "$answer" =~ ^[Yy]$ ]]
  fi
}
SCRIPT_DIR="$DOTFILES_ROOT"
HOME_DIR="$HOME"
BACKUP_DIR="$HOME/.dotfiles_backup_$(date +%Y%m%d%H%M%S)"
BACKUP_DIR_CREATED=false

if [[ "$EUID" -eq 0 && "${DOTFILES_ALLOW_ROOT:-}" != "1" ]]; then
  log_error "Nao rode este instalador como root/sudo."
  log_info "Execute como seu usuario normal: ./install.sh --yes"
  log_info "O script usa sudo internamente apenas para pacotes do sistema."
  exit 1
fi

ensure_backup_dir() {
  if [[ "$BACKUP_DIR_CREATED" == false ]]; then
    run_cmd "mkdir -p '$BACKUP_DIR'"
    BACKUP_DIR_CREATED=true
    log_info "Backups serão armazenados em: $BACKUP_DIR"
  fi
}

# ==============================
# OS / package manager detection
# ==============================
OS_ID="unknown"
OS_LIKE=""
PKG_MANAGER=""
SUDO=""
IS_WSL=false
HAS_GUI=false

require_file() {
  local file="$1"
  if [[ ! -f "$file" ]]; then
    log_error "Arquivo obrigatório não encontrado: $file"
    exit 1
  fi
}

require_file "$SCRIPT_DIR/shell/zsh/zshenv.zsh"
require_file "$SCRIPT_DIR/shell/zsh/zshrc.zsh"

if [[ -f /etc/os-release ]]; then
  # shellcheck disable=SC1091
  source /etc/os-release
  OS_ID="${ID:-unknown}"
  OS_LIKE="${ID_LIKE:-}"
fi

if grep -qi microsoft /proc/version 2>/dev/null; then
  IS_WSL=true
fi

if [[ -n "${DISPLAY:-}" || -n "${WAYLAND_DISPLAY:-}" || "$IS_WSL" == true ]]; then
  HAS_GUI=true
fi

if [[ "$EUID" -eq 0 ]]; then
  SUDO=""
else
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    SUDO=""
  fi
fi

if command -v yay >/dev/null 2>&1; then
  PKG_MANAGER="yay"
elif command -v pacman >/dev/null 2>&1; then
  PKG_MANAGER="pacman"
elif command -v apt-get >/dev/null 2>&1; then
  PKG_MANAGER="apt"
elif command -v dnf >/dev/null 2>&1; then
  PKG_MANAGER="dnf"
elif command -v zypper >/dev/null 2>&1; then
  PKG_MANAGER="zypper"
else
  PKG_MANAGER="none"
fi

log_info "Sistema detectado: ID=$OS_ID ID_LIKE=$OS_LIKE"
log_info "Gerenciador de pacotes detectado: $PKG_MANAGER"
log_info "Ambiente detectado: WSL=$IS_WSL GUI=$HAS_GUI"

# ==============================
# Package installation
# ==============================
ensure_yay_on_arch() {
  if [[ "$PKG_MANAGER" != "pacman" ]]; then
    return
  fi

  if command -v yay >/dev/null 2>&1; then
    PKG_MANAGER="yay"
    return
  fi

  log_info "yay não encontrado. Instalando yay no Arch..."
  run_cmd "$SUDO pacman -Syu --noconfirm --needed base-devel git" || true
  local yay_built=false
  local tmp_yay_dir
  tmp_yay_dir="$(mktemp -d)"
  if git clone https://aur.archlinux.org/yay.git "$tmp_yay_dir/yay" 2>/dev/null; then
    (cd "$tmp_yay_dir/yay" && makepkg -si --noconfirm) && yay_built=true
  fi
  rm -rf "$tmp_yay_dir"
  if [[ "$yay_built" != true ]]; then
    log_warn "Não foi possível compilar yay automaticamente; seguindo com pacman."
    return
  fi

  if command -v yay >/dev/null 2>&1; then
    PKG_MANAGER="yay"
    log_success "yay instalado com sucesso."
  else
    log_warn "Não foi possível instalar yay automaticamente; seguindo com pacman."
  fi
}

prepare_package_manager() {
  case "$PKG_MANAGER" in
    yay)
      run_cmd "yay -Syu --noconfirm"
      ;;
    pacman)
      run_cmd "$SUDO pacman -Syu --noconfirm"
      ;;
    apt)
      run_cmd "$SUDO apt-get update"
      ;;
    dnf)
      run_cmd "$SUDO dnf makecache"
      ;;
    zypper)
      run_cmd "$SUDO zypper --gpg-auto-import-keys refresh"
      ;;
    *)
      ;;
  esac
}

install_pkg() {
  local pkg="$1"
  local ok=true

  case "$PKG_MANAGER" in
    yay)
      run_cmd "yay -S --needed --noconfirm '$pkg'" || ok=false
      ;;
    pacman)
      run_cmd "$SUDO pacman -S --needed --noconfirm '$pkg'" || ok=false
      ;;
    apt)
      run_cmd "$SUDO apt-get install -y '$pkg'" || ok=false
      ;;
    dnf)
      run_cmd "$SUDO dnf install -y '$pkg'" || ok=false
      ;;
    zypper)
      run_cmd "$SUDO zypper --non-interactive install -y '$pkg'" || ok=false
      ;;
    *)
      ok=false
      ;;
  esac

  if [[ "$ok" == false ]]; then
    log_warn "Pacote não instalado (pode não existir nessa distro): $pkg"
  fi
}

install_packages_for_distro() {
  local pkg
  for pkg in "${PACKAGES_TO_INSTALL[@]}"; do
    install_pkg "$pkg"
  done
}

install_packages() {
  if [[ "$SKIP_PACKAGES" == true ]]; then
    log_warn "Instalação de pacotes desativada (--skip-packages)."
    return
  fi

  if [[ "$PKG_MANAGER" == "none" ]]; then
    log_warn "Nenhum gerenciador suportado detectado. Instale pacotes manualmente."
    return
  fi

  if [[ ${#PACKAGES_TO_INSTALL[@]} -eq 0 ]]; then
    log_info "Nenhum pacote nativo previsto para o perfil atual."
    return
  fi

  if ask_yes_no "Deseja instalar/atualizar dependências de terminal automaticamente?" true; then
    ensure_yay_on_arch
    log_info "Instalando dependências via $PKG_MANAGER..."
    prepare_package_manager
    install_packages_for_distro
    log_success "Etapa de pacotes concluída."
  else
    log_info "Pulando instalação de pacotes."
  fi
}

# ==============================
# mise (version manager) bootstrap
# ==============================
install_mise() {
  if command -v mise >/dev/null 2>&1; then
    log_success "OK: mise já instalado ($(command -v mise))"
    return
  fi

  log_info "Instalando mise via instalador oficial..."
  run_cmd "mkdir -p '$HOME_DIR/.local/bin'"
  if run_cmd "curl -fsSL https://mise.run | MISE_INSTALL_DIR=$HOME_DIR/.local/bin bash"; then
    log_success "mise instalado com sucesso."
  else
    log_warn "Falha na instalação do mise. Version management ficará indisponível."
  fi
}

# ==============================
# cargo / rustup bootstrap
# ==============================
ensure_path_helpers() {
  run_cmd "mkdir -p '$HOME_DIR/.local/bin'"
  # fd em Ubuntu/Debian costuma ser fdfind
  if [[ ! -x "$HOME_DIR/.local/bin/fd" && -x "$(command -v fdfind 2>/dev/null || true)" ]]; then
    run_cmd "ln -sf '$(command -v fdfind)' '$HOME_DIR/.local/bin/fd'"
  fi
  # bat em Ubuntu/Debian costuma ser batcat
  if [[ ! -x "$HOME_DIR/.local/bin/bat" && -x "$(command -v batcat 2>/dev/null || true)" ]]; then
    run_cmd "ln -sf '$(command -v batcat)' '$HOME_DIR/.local/bin/bat'"
  fi
}

ensure_cargo() {
  if [[ "$SKIP_CARGO" == true ]]; then
    log_warn "Bootstrap cargo desativado (--skip-cargo)."
    return
  fi

  # Garantir que cargo esteja no PATH (pode vir de .cargo/env de instalação anterior)
  if [[ -f "$HOME_DIR/.cargo/env" ]]; then
    # shellcheck disable=SC1090
    source "$HOME_DIR/.cargo/env"
  fi

  if command -v cargo >/dev/null 2>&1; then
    # Atualizar rustup se existir, sem falhar se não existir
    if command -v rustup >/dev/null 2>&1; then
      run_cmd "rustup update stable" || true
    fi
    log_success "cargo já está instalado."
    return
  fi

  log_warn "cargo não encontrado. Tentando instalar via pacotes do sistema..."
  case "$PKG_MANAGER" in
    yay|pacman)
      install_pkg rust
      ;;
    apt)
      install_pkg cargo
      install_pkg rustc
      ;;
    dnf)
      install_pkg cargo
      install_pkg rust
      ;;
    zypper)
      install_pkg cargo
      install_pkg rust
      ;;
    *)
      ;;
  esac

  if command -v cargo >/dev/null 2>&1; then
    log_success "cargo instalado via pacote do sistema."
    return
  fi

  log_warn "cargo ainda não encontrado. Instalando via rustup..."
  run_cmd "curl https://sh.rustup.rs -sSf | sh -s -- -y --profile minimal" || true

  # Recarregar .cargo/env após instalação do rustup
  if [[ -f "$HOME_DIR/.cargo/env" ]]; then
    # shellcheck disable=SC1090
    source "$HOME_DIR/.cargo/env"
  fi

  if command -v cargo >/dev/null 2>&1; then
    log_success "cargo instalado via rustup."
  else
    log_warn "Falha ao disponibilizar cargo no PATH atual. Abra um novo shell após concluir."
  fi
}

cargo_install_tool_if_missing() {
  local bin_name="$1"
  local crate_name="$2"

  if command -v "$bin_name" >/dev/null 2>&1; then
    return
  fi

  if [[ "$SKIP_CARGO" == true ]]; then
    return
  fi

  if ! command -v cargo >/dev/null 2>&1; then
    return
  fi

  run_cmd "$(cargo_env_prefix)cargo install --locked '$crate_name'"
}

install_cargo_tools() {
  if [[ "$SKIP_CARGO" == true ]]; then
    return
  fi

  if ! command -v cargo >/dev/null 2>&1; then
    log_warn "cargo indisponível; pulando instalação de ferramentas via cargo."
    return
  fi

  cargo_install_tool_if_missing starship starship
  cargo_install_tool_if_missing zoxide zoxide
  cargo_install_tool_if_missing eza eza
  cargo_install_tool_if_missing delta git-delta
  cargo_install_tool_if_missing stylua stylua
  cargo_install_tool_if_missing tree-sitter tree-sitter-cli
}

go_install_tool_if_missing() {
  local bin_name="$1"
  local package_name="$2"

  if command -v "$bin_name" >/dev/null 2>&1; then
    return
  fi

  if ! command -v go >/dev/null 2>&1; then
    return
  fi

  run_cmd "$(go_env_prefix)go install '$package_name'"
}

install_go_tools() {
  component_is_active lazygit || return
  go_install_tool_if_missing lazygit github.com/jesseduffield/lazygit@latest
  go_install_tool_if_missing lazydocker github.com/jesseduffield/lazydocker@latest
}

ensure_npm() {
  if command -v npm >/dev/null 2>&1; then
    return
  fi

  log_warn "npm não encontrado. Tentando instalar automaticamente..."
  case "$PKG_MANAGER" in
    yay|pacman)
      install_pkg nodejs
      install_pkg npm
      ;;
    apt)
      install_pkg nodejs
      install_pkg npm
      ;;
    dnf)
      install_pkg nodejs
      install_pkg npm
      ;;
    zypper)
      install_pkg nodejs
      install_pkg npm
      ;;
    *)
      ;;
  esac

  if ! command -v npm >/dev/null 2>&1; then
    log_warn "npm ainda indisponível; CLIs via npm serão pulados."
  fi
}

install_atuin() {
  if command -v atuin >/dev/null 2>&1; then
    log_success "OK: atuin já instalado ($(atuin --version 2>/dev/null || true))"
    return
  fi

  # Try native package first
  case "$PKG_MANAGER" in
    yay|pacman)
      install_pkg atuin && return
      ;;
    dnf)
      install_pkg atuin && return
      ;;
  esac

  # Fallback: cargo install
  if command -v cargo >/dev/null 2>&1; then
    log_info "Instalando atuin via cargo..."

    # Verificar se rustc é recente o suficiente
    local rustc_ver
    rustc_ver=$(rustc --version 2>/dev/null | grep -oP '\d+\.\d+\.\d+' | head -1)
    if [[ -n "$rustc_ver" && "$(printf '%s\n' "$rustc_ver" "1.95.0" | sort -V | head -1)" == "$rustc_ver" && "$rustc_ver" != "1.95.0" ]]; then
      log_info "rustc $rustc_ver muito antigo para atuin. Atualizando rustup..."
      run_cmd "rustup update stable" || true
    fi

    run_cmd "cargo install atuin --locked"
    if command -v atuin >/dev/null 2>&1; then
      log_success "atuin instalado via cargo."
      return
    fi
  fi

  log_warn "Não foi possível instalar atuin automaticamente."
  log_info "Instale manualmente: cargo install atuin --locked"
}

install_gh() {
  if command -v gh >/dev/null 2>&1; then
    log_success "OK: gh já instalado ($(gh --version 2>/dev/null | head -1 || true))"
    return
  fi

  if [[ "$PKG_MANAGER" != "none" ]] && component_has_packages gh; then
    local gh_pkg
    for gh_pkg in $(component_packages gh); do
      install_pkg "$gh_pkg"
      command -v gh >/dev/null 2>&1 && break
    done
  fi

  if command -v gh >/dev/null 2>&1; then
    log_success "gh instalado via pacote do sistema."
    return
  fi

  log_info "Instalando gh via instalador oficial..."
  run_cmd "curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | $SUDO dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg" || true
  case "$PKG_MANAGER" in
    apt)
      run_cmd "$SUDO chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg" || true
      run_cmd "printf 'deb [arch=%s signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main\n' \"$(dpkg --print-architecture)\" | $SUDO tee /etc/apt/sources.list.d/github-cli.list > /dev/null" || true
      run_cmd "$SUDO apt-get update && $SUDO apt-get install -y gh" || log_warn "Não foi possível instalar gh automaticamente via repo oficial."
      ;;
    dnf)
      run_cmd "$SUDO dnf config-manager addrepo --from-repofile=https://cli.github.com/packages/rpm/gh-cli.repo && $SUDO dnf install -y gh" || log_warn "Não foi possível instalar gh automaticamente via repo oficial."
      ;;
    zypper)
      run_cmd "$SUDO zypper addrepo https://cli.github.com/packages/rpm/gh-cli.repo github-cli && $SUDO zypper --gpg-auto-import-keys refresh && $SUDO zypper --non-interactive install -y gh" || log_warn "Não foi possível instalar gh automaticamente via repo oficial."
      ;;
    yay|pacman)
      run_cmd "$SUDO pacman -S --needed --noconfirm github-cli" || log_warn "Não foi possível instalar gh automaticamente via pacman."
      ;;
    *)
      log_warn "Gerenciador sem fluxo automático para gh."
      ;;
  esac
}

install_gh_dash() {
  if ! command -v gh >/dev/null 2>&1; then
    install_gh
  fi

  if ! command -v gh >/dev/null 2>&1; then
    log_warn "gh CLI não encontrado; gh-dash depende do GitHub CLI."
    return
  fi

  if gh extension list 2>/dev/null | grep -q "gh-dash"; then
    log_success "OK: gh-dash já instalado."
    return
  fi

  log_info "Instalando gh-dash (GitHub Dashboard)..."
  run_cmd "gh extension install dlvhdr/gh-dash" || log_warn "Não foi possível instalar gh-dash. Tente manualmente: gh extension install dlvhdr/gh-dash"
}

install_herdr() {
  if command -v herdr >/dev/null 2>&1; then
    log_success "OK: herdr já instalado ($(herdr --version 2>/dev/null | head -1 || true))"
    return
  fi

  log_info "Instalando herdr via instalador oficial..."
  run_cmd "curl -fsSL https://herdr.dev/install.sh | sh" || log_warn "Não foi possível instalar herdr automaticamente. Tente manualmente: curl -fsSL https://herdr.dev/install.sh | sh"
}

install_television() {
  if command -v tv >/dev/null 2>&1; then
    log_success "OK: television já instalado ($(tv --version 2>/dev/null || true))"
    return
  fi

  install_pkg television 2>/dev/null || true
  command -v tv >/dev/null 2>&1 && return

  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando television via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install television --locked" || log_warn "Falha ao instalar television via cargo."
  else
    log_warn "Cargo indisponível; instale manualmente: cargo install television --locked"
  fi
}

install_yazi() {
  if command -v yazi >/dev/null 2>&1; then
    log_success "OK: yazi já instalado ($(yazi --version 2>/dev/null || true))"
    return
  fi

  install_pkg yazi 2>/dev/null || true
  command -v yazi >/dev/null 2>&1 && return

  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando yazi via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install yazi-fm --locked" || log_warn "Falha ao instalar yazi via cargo."
  else
    log_warn "Cargo indisponível; instale manualmente: cargo install yazi-fm --locked"
  fi
}

install_wiremix() {
  if command -v wiremix >/dev/null 2>&1; then
    log_success "OK: wiremix já instalado ($(wiremix --version 2>/dev/null || true))"
    return
  fi

  install_pkg wiremix 2>/dev/null || true
  command -v wiremix >/dev/null 2>&1 && return

  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando wiremix via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install wiremix --locked" || log_warn "Falha ao instalar wiremix via cargo."
  else
    log_warn "Cargo indisponível; instale manualmente: cargo install wiremix --locked"
  fi
}

install_lazyjournal() {
  if command -v lazyjournal >/dev/null 2>&1; then
    log_success "OK: lazyjournal já instalado ($(lazyjournal --version 2>/dev/null || true))"
    return
  fi

  log_info "Instalando lazyjournal via GitHub release..."
  local arch
  arch=$(uname -m)
  local os
  os=$(uname -s | tr '[:upper:]' '[:lower:]')

  case "$arch" in
    x86_64) arch="amd64" ;;
    aarch64|arm64) arch="arm64" ;;
    *) log_warn "Arquitetura não suportada: $arch"; return ;;
  esac

  case "$os" in
    linux) os="linux" ;;
    darwin) os="darwin" ;;
    *) log_warn "SO não suportado: $os"; return ;;
  esac

  local version
  version=$(curl -s https://api.github.com/repos/Lifailon/lazyjournal/releases/latest | grep -o '"tag_name": "[^"]*"' | cut -d'"' -f4)
  if [[ -z "$version" ]]; then
    log_warn "Não foi possível obter versão do lazyjournal."
    return
  fi

  local url="https://github.com/Lifailon/lazyjournal/releases/download/${version}/lazyjournal-${os}-${arch}.tar.gz"
  local cache_dir archive tmp_extract
  cache_dir=$(installer_cache_dir)
  archive="$cache_dir/lazyjournal-${os}-${arch}.tar.gz"
  tmp_extract="$cache_dir/lazyjournal-extract"
  run_cmd "rm -rf '$tmp_extract' && mkdir -p '$tmp_extract'"
  run_cmd "curl -fsSL '$url' -o '$archive' && tar xzf '$archive' -C '$tmp_extract' && mv '$tmp_extract/lazyjournal' '$HOME_DIR/.local/bin/'" || log_warn "Falha ao instalar lazyjournal."
  run_cmd "rm -rf '$tmp_extract' '$archive'"
}

install_lazysql() {
  if command -v lazysql >/dev/null 2>&1; then
    log_success "OK: lazysql já instalado ($(lazysql --version 2>/dev/null || true))"
    return
  fi

  if command -v go >/dev/null 2>&1; then
    log_info "Instalando lazysql via go install..."
    run_cmd "$(go_env_prefix)go install github.com/jorgerojas26/lazysql@latest" || log_warn "Falha ao instalar lazysql via go."
  else
    log_warn "Go não disponível; instale manualmente: go install github.com/jorgerojas26/lazysql@latest"
  fi
}

install_wrkflw() {
  if command -v wrkflw >/dev/null 2>&1; then
    log_success "OK: wrkflw já instalado ($(wrkflw --version 2>/dev/null || true))"
    return
  fi

  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando wrkflw via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install wrkflw --locked" || log_warn "Falha ao instalar wrkflw via cargo."
  else
    log_warn "Cargo indisponível; instale manualmente: cargo install wrkflw --locked"
  fi
}

install_ghgrab() {
  if command -v ghgrab >/dev/null 2>&1; then
    log_success "OK: ghgrab já instalado ($(ghgrab --version 2>/dev/null || true))"
    return
  fi

  ensure_npm

  if command -v npm >/dev/null 2>&1; then
    log_info "Instalando ghgrab via npm..."
    run_cmd "npm install -g @ghgrab/ghgrab" || log_warn "Falha ao instalar ghgrab via npm."
  elif command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando ghgrab via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install ghgrab --locked" || log_warn "Falha ao instalar ghgrab via cargo."
  else
    log_warn "npm/cargo indisponível; instale manualmente: npm install -g @ghgrab/ghgrab"
  fi
}

install_clin() {
  if command -v clin >/dev/null 2>&1; then
    log_success "OK: clin já instalado ($(clin --version 2>/dev/null || true))"
    return
  fi

  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    log_info "Instalando clin via cargo..."
    run_cmd "$(cargo_env_prefix)cargo install clin-rs --locked" || log_warn "Falha ao instalar clin via cargo."
  else
    log_warn "Cargo indisponível; instale manualmente: cargo install clin-rs --locked"
  fi
}

install_pi() {
  if command -v pi >/dev/null 2>&1; then
    log_success "OK: pi já instalado ($(pi --version 2>/dev/null || true))"
    return
  fi

  log_info "Instalando pi via script oficial..."
  run_cmd "curl -fsSL https://pi.dev/install.sh | sh" || log_warn "Falha ao instalar pi."
}

install_omp() {
  if command -v omp >/dev/null 2>&1; then
    log_success "OK: omp já instalado ($(omp --version 2>/dev/null || true))"
    return
  fi

  log_info "Instalando omp via script oficial..."
  run_cmd "curl -fsSL https://omp.sh/install | sh" || log_warn "Falha ao instalar omp."
}

ensure_bun_via_mise() {
  command -v mise >/dev/null 2>&1 || { log_warn "mise indisponível; não foi possível garantir bun."; return 1; }
  command -v bun >/dev/null 2>&1 && return 0
  log_info "Instalando bun globalmente via mise..."
  run_cmd "mise use -g bun@latest" || return 1
}

install_pi_omp_9router_ext() {
  command -v pi >/dev/null 2>&1 || { log_warn "pi indisponível; pulando extensão 9router."; return; }
  command -v omp >/dev/null 2>&1 || { log_warn "omp indisponível; pulando extensão 9router."; return; }

  ensure_bun_via_mise || { log_warn "bun indisponível; pulando extensão pi-9router-ext."; return; }

  log_info "Instalando extensão pi-9router-ext no omp..."
  run_cmd "omp install npm:pi-9router-ext" || log_warn "Falha ao instalar pi-9router-ext no omp."

  log_info "Instalando extensão pi-9router-ext no pi..."
  run_cmd "pi install npm:pi-9router-ext" || log_warn "Falha ao instalar pi-9router-ext no pi."
}

install_uv() {
  if command -v uv >/dev/null 2>&1; then
    log_success "OK: uv já instalado ($(uv --version 2>/dev/null || true))"
    return
  fi

  log_info "Instalando uv (gerenciador de pacotes Python)..."
  if run_cmd "curl -LsSf https://astral.sh/uv/install.sh | sh"; then
    log_success "uv instalado."
  else
    log_warn "Falha ao instalar uv. Instale manualmente: curl -LsSf https://astral.sh/uv/install.sh | sh"
  fi
}

_install_tool() {
  local bin="$1" crate="$2" pkg="${3:-$1}"
  command -v "$bin" >/dev/null 2>&1 && return
  install_pkg "$pkg" 2>/dev/null || true
  command -v "$bin" >/dev/null 2>&1 && return
  if command -v cargo >/dev/null 2>&1 && [[ "$SKIP_CARGO" != true ]]; then
    run_cmd "cargo install '$crate'" || log_warn "Falha ao instalar $bin via cargo."
  fi
}

install_extra_tools() {
  log_info "Instalando ferramentas CLI extras..."

  # Core tools (native → cargo fallback)
  _install_tool dust du-dust dust
  _install_tool duf duf duf
  _install_tool btm bottom bottom
  _install_tool procs procs procs
  _install_tool tldr tealdeer tealdeer
  _install_tool sd sd sd
  _install_tool broot broot broot

  # HTTP & DNS
  _install_tool xh xh xh
  _install_tool doggo doggo doggo

  # Network
  _install_tool bandwhich bandwhich bandwhich
  _install_tool websocat websocat websocat

  # Developer utilities
  _install_tool hyperfine hyperfine hyperfine
  _install_tool hexyl hexyl hexyl
  _install_tool grex grex grex

  # Task runner
  _install_tool just just just

  # JSON viewer
  _install_tool fx fx fx

  # Compression (cargo precisa de clang-devel/libclang)
  _install_tool ouch ouch ouch

  # System info (C binary, native only)
  if ! command -v fastfetch >/dev/null 2>&1; then
    install_pkg fastfetch 2>/dev/null || true
    command -v fastfetch >/dev/null 2>&1 || log_warn "fastfetch não disponível nativamente nesta distro (sem cargo fallback)."
  fi

  # Python package manager (uv)
  install_uv

  log_success "Ferramentas CLI verificadas."
}

install_ai_clis() {
  log_info "Verificando CLIs de IA..."

  ensure_npm

  # 1. Install OpenCode CLI
  if command -v npm >/dev/null 2>&1; then
    if ! command -v opencode >/dev/null 2>&1; then
      run_cmd "npm install -g opencode-ai" || log_warn "Não foi possível instalar opencode CLI automaticamente."
    fi
  fi

  # 2. Install OpenStrut (configures OpenCode/OpenTrust)
  #    Idempotent: --force overwrites existing config safely.
  #    Source: github:patresio/openstrut (user-defined).
  #    Responsibility ends here — dotfiles do not manage
  #    ~/.config/opencode after this point.
  if command -v npx >/dev/null 2>&1; then
    log_info "Instalando OpenStrut via npx..."
    run_cmd "npx github:patresio/openstrut install --force" || log_warn "Não foi possível instalar OpenStrut automaticamente."
  else
    log_warn "npx não encontrado — OpenStrut não instalado."
  fi
}

install_zinit() {
  local zinit_dir="$HOME_DIR/.local/share/zinit/zinit.git"

  if [[ -f "$zinit_dir/zinit.zsh" ]]; then
    log_info "zinit já instalado."
    return
  fi

  log_info "Instalando zinit..."
  run_cmd "mkdir -p '$(dirname "$zinit_dir")'"
  run_cmd "git clone https://github.com/zdharma-continuum/zinit.git '$zinit_dir'"
  log_success "zinit instalado."
}

# ==============================
# Symlinks / templates
# ==============================
link_with_backup() {
  local source_file="$1"
  local dest_file="$2"

  run_cmd "mkdir -p '$(dirname "$dest_file")'"

  if [[ -L "$dest_file" ]]; then
    local current_target
    current_target="$(readlink "$dest_file")"
    if [[ "$current_target" == "$source_file" ]]; then
      log_info "Symlink já correto: $dest_file"
      return
    fi
  fi

  if [[ -e "$dest_file" || -L "$dest_file" ]]; then
    ensure_backup_dir
    run_cmd "mv '$dest_file' '$BACKUP_DIR/'"
    log_info "Backup: $dest_file -> $BACKUP_DIR/"
  fi

  run_cmd "ln -s '$source_file' '$dest_file'"
  log_success "Symlink criado: $dest_file"
}

copy_template_if_missing() {
  local source_file="$1"
  local dest_file="$2"

  run_cmd "mkdir -p '$(dirname "$dest_file")'"

  if [[ -e "$dest_file" ]]; then
    log_info "Template já existe, mantido: $dest_file"
    return
  fi

  run_cmd "cp '$source_file' '$dest_file'"
  log_success "Template copiado: $dest_file"
}

links_conf="$SCRIPT_DIR/manifests/links.conf"
if [[ ! -f "$links_conf" ]]; then
  log_error "links.conf não encontrado: $links_conf"
  exit 1
fi

load_links_conf() {
  local line src dest
  LINKS=()
  while IFS= read -r line; do
    line="${line%%#*}"
    line="${line// /}"
    [[ -z "$line" ]] && continue
    src="${line%%:*}"
    dest="${line#*:}"
    dest="${dest//\$HOME/$HOME_DIR}"
    LINKS+=("${src}:${dest}")
  done < "$links_conf"
}

load_links_conf

files_to_copy=(
  "zshenv.local.example:$HOME_DIR/.zshenv.local.example"
)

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
    terminal/television/*)
      component_is_active television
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
    terminal/starship/*)
      component_is_active starship
      return $?
      ;;
    terminal/ghostty/*)
      component_is_active ghostty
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

# ==============================
# Geradores e Scripts locais
# ==============================
generate_ls_colors() {
  log_info "Gerando LS_COLORS determinístico..."
  run_cmd "$SCRIPT_DIR/scripts/generate-ls-colors.sh"
}
# ==============================
# tmux TPM + optimization
# ==============================
install_tmux_helpers() {
  log_info "Instalando helpers do tmux..."
  run_cmd "mkdir -p '$HOME_DIR/.local/bin'"

  run_cmd "cp '$SCRIPT_DIR/terminal/tmux/tmux-git-branch' '$HOME_DIR/.local/bin/tmux-git-branch'"
  run_cmd "chmod +x '$HOME_DIR/.local/bin/tmux-git-branch'"

  # fzf-preview requer fzf
  if [[ -f "$SCRIPT_DIR/terminal/fzf/scripts/preview" ]]; then
    if command -v fzf >/dev/null 2>&1; then
      run_cmd "cp '$SCRIPT_DIR/terminal/fzf/scripts/preview' '$HOME_DIR/.local/bin/fzf-preview'"
      run_cmd "chmod +x '$HOME_DIR/.local/bin/fzf-preview'"
    else
      log_warn "fzf não encontrado; fzf-preview não instalado."
    fi
  else
    log_warn "fzf-preview não encontrado no repositório."
  fi

  # tmux-fzf.sh requer fzf e tmux
  if [[ -f "$SCRIPT_DIR/terminal/tmux/tmux-fzf.sh" ]]; then
    if command -v fzf >/dev/null 2>&1 && command -v tmux >/dev/null 2>&1; then
      run_cmd "cp '$SCRIPT_DIR/terminal/tmux/tmux-fzf.sh' '$HOME_DIR/.local/bin/tmux-fzf.sh'"
      run_cmd "chmod +x '$HOME_DIR/.local/bin/tmux-fzf.sh'"
    else
      log_warn "fzf ou tmux não encontrado; tmux-fzf.sh não instalado."
    fi
  else
    log_warn "tmux-fzf.sh não encontrado no repositório."
  fi

  # tmux popup/project helpers requerem tmux
  for helper in tmux-popup-toggle.sh tmux-project-sessions.sh; do
    if [[ -f "$SCRIPT_DIR/terminal/tmux/$helper" ]]; then
      if command -v tmux >/dev/null 2>&1; then
        run_cmd "cp '$SCRIPT_DIR/terminal/tmux/$helper' '$HOME_DIR/.local/bin/$helper'"
        run_cmd "chmod +x '$HOME_DIR/.local/bin/$helper'"
      else
        log_warn "tmux não encontrado; $helper não instalado."
      fi
    else
      log_warn "$helper não encontrado no repositório."
    fi
  done

  log_info "Verificando TPM (Tmux Plugin Manager)..."
  if [[ ! -d "$HOME_DIR/.tmux/plugins/tpm" ]]; then
    run_cmd "git clone https://github.com/tmux-plugins/tpm '$HOME_DIR/.tmux/plugins/tpm'"
    log_success "TPM instalado."
  else
    log_info "TPM já instalado."
  fi
}

install_tmux_plugins() {
  local tpm_install="$HOME_DIR/.tmux/plugins/tpm/bin/install_plugins"

  if [[ ! -x "$tpm_install" ]]; then
    log_warn "TPM install_plugins indisponível; plugins tmux serão instalados via Prefix + I."
    return
  fi

  log_info "Instalando plugins do tmux via TPM..."
  run_cmd "'$tpm_install'" || log_warn "Não foi possível instalar plugins do tmux automaticamente."
}

sync_neovim_plugins() {
  if ! command -v nvim >/dev/null 2>&1; then
    log_warn "nvim não encontrado; pulando Lazy sync."
    return
  fi

  log_info "Sincronizando plugins do Neovim (Lazy.nvim)..."
  run_cmd "nvim --headless '+Lazy! sync' '+qa'" || log_warn "Lazy sync falhou; abra o Neovim para concluir manualmente."
}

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

optimize_zsh() {
  if ! command -v zsh >/dev/null 2>&1; then
    log_warn "zsh não encontrado; pulando zcompile."
    return
  fi

  log_info "Otimizando carregamento (zcompile_configs)..."
  if [[ "$DRY_RUN" == true ]]; then
    log_info "[DRY RUN] zsh -lc 'source ~/.zsh_functions && zcompile_configs'"
    return
  fi

  zsh -lc 'source ~/.zsh_functions >/dev/null 2>&1 || true; type zcompile_configs >/dev/null 2>&1 && zcompile_configs || true'
  log_success "Otimização concluída."
}

maybe_set_default_shell() {
  if ! command -v zsh >/dev/null 2>&1; then
    return
  fi

  local current_shell
  current_shell="${SHELL##*/}"
  if [[ "$current_shell" == "zsh" ]]; then
    return
  fi

  if ask_yes_no "Deseja definir zsh como shell padrão (chsh -s)?" false; then
    run_cmd "$SUDO chsh -s '$(command -v zsh)' '${USER:-$(whoami)}'" || log_warn "Não foi possível alterar shell padrão automaticamente."
  fi
}

has_any_command() {
  local cmd
  for cmd in "$@"; do
    if command -v "$cmd" >/dev/null 2>&1; then
      return 0
    fi
  done
  return 1
}

verify_command_group() {
  local label="$1"
  shift

  if has_any_command "$@"; then
    log_success "OK: $label"
  else
    log_warn "Pendente: $label ($*)"
  fi
}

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
    verify_command_group "opencode CLI opcional" opencode
  fi

  if [[ -f "$HOME_DIR/.local/share/zinit/zinit.git/zinit.zsh" ]]; then
    log_success "OK: zinit"
  else
    log_warn "Pendente: zinit ($HOME_DIR/.local/share/zinit/zinit.git/zinit.zsh)"
  fi

  if component_is_active nvim; then
    if [[ -L "$HOME_DIR/.config/nvim" ]]; then
      log_success "OK: ~/.config/nvim symlink"
    else
      log_warn "Pendente: ~/.config/nvim não é symlink para o repo"
    fi
  fi
}

# ==============================
# Main
# ==============================
main() {
  # Resolve profile (interactive or --profile)
  cli_resolve_profile

  # Resolve components and packages
  components_resolve || { ui_error "Falha ao resolver componentes"; exit 1; }
  packages_load "$DOTFILES_ROOT"
  packages_resolve

  # Generate installation plan
  plan_generate

  # Banner & system info
  print_splash
  ui_system_info
  ui_separator
  ui_profile_summary

  # Show plan (always, including dry-run)
  plan_show

  if [[ "$DRY_RUN" == "true" ]]; then
    ui_separator
    ui_warn "MODO DRY-RUN: Nenhuma alteração será aplicada"
    ui_info "Pacotes que seriam instalados: $(packages_count)"
    ui_info "Etapas que seriam executadas: ${#PLAN_STEPS[@]}"
    ui_separator
    return 0
  fi

  ui_separator
  ui_step "Iniciando instalação"
  log_info "Repositório: $DOTFILES_ROOT"

  # Execute component-activated steps
  install_packages
  ensure_path_helpers

  # Execute steps based on active components
  local step
  for step in "${PLAN_STEPS[@]}"; do
    local comp_name="${step%%:*}"
    local step_name="${step#*:}"

    # Skip core steps (handled separately)
    [[ "$comp_name" == "core" ]] && continue

    # Check if component is active
    if ! component_is_active "$comp_name"; then
      ui_info "Pulando etapa '$step_name' (componente '$comp_name' inativo)"
      continue
    fi

    # Execute the step function if it exists
    if [[ "$step_name" != "own" ]] && command -v "$step_name" >/dev/null 2>&1; then
      ui_info "Executando: $comp_name → $step_name"
      "$step_name" || {
        if component_is_optional "$comp_name"; then
          ui_warn "Etapa '$step_name' falhou (componente opcional, continuando)"
        else
          ui_error "Etapa '$step_name' falhou (componente obrigatório)"
          exit 1
        fi
      }
    fi
  done

  # Execute always-present steps
  install_go_tools
  verify_bootstrap
  warn_docker_group

  echo ""
  if [[ ! -f "$HOME_DIR/.zshenv.local" ]]; then
    log_warn "Arquivo ~/.zshenv.local não encontrado."
    log_info "Crie com: cp ~/.zshenv.local.example ~/.zshenv.local"
    log_info "Depois edite suas chaves/API e rode: exec zsh"
  else
    log_success "~/.zshenv.local encontrado."
  fi

  echo ""
  log_success "Instalação concluída com sucesso."
  log_info "Para aplicar tudo imediatamente: exec zsh"
}

main "$@"
