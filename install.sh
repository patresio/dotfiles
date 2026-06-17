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
# Logging
# ==============================
log_info() {
  local BLUE='\033[1;34m'
  local RESET='\033[0m'
  printf "🔵 ${BLUE}%s${RESET}\n" "$1"
}

log_success() {
  local GREEN='\033[1;32m'
  local RESET='\033[0m'
  printf "🟢 ${GREEN}%s${RESET}\n" "$1"
}

log_warn() {
  local YELLOW='\033[1;33m'
  local RESET='\033[0m'
  printf "🟡 ${YELLOW}%s${RESET}\n" "$1"
}

log_error() {
  local RED='\033[1;31m'
  local RESET='\033[0m'
  printf "🔴 ${RED}%s${RESET}\n" "$1"
}

# ==============================
# Config & Args
# ==============================
DRY_RUN=false
ASSUME_YES=false
SKIP_PACKAGES=false
SKIP_CARGO=false

usage() {
  cat <<'USAGE'
Uso: ./install.sh [opções]

Opções:
  --dry             Mostra comandos sem executar
  --yes, -y         Não pergunta confirmações (modo automático)
  --skip-packages   Não instala pacotes via gerenciador do sistema
  --skip-cargo      Não faz bootstrap nem installs via cargo
  --help, -h        Mostra esta ajuda
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry)
      DRY_RUN=true
      ;;
    --yes|-y)
      ASSUME_YES=true
      ;;
    --skip-packages)
      SKIP_PACKAGES=true
      ;;
    --skip-cargo)
      SKIP_CARGO=true
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      log_error "Opção desconhecida: $1"
      usage
      exit 1
      ;;
  esac
  shift
done

run_cmd() {
  local cmd="$1"
  if [[ "$DRY_RUN" == true ]]; then
    log_info "[DRY RUN] $cmd"
  else
    eval "$cmd"
  fi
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

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &> /dev/null && pwd)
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

require_file "$SCRIPT_DIR/zshenv.zsh"
require_file "$SCRIPT_DIR/zshrc.zsh"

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
  run_cmd "$SUDO pacman -Syu --noconfirm --needed base-devel git"
  run_cmd 'tmp_yay_dir=$(mktemp -d) && git clone https://aur.archlinux.org/yay.git "$tmp_yay_dir/yay" && cd "$tmp_yay_dir/yay" && makepkg -si --noconfirm && rm -rf "$tmp_yay_dir"'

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
      run_cmd "$SUDO zypper --non-interactive install --no-confirm '$pkg'" || ok=false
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
  local pkgs=()

  case "$PKG_MANAGER" in
    yay|pacman)
      pkgs=(
        zsh git curl wget unzip zip tmux fzf bat eza fd ripgrep jq zoxide starship
        openssh neovim alacritty python python-pip nodejs npm go lazygit github-cli git-delta
        base-devel pkgconf openssl graphviz tree-sitter-cli stylua wl-clipboard xclip
        direnv docker docker-compose
      )
      ;;
    apt)
      # Base robusta para Ubuntu/Debian (server inclusive)
      pkgs=(
        zsh git curl wget unzip zip zstd p7zip-full tmux fzf bat ripgrep fd-find jq
        ca-certificates build-essential pkg-config libssl-dev clang libclang-dev cmake net-tools
        openssh-client neovim python3 python3-pip python3-venv nodejs npm golang-go
        direnv gh graphviz xclip wl-clipboard docker.io docker-compose-plugin
      )
      if [[ "$HAS_GUI" == true ]]; then
        pkgs+=(alacritty)
      fi
      # Ferramentas como eza/starship/lazygit/git-delta/stylua/tree-sitter
      # nao existem no APT padrao de muitas versoes Ubuntu/Pop!_OS.
      # Elas entram pelos fallbacks cargo/go abaixo para evitar ruido.
      ;;
    dnf)
      pkgs=(
        zsh git curl wget unzip zip tmux fzf bat eza fd-find ripgrep jq zoxide starship
        direnv openssh-clients neovim alacritty python3 python3-pip nodejs npm golang lazygit gh git-delta
        gcc make pkgconf-pkg-config openssl-devel graphviz tree-sitter-cli stylua
        wl-clipboard xclip docker docker-compose
      )
      ;;
    zypper)
      pkgs=(
        zsh git curl wget unzip zip tmux fzf bat eza fd ripgrep jq zoxide starship
        direnv openssh neovim alacritty python3 python3-pip nodejs npm go lazygit gh git-delta
        gcc make pkgconf-pkg-config libopenssl-devel graphviz tree-sitter-cli stylua
        wl-clipboard xclip docker docker-compose
      )
      ;;
    *)
      log_warn "Sem gerenciador de pacotes suportado. Pulando instalação automática."
      return
      ;;
  esac

  local pkg
  for pkg in "${pkgs[@]}"; do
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

  if command -v rustup >/dev/null 2>&1; then
    run_cmd "rustup update stable"
    # shellcheck disable=SC1090
    [[ -f "$HOME_DIR/.cargo/env" ]] && source "$HOME_DIR/.cargo/env"
  fi

  if command -v cargo >/dev/null 2>&1; then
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
  run_cmd "curl https://sh.rustup.rs -sSf | sh -s -- -y --profile minimal"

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

  run_cmd "cargo install --locked '$crate_name'"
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

  run_cmd "go install '$package_name'"
}

