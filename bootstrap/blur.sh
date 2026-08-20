#!/usr/bin/env bash
# =============================================================================
# bootstrap/blur.sh — Patch lifecycle idempotente para Blur My Shell
# =============================================================================
# O RPM gnome-shell-extension-blur-my-shell instala a extensão em:
#   /usr/share/gnome-shell/extensions/blur-my-shell@aunetx
#
# GNOME Shell prioriza instalações locais:
#   ~/.local/share/gnome-shell/extensions/blur-my-shell@aunetx
#
# O patch de lifecycle corrige crash "already disposed" no Coverflow Alt-Tab.
# Este script aplica o patch em QUALQUER path ativo do Blur My Shell com
# fallback idempotente, preservando backups.
# =============================================================================

# Determina o path da instalação ativa do Blur My Shell
# Prioridade: ~/.local/share > /usr/share (espelha o GNOME Shell)
resolve_blur_path() {
  local uuid="blur-my-shell@aunetx"
  for base in \
    "$HOME/.local/share/gnome-shell/extensions/$uuid" \
    "/usr/share/gnome-shell/extensions/$uuid"; do
    if [[ -d "$base" ]]; then
      echo "$base"
      return 0
    fi
  done
  return 1
}

# Aplica o patch de lifecycle em um path de extensão
# Args: $1 = path base da extensão
# Returns: 0 se aplicado ou já aplicado, 1 se falhar
apply_blur_patch() {
  local ext_path="${1:?path da extensão requerido}"
  local target="$ext_path/components/coverflow_alt_tab.js"
  local patch_file="$DOTFILES_ROOT/patches/blur-my-shell/coverflow-alt-tab-lifecycle.patch"
  local backup="$target.bak-patchese-$(date +%Y%m%d)"

  if [[ ! -f "$target" ]]; then
    ui_error "Arquivo alvo não encontrado: $target"
    return 1
  fi

  if [[ ! -f "$patch_file" ]]; then
    ui_error "Patch não encontrado: $patch_file"
    return 1
  fi

  # Idempotency: skip if patch already applied (marker present)
  if grep -q '_bms_coverflow_destroyed' "$target" 2>/dev/null; then
    ui_ok "Blur My Shell lifecycle patch já aplicado (skip)"
    return 0
  fi

  # Create backup before patching (only if not already backed up today)
  if [[ ! -f "$backup" ]]; then
    cp "$target" "$backup"
    ui_warn "Backup criado: $backup"
  fi

  # Apply patch with directory context for correct path resolution
  if (cd "$(dirname "$target")" && patch -p1 < "$patch_file"); then
    ui_ok "Blur My Shell lifecycle patch aplicado com sucesso"
    return 0
  else
    local patch_exit=$?
    ui_error "Falha ao aplicar patch (exit $patch_exit)"
    ui_error "Restaurando backup..."
    cp "$backup" "$target" 2>/dev/null
    return 1
  fi
}

# Instala/ensure Blur My Shell patch no path ativo
# Usado pelo bootstrap após instalar o pacote RPM
install_blur_patch() {
  local ext_path
  ext_path=$(resolve_blur_path)
  if [[ -z "$ext_path" ]]; then
    ui_error "Blur My Shell não encontrado em ~/.local/share ou /usr/share"
    ui_error "Instale via 'sudo dnf install gnome-shell-extension-blur-my-shell'"
    return 1
  fi

  apply_blur_patch "$ext_path"
}
