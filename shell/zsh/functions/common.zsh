# ==============================================================================
# FUNÇÕES GERAIS — utilitárias e enxutas
# ==============================================================================

# --- Paleta simples para logs ------------------------------------------------
# Usar print -P SOMENTE para formatação controlada (prompt expansion %F{cor}).
# Usar print -r -- para conteúdo variável (nunca printf com %F).
# NO_COLOR suportado: https://no-color.org/
_log_use_color() {
  [[ -t 1 && -z "${NO_COLOR:-}" ]]
}
log() {
  if _log_use_color; then
    print -Pn -- '%F{cyan}'
    print -r -- "$*"
    print -Pn -- '%f'
  else
    print -r -- "$*"
  fi
}
loginfo() {
  if _log_use_color; then
    print -Pn -- '%F{cyan}🔵 '
    print -r -- "$*"
    print -Pn -- '%f'
  else
    print -r -- "$*"
  fi
}
logok() {
  if _log_use_color; then
    print -Pn -- '%F{green}🟢 '
    print -r -- "$*"
    print -Pn -- '%f'
  else
    print -r -- "$*"
  fi
}
logwarn() {
  if _log_use_color; then
    print -Pn -- '%F{yellow}🟡 '
    print -r -- "$*"
    print -Pn -- '%f'
  else
    print -r -- "AVISO: $*"
  fi
}
logerr() {
  local message="$*"
  if [[ -t 2 && -z "${NO_COLOR:-}" ]]; then
    print -u2 -Pn -- '%F{red}🔴 '
    print -u2 -r -- "$message"
    print -u2 -Pn -- '%f'
  else
    print -u2 -r -- "ERRO: $message"
  fi
}

# --- Requer comando ----------------------------------------------------------
_require() { command -v "$1" >/dev/null 2>&1 || { logerr "Comando '$1' não encontrado."; return 1; }; }


# --- Python venv (auto Windows/Linux) ----------------------------------------
uvsh() {
  local v=${1:-".venv"}
  local act=""
  [[ -d $WINDIR ]] && act="$v/Scripts/activate" || act="$v/bin/activate"
  [[ -f "$act" ]] || { logerr "Venv não encontrado: $act"; return 1; }
  # shellcheck disable=SC1090
  . "$act" && logok "Venv '$v' ativado."
}

# --- mkcd / mkbak / extract / dtouch -----------------------------------------
mkcd() { [[ -z "$1" ]] && { logerr "Uso: mkcd <dir>"; return 1; }; mkdir -p -- "$1" && cd -- "$1" || return; }
mkbak() {
  [[ -z "$1" ]] && { logerr "Uso: mkbak <arquivo|dir>"; return 1; }
  local t ts; t="$1"; ts=$(date +%Y%m%d%H%M%S)
  if [[ -f "$t" ]]; then cp -iv -- "$t" "${t}.${ts}.bak"
  elif [[ -d "$t" ]]; then tar -czvf "${t%/}.${ts}.tar.gz" "$t"
  else logerr "Alvo não encontrado: $t"; return 1; fi
}
extract() {
  [[ $# -eq 0 ]] && { logerr "Uso: extract <arquivo(s)>"; return 1; }
  for f in "$@"; do
    [[ -f "$f" ]] || { logerr "Arquivo não encontrado: $f"; continue; }
    case "$f" in
      *.tar.bz2|*.tbz2) tar xjvf "$f" ;;
      *.tar.gz|*.tgz)   tar xzvf "$f" ;;
      *.tar.xz|*.txz)   tar xJvf "$f" ;;
      *.tar.zst|*.tzst)
        if tar --help 2>/dev/null | grep -q -- '--zstd'; then
          tar --zstd -xvf "$f"
        elif command -v zstd >/dev/null 2>&1; then
          zstd -dc "$f" | tar -xvf -
        else
          logwarn "Sem suporte zstd para extrair: $f"
        fi
        ;;
      *.tar)            tar xvf "$f" ;;
      *.gz)             gunzip "$f" ;;
      *.bz2)            bunzip2 "$f" ;;
      *.xz)             unxz "$f" ;;
      *.zst)
        if command -v unzstd >/dev/null 2>&1; then
          unzstd "$f"
        elif command -v zstd >/dev/null 2>&1; then
          zstd -d "$f"
        else
          logwarn "Comando unzstd/zstd não encontrado para: $f"
        fi
        ;;
      *.rar)
        if command -v unrar >/dev/null 2>&1; then
          unrar x "$f"
        else
          logwarn "Comando 'unrar' não encontrado para: $f"
        fi
        ;;
      *.zip|*.jar)      unzip "$f" ;;
      *.7z)
        if command -v 7z >/dev/null 2>&1; then
          7z x "$f"
        elif command -v 7za >/dev/null 2>&1; then
          7za x "$f"
        else
          logwarn "Comando 7z/7za não encontrado para: $f"
        fi
        ;;
      *)                logwarn "Formato desconhecido: $f" ;;
    esac
  done
}
dtouch() { [[ -z "$1" ]] && { logerr "Uso: dtouch <caminho/arquivo>"; return 1; }; mkdir -p -- "$(dirname -- "$1")" && : > "$1"; }

