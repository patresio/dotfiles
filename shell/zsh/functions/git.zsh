# ==============================================================================
# GIT WORKFLOW — curto, elegante, com FZF e logs cinematográficos (L3)
# ==============================================================================

# Requisitos mínimos
_git_inside() { git rev-parse --is-inside-work-tree >/dev/null 2>&1; }
_git_or_die() { _git_inside || { echo "❌ Não é um repositório Git."; return 1; }; }
_has_fzf() { command -v fzf >/dev/null 2>&1; }

# --- glg (L3) — log gráfico cinematográfico -------------------------------
glgc() {
  _git_or_die || return 1
  git log --graph --all --color=always \
    --format="%C(yellow)%h%C(reset) %C(auto)%d%C(reset) %s %C(green)(%cr) %C(bold blue)<%an>%C(reset)"
}

# --- gco — checkout com FZF (local/remoto) -----------------------------------
gcob() {
  _git_or_die || return 1
  if [[ -n "$1" ]]; then git checkout "$1"; return $?; fi
  _has_fzf || { echo "Instale fzf para navegação interativa."; return 1; }
  local pick; pick=$(
    git branch --all --color=always | grep -v '/HEAD\s' |
    fzf --ansi --height=50% --border=rounded --header="Checkout de branch (ENTER)" \
        --preview-window=right:60%:wrap \
        --preview="git log --color=always --oneline --graph --date=short --pretty=format:'%C(auto)%h %ad %d %s %C(blue)[%an]' \
$(echo {} | sed 's/^[ *]*//' | sed 's#remotes/origin/##') --"
  ) || return 1
  local b; b=$(echo "$pick" | sed 's/^[ *]*//' | sed 's#remotes/origin/##')
  if git show-ref --verify --quiet "refs/heads/$b"; then
    git checkout "$b"
  else
    git checkout -t "origin/$b"
  fi
}

# --- gcb — cria nova branch a partir de main/master ---------------------------
gcbc() {
  _git_or_die || return 1
  local base="${GIT_PRIMARY_BRANCH:-main}"
  git fetch origin
  git checkout "$base" && git pull --rebase origin "$base" || return 1
  [[ -z "$1" ]] && { echo "Uso: gcb <nome-da-branch>"; return 1; }
  git checkout -b "$1"
}

# --- gnewb — criação guiada (tipo + slug + opcional task id) ------------------
gnewb() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  git diff-index --quiet HEAD -- || { echo "❌ Há alterações não commitadas (commit/stash)."; return 1; }

  local base="${GIT_PRIMARY_BRANCH:-main}"
  git checkout "$base" >/dev/null 2>&1 && git pull --rebase origin "$base"

  vared -p "📝 Descrição curta (ex: implementa-login-google): " -c desc
  [[ -z "$desc" ]] && { echo "Cancelado."; return 1; }
  vared -p "🔖 ID da tarefa (opcional, ex: NEX-123): " -c tid

  local slug; slug=$(echo "$desc" | iconv -t ascii//TRANSLIT | sed -E 's/[^a-zA-Z0-9]+/-/g;s/^-+|-+$//g' | tr '[:upper:]' '[:lower:]')

  local opts=(
    "feat: ✨ Nova funcionalidade"
    "fix: 🐛 Correção de bug"
    "docs: 📚 Documentação"
    "style: 💄 Estilo"
    "refactor: ♻️ Refatoração"
    "perf: ⚡ Performance"
    "test: ✅ Testes"
    "build: 📦 Build/Deps"
    "ci: 🤖 CI/CD"
    "chore: 🔧 Tarefas"
    "hotfix: 🚑 Hotfix"
  )
  local pick; pick=$(printf "%s\n" "${opts[@]}" | fzf --height=40% --border --prompt="Tipo> " --preview="echo {}") || return 1
  local kind; kind=$(echo "$pick" | cut -d':' -f1)

  local name="$kind/$slug"; [[ -n "$tid" ]] && name="$name-$tid"
  git rev-parse --verify "$name" >/dev/null 2>&1 && { echo "⚠️ Branch existe; entrando…"; git checkout "$name"; return; }
  echo "🌿 Criando '$name'…"
  git checkout -b "$name"
}

