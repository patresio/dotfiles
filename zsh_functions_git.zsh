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

# --- gct — commit semântico guiado -------------------------------------------
gct() {
  _git_or_die || return 1
  # auto add se nada staged
  git diff --quiet --cached || true
  if git diff --quiet --cached; then
    vared -p "Nada staged. Adicionar tudo? [s/N]: " -c addall
    [[ "$addall" =~ ^[sS]$ ]] && git add .
  fi
  git diff --quiet --cached && { echo "Sem alterações para commit."; return 1; }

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
    "🧹 cleanup  Limpeza"
    "🗑️ remove   Remoção"
    "🚑 hotfix   Hotfix"
    "🎉 init     Inicial"
  )
  local pick; pick=$(printf "%s\n" "${opts[@]}" | fzf --height=50% --border --prompt="Tipo> " --preview="echo {}") || return 1
  local emoji type; emoji=$(echo "$pick" | awk '{print $1}'); type=$(echo "$pick" | awk '{print $2}')
  vared -p "Escopo (opcional, ex: api, ui): " -c scope
  vared -p "Mensagem curta: " -c msg; [[ -z "$msg" ]] && { echo "Cancelado."; return 1; }
  local header="${emoji} ${type}"; [[ -n "$scope" ]] && header+="(${scope})"; header+=": ${msg}"

  if read -q "more? Abrir editor para corpo/rodapé? [y/N] "; then echo; git commit -m "$header" --edit
  else git commit -m "$header"; fi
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
