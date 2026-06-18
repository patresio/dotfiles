# ==============================================================================
# FUNÇÕES EXTRAS — Automação e Manutenção
# ==============================================================================

# --- sysupdate: Atualiza TUDO (multi-distro, Zinit, Tmux) --------------------
sysupdate() {
  echo "🚀 Iniciando atualização completa do sistema..."
  echo ""

  # 1. Atualização de pacotes (distro-aware)
  echo "📦 Atualizando pacotes do sistema ($(pkg_manager 2>/dev/null || echo desconhecido))..."
  if typeset -f pkg_update >/dev/null 2>&1; then
    pkg_update || { echo "❌ Falha na atualização de pacotes."; return 1; }
  else
    echo "⚠️  Wrappers de plataforma não carregados. Pulando atualização de pacotes."
  fi
  echo "✅ Sistema atualizado."
  echo ""

  # 2. Atualização do Zinit (Plugins Zsh)
  echo "⚡ Atualizando plugins do Zinit..."
  zinit self-update
  zinit update --all
  echo "✅ Zinit atualizado."
  echo ""

  # 3. Atualização dos Plugins do Tmux (TPM)
  if [[ -d "$HOME/.tmux/plugins/tpm" ]]; then
    echo "🖥️  Atualizando plugins do Tmux..."
    "$HOME/.tmux/plugins/tpm/bin/update_plugins" all
    echo "✅ Tmux plugins atualizados."
  else
    echo "⚠️  TPM (Tmux Plugin Manager) não encontrado."
  fi
  echo ""

  # 4. Limpeza de cache (opcional)
  echo "🧹 Limpando caches antigos..."
  if typeset -f pkg_cache_clean >/dev/null 2>&1; then
    pkg_cache_clean || true
  else
    echo "⚠️  Wrapper de cache não carregado; pulando."
  fi
  
  echo ""
  echo "🎉 TUDO PRONTO! Sistema 100% atualizado."
}