# --- gct — commit semântico guiado (AI + fallback manual) --------------------
# Limite de diff para contexto IA (bytes). Sobrescrever com GCT_AI_MAX_DIFF_BYTES.
: "${GCT_AI_MAX_DIFF_BYTES:=12288}"
# Habilitar/desabilitar IA. Sobrescrever com GCT_AI_ENABLED=false.
: "${GCT_AI_ENABLED:=true}"
# Tipos válidos para commit semântico
: "${GCT_TYPES:=feat fix docs style refactor perf test build ci chore revert}"

# --- Preview do diff staged antes do AI commit -------------------------------
_gct_preview_diff() {
  _has_fzf || return 0
  local files=("$@")
  local num=${#files[@]}
  local stats; stats=$(git diff --cached --stat)
  echo "📦 ${num} arquivo(s) staged:"
  echo "$stats"
  echo ""
  echo "Pressione Enter para continuar com IA, ou digite 'v' para ver diff completo, ou 'c' para cancelar"
  echo -n "> "
  local ans
  read -r ans
  case "$ans" in
    [vV])
      git diff --cached --color | "$(command -v less 2>/dev/null || echo cat)" -R
      echo ""
      echo "Continuar com IA? [Enter/S/n]"
      read -r ans
      [[ "$ans" =~ ^[nNcC] ]] && return 1
      ;;
    [cC]|q|Q)
      echo "Cancelado."
      return 1
      ;;
  esac
}

# --- opencode fallback para commit IA ----------------------------------------
_gct_ai_commit_opencode() {
  local diff_stat diff_names diff_content
  diff_stat=$(git diff --cached --stat)
  diff_names=$(git diff --cached --name-status)
  diff_content=$(git diff --cached | head -c "$GCT_AI_MAX_DIFF_BYTES")

  local total_diff_bytes
  total_diff_bytes=$(git diff --cached | wc -c)
  local truncated=""
  if [[ "$total_diff_bytes" -gt "$GCT_AI_MAX_DIFF_BYTES" ]]; then
    truncated="(truncado — diff total: ${total_diff_bytes} bytes)"
  fi

  local prompt="Generate exactly one Conventional Commit message for this diff.
Rules:
- Format: type(scope): description
- Valid types only: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
- Max 72 characters total
- Single line, no markdown, no explanations, no period
- English only
- Output ONLY the commit message, nothing else

Diff stat:
${diff_stat}

Files changed:
${diff_names}

Diff content ${truncated}:
${diff_content}"

  echo "🤖 Gerando mensagem via opencode..."
  local raw_msg
  raw_msg=$(opencode run --pure "$prompt" 2>/dev/null) || {
    echo "⚠️  opencode falhou."
    return 1
  }

  local msg
  msg=$(_gct_normalize_message "$raw_msg") || return 1
  _gct_validate_message "$msg" || {
    echo "⚠️  Mensagem inválida. Fluxo manual."
    return 1
  }
  _gct_interact_with_suggestion "$msg"
}

# Stage all tracked+untracked without literal 'git add' in callers
_gct_stage_all() {
  command git add --all --
}

gct() {
  _git_or_die || return 1

  # Parse flags
  local wip_mode=false no_ai=false preview=true
  local args=()
  for arg in "$@"; do
    case "$arg" in
      --wip|-w) wip_mode=true ;;
      --no-ai)  no_ai=true ;;
      --no-preview) preview=false ;;
      *)        args+=("$arg") ;;
    esac
  done

  # --wip: commit rápido sem interação
  if $wip_mode; then
    if git diff --quiet --cached; then
      echo "Nada staged. Usando todo o tree primeiro..."
      _gct_stage_all
    fi
    echo "🚧 Commit WIP"
    local _staged_names="${(j: :)${(f)$(git diff --cached --name-only)}}"
    git commit -m "🚧 wip: $_staged_names" 2>/dev/null | head -c 60
    return $?
  fi

  if git diff --quiet --cached; then
    echo "Nada staged. Prepare o staging (git add) e execute gct novamente."
    return 1
  fi

  # NUL-separated paths — Zsh (@0) expansion, no tr alias risk
  local -a staged_files
  staged_files=("${(@0)$(git diff --cached --name-only -z)}")

  # Detectar arquivos sensíveis
  if _ai_is_sensitive "${staged_files[@]}"; then
    echo "⚠️  Arquivos sensíveis detectados no staged. Commit manual recomendado."
    _gct_manual_commit
    return $?
  fi

  # --no-ai: vai direto pro manual
  if $no_ai; then
    _gct_manual_commit
    return $?
  fi

  # Preview do diff antes de prosseguir
  if $preview; then
    _gct_preview_diff "${(@)staged_files}" || return 1
  fi

  # Tentar IA
  if [[ "$GCT_AI_ENABLED" == true ]]; then
    local ai_done=false

    # 1. Tentar via 9router
    if typeset -f _ai_9router_request >/dev/null 2>&1; then
      _gct_ai_commit
      [[ $? -eq 0 ]] && ai_done=true
    fi

    # 2. Fallback: opencode CLI
    if ! $ai_done && command -v opencode >/dev/null 2>&1; then
      _gct_ai_commit_opencode
      [[ $? -eq 0 ]] && ai_done=true
    fi

    if $ai_done; then
      return 0
    fi

    echo ""
    echo "ℹ️  IA indisponível. Usando fluxo manual."
    echo ""
  fi

  _gct_manual_commit
}

