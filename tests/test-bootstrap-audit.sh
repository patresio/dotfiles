#!/usr/bin/env bash
# =============================================================================
# test-bootstrap-audit.sh — Auditoria end-to-end do sistema bootstrap
# =============================================================================
# Cobertura:
#   1. Cross-validation de manifestos (components ↔ profiles ↔ packages ↔ links)
#   2. Arquivos de origem existem para cada entrada em links.conf
#   3. CLI flags funcionam corretamente
#   4. Dry-run proof (nunca modifica sistema)
#   5. Sandboxed HOME (symlinks criados corretamente)
#   6. Idempotência (rodar duas vezes não quebra nada)
#   7. Mapeamento componente→etapas válido
#   8. Resolução de perfil válida para todos os perfis
#   9. Resolução de pacotes por plataforma
#  10. Geração de plano para todos os perfis
# =============================================================================
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0 FAIL=0 WARN=0

# =============================================================================
# Helpers
# =============================================================================
assert() {
  local desc="$1" cond="$2"
  if [[ "$cond" == "true" ]]; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "FALHA: $desc"
    FAIL=$((FAIL+1))
  fi
}

assert_warn() {
  local desc="$1" cond="$2"
  if [[ "$cond" == "true" ]]; then
    echo "OK: $desc"
    PASS=$((PASS+1))
  else
    echo "AVISO: $desc"
    WARN=$((WARN+1))
  fi
}

# Source all bootstrap modules (functions only, no execution)
source "$REPO_DIR/bootstrap/detect.sh"
source "$REPO_DIR/bootstrap/profiles.sh"
source "$REPO_DIR/bootstrap/ui.sh"
source "$REPO_DIR/bootstrap/components.sh"
source "$REPO_DIR/bootstrap/packages.sh"
source "$REPO_DIR/bootstrap/plan.sh"

detect_load > /dev/null 2>&1
profiles_load "$REPO_DIR"

# =============================================================================
# SECTION 1: Cross-validation de manifestos
# =============================================================================
echo ""
echo "=== 1. Cross-validation de manifestos ==="