# --- Navegação turbo (OmerXX style) -------------------------------------------
cx() {
  [[ $# -eq 0 ]] && { logerr "Uso: cx <dir>"; return 1; }
  cd -- "$@" || return
  if (( $+aliases[l] )); then l; else ls -la; fi
}

fcd() {
  _require fzf || return 1
  local dir
  if command -v fd >/dev/null 2>&1; then
    dir=$(fd --type d --hidden --exclude .git | fzf)
  else
    dir=$(find . -type d -not -path '*/.*' | fzf)
  fi
  [[ -z "$dir" ]] && return 0
  cd -- "$dir" || return
  if (( $+aliases[l] )); then l; else ls -la; fi
}

# fv — abre arquivo(s) no nvim com preview (TAB marca vários)
fv() {
  _require fzf || return 1
  _require nvim || return 1
  local -a files
  files=("${(@f)$(
    { command -v fd >/dev/null 2>&1 && fd --type f --hidden --exclude .git --exclude node_modules . "$@"; } ||
      find "${@:-.}" -type f -not -path '*/.*'
  ) | fzf --multi --query="${FV_QUERY-}" \
      --header='ENTER abre · TAB marca vários · ctrl-/ muda o preview' \
      --preview='bat --color=always --style=numbers --line-range=:300 {} 2>/dev/null || sed -n 1,300p {}' \
      --preview-window='right,60%,border-left')}")
  (( ${#files} )) && [[ -n "${files[1]}" ]] && nvim -- "${files[@]}"
}

# rgf — busca de TEXTO ao vivo no projeto (ripgrep + fzf)
#   Digite: o rg refaz a busca a cada tecla, preview na linha exata.
#   ENTER abre o arquivo na linha no nvim · TAB marca vários → quickfix do nvim
#   ctrl-g: alterna entre "rg busca" e "fzf filtra os resultados atuais"
#   Uso: rgf [termo inicial]
rgf() {
  _require rg || return 1
  _require fzf || return 1
  local rg_cmd='rg --column --line-number --no-heading --color=always --smart-case --hidden --glob=!.git'
  local -a picks
  picks=("${(@f)$(
    fzf --ansi --disabled --multi --query="$*" \
      --prompt='rg> ' --delimiter=: \
      --header='ENTER abre na linha · TAB marca → quickfix · ctrl-g alterna rg/filtro' \
      --bind="start,change:reload:sleep 0.1; [ -n {q} ] && $rg_cmd -- {q} || true" \
      --bind="ctrl-g:transform:[[ \$FZF_PROMPT == 'rg> ' ]] && echo 'unbind(change)+change-prompt(filtro> )+enable-search+clear-query' || echo 'rebind(change)+change-prompt(rg> )+disable-search+reload($rg_cmd -- {q} || true)'" \
      --preview='bat --color=always --style=numbers --highlight-line={2} {1} 2>/dev/null' \
      --preview-window='right,60%,border-left,+{2}+3/3,~3'
  )}")
  [[ -z "${picks[1]}" ]] && return 0
  if (( ${#picks} == 1 )); then
    local file="${${picks[1]}%%:*}" rest="${picks[1]#*:}"
    nvim "+${rest%%:*}" -- "$file"
  else
    # Vários: vira a lista de quickfix do nvim (:cnext / :cprev / <leader>xq)
    nvim -q <(printf '%s\n' "${picks[@]}" | sed 's/\x1b\[[0-9;]*m//g') +copen
  fi
}

# frun — roda uma tarefa do projeto escolhida no fzf
#   Junta scripts do package.json (npm/pnpm/bun/yarn), alvos do Makefile,
#   receitas do justfile e tarefas do mise. Preview mostra o comando.
frun() {
  _require fzf || return 1
  local -a tasks
  local pm=npm
  [[ -f pnpm-lock.yaml ]] && pm=pnpm
  [[ -f bun.lock || -f bun.lockb ]] && pm=bun
  [[ -f yarn.lock ]] && pm=yarn

  if [[ -f package.json ]] && command -v jq >/dev/null 2>&1; then
    tasks+=("${(@f)$(jq -r --arg pm "$pm" '.scripts // {} | to_entries[] | "\($pm) run \(.key)\t\(.value)"' package.json)}")
  fi
  if [[ -f Makefile ]]; then
    tasks+=("${(@f)$(awk -F: '/^[a-zA-Z0-9][a-zA-Z0-9_.-]*:([^=]|$)/ {print "make " $1 "\tMakefile"}' Makefile | sort -u)}")
  fi
  if command -v just >/dev/null 2>&1 && [[ -f justfile || -f Justfile ]]; then
    tasks+=("${(@f)$(just --summary 2>/dev/null | tr ' ' '\n' | sed 's/^/just /; s/$/\tjustfile/')}")
  fi
  if command -v mise >/dev/null 2>&1; then
    tasks+=("${(@f)$(mise tasks ls --no-header 2>/dev/null | awk '{name=$1; $1=""; print "mise run " name "\t" $0}')}")
  fi

  tasks=(${tasks:#})
  (( ${#tasks} )) || { logwarn "Nenhuma tarefa encontrada (package.json, Makefile, justfile, mise)."; return 1; }

  local pick
  pick=$(printf '%s\n' "${tasks[@]}" | fzf --delimiter=$'\t' --with-nth=1 \
    --header='ENTER roda a tarefa' --preview='echo {2}' --preview-window='down,3,wrap') || return 0
  local cmd="${pick%%$'\t'*}"
  print -s -- "$cmd"   # vai para o histórico: ↑ repete
  loginfo "→ $cmd"
  eval "$cmd"
}

# --- HTTP local ---------------------------------------------------------------
servehere() {
  local port="${1:-8000}"
  local ip=""
  local pybin="python3"
  if command -v ip >/dev/null 2>&1; then
    ip=$(ip -4 addr show | awk '/inet / && $2 !~ /^127\\./ {sub(/\\/.*$/, \"\", $2); print $2; exit}')
  fi
  if [[ -z "$ip" ]] && command -v hostname >/dev/null 2>&1; then
    ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  fi
  [[ -z "$ip" ]] && ip="127.0.0.1"
  if ! command -v python3 >/dev/null 2>&1 && command -v python >/dev/null 2>&1; then
    pybin="python"
  fi
  command -v "$pybin" >/dev/null 2>&1 || { logerr "Python não encontrado (python3/python)."; return 1; }
  loginfo "HTTP → http://localhost:$port  e  http://$ip:$port"
  log "Ctrl+C para encerrar."
  "$pybin" -m http.server "$port"
}

# --- portas em uso ------------------------------------------------------------
ports() {
  local proto="$1"
  if command -v ss >/dev/null 2>&1; then
    [[ "$proto" == "tcp" ]] && df_sudo ss -tulnp | grep -E '^tcp' && return
    [[ "$proto" == "udp" ]] && df_sudo ss -tulnp | grep -E '^udp' && return
    df_sudo ss -tulnp
  elif command -v netstat >/dev/null 2>&1; then
    [[ "$proto" == "tcp" ]] && df_sudo netstat -tulpen | grep -E '^tcp' && return
    [[ "$proto" == "udp" ]] && df_sudo netstat -tulpen | grep -E '^udp' && return
    df_sudo netstat -tulpen
  else
    logerr "Nem 'ss' nem 'netstat' disponíveis."
    return 1
  fi
}

# --- fkill com FZF ------------------------------------------------------------
fkill() {
  _require fzf || return 1
  local pid; pid=$(ps -eo pid,ppid,comm,%mem,%cpu --sort=-%cpu | sed '1!b; s/^/PID  PPID  CMD            MEM  CPU\n/' | fzf --header="Selecione processo(s) (TAB multi)" -m | awk '{print $1}')
  [[ -z "$pid" ]] && { logwarn "Nada selecionado."; return 0; }
  echo "$pid" | xargs -r kill -"${1:-9}"
}

# --- memória de processos -----------------------------------------------------
memoryUsage() {
  [[ -z "$1" ]] && { logerr "Uso: memoryUsage <regex processo>"; return 1; }
  ps -A -o rss,comm | grep -E "$1" | grep -v grep | awk '{ sum += $1 } END { printf "%.2f MB\n", sum / 1024 }'
}

# --- limpeza caches python ----------------------------------------------------
deletePythonCache() {
  loginfo "Limpando caches/artefatos Python…"
  find . -type d \( -name "__pycache__" -o -name ".pytest_cache" -o -name ".tox" -o -name "*.egg-info" -o -name "build" -o -name "dist" \) -exec rm -rf {} +
  find . -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete
  logok "Concluído."
}

#Cria layout de desenvolvimento padrão em uma nova janela tmux
#tdev() {
#  tmux new-window -n dev
#  tmux send-keys -t dev:1 'clear' C-m
#  tmux split-window -v -t dev
#  tmux resize-pane -D -t dev -y 8
#  tmux split-window -h -t dev.2
#  tmux select-pane -t dev.1
#}

# Layout de desenvolvimento tmux:
# tdev              -> nvim + terminal inferior
# tdev <nome>       -> cria janela/sessão com nome customizado
#
# Nota: o argumento é apenas o NOME da sessão/janela; a função não inicia um
# agente de IA. Codex foi removido das integrações por não estar instalado.
_tdev_activate_venv() {
  local candidate=""

  for candidate in .venv/bin/activate venv/bin/activate env/bin/activate; do
    if [[ -f "$candidate" ]]; then
      # shellcheck disable=SC1090
      source "$candidate"
      return 0
    fi
  done

  return 0
}

tdev() {
  local name="${1:-dev}"
  local cwd="$PWD"
  local session="$name"
  local shell_bin="${SHELL:-/bin/zsh}"
  local activate='if [[ -f .venv/bin/activate ]]; then source .venv/bin/activate; elif [[ -f venv/bin/activate ]]; then source venv/bin/activate; elif [[ -f env/bin/activate ]]; then source env/bin/activate; fi'
  local is_python_project=0
  local w
  local cmd_nvim cmd_term

  session="${session//[^[:alnum:]_-]/-}"
  [[ -z "$session" ]] && session="dev"
  name="${name//[^[:alnum:]_-]/-}"
  [[ -z "$name" ]] && name="dev"

  if [[ -f pyproject.toml || -f requirements.txt || -f manage.py || -f setup.py || -f setup.cfg || -f Pipfile ]]; then
    is_python_project=1
  fi

  if (( is_python_project )); then
    cmd_nvim="$shell_bin -ic '$activate; nvim .; exec $shell_bin -i'"
    cmd_term="$shell_bin -ic '$activate; exec $shell_bin -i'"
  else
    cmd_nvim="$shell_bin -ic 'nvim .; exec $shell_bin -i'"
    cmd_term="$shell_bin -ic 'exec $shell_bin -i'"
  fi

  if [[ -z "$TMUX" ]]; then
    if tmux has-session -t "$session" 2>/dev/null; then
      w="$(tmux new-window -P -F "#{window_id}" -t "$session:" -n "$name" -c "$cwd" "$cmd_term")"
    else
      tmux new-session -d -s "$session" -n "$name" -c "$cwd" "$cmd_term"
      w="$(tmux list-windows -t "$session" -F "#{window_id}" | head -n 1)"
    fi
  else
    w="$(tmux new-window -P -F "#{window_id}" -n "$name" -c "$cwd" "$cmd_term")"
  fi

  tmux split-window -h -p 70 -t "$w" -c "$cwd" "$cmd_nvim"
  tmux select-pane -t "$w.2"
  tmux select-window -t "$w"

  if [[ -z "$TMUX" ]]; then
    tmux attach -t "$session"
  fi
}

# --- Limpeza de Sistema (multi-distro / WSL) ---------------------------------
# Limpa cache de pacotes, órfãos, temporários e caches locais.
cleanup() {
    echo "⚠️  Limpeza do sistema: remove cache de pacotes, órfãos, /tmp/*, /var/tmp/* e logs >7d."
    echo -n "Confirmar limpeza? Digite 'sim' para prosseguir: "
    read -r confirm
    if [[ "$confirm" != "sim" ]]; then
        echo "❌ Cancelado."
        return 1
    fi

    loginfo "🧹 Iniciando limpeza do sistema..."

    local space_before space_after
    space_before=$(df -h / | awk 'NR==2 {print $4}')
    loginfo "Espaço disponível antes: $space_before"

    echo ""
    loginfo "1️⃣  Limpando cache de pacotes..."
    if typeset -f pkg_cache_clean >/dev/null 2>&1; then
        pkg_cache_clean || logwarn "Falha parcial ao limpar cache de pacotes."
    else
        logwarn "Wrapper pkg_cache_clean indisponível."
    fi

    echo ""
    loginfo "2️⃣  Removendo órfãos/autoremove..."
    if typeset -f pkg_remove_orphans >/dev/null 2>&1; then
        pkg_remove_orphans || logwarn "Falha parcial ao remover órfãos."
    else
        logwarn "Wrapper pkg_remove_orphans indisponível."
    fi

    echo ""
    loginfo "3️⃣  Limpando arquivos temporários..."
    df_sudo rm -rf /tmp/* 2>/dev/null || true
    df_sudo rm -rf /var/tmp/* 2>/dev/null || true

    echo ""
    loginfo "4️⃣  Limpando logs antigos (>7 dias)..."
    if command -v journalctl >/dev/null 2>&1; then
        df_sudo journalctl --vacuum-time=7d || true
    else
        logwarn "journalctl não disponível."
    fi

    echo ""
    loginfo "5️⃣  Limpando cache de thumbnails..."
    rm -rf ~/.cache/thumbnails/* 2>/dev/null || true

    if command -v npm >/dev/null 2>&1; then
        echo ""
        loginfo "6️⃣  Limpando cache do npm..."
        npm cache clean --force 2>/dev/null || true
    fi

    if command -v pip >/dev/null 2>&1; then
        echo ""
        loginfo "7️⃣  Limpando cache do pip..."
        pip cache purge 2>/dev/null || true
    elif command -v pip3 >/dev/null 2>&1; then
        echo ""
        loginfo "7️⃣  Limpando cache do pip3..."
        pip3 cache purge 2>/dev/null || true
    fi

    # WSL específico: dica de compactação do disco virtual
    if grep -qi microsoft /proc/version 2>/dev/null; then
        echo ""
        loginfo "8️⃣  WSL detectado!"
        logwarn "Para compactar o disco virtual do WSL, execute no PowerShell:"
        echo "   wsl --shutdown"
        echo "   Optimize-VHD -Path \"\$env:LOCALAPPDATA\\Packages\\<SuaDistro>\\LocalState\\ext4.vhdx\" -Mode Full"
    fi

    echo ""
    space_after=$(df -h / | awk 'NR==2 {print $4}')
    logok "✅ Limpeza concluída!"
    loginfo "Espaço disponível antes:  $space_before"
    loginfo "Espaço disponível depois: $space_after"
}

# --- trash: safe rm alternative (XDG compliant) ---------------------------------
trash() {
  local trash_dir="${XDG_DATA_HOME:-$HOME/.local/share}/Trash/files"
  local info_dir="${XDG_DATA_HOME:-$HOME/.local/share}/Trash/info"
  mkdir -p "$trash_dir" "$info_dir"

  local file timestamp info_file
  for file in "$@"; do
    [[ -e "$file" ]] || { logwarn "Arquivo não encontrado: $file"; continue; }
    timestamp=$(date +"%Y%m%d%H%M%S")
    local basename_file="${file##*/}"
    local dest_name="${basename_file}.${timestamp}"
    mv -v -- "$file" "$trash_dir/$dest_name"
    cat > "$info_dir/${dest_name}.trashinfo" <<EOF
[Trash Info]
Path=$(realpath -- "$file")
DeletionDate=$(date -Iseconds)
EOF
  done
}

# --- Zcompile Optimization ---------------------------------------------------
# Compila arquivos de configuração do Zsh para .zwc para carregamento mais rápido
zcompile_configs() {
    local config_dir="${DOTFILES_ROOT:?DOTFILES_ROOT não definido}"
    echo "Compilando configurações em $config_dir..."

    local count=0
    for file in "$config_dir"/shell/zsh/*.zsh \
                "$config_dir"/shell/zsh/**/*.zsh; do
        if [[ -f "$file" && "$file" != *.zwc ]]; then
            zcompile "$file" 2>/dev/null && (( count++ ))
        fi
    done

    echo "Compilação concluída ($count arquivos). Reinicie o shell para ver o efeito."
}
