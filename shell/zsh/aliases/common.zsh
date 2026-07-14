# ==============================================================================
# ALIASES COMUNS — independentes de distro
# ==============================================================================

# --- Zsh lifecycle ------------------------------------------------------------
alias zshconfig="code ~/.zshrc"
alias zshreload="source ~/.zsh_functions && zcompile_configs && source ~/.zshenv && source ~/.zshrc"
alias zshbench='for i in {1..10}; do time zsh -i -c exit; done'

# --- Navegacao ---------------------------------------------------------------
alias ..="cd .."
alias ...="cd ../.."
alias ....="cd ../../.."
alias .....="cd ../../../.."
alias ......="cd ../../../../.."
alias -- -="cd -"

# --- Listagem (eza/exa/ls) ---------------------------------------------------
if command -v eza >/dev/null 2>&1; then
  alias ls="eza --icons"
  alias l="eza -l --icons --git -a"
  alias lsa="eza -a --icons"
  alias ll="eza -l --icons"
  alias lla="eza -la --icons"
  alias tree="eza --icons --tree"
  alias lt="eza --icons --tree -L 2"
elif command -v exa >/dev/null 2>&1; then
  alias ls="exa --icons"
  alias l="exa -l --icons --git -a"
  alias lsa="exa -a --icons"
  alias ll="exa -l --icons"
  alias lla="exa -la --icons"
  alias tree="exa --icons --tree"
  alias lt="exa --icons --tree -L 2"
fi

# --- Visualizacao (bat/batcat/cat) ------------------------------------------
if command -v bat >/dev/null 2>&1; then
  alias cat="bat --style=auto --paging=never"
elif command -v batcat >/dev/null 2>&1; then
  alias cat="batcat --style=auto --paging=never"
fi

# --- Editor/Workspace --------------------------------------------------------
alias co.="code ."
alias agy.="antigravity ."
alias agy="antigravity"
command -v opencode >/dev/null 2>&1 && alias oc="opencode"
command -v herdr >/dev/null 2>&1 && alias hx="herdr"

# --- Rede --------------------------------------------------------------------
alias meuip="curl -s ifconfig.me"
alias meuip-all="curl -s ifconfig.me/all.json | jq ."
command -v xh >/dev/null 2>&1 && alias http="xh"

# --- SSH Agent ---------------------------------------------------------------
alias agentssh='eval $(ssh-agent -s)'
alias patresio='ssh-add ~/.ssh/key_github_patresio'
alias ssh-aws-connect='ssh-add ~/.ssh/key_aws_connect_ssh'
alias patrese='ssh-add ~/.ssh/patrese'

# --- Git fast path ---------------------------------------------------------
alias gs='git status -sb'
alias gst='git status'
alias gadd='git add'
alias gadda='git add .'
alias gaddp='git add -p'
alias ga='git add -p'
alias gpull='git pull'
alias gpullr='git pull --rebase'
alias gpu='git push origin HEAD'
alias gpo='git push origin'
alias gamend='git commit --amend --no-edit'
alias gamendm='git commit --amend'
alias gco='git checkout'
alias gcoall='git checkout -- .'
alias gb='git branch'
alias gba='git branch -a'
alias gr='git remote -v'
alias gre='git reset'
alias glogg='git log --all --graph --decorate --oneline --abbrev-commit'
alias gsl='git stash list'
alias gsp='git stash pop'
alias gsa='git stash apply'
alias gstash='git stash'
alias gsu='git stash push -u'
alias gget='f(){ git clone git@github.com:patresio/"$@"; unset -f f; }; f'
alias gdi='git diff'
alias gds='git diff --staged'

# --- Python venv -------------------------------------------------------------
alias cvenv='python -m venv .venv'
# Ativa .venv (use uvsh para autodeteccao multi-OS)
alias venv='f(){ source "$@"/bin/activate 2>/dev/null || source "$@"/Scripts/activate; unset -f f; }; f'

# --- Django ------------------------------------------------------------------
alias manage='python $VIRTUAL_ENV/../manage.py'

# --- Docker / Compose --------------------------------------------------------
alias dps='docker ps'
alias dpsa='docker ps -a'
alias di='docker images'
alias dstop='docker stop'
alias dstopall='docker stop $(docker ps -q)'
alias drm='docker rm -i'
alias dprune='docker system prune -f'
alias dprune-all='docker system prune -af'
alias dusage='docker system df'
alias dcup='docker compose up -d'
alias dcdown='docker compose down'
alias dclogs='docker compose logs -f'
alias dcps='docker compose ps'

# --- Seguranca e utilitarios -------------------------------------------------
alias rm='rm -I'        # Prompt apenas para 3+ arquivos (menos intrusivo que -i)
alias cp='cp -i'
alias mv='mv -i'
alias grep='grep --color=auto'
alias mkdir='mkdir -p'
alias lg='lazygit'