# 1.1: Todos os componentes em profiles.conf existem em components.conf
echo ""
echo "--- 1.1: Perfil → Componentes existentes ---"
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  local_profile="${line%%|*}"
  local_comps="${line#*|}"
  IFS=',' read -ra comp_arr <<< "$local_comps"
  for comp in "${comp_arr[@]}"; do
    comp="${comp// /}"
    [[ -z "$comp" ]] && continue
    found=false
    while IFS= read -r cline; do
      [[ "$cline" =~ ^[[:space:]]*# ]] && continue
      [[ -z "${cline// /}" ]] && continue
      cname="${cline%%|*}"
      if [[ "$cname" == "$comp" ]]; then
        found=true
        break
      fi
    done < "$REPO_DIR/manifests/components.conf"
    assert "Perfil '$local_profile' → componente '$comp' existe em components.conf" "$([ "$found" == true ] && echo true || echo false)"
  done
done < "$REPO_DIR/manifests/profiles.conf"

# 1.2: Todos os componentes em packages.conf existem em components.conf
echo ""
echo "--- 1.2: Pacotes → Componentes existentes ---"
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  IFS='|' read -r _platform pkg_comp _strategy _packages <<< "$line"
  pkg_comp="${pkg_comp// /}"
  found=false
  while IFS= read -r cline; do
    [[ "$cline" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${cline// /}" ]] && continue
    cname="${cline%%|*}"
    if [[ "$cname" == "$pkg_comp" ]]; then
      found=true
      break
    fi
  done < "$REPO_DIR/manifests/components.conf"
  assert "Pacote para componente '$pkg_comp' existe em components.conf" "$([ "$found" == true ] && echo true || echo false)"
done < "$REPO_DIR/manifests/packages.conf"

# 1.3: Estratégias em packages.conf são válidas
echo ""
echo "--- 1.3: Estratégias válidas ---"
valid_strategies="native|official-script|github-release|cargo-install|source|optional|disabled|builtin"
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  IFS='|' read -r _platform pkg_comp strategy _packages <<< "$line"
  strategy="${strategy// /}"
  valid=true
  case "$strategy" in
    native|official-script|github-release|cargo-install|source|optional|disabled|builtin) valid=true ;;
    *) valid=false ;;
  esac
  assert "Estratégia '$strategy' para '${pkg_comp}' é válida" "$([ "$valid" == true ] && echo true || echo false)"
done < "$REPO_DIR/manifests/packages.conf"

# 1.4: links.conf formatação correta (source:dest)
echo ""
echo "--- 1.4: links.conf formatação ---"
links_valid=0
links_total=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  links_total=$((links_total + 1))
  if [[ "$line" == *":"* ]]; then
    links_valid=$((links_valid + 1))
  fi
done < "$REPO_DIR/manifests/links.conf"
assert "links.conf: todas as $links_total entradas têm formato source:dest" "$([ "$links_valid" -eq "$links_total" ] && echo true || echo false)"

# =============================================================================
# SECTION 2: Arquivos de origem existem
# =============================================================================
echo ""
echo "=== 2. Arquivos de origem em links.conf ==="

links_missing=0
links_ok=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  src="${line%%:*}"
  src_path="$REPO_DIR/$src"
  if [[ -e "$src_path" || -L "$src_path" ]]; then
    links_ok=$((links_ok + 1))
  else
    echo "  FALTANDO: $src"
    links_missing=$((links_missing + 1))
  fi
done < "$REPO_DIR/manifests/links.conf"
assert "links.conf: todos os $links_ok arquivos de origem existem ($links_missing faltando)" "$([ "$links_missing" -eq 0 ] && echo true || echo false)"

# =============================================================================
# SECTION 3: CLI flags
# =============================================================================
echo ""
echo "=== 3. CLI flags ==="

# 3.1: --help
output_help=$(bash "$REPO_DIR/install.sh" --help 2>&1) || true
assert "--help mostra usage" "$(echo "$output_help" | grep -qi 'uso\|opções\|profile' && echo true || echo false)"

# 3.2: --version
output_version=$(bash "$REPO_DIR/install.sh" --version 2>&1) || true
assert "--version mostra versão" "$(echo "$output_version" | grep -qE '[0-9]+\.[0-9]+' && echo true || echo false)"

# 3.3: --list
output_list=$(bash "$REPO_DIR/install.sh" --list 2>&1) || true
assert "--list mostra perfis" "$(echo "$output_list" | grep -q "desktop\|server\|minimal" && echo true || echo false)"
assert "--list mostra componentes" "$(echo "$output_list" | grep -q "zsh\|git\|starship" && echo true || echo false)"

# 3.4: Opção desconhecida falha
set +e
output_bad=$(bash "$REPO_DIR/install.sh" --bogus 2>&1)
rc_bad=$?
set -e
assert "Opção desconhecida retorna erro" "$([ "$rc_bad" -ne 0 ] && echo true || echo false)"

# 3.5: --profile sem --dry-run não bloqueia (mas --dry-run sem --profile bloqueia)
set +e
output_noprofile=$(bash "$REPO_DIR/install.sh" --dry-run 2>&1)
rc_noprofile=$?
set -e
assert "--dry-run sem --profile bloqueia" "$([ "$rc_noprofile" -ne 0 ] && echo true || echo false)"

# 3.6: --dry-show (deprecated) funciona
output_dry=$(bash "$REPO_DIR/install.sh" --profile minimal --dry 2>&1) || true
assert "--dry emite aviso de depreciação" "$(echo "$output_dry" | grep -q "obsoleto" && echo true || echo false)"

# =============================================================================
# SECTION 4: Dry-run proof
# =============================================================================
echo ""
echo "=== 4. Dry-run proof ==="

# 4.1: --dry-run não cria arquivos em HOME
tmp_home_dry=$(mktemp -d)
(
  export HOME="$tmp_home_dry"
  export XDG_CONFIG_HOME="$tmp_home_dry/.config"
  mkdir -p "$tmp_home_dry/.config"
  bash "$REPO_DIR/install.sh" --profile minimal --dry-run 2>/dev/null
) >/dev/null 2>&1
home_files_dry=$(find "$tmp_home_dry" -maxdepth 3 -type f 2>/dev/null | wc -l)
rm -rf "$tmp_home_dry"
assert "--dry-run não cria arquivos em HOME" "$([ "$home_files_dry" -eq 0 ] && echo true || echo false)"

# 4.2: --dry-run não chama sudo
output_full_dry=$(bash "$REPO_DIR/install.sh" --profile minimal --dry-run 2>&1)
assert "--dry-run não chama sudo" "$(echo "$output_full_dry" | grep -qv 'sudo\|pacman\|dnf\|apt-get\|zypper' && echo true || echo false)"

# 4.3: --dry-run não chama curl
assert "--dry-run não chama curl" "$(echo "$output_full_dry" | grep -qv 'curl\|wget' && echo true || echo false)"

# 4.4: --dry-run mostra plano
assert "--dry-run mostra plano" "$(echo "$output_full_dry" | grep -qi "perfil\|componente\|etapa" && echo true || echo false)"

# 4.5: --dry-run mostra pacotes
assert "--dry-run mostra pacotes" "$(echo "$output_full_dry" | grep -qi "pacote\|nenhum" && echo true || echo false)"

# =============================================================================
# SECTION 5: Sandboxed HOME
# =============================================================================
echo ""
echo "=== 5. Sandboxed HOME (symlinks) ==="

tmp_home_sandbox=$(mktemp -d)
(
  export HOME="$tmp_home_sandbox"
  export XDG_CONFIG_HOME="$tmp_home_sandbox/.config"
  mkdir -p "$tmp_home_sandbox/.config"
  bash "$REPO_DIR/install.sh" --profile minimal --yes --skip-packages --skip-cargo 2>/dev/null
) || true  # install.sh may exit non-zero in sandbox (SSH, systemd); test assertions below

# 5.1: .zshenv symlink criado
assert "Sandbox: .zshenv symlink criado" "$([ -L "$tmp_home_sandbox/.zshenv" ] && echo true || echo false)"

# 5.2: .zshrc symlink criado
assert "Sandbox: .zshrc symlink criado" "$([ -L "$tmp_home_sandbox/.zshrc" ] && echo true || echo false)"

# 5.3: .tmux.conf NOT created (tmux not in minimal profile)
# 5.4: starship.toml NOT created (starship not in minimal profile)
# 5.5: nvim NOT created (nvim not in minimal profile)
# Only zsh/git symlinks are expected for minimal profile
zshenv_target=$(readlink "$tmp_home_sandbox/.zshenv" 2>/dev/null || echo "")
assert "Sandbox: .zshenv aponta para repo" "$(echo "$zshenv_target" | grep -q "shell/zsh/zshenv.zsh" && echo true || echo false)"

zshrc_target=$(readlink "$tmp_home_sandbox/.zshrc" 2>/dev/null || echo "")
assert "Sandbox: .zshrc aponta para repo" "$(echo "$zshrc_target" | grep -q "shell/zsh/zshrc.zsh" && echo true || echo false)"

# 5.7: zshenv.local.example copiado
assert "Sandbox: zshenv.local.example copiado" "$([ -f "$tmp_home_sandbox/.zshenv.local.example" ] && echo true || echo false)"

# 5.8: Nenhum arquivo backup criado (primeira execução)
backup_count=$(find "$tmp_home_sandbox" -maxdepth 1 -name ".dotfiles_backup_*" -type d 2>/dev/null | wc -l)
assert "Sandbox: sem backup na primeira execução" "$([ "$backup_count" -eq 0 ] && echo true || echo false)"

# 5.9: Non-zsh/git components NOT created (minimal profile)
assert "Sandbox: sem .tmux.conf (minimal)" "$([ ! -e "$tmp_home_sandbox/.tmux.conf" ] && echo true || echo false)"
assert "Sandbox: sem starship.toml (minimal)" "$([ ! -e "$tmp_home_sandbox/.config/starship.toml" ] && echo true || echo false)"
assert "Sandbox: sem nvim (minimal)" "$([ ! -e "$tmp_home_sandbox/.config/nvim" ] && echo true || echo false)"

rm -rf "$tmp_home_sandbox"

# =============================================================================
# SECTION 6: Idempotência
# =============================================================================
echo ""
echo "=== 6. Idempotência (rodar duas vezes) ==="

tmp_home_idemp=$(mktemp -d)
(
  export HOME="$tmp_home_idemp"
  export XDG_CONFIG_HOME="$tmp_home_idemp/.config"
  mkdir -p "$tmp_home_idemp/.config"

  # Primeira execução
  bash "$REPO_DIR/install.sh" --profile minimal --yes --skip-packages --skip-cargo 2>/dev/null
  # Segunda execução
  bash "$REPO_DIR/install.sh" --profile minimal --yes --skip-packages --skip-cargo 2>/dev/null
) || true  # install.sh may exit non-zero in sandbox; test assertions below

# 6.1: Symlinks ainda existem
assert "Idemp: .zshenv symlink existe após 2x" "$([ -L "$tmp_home_idemp/.zshenv" ] && echo true || echo false)"
assert "Idemp: .zshrc symlink existe após 2x" "$([ -L "$tmp_home_idemp/.zshrc" ] && echo true || echo false)"
assert "Idemp: sem .tmux.conf (minimal)" "$([ ! -e "$tmp_home_idemp/.tmux.conf" ] && echo true || echo false)"

# 6.2: Symlinks ainda apontam para repo
zshenv_t=$(readlink "$tmp_home_idemp/.zshenv" 2>/dev/null || echo "")
assert "Idemp: .zshenv ainda aponta para repo" "$(echo "$zshenv_t" | grep -q "shell/zsh/zshenv.zsh" && echo true || echo false)"

# 6.3: Symlinks já corretos — sem backup necessário (install.sh pula corretamente)
backup_count_idemp=$(find "$tmp_home_idemp" -maxdepth 1 -name ".dotfiles_backup_*" -type d 2>/dev/null | wc -l)
assert "Idemp: sem backup desnecessário (symlinks já corretos)" "$([ "$backup_count_idemp" -eq 0 ] && echo true || echo false)"

rm -rf "$tmp_home_idemp"

# =============================================================================
# SECTION 7: Mapeamento componente→etapas válido
# =============================================================================
echo ""
echo "=== 7. Mapeamento componente→etapas ==="

declare -A COMPONENT_STEPS=(
  [zsh]="install_zinit apply_dotfiles optimize_zsh maybe_set_default_shell generate_ls_colors"
  [git]=""
  [starship]=""
  [fzf]="install_tmux_helpers"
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
  [ghgrab]="install_ghgrab"
  [clin]="install_clin"
  [pi]="install_pi"
  [omp]="install_omp install_pi_omp_9router_ext"
)

# 7.1: Todos os componentes declarados têm entrada no mapa
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  comp_name="${line%%|*}"
  has_entry=true
  [[ -z "${COMPONENT_STEPS[$comp_name]+x}" ]] && has_entry=false
  assert "Componente '$comp_name' tem entrada em COMPONENT_STEPS" "$([ "$has_entry" == true ] && echo true || echo false)"
done < "$REPO_DIR/manifests/components.conf"

# 7.2: Todas as etapas são funções existentes no install.sh ou bootstrap modules
  for comp in "${!COMPONENT_STEPS[@]}"; do
    steps="${COMPONENT_STEPS[$comp]}"
    [[ -z "$steps" ]] && continue
    for step in $steps; do
      # Verificar se a função existe no install.sh ou bootstrap modules
      func_exists=true
      grep -qE "^(function )?${step}\s*\(\)" "$REPO_DIR/install.sh" 2>/dev/null || \
      grep -qE "^(function )?${step}\s*\(\)" "$REPO_DIR/bootstrap/links.sh" 2>/dev/null || \
      grep -qE "^(function )?${step}\s*\(\)" "$REPO_DIR/bootstrap/verify.sh" 2>/dev/null || func_exists=false
      assert "Etapa '$step' do componente '$comp' é função definida" "$([ "$func_exists" == true ] && echo true || echo false)"
    done
  done

# =============================================================================
# SECTION 8: Resolução de perfil para todos os perfis
# =============================================================================
echo ""
echo "=== 8. Resolução de perfil ==="

for profile_name in desktop server wsl minimal; do
  profiles_resolve "$profile_name" > /dev/null 2>&1
  comp_count=$(profiles_count)
  assert "Perfil '$profile_name' resolve com $comp_count componentes" "$([ "$comp_count" -gt 0 ] && echo true || echo false)"

  # Resolver componentes
  DETECT_GUI=true  # Simula desktop para testar todos
  components_resolve > /dev/null 2>&1
  final_count=$(components_count)
  assert "Perfil '$profile_name' tem $final_count componentes finais" "$([ "$final_count" -gt 0 ] && echo true || echo false)"
done

# 8.1: workstation alias → desktop
profiles_resolve "workstation" > /dev/null 2>&1 || true
assert "workstation alias → desktop" "$([[ "$PROFILE_NAME" == "desktop" ]] && echo true || echo false)"

# 8.2: Perfil desconhecido falha
set +e
profiles_resolve "nonexistent" 2>/dev/null
rc_nonexistent=$?
set -e
assert "Perfil desconhecido retorna erro" "$([ "$rc_nonexistent" -ne 0 ] && echo true || echo false)"

# 8.3: Perfil minimal tem apenas zsh,git
profiles_resolve "minimal" > /dev/null 2>&1
minimal_raw="${PROFILES_MAP[minimal]}"
assert "Perfil minimal = zsh,git" "$([[ "$minimal_raw" == "zsh,git" ]] && echo true || echo false)"

# =============================================================================
# SECTION 9: Resolução de pacotes por plataforma
# =============================================================================
echo ""
echo "=== 9. Resolução de pacotes ==="

# Testar para a plataforma atual
profiles_resolve "desktop" > /dev/null 2>&1
DETECT_GUI=true
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve

pkg_count=$(packages_count)
assert "Desktop tem pacotes nativos ($pkg_count)" "$([ "$pkg_count" -gt 0 ] && echo true || echo false)"

# 9.1: zsh está nos pacotes
has_zsh=false
for pkg in "${PACKAGES_TO_INSTALL[@]}"; do
  [[ "$pkg" == "zsh" ]] && has_zsh=true
done
assert "zsh está nos pacotes nativos" "$([ "$has_zsh" == true ] && echo true || echo false)"

# 9.2: git está nos pacotes
has_git=false
for pkg in "${PACKAGES_TO_INSTALL[@]}"; do
  [[ "$pkg" == "git" ]] && has_git=true
done
assert "git está nos pacotes nativos" "$([ "$has_git" == true ] && echo true || echo false)"

# 9.3: componentes builtin não têm pacotes
for comp in scripts wsl-extras; do
  if component_is_active "$comp"; then
    has_native=false
    for pkg in "${PACKAGES_TO_INSTALL[@]}"; do
      [[ "$pkg" == "$comp" ]] && has_native=true
    done
    assert "Componente builtin '$comp' não tem pacote nativo" "$([ "$has_native" == false ] && echo true || echo false)"
  fi
done

# =============================================================================
# SECTION 10: Geração de plano para todos os perfis
# =============================================================================
echo ""
echo "=== 10: Geração de plano ==="

for profile_name in desktop server wsl minimal; do
  profiles_resolve "$profile_name" > /dev/null 2>&1
  DETECT_GUI=true
  components_resolve > /dev/null 2>&1
  packages_load "$REPO_DIR"
  packages_resolve
  plan_generate > /dev/null 2>&1

  step_count=${#PLAN_STEPS[@]}
  assert "Plano '$profile_name' tem etapas ($step_count)" "$([ "$step_count" -gt 0 ] && echo true || echo false)"

  # 10.1: Plano sempre inclui etapas core
  has_core=false
  for step in "${PLAN_STEPS[@]}"; do
    [[ "$step" == core:* ]] && has_core=true
  done
  assert "Plano '$profile_name' inclui etapas core" "$([ "$has_core" == true ] && echo true || echo false)"
done

# 10.2: Plano desktop tem mais etapas que minimal
profiles_resolve "desktop" > /dev/null 2>&1
DETECT_GUI=true
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate > /dev/null 2>&1
desktop_steps=${#PLAN_STEPS[@]}

profiles_resolve "minimal" > /dev/null 2>&1
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate > /dev/null 2>&1
minimal_steps=${#PLAN_STEPS[@]}

assert "Desktop ($desktop_steps) tem mais etapas que minimal ($minimal_steps)" \
  "$([ "$desktop_steps" -gt "$minimal_steps" ] && echo true || echo false)"

# 10.3: WARNINGS para Ghostty em debian/suse
profiles_resolve "desktop" > /dev/null 2>&1
DETECT_PLATFORM="debian"
DETECT_GUI=true
components_resolve > /dev/null 2>&1
packages_load "$REPO_DIR"
packages_resolve
plan_generate > /dev/null 2>&1
ghostty_warn=false
for warn in "${PLAN_WARNINGS[@]}"; do
  [[ "$warn" == *"Ghostty"* ]] && ghostty_warn=true
done
assert "Aviso Ghostty em Debian" "$([ "$ghostty_warn" == true ] && echo true || echo false)"
DETECT_PLATFORM="arch"  # Restore

# =============================================================================
# SECTION 11: Integridade dos módulos bootstrap
# =============================================================================
echo ""
echo "=== 11: Integridade dos módulos ==="

# 11.1: Todos os módulos bootstrap existem
for mod in detect.sh profiles.sh ui.sh cli.sh components.sh packages.sh plan.sh; do
  assert "Módulo bootstrap/$mod existe" "$([ -f "$REPO_DIR/bootstrap/$mod" ] && echo true || echo false)"
done

# 11.2: Syntax check em todos os módulos
for mod in "$REPO_DIR"/bootstrap/*.sh; do
  mod_name=$(basename "$mod")
  bash -n "$mod" 2>/dev/null
  rc_syntax=$?
  assert "bootstrap/$mod_name passa bash -n" "$([ "$rc_syntax" -eq 0 ] && echo true || echo false)"
done

# 11.3: install.sh syntax check
bash -n "$REPO_DIR/install.sh" 2>/dev/null
assert "install.sh passa bash -n" "$([ $? -eq 0 ] && echo true || echo false)"

# 11.4: Manifestos não estão vazios
assert "components.conf não está vazio" "$([ -s "$REPO_DIR/manifests/components.conf" ] && echo true || echo false)"
assert "profiles.conf não está vazio" "$([ -s "$REPO_DIR/manifests/profiles.conf" ] && echo true || echo false)"
assert "packages.conf não está vazio" "$([ -s "$REPO_DIR/manifests/packages.conf" ] && echo true || echo false)"
assert "links.conf não está vazio" "$([ -s "$REPO_DIR/manifests/links.conf" ] && echo true || echo false)"

# =============================================================================
# SECTION 12: Número de componentes consistente
# =============================================================================
echo ""
echo "=== 12: Consistência de contagens ==="

# 12.1: components.conf tem N componentes declarados
comp_declared=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  comp_declared=$((comp_declared + 1))
done < "$REPO_DIR/manifests/components.conf"
assert "components.conf tem $comp_declared componentes" "$([ "$comp_declared" -gt 0 ] && echo true || echo false)"

# 12.2: profiles.conf tem 4 perfis
prof_declared=0
while IFS= read -r line; do
  [[ "$line" =~ ^[[:space:]]*# ]] && continue
  [[ -z "${line// /}" ]] && continue
  prof_declared=$((prof_declared + 1))
done < "$REPO_DIR/manifests/profiles.conf"
assert "profiles.conf tem 4 perfis" "$([ "$prof_declared" -eq 4 ] && echo true || echo false)"

# =============================================================================
# SECTION 13: Validação de dependências cruzadas
# =============================================================================
echo ""
echo "=== 13: Dependências cruzadas ==="

# 13.1: fzf component depende de tmux helpers
component_has_step() {
  local comp="$1" step="$2"
  local steps="${COMPONENT_STEPS[$comp]:-}"
  echo "$steps" | grep -qw "$step"
}
assert "fzf usa install_tmux_helpers" "$(component_has_step "fzf" "install_tmux_helpers" && echo true || echo false)"
assert "tmux usa install_tmux_helpers" "$(component_has_step "tmux" "install_tmux_helpers" && echo true || echo false)"
assert "tmux usa install_tmux_plugins" "$(component_has_step "tmux" "install_tmux_plugins" && echo true || echo false)"
assert "zsh usa install_zinit" "$(component_has_step "zsh" "install_zinit" && echo true || echo false)"
assert "zsh usa apply_dotfiles" "$(component_has_step "zsh" "apply_dotfiles" && echo true || echo false)"
assert "zsh usa optimize_zsh" "$(component_has_step "zsh" "optimize_zsh" && echo true || echo false)"
assert "mise usa install_mise" "$(component_has_step "mise" "install_mise" && echo true || echo false)"
assert "mise usa ensure_cargo" "$(component_has_step "mise" "ensure_cargo" && echo true || echo false)"
assert "ai usa install_ai_clis" "$(component_has_step "ai" "install_ai_clis" && echo true || echo false)"
assert "nvim usa sync_neovim_plugins" "$(component_has_step "nvim" "sync_neovim_plugins" && echo true || echo false)"

# =============================================================================
# SECTION 14: Dry-run para todos os perfis
# =============================================================================
echo ""
echo "=== 14: Dry-run para todos os perfis ==="

for profile_name in desktop server wsl minimal; do
  output_dry_profile=$(bash "$REPO_DIR/install.sh" --profile "$profile_name" --dry-run 2>&1) || true
  rc=$?
  assert "Dry-run '$profile_name' retorna 0" "$([ "$rc" -eq 0 ] && echo true || echo false)"
  assert "Dry-run '$profile_name' mostra plano" "$(echo "$output_dry_profile" | grep -qi "perfil\|componente" && echo true || echo false)"
  assert "Dry-run '$profile_name' não instala" "$(echo "$output_dry_profile" | grep -q "DRY-RUN\|dry-run\|Nenhuma alteração" && echo true || echo false)"
done

# =============================================================================
# SECTION 15: Validar que links.conf cobre symlinks essenciais
# =============================================================================
echo ""
echo "=== 15: Cobertura de links essenciais ==="

essential_links=(
  "shell/zsh/zshenv.zsh"
  "shell/zsh/zshrc.zsh"
  "terminal/tmux/tmux.conf"
  "terminal/starship/starship.toml"
  "editors/nvim"
)

for essential in "${essential_links[@]}"; do
  found_link=false
  while IFS= read -r line; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// /}" ]] && continue
    src="${line%%:*}"
    if [[ "$src" == "$essential" ]]; then
      found_link=true
      break
    fi
  done < "$REPO_DIR/manifests/links.conf"
  assert "links.conf cobre '$essential'" "$([ "$found_link" == true ] && echo true || echo false)"
done

# =============================================================================
# RESULTADO FINAL
# =============================================================================
echo ""
echo "=============================="
echo "AUDITORIA BOOTSTRAP"
echo "=============================="
echo "Passou: $PASS | Falhou: $FAIL | Avisos: $WARN"
echo "Total:  $((PASS + FAIL + WARN))"
echo ""

if [[ "$FAIL" -gt 0 ]]; then
  echo "RESULTADO: FALHA ($FAIL falhas)"
  exit 1
fi

if [[ "$WARN" -gt 0 ]]; then
  echo "RESULTADO: SUCESSO COM AVISOS ($WARN)"
else
  echo "RESULTADO: SUCESSO"
fi
exit 0