install_go_tools() {
  go_install_tool_if_missing lazygit github.com/jesseduffield/lazygit@latest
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

install_ai_clis() {
  log_info "Verificando CLIs de IA (claude, codex, opencode, 9router)..."

  if ! command -v claude >/dev/null 2>&1; then
    run_cmd "curl -fsSL https://claude.ai/install.sh | bash" || log_warn "Não foi possível instalar claude CLI via script oficial."
  fi

  ensure_npm

  if command -v npm >/dev/null 2>&1; then
    if ! command -v codex >/dev/null 2>&1; then
      run_cmd "npm install -g @openai/codex" || log_warn "Não foi possível instalar codex CLI automaticamente."
    fi

    if ! command -v opencode >/dev/null 2>&1; then
      run_cmd "npm install -g opencode-ai" || log_warn "Não foi possível instalar opencode CLI automaticamente."
    fi

    if ! command -v 9router >/dev/null 2>&1; then
      run_cmd "npm install -g 9router" || log_warn "Não foi possível instalar 9router CLI automaticamente."
    fi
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

files_to_link=(
  "zshenv.zsh:$HOME_DIR/.zshenv"
  "zshrc.zsh:$HOME_DIR/.zshrc"
  "zsh_aliases.zsh:$HOME_DIR/.zsh_aliases"
  "zsh_aliases_common.zsh:$HOME_DIR/.zsh_aliases_common"
  "zsh_aliases_arch.zsh:$HOME_DIR/.zsh_aliases_arch"
  "zsh_aliases_debian.zsh:$HOME_DIR/.zsh_aliases_debian"
  "zsh_aliases_fedora.zsh:$HOME_DIR/.zsh_aliases_fedora"
  "zsh_aliases_suse.zsh:$HOME_DIR/.zsh_aliases_suse"
  "zsh_aliases_wsl.zsh:$HOME_DIR/.zsh_aliases_wsl"
  "zsh_functions.zsh:$HOME_DIR/.zsh_functions"
  "zsh_functions_common.zsh:$HOME_DIR/.zsh_functions_common"
  "zsh_functions_arch.zsh:$HOME_DIR/.zsh_functions_arch"
  "zsh_functions_debian.zsh:$HOME_DIR/.zsh_functions_debian"
  "zsh_functions_fedora.zsh:$HOME_DIR/.zsh_functions_fedora"
  "zsh_functions_suse.zsh:$HOME_DIR/.zsh_functions_suse"
  "zsh_functions_platform.zsh:$HOME_DIR/.zsh_functions_platform"
  "zsh_functions_pkg_common.zsh:$HOME_DIR/.zsh_functions_pkg_common.zsh"
  "zsh_functions_pkg_arch.zsh:$HOME_DIR/.zsh_functions_pkg_arch.zsh"
  "zsh_functions_pkg_debian.zsh:$HOME_DIR/.zsh_functions_pkg_debian.zsh"
  "zsh_functions_pkg_fedora.zsh:$HOME_DIR/.zsh_functions_pkg_fedora.zsh"
  "zsh_functions_pkg_suse.zsh:$HOME_DIR/.zsh_functions_pkg_suse.zsh"
  "zsh_functions_git.zsh:$HOME_DIR/.zsh_functions_git"
  "zsh_functions_docker.zsh:$HOME_DIR/.zsh_functions_docker"
  "zsh_functions_extra.zsh:$HOME_DIR/.zsh_functions_extra.zsh"
  "zsh_functions_ai.zsh:$HOME_DIR/.zsh_functions_ai.zsh"
  "zsh_functions_ai_9router.zsh:$HOME_DIR/.zsh_functions_ai_9router.zsh"
  "fzf_setup.zsh:$HOME_DIR/.fzf.zsh"
  "fzf_options.zsh:$HOME_DIR/.fzf_options.zsh"
  "zsh_config.zsh:$HOME_DIR/.zsh_config.zsh"
  "starship.toml:$HOME_DIR/.config/starship.toml"
  "starship-powershell.toml:$HOME_DIR/.config/starship-powershell.toml"
  ".tmux.conf:$HOME_DIR/.tmux.conf"
)

dirs_to_link=(
  "nvim:$HOME_DIR/.config/nvim"
)

if [[ "$HAS_GUI" == true ]]; then
  files_to_link+=("alacritty.toml:$HOME_DIR/.config/alacritty/alacritty.toml")
else
  log_info "Ambiente sem GUI detectado; Alacritty será ignorado."
fi

files_to_copy=(
  "zshenv.local.example:$HOME_DIR/.zshenv.local.example"
)

apply_dotfiles() {
  log_info "Aplicando symlinks dos dotfiles..."

  local pair source_rel dest_path source_path
  for pair in "${files_to_link[@]}"; do
    source_rel="${pair%%:*}"
    dest_path="${pair#*:}"
    source_path="$SCRIPT_DIR/$source_rel"

    if [[ -f "$source_path" ]]; then
      link_with_backup "$source_path" "$dest_path"
    else
      log_warn "Arquivo de origem não encontrado, pulando: $source_path"
    fi
  done

  for pair in "${dirs_to_link[@]}"; do
    source_rel="${pair%%:*}"
    dest_path="${pair#*:}"
    source_path="$SCRIPT_DIR/$source_rel"

    if [[ -d "$source_path" ]]; then
      link_with_backup "$source_path" "$dest_path"
    else
      log_warn "Diretório de origem não encontrado, pulando: $source_path"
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
# tmux TPM + optimization
# ==============================
install_tmux_helpers() {
  log_info "Instalando helpers do tmux..."
  run_cmd "mkdir -p '$HOME_DIR/.local/bin'"

  run_cmd "cp '$SCRIPT_DIR/tmux-git-branch' '$HOME_DIR/.local/bin/tmux-git-branch'"
  run_cmd "chmod +x '$HOME_DIR/.local/bin/tmux-git-branch'"

  # fzf-preview requer fzf
  if [[ -f "$SCRIPT_DIR/fzf-preview" ]]; then
    if command -v fzf >/dev/null 2>&1; then
      run_cmd "cp '$SCRIPT_DIR/fzf-preview' '$HOME_DIR/.local/bin/fzf-preview'"
      run_cmd "chmod +x '$HOME_DIR/.local/bin/fzf-preview'"
    else
      log_warn "fzf não encontrado; fzf-preview não instalado."
    fi
  else
    log_warn "fzf-preview não encontrado no repositório."
  fi

  # tmux-fzf.sh requer fzf e tmux
  if [[ -f "$SCRIPT_DIR/tmux-fzf.sh" ]]; then
    if command -v fzf >/dev/null 2>&1 && command -v tmux >/dev/null 2>&1; then
      run_cmd "cp '$SCRIPT_DIR/tmux-fzf.sh' '$HOME_DIR/.local/bin/tmux-fzf.sh'"
      run_cmd "chmod +x '$HOME_DIR/.local/bin/tmux-fzf.sh'"
    else
      log_warn "fzf ou tmux não encontrado; tmux-fzf.sh não instalado."
    fi
  else
    log_warn "tmux-fzf.sh não encontrado no repositório."
  fi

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

warn_docker_group() {
  if ! command -v docker >/dev/null 2>&1; then
    return
  fi

  if id -nG "$USER" 2>/dev/null | tr ' ' '\n' | grep -qx docker; then
    log_success "Usuário já está no grupo docker."
    return
  fi

  log_warn "Docker instalado, mas o usuário atual não está no grupo docker."
  log_info "Para usar docker sem sudo: sudo usermod -aG docker '$USER'"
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
    if [[ -n "$SUDO" ]]; then
      run_cmd "chsh -s '$(command -v zsh)' '$USER'" || log_warn "Não foi possível alterar shell padrão automaticamente."
    else
      run_cmd "chsh -s '$(command -v zsh)' '$USER'" || log_warn "Não foi possível alterar shell padrão automaticamente."
    fi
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
  verify_command_group "tmux" tmux
  verify_command_group "fzf" fzf
  verify_command_group "bat" bat batcat
  verify_command_group "fd" fd fdfind
  verify_command_group "ripgrep" rg
  verify_command_group "jq" jq
  verify_command_group "zoxide" zoxide
  verify_command_group "starship" starship
  verify_command_group "neovim" nvim
  verify_command_group "python" python3 python
  verify_command_group "pip" pip3 pip
  verify_command_group "node" node
  verify_command_group "npm" npm
  verify_command_group "go" go
  verify_command_group "cargo" cargo
  verify_command_group "GitHub CLI" gh
  verify_command_group "lazygit" lazygit
  verify_command_group "eza/exa" eza exa
  verify_command_group "git-delta" delta
  verify_command_group "graphviz/dot" dot
  verify_command_group "tree-sitter CLI" tree-sitter
  verify_command_group "stylua" stylua
  verify_command_group "direnv" direnv
  if command -v mise >/dev/null 2>&1; then
    log_success "OK: version manager (mise)"
  elif command -v asdf >/dev/null 2>&1; then
    log_success "OK: version manager (asdf fallback)"
  else
    log_warn "Pendente: version manager (neither mise nor asdf found)"
  fi
  verify_command_group "clipboard" wl-copy xclip pbcopy clip.exe
  if [[ "$HAS_GUI" == true ]]; then
    verify_command_group "alacritty" alacritty
  fi
  verify_command_group "docker" docker
  log_info "Verificando CLIs de IA opcionais..."
  verify_command_group "codex CLI opcional" codex
  verify_command_group "claude CLI opcional" claude
  verify_command_group "opencode CLI opcional" opencode
  verify_command_group "9router CLI opcional" 9router

  if [[ -f "$HOME_DIR/.local/share/zinit/zinit.git/zinit.zsh" ]]; then
    log_success "OK: zinit"
  else
    log_warn "Pendente: zinit ($HOME_DIR/.local/share/zinit/zinit.git/zinit.zsh)"
  fi

  if [[ -L "$HOME_DIR/.config/nvim" ]]; then
    log_success "OK: ~/.config/nvim symlink"
  else
    log_warn "Pendente: ~/.config/nvim não é symlink para o repo"
  fi
}

# ==============================
# Main
# ==============================
main() {
  log_info "Iniciando instalador dos dotfiles em: $SCRIPT_DIR"

  install_packages
  ensure_path_helpers
  install_mise
  ensure_cargo
  install_cargo_tools
  install_go_tools
  install_ai_clis

  install_zinit
  apply_dotfiles
  install_tmux_helpers
  install_tmux_plugins
  sync_neovim_plugins
  optimize_zsh
  maybe_set_default_shell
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
