# ==============================================================================
# FUNÇÕES EXTRAS — Automação e Manutenção
# ==============================================================================

# --- Yazi: `y` abre o Yazi e faz cd para a última pasta visitada ao sair ------
y() {
  _require yazi || return 1
  local tmp cwd
  tmp=$(mktemp -t "yazi-cwd.XXXXXX") || return 1
  command yazi "$@" --cwd-file="$tmp"
  cwd=$(<"$tmp")
  [[ -n "$cwd" && "$cwd" != "$PWD" ]] && builtin cd -- "$cwd"
  rm -f -- "$tmp"
}

# --- Herdr lifecycle ----------------------------------------------------------
# Herdr usa arquitetura client/server persistente. Detach fecha o TUI, mas não
# mata o servidor nem agentes — comportamento intencional. Estes helpers evitam
# pkill/kill -9 e usam somente a API suportada pelo Herdr 0.8.0.
hstatus() {
  _require herdr || return 1
  print -r -- "=== Herdr status ==="
  command herdr status
  print -r -- ""
  print -r -- "=== Sessões ==="
  command herdr session list
}

hdetach() {
  print -r -- "No Herdr: Ctrl+Alt+Q (direto)"
  print -r -- "Fallback oficial: Ctrl+B, solte, Q"
  print -r -- "Isto fecha apenas o cliente; servidor/sessão continuam ativos."
}

hstop() {
  _require herdr || return 1
  local session="${1:-}"

  if [[ -n "$session" ]]; then
    print -r -- "Parando sessão Herdr: $session"
    command herdr session stop "$session"
  else
    print -r -- "Parando o servidor Herdr ativo e seus panes..."
    command herdr server stop
  fi
}

hclean() {
  _require herdr || return 1
  local session="${1:-}"
  [[ -z "$session" ]] && { logerr "Uso: hclean <sessão-parada>"; return 1; }

  print -n -- "Remover permanentemente a sessão parada '$session'? Digite REMOVER: "
  local answer
  read -r answer
  [[ "$answer" == "REMOVER" ]] || { logwarn "Cancelado."; return 1; }
  command herdr session delete "$session"
}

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
