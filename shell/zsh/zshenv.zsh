# ==============================================================================
# ARQUIVO DE VARIÁVEIS DE AMBIENTE ZSH (~/.zshenv)
# ==============================================================================
# Carregado em TODAS as invocações do Zsh (interativas ou não).
# Ideal para definir PATH e outras variáveis de ambiente essenciais.
# ==============================================================================

# --- DOTFILES_ROOT — raiz canônica do repositório ---
# Resolve o caminho físico real (segue symlinks).
# Não usa fallback para caminhos fixos.
if [[ -z "${DOTFILES_ROOT:-}" ]]; then
  # Resolver pelo symlink ~/.zshenv (se existir e apontar para um diretório real)
  if [[ -L "$HOME/.zshenv" ]]; then
    typeset -g _target
    _target="$(readlink "$HOME/.zshenv" 2>/dev/null)" || true
    # Se for caminho relativo, resolver相对于 $HOME
    if [[ "$_target" != /* ]]; then
      _target="$HOME/$_target"
    fi
    # Normalizar: cd + pwd -P resolve symlinks encadeados
    typeset -g _dir
    _dir="$(cd "${_target:h}" 2>/dev/null && pwd -P)" || true
    # Subir até encontrar VERSION (raiz do repo)
    while [[ "$_dir" != "/" && ! -f "$_dir/VERSION" ]]; do
      _dir="${_dir:h}"
    done
    if [[ -f "$_dir/VERSION" ]]; then
      DOTFILES_ROOT="$_dir"
    fi
    unset _target _dir
  fi
  # Fallback: caminho físico do script atual (${0:A} resolve symlinks em Zsh)
  if [[ -z "${DOTFILES_ROOT:-}" ]]; then
    DOTFILES_ROOT="${0:A:h}"
  fi
fi
export DOTFILES_ROOT

# --- Configuração do Oh My Zsh ---
# (Removido: Oh My Zsh substituído por Zinit)
# export ZSH="$HOME/.oh-my-zsh"

# --- Caminhos (PATH) ---
# Array deduplicado; garante que ~/.local/bin (onde vive o mise) está sempre no PATH.
typeset -U path PATH
path=(
  "$HOME/.local/bin"
  "$HOME/.mimocode/bin"
  "$HOME/.bun/bin"
  "$HOME/.cargo/bin"
  "$HOME/go/bin"
  "$HOME/.opencode/bin"
  "$HOME/.grok/bin"
  "$HOME/.npm-global/bin"
  $path
)
export PATH

# --- Configurações Python ---
# Garante que o Pipenv crie o .venv dentro da pasta do projeto.
export PIPENV_VENV_IN_PROJECT=1
# Evita que o pip instale pacotes no diretório --user por padrão.
export PIP_USER=false

# --- Editor Padrão ---
# Define o VS Code como editor padrão para comandos como 'git commit'.
# A flag -w faz o terminal esperar o arquivo ser fechado no editor.
# export EDITOR='code -w'
export EDITOR="${EDITOR:-nvim}"


# --- Navegador Padrão (para WSL) ---
# Permite que aplicações no WSL abram o Chrome instalado no Windows.
# Só define se estiver rodando no WSL para evitar erros em Linux nativo.
if grep -qi microsoft /proc/version 2>/dev/null; then
  export BROWSER='chrome.exe'
fi

# --- Configurações para Funções Git ---
# Define o nome do branch principal padrão para as funções em zsh_functions_git.
# 'main' é o padrão moderno, substitua por 'master' se necessário.
export GIT_PRIMARY_BRANCH="main"

# --- Configurações de Terminal ---
# Define o tamanho do TAB e o tipo de terminal para compatibilidade de cores.
export TABSIZE=2
export SSH_TERM="xterm-256color"

# Desabilita XON/XOFF flow control (Ctrl+S/Ctrl+Q) para liberar Ctrl+S
# no terminal. Necessário para: Neovim save (C-s), fzf bindings, etc.
# Deve vir antes de qualquer keybind que use C-s.
if [[ -t 0 ]]; then
  stty -ixon 2>/dev/null || true
fi

# export BAT_THEME="gruvbox-dark"

# --- Locale ---
export LANG=pt_BR.UTF-8
export LC_CTYPE=pt_BR.UTF-8

# ==============================================================================
# VARIÁVEIS DE AMBIENTE PRIVADAS
# ==============================================================================
# Chaves de API, URLs de serviços e configurações privadas ficam em
# ~/.zshenv.local (não versionado). Copie o template:
#   cp zshenv.local.example ~/.zshenv.local
#
# Variáveis suportadas:
#   GEMINI_API_KEY              — Google AI Studio
#   GOOGLE_API_KEY              — Google AI Studio
#   NINE_ROUTER_BASE_URL        — URL base do 9Router
#   HOMELAB_AI_CODING_MCP_URL   — URL do MCP server
#   NINE_ROUTER_API_KEY         — Chave de API do 9Router
#   NINE_ROUTER_MODEL           — Modelo padrão do 9Router
#   NINE_ROUTER_ENABLE_REASONING — Habilita reasoning quando suportado
#   CONTEXT_SEVEN_API_KEY       — Chave de API do Context7
#   OPENCODE_DISABLE_CLAUDE_CODE_SKILLS — Desabilitar skills (0 ou 1)
#   OPENCODE_DISABLE_CLAUDE_CODE        — Desabilitar Claude Code (0 ou 1)
# ==============================================================================

export OPENCODE_DISABLE_CLAUDE_CODE_SKILLS=1
export OPENCODE_DISABLE_CLAUDE_CODE=1
# Subagents em background (movido do zshrc: env var deve valer também em
# shells não-interativos — scripts, hooks de git, integração com o editor).
export OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true

# Herdr (vim-herdr-navigation): Ctrl+H/J/K/L chegam a estes TUIs em vez de
# mover o foco do pane — fzf/tv/atuin usam Ctrl+J/K para subir/descer na lista;
# tmux dentro do herdr navega os próprios panes com elas.
# Só vale para servidores herdr iniciados depois deste export.
export HERDR_NAV_PASSTHROUGH_RE='^(fzf|tv|atuin|sk|tmux)$'



# ==============================================================================
# SEGREDO LOCAL (~/.zshenv.local)
# ==============================================================================
# Carrega chaves de API e variáveis sensíveis que NUNCA são versionadas.
# Copie zshenv.local.example para ~/.zshenv.local e edite com seus valores.

if [[ -f "$HOME/.zshenv.local" ]]; then
  source "$HOME/.zshenv.local"
fi 


# ==============================================================================
# FIM DO ~/.zshenv
# ==============================================================================