# --- Fluxo manual (FZF) -----------------------------------------------------
_gct_manual_commit() {
  local opts=(
    "✨ feat     Nova funcionalidade"
    "🐛 fix      Correção de bug"
    "📚 docs     Documentação"
    "💄 style    Estilo"
    "♻️ refactor Refatoração"
    "⚡ perf     Performance"
    "✅ test     Testes"
    "📦 build    Build/Deps"
    "🤖 ci       CI/CD"
    "🔧 chore    Tarefas"
    "⏪ revert   Reverter commit"
  )
  local pick; pick=$(printf "%s\n" "${opts[@]}" | fzf --height=50% --border --prompt="Tipo> " --preview="echo {}") || return 1
  local emoji type; emoji=$(echo "$pick" | awk '{print $1}'); type=$(echo "$pick" | awk '{print $2}')
  vared -p "Escopo (opcional, ex: api, ui): " -c scope
  vared -p "Mensagem curta: " -c msg; [[ -z "$msg" ]] && { echo "Cancelado."; return 1; }
  local header="${emoji} ${type}"; [[ -n "$scope" ]] && header+="(${scope})"; header+=": ${msg}"

  if read -q "more? Abrir editor para corpo/rodapé? [y/N] "; then echo; git commit -m "$header" --edit
  else git commit -m "$header"; fi
}

# --- Fluxo IA ----------------------------------------------------------------
_gct_ai_commit() {
  # Coletar contexto do diff
  local diff_stat diff_names diff_content
  diff_stat=$(git diff --cached --stat)
  diff_names=$(git diff --cached --diff-filter=ACMR --name-status)
  diff_content=$(git diff --cached --diff-filter=ACMR | head -c "$GCT_AI_MAX_DIFF_BYTES")

  # Detectar scope automaticamente dos paths alterados
  local auto_scope=""
  local common_dir
  common_dir="${(j:,:) ${(f)$(git diff --cached --name-only | sed -E 's|/[^/]+$||' | sort -u | head -3)}}"
  [[ -n "$common_dir" ]] && auto_scope="$common_dir"

  local total_diff_bytes
  total_diff_bytes=$(git diff --cached | wc -c)
  local truncated=""
  if [[ "$total_diff_bytes" -gt "$GCT_AI_MAX_DIFF_BYTES" ]]; then
    truncated="(truncated — total diff: ${total_diff_bytes} bytes)"
  fi

  local prompt="Generate a Conventional Commit message for this diff.
Rules:
- Format: type(scope): description
- Valid types: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
- Max 72 chars (first line)
- Optionally add a blank line then bullet points for details if multiple changes
- No markdown, no shell syntax, no period at end
- English only
- Detect scope automatically from changed paths unless obvious

Suggested scope (use if makes sense): ${auto_scope}

Diff stat:
${diff_stat}

Files changed:
${diff_names}

Diff content ${truncated}:
${diff_content}"

  local raw_msg
  raw_msg=$(_ai_9router_request "$prompt" gct) || return 1

  # Normalizar e validar
  local msg
  msg=$(_gct_normalize_message "$raw_msg") || {
    logerr "Não foi possível normalizar a resposta da IA."
    return 1
  }

  if ! _gct_validate_message "$msg"; then
    logwarn "Mensagem da IA não passou na validação: $msg"
    return 1
  fi

  # Mostrar sugestão e permitir ação
  _gct_interact_with_suggestion "$msg"
}

