# ==============================================================================
# SSH FUNCTIONS — Melhorias UX do luizomf/dotfiles
# ==============================================================================
# sshc()      — SSH wrapper com tmux integration
# backup_ssh()  — Encrypted backup de chaves SSH
# ssh-hosts-fzf() — FZF picker para hosts SSH

# --- sshc: SSH wrapper com TERM + tmux status ----------------------------------
sshc() {
  local ssh_host="${1:-}"
  [[ -z "$ssh_host" ]] && { logerr "Uso: sshc <host|user@host>"; return 1; }

  local original_term="$TERM"
  local original_tmux_status=""

  cleanup_ssh() {
    if [[ -n "$TMUX" ]]; then
      tmux setenv -gu SSH_ACTIVE 2>/dev/null || true
      [[ -n "$original_tmux_status" ]] && tmux set -g status-left "$original_tmux_status" 2>/dev/null || true
    fi
    export TERM="$original_term"
  }

  trap cleanup_ssh EXIT

  if [[ -n "$TMUX" ]]; then
    original_tmux_status="$(tmux show-options -gqv status-left)"
    tmux setenv -g SSH_ACTIVE 1
  fi

  export TERM="${SSH_TERM:-xterm-256color}"
  command ssh "$@"
}

# --- backup_ssh: Encrypted 7z backup com validação ----------------------------
backup_ssh() {
  _require 7z || return 1

  local backup_dir="$HOME/ssh_backups"
  local timestamp; timestamp=$(date +"%Y%m%d_%H%M%S")
  local backup_file="$backup_dir/ssh_$timestamp.7z"
  local password

  mkdir -p "$backup_dir" || { logerr "Falha ao criar $backup_dir"; return 1; }

  echo -n "Enter encryption password: "
  read -rs password
  echo ""

  [[ -z "$password" ]] && { logerr "Senha vazia. Abortado."; return 1; }

  7z a -p"$password" -mhe=on "$backup_file" ~/.ssh/ >/dev/null 2>&1 || {
    logerr "Falha ao criar backup"
    rm -f "$backup_file"
    return 1
  }

  7z t -p"$password" "$backup_file" >/dev/null 2>&1 || {
    logerr "Validação de backup falhou"
    rm -f "$backup_file"
    return 1
  }

  logok "SSH backup criado: $backup_file"
  ls -lh "$backup_file"
}

# --- ssh-hosts-fzf: Pick SSH host via FZF ----------------------------------------
ssh-hosts-fzf() {
  _require fzf || return 1

  local hosts
  hosts=$( { cat ~/.ssh/config 2>/dev/null | grep -E '^Host ' | awk '{print $2}'; } | sort -u)

  [[ -z "$hosts" ]] && { logerr "Nenhum host encontrado em ~/.ssh/config"; return 1; }

  local selected
  selected=$(echo "$hosts" | fzf --prompt='SSH host > ' --preview 'grep -A 5 "^Host {}" ~/.ssh/config 2>/dev/null')

  [[ -z "$selected" ]] && return 0

  sshc "$selected"
}