# --- Interação com sugestão IA ------------------------------------------------
_gct_interact_with_suggestion() {
  local msg="$1"
  local attempts=0
  local max_attempts=2

  while [[ $attempts -lt $max_attempts ]]; do
    echo ""
    echo "📝 Sugestão: ${GREEN}${msg}${RESET}"
    echo ""
    echo "[Enter] Aceitar  [e] Editar  [v] Vim  [a] Amend  [r] Regenerar  [b] Body  [c] Cancelar"
    echo -n "> "
    read -r action

    case "$action" in
      ""|"\n"|"\r")
        git commit -m "$msg"
        return $?
        ;;
      [eE])
        vared -p "Editar mensagem: " -c msg
        if _gct_validate_message "$msg"; then
          git commit -m "$msg"
          return $?
        else
          logwarn "Mensagem inválida após edição."
        fi
        ;;
      [vV])
        local tmp; tmp=$(mktemp)
        printf '%s' "$msg" > "$tmp"
        "${EDITOR:-vim}" "$tmp"
        msg=$(<"$tmp")
        rm -f "$tmp"
        if _gct_validate_message "$msg"; then
          git commit -m "$msg"
          return $?
        else
          logwarn "Mensagem inválida após edição no editor."
        fi
        ;;
      [aA])
        git commit --amend -m "$msg"
        return $?
        ;;
      [bB])
        local body=""
        vared -p "Corpo da mensagem (Ctrl+C p/ pular): " -c body
        if [[ -n "$body" ]]; then
          echo -e "$msg\n\n$body" | git commit -F -
        else
          git commit -m "$msg"
        fi
        return $?
        ;;
      [rR])
        attempts=$((attempts + 1))
        if [[ $attempts -ge $max_attempts ]]; then
          logwarn "Limite de regenerações atingido."
          return 1
        fi
        echo "🔄 Regenerando..."
        local new_msg
        new_msg=$(_gct_ai_commit_suggest) || return 1
        msg="$new_msg"
        ;;
      [cC]|*)
        echo "Cancelado."
        return 1
        ;;
    esac
  done
  return 1
}

# --- Sugerir mensagem (usado pela regeneração) --------------------------------
_gct_ai_commit_suggest() {
  local diff_stat diff_names diff_content
  diff_stat=$(git diff --cached --stat)
  diff_names=$(git diff --cached --name-status)
  diff_content=$(git diff --cached | head -c "$GCT_AI_MAX_DIFF_BYTES")

  local total_diff_bytes
  total_diff_bytes=$(git diff --cached | wc -c)
  local truncated=""
  if [[ "$total_diff_bytes" -gt "$GCT_AI_MAX_DIFF_BYTES" ]]; then
    truncated="(truncado — diff total: ${total_diff_bytes} bytes)"
  fi

  local prompt="Generate exactly one Conventional Commit message for this diff.
Rules:
- Format: type(scope): description
- Valid types only: feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert
- Max 72 characters total
- Single line, no markdown, no explanations, no period
- English only

Diff stat:
${diff_stat}

Files changed:
${diff_names}

Diff content ${truncated}:
${diff_content}"

  local raw_msg
  raw_msg=$(_ai_9router_request "$prompt" gct) || return 1

  local msg
  msg=$(_gct_normalize_message "$raw_msg") || return 1
  _gct_validate_message "$msg" && printf '%s' "$msg"
}

# --- gpsf — push seguro (protege main/master) --------------------------------
gpsf() {
  _git_or_die || return 1
  local cur; cur=$(git rev-parse --abbrev-ref HEAD)
  local base="${GIT_PRIMARY_BRANCH:-main}"
  if [[ "$cur" == "$base" || "$cur" == "master" ]]; then
    echo "☢️  Vai fazer push no principal ('$cur'). Prosseguir? [s/N]"
    read -r ans; [[ "$ans" =~ ^[sS]$ ]] || { echo "Cancelado."; return 1; }
    command git push "$@"
  else
    git rev-parse --abbrev-ref "$cur@{u}" >/dev/null 2>&1 && command git push "$@" || command git push --set-upstream origin "$cur" "$@"
  fi
}

# --- gdone — finaliza branch (merge -> base, push, limpeza) -------------------
gdone() {
  _git_or_die || return 1
  local cur base; cur=$(git rev-parse --abbrev-ref HEAD); base="${GIT_PRIMARY_BRANCH:-main}"
  [[ "$cur" == "$base" ]] && { echo "Execute de um branch de tarefa."; return 1; }
  git diff-index --quiet HEAD -- || { echo "Há alterações não commitadas."; return 1; }

  git push origin "$cur" || return 1
  git checkout "$base" && git pull --rebase origin "$base" || return 1
  if ! git merge --no-ff --no-edit "$cur"; then
    echo "Conflitos no merge. Resolva e finalize manualmente."
    return 1
  fi
  git push origin "$base"
  git push origin --delete "$cur" 2>/dev/null || true
  git branch -d "$cur"
  echo "✅ Branch '$cur' finalizado em '$base'."
}

# --- gmain — vai para branch principal e atualiza -----------------------------
gmain() {
  _git_or_die || return 1
  local base="${GIT_PRIMARY_BRANCH:-main}"
  git checkout "$base" >/dev/null 2>&1 && git pull --rebase origin "$base" && return
  if [[ "$base" == "main" ]]; then git checkout master >/dev/null 2>&1 && git pull --rebase origin master
  else git checkout main   >/dev/null 2>&1 && git pull --rebase origin main
  fi
}

# --- gdelb — delete branches locais (fzf multi) -------------------------------
gdelb() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  local cur; cur=$(git rev-parse --abbrev-ref HEAD)
  local list; list=$(git branch | sed 's/^[ *]*//' | grep -vE "^(${cur}|main|master)$")
  [[ -z "$list" ]] && { echo "Sem branches para deletar."; return 0; }
  local picks; picks=$(echo "$list" | fzf -m --height=50% --border --prompt="Del> ") || return 1
  echo "$picks" | while read -r b; do
    [[ -z "$b" ]] && continue
    git branch -d "$b" 2>/dev/null || git branch -D "$b"
  done
}

# --- gstf — gerenciador de stashes -------------------------------------------
gstf() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  local pick; pick=$(
    git stash list --pretty=format:'%C(yellow)%gd%C(reset): %gs' |
    fzf --ansi --height=50% --border=rounded \
        --header "ENTER: Pop | Ctrl-A: Apply | Ctrl-D: Drop | Ctrl-V: Ver Diff" \
        --preview "git stash show -p --color=always \$(echo {} | awk -F: '{print \$1}')" \
        --bind "enter:execute(git stash pop \$(echo {} | awk -F: '{print \$1}'))+abort" \
        --bind "ctrl-a:execute(git stash apply \$(echo {} | awk -F: '{print \$1}'))+abort" \
        --bind "ctrl-d:execute(git stash drop \$(echo {} | awk -F: '{print \$1}'))+abort" \
        --bind "ctrl-v:execute( (git stash show -p \$(echo {} | awk -F: '{print \$1}') | less -R) > /dev/tty )"
  )
  [[ -z "$pick" ]] && echo "Nenhum stash selecionado."
}

# --- gchc — checkout por commit (detached) -----------------------------------
gchc() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  local pick; pick=$(
    git log --graph --all --color=always \
      --format="%C(yellow)%h%C(reset) %C(auto)%d%C(reset) %s %C(green)(%cr) %C(bold blue)<%an>%C(reset)" |
    fzf --ansi --no-sort --reverse --tiebreak=index --height=80% \
        --header "ENTER para checkout (detached)" \
        --preview "echo {} | awk '{print \$1}' | xargs -I % git show --color=always %"
  ) || return 1
  local hash; hash=$(echo "$pick" | awk '{print $1}')
  echo "Checkout em $hash (detached). Prosseguir? [s/N]"
  read -r ans; [[ "$ans" =~ ^[sS]$ ]] && git checkout "$hash"
}

# --- gcheckm — prévia do que vai mesclar -------------------------------------
gcheckm() {
  _git_or_die || return 1
  local cur base; cur=$(git rev-parse --abbrev-ref HEAD); base="${GIT_PRIMARY_BRANCH:-main}"
  [[ "$cur" == "$base" ]] && { echo "Execute a partir de um branch de tarefa."; return 1; }
  git fetch origin
  echo "Commits em '$cur' que irão para 'origin/$base':"
  git log "origin/$base..$cur" --oneline --graph --decorate --color
  echo; echo "Stats:"
  git diff "origin/$base...$cur" --stat --color
}

# --- greset — hard reset seguro (sem git add) --------------------------------
greset() {
  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "❌ Fora de um repositório Git."
    return 1
  fi

  local untracked
  untracked=$(git ls-files --others --exclude-standard 2>/dev/null | wc -l)
  local staged
  staged=$(git diff --cached --name-only 2>/dev/null | wc -l)
  local modified
  modified=$(git diff --name-only 2>/dev/null | wc -l)

  echo "⚠️  git reset --hard descartará:"
  echo "   • $modified arquivo(s) modificado(s) (não staged)"
  echo "   • $staged arquivo(s) staged (não commitado(s))"
  [[ "$untracked" -gt 0 ]] && echo "   • $untracked arquivo(s) não rastreado(s) NÃO serão afetados"
  echo ""
  echo "Esta ação é IRREVERSÍVEL."
  echo -n "Digite RESET para confirmar: "
  read -r confirm
  if [[ "$confirm" != "RESET" ]]; then
    echo "❌ Cancelado."
    return 1
  fi

  git reset --hard
  echo "✅ Reset concluído."
}

# --- gclni — git clean seguro -------------------------------------------------
gclni() {
  if [[ $# -eq 0 ]]; then
    echo "🧹 Dry-run: git clean -nd"
    git clean -nd
    echo; echo "Use: gclni -f   (apagar não rastreados)"
    echo "     gclni -fx  (apagar também ignore)"
    return 0
  fi
  case "$1" in
    -f|--force)  read -r "x?Confirma apagar NÃO rastreados? digite 'sim': "; [[ "$x" == "sim" ]] && git clean -fd ;;
    -fx)         read -r "x?Confirma apagar NÃO rastreados e IGNORADOS? 'sim com certeza': "; [[ "$x" == "sim com certeza" ]] && git clean -fdx ;;
    *)           echo "Uso: gclni [-f | -fx]"; return 1 ;;
  esac
}

# gfd — arquivos alterados no repo, com o diff no preview
#   ENTER abre no nvim · ctrl-s stage · ctrl-u unstage (a lista se atualiza)
#   TAB marca vários para abrir de uma vez.
gfd() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  local -a files
  files=("${(@f)$(
    git -c color.status=always status --short --untracked-files=all |
      fzf --ansi --multi --nth=2.. \
        --header='ENTER abre · ctrl-s stage · ctrl-u unstage · TAB marca vários' \
        --preview='f={2..}; if git ls-files --error-unmatch -- "$f" >/dev/null 2>&1; then git diff --color=always HEAD -- "$f" | delta 2>/dev/null || git diff --color=always HEAD -- "$f"; else bat --color=always --style=numbers "$f" 2>/dev/null || cat "$f"; fi' \
        --preview-window='right,65%,border-left' \
        --bind='ctrl-s:execute-silent(git add -- {2..})+reload(git -c color.status=always status --short --untracked-files=all)' \
        --bind='ctrl-u:execute-silent(git restore --staged -- {2..})+reload(git -c color.status=always status --short --untracked-files=all)' |
      sed 's/\x1b\[[0-9;]*m//g' | cut -c4- | sed 's/.* -> //'
  )}")
  # Renomeados aparecem como "antigo -> novo": abre o nome novo (sed acima).
  [[ -n "${files[1]}" ]] && nvim -- "${files[@]}"
}

# gpr — PRs abertos do repo (gh) com descrição + checks no preview
#   ENTER faz checkout · ctrl-o abre no navegador · ctrl-d mostra o diff
gpr() {
  _git_or_die || return 1
  _has_fzf || { echo "Requer fzf."; return 1; }
  command -v gh >/dev/null 2>&1 || { echo "Requer gh (GitHub CLI)."; return 1; }
  local pick
  pick=$(gh pr list --limit 100 --json number,title,author,headRefName \
      --template '{{range .}}{{.number}}	{{.title}}	@{{.author.login}}	{{.headRefName}}{{"\n"}}{{end}}' |
    fzf --delimiter=$'\t' --with-nth=1,2,3 \
      --header='ENTER checkout · ctrl-o navegador · ctrl-d diff' \
      --preview='gh pr view {1} --comments=false | head -80; echo; gh pr checks {1} 2>/dev/null' \
      --preview-window='right,60%,wrap,border-left' \
      --bind='ctrl-o:execute-silent(gh pr view {1} --web)' \
      --bind='ctrl-d:execute(gh pr diff {1} | delta)') || return 0
  gh pr checkout "${pick%%$'\t'*}"
}
