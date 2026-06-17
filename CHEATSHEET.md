# 🧠 CHEATSHEET COMPLETO — ZSH Dev Environment (Patrese Edition)

> **Filosofia**: terminal como cockpit. Ação fluida. Sem decorar nada.

---

## 📑 Índice Rápido

1. [🤖 IA (9Router)](#-ia-9router--assistente-de-terminal)
2. [🐙 Git — Fluxo Completo](#-git--fluxo-de-trabalho-produtivo)
3. [🐳 Docker / Compose](#-docker--compose)
4. [🚀 Navegação e Produtividade](#-navegação-e-qualidade-de-vida)
5. [🐍 Python & Django](#-python--django)
6. [🧹 Sistema e Performance](#-sistema-e-performance)
7. [📦 Pacotes (Multi-distro)](#-pacotes-multi-distro)
8. [🔍 FZF — Busca Turbo](#-fzf--navegação-turbo)
9. [🧭 WSL / Windows](#-windows--wsl)
10. [🔑 SSH](#-ssh)
11. [💻 Editor & Workspace](#-editor--workspace)
12. [🛡️ Segurança](#-segurança)
13. [🎮 Tmux](#-tmux--multiplexador)
14. [🖥️ Alacritty](#-alacritty--terminal)
15. [⚡ Variáveis de Ambiente](#-variáveis-de-ambiente)
16. [🔄 Recarga de Configurações](#-recarga-de-configurações-guia-rápido)

---

## 🤖 IA (9Router) — Assistente de Terminal

> Backend: 9Router (API OpenAI-compatible). Modelo padrão: `combo-cheap` (mude com `export NINEROUTER_MODEL=seu_modelo`).

| Comando | O que faz | Exemplo |
|---------|-----------|---------|
| `ask "pergunta"` | Gera comando shell a partir de linguagem natural | `ask "listar arquivos por tamanho"` |
| `explain "cmd"` | Explica o que um comando faz | `explain "tar -xzvf backup.tar.gz"` |
| `review` | Revisa diff unstaged do repositório Git | `review` |
| `review --cached` | Revisa diff staged (preparado para commit) | `review --cached` |

**Fluxo do `ask`**: gera o comando → mostra → pergunta se quer executar → executa.

---

## 🐙 Git — Fluxo de Trabalho Produtivo

### 🔥 Pipeline Principal (3 passos)

| Comando | Significado | O que faz |
|---------|-------------|-----------|
| `gnewb` | Git New Branch | Cria branch guiado: tipo semântico + slug + ID da tarefa (opcional) |
| `gct` | Git Commit Typed | Commit semântico interativo com emoji, escopo e mensagem |
| `gdone` | Git Done | Finaliza branch: push → merge na main → push → remove branch |

> **Fluxo completo**: `gnewb` → trabalha → `gct` → `gdone`

---

### 🎯 Navegação de Branches

| Comando | Descrição |
|---------|-----------|
| `gcob` | Checkout de branch via **FZF** com preview do log (local + remoto) |
| `gcbc <nome>` | Cria branch a partir do branch principal (atualizado com rebase) |
| `gmain` | Vai para o branch principal (`main`/`master`) e faz pull --rebase |
| `gdelb` | Deleta branches locais via **FZF** (multi-seleção) |

### 📜 Log e Histórico

| Comando | Descrição |
|---------|-----------|
| `glgc` | Log gráfico cinematográfico (grafo + cores + autor + tempo relativo) |
| `glogg` | Log compacto: `git log --all --graph --decorate --oneline` |
| `gchc` | Checkout por commit (detached HEAD) via **FZF** com preview |
| `gcheckm` | Pré-merge: mostra commits e diff do que seria mergeado |

### 🔧 Gerenciamento de Stash

| Comando | Descrição |
|---------|-----------|
| `gstf` | Gerencia stashes via **FZF** (pop, apply, drop, diff) |
| `gst` | `git stash` |
| `gsu` | `git stash push -u` (inclui untracked) |
| `gsl` | `git stash list` |
| `gsp` | `git stash pop` |
| `gsa` | `git stash apply` |

### ⚡ Aliases Git Rápidos

| Alias | Comando | Uso |
|-------|---------|-----|
| `gs` | `git status -sb` | Status compacto |
| `gadd` | `git add` | Adicionar arquivo(s) |
| `gadda` | `git add .` | Adicionar tudo |
| `gaddp` | `git add -p` | Adicionar por hunk (interativo) |
| `gpull` | `git pull` | Pull normal |
| `gpullr` | `git pull --rebase` | Pull com rebase |
| `gamend` | `git commit --amend --no-edit` | Amend sem editar msg |
| `gamendm` | `git commit --amend` | Amend com edição |
| `greset` | `git add . && git reset --hard` | Reset total (⚠️ destrutivo) |
| `gget` | `git clone git@github.com:patresio/...` | Clone rápido dos seus repos |

### 🧹 Git Clean

| Comando | Descrição |
|---------|-----------|
| `gclni` | Dry-run: mostra o que seria removido |
| `gclni -f` | Remove arquivos não rastreados (com confirmação) |
| `gclni -fx` | Remove não rastreados + ignorados (confirmação extra) |

### 🛡️ Push Seguro

| Comando | Descrição |
|---------|-----------|
| `gpsf` | Push com proteção do branch principal (pergunta antes) |

---

## 🐳 Docker / Compose

### 🔁 Controle Interativo (FZF)

| Comando | Descrição | Preview |
|---------|-----------|---------|
| `dstartch` | Inicia containers parados via FZF (multi) | `docker inspect` |
| `drmimg` | Remove imagens via FZF (multi) | `docker history` |
| `dtopc` | Stats de containers selecionados via FZF | — |

### 🔧 Operações Diretas

| Comando | Descrição |
|---------|-----------|
| `dexin <container>` | Entra no container (detecta bash ou sh automaticamente) |
| `dexin <container> <cmd>` | Executa comando no container |
| `dlf <container>` | Logs ao vivo (`docker logs -f`) |
| `dport <container>` | Mostra portas mapeadas |
| `dip <container>` | Mostra IP do container |
| `dinspect <container>` | Inspeciona container (formatado com jq se disponível) |

### 🐳 Compose

| Alias | Comando |
|-------|---------|
| `dcup` | `docker compose up -d` |
| `dcdown` | `docker compose down` |
| `dclogs` | `docker compose logs -f` |
| `dcps` | `docker compose ps` |
| `dcbuild` | `docker compose build` |
| `dcrestart` | `docker compose restart` |

### 🧹 Limpeza Docker

| Comando | Ação | Perigo |
|---------|------|--------|
| `dprune` | `docker system prune -f` | ✅ Seguro |
| `dprune-all` | `docker system prune -af` | ⚠️ Remove tudo não usado |
| `dcleanall` | Remove **TUDO** (containers, redes, imagens, volumes) | ☠️ Kamikaze — confirmação explícita |
| `drmalli` | Força remoção de TODOS os containers | ⚠️ Confirmação explícita |

### 📊 Aliases Docker Rápidos

| Alias | Comando |
|-------|---------|
| `dps` | `docker ps` |
| `dpsa` | `docker ps -a` |
| `di` | `docker images` |
| `dstop` | `docker stop` |
| `dstopall` | `docker stop $(docker ps -q)` |
| `drm` | `docker rm -i` |
| `dusage` | `docker system df` |

---

## 🚀 Navegação e Qualidade de Vida

### 📂 Navegação

| Comando | Descrição |
|---------|-----------|
| `..` | Sobe 1 nível |
| `...` | Sobe 2 níveis |
| `....` | Sobe 3 níveis |
| `.....` | Sobe 4 níveis |
| `--` | Volta ao diretório anterior (`cd -`) |
| `auto_cd` | Digite o nome do diretório para entrar (sem `cd`) |

### 📋 Listagem (eza)

| Alias | Comando |
|-------|---------|
| `ls` | `eza --icons` |
| `lsa` | `eza -a --icons` (inclui ocultos) |
| `ll` | `eza -l --icons` (lista detalhada) |
| `lla` | `eza -la --icons` (detalhada + ocultos) |
| `tree` | `eza --icons --tree` |
| `lt` | `eza --icons --tree -L 2` |
| `tr` | Tree ignorando `__pycache__`, `node_modules`, `.git`, `.venv`, `dist` |

### 📦 Arquivos

| Comando | Descrição |
|---------|-----------|
| `cat` | Usa `bat` (syntax highlight, numerado, bonito) |
| `mkcd <dir>` | Cria diretório e entra nele |
| `mkbak <arquivo>` | Cria backup com timestamp (`arquivo.20260414.bak`) |
| `mkbak <dir>` | Cria tar.gz do diretório |
| `dtouch <caminho/arq>` | Cria arquivo criando diretórios pai se necessário |
| `extract <arq(s)>` | Extrai qualquer formato compactado (tar, gz, zip, rar, 7z, zst, etc) |

### 🌐 Rede

| Comando | Descrição |
|---------|-----------|
| `meuip` | Mostra IP público (via ifconfig.me) |
| `meuip-all` | Mostra JSON completo de info de IP |
| `servehere [porta]` | Servidor HTTP local (padrão: 8000), mostra URL local + rede |
| `ports [tcp/udp]` | Mostra portas em uso (usa `ss` ou `netstat`) |
| `fkill` | Mata processo via **FZF** (ordenado por CPU, multi-seleção) |
| `memoryUsage <regex>` | Mostra uso de memória de um processo (em MB) |

---

## 🐍 Python & Django

| Comando | Descrição |
|---------|-----------|
| `uvsh [venv]` | Ativa virtualenv (auto-detecta Linux/Windows) |
| `cvenv` | Cria `.venv` no projeto |
| `venv <path>` | Ativa venv específico |
| `manage` | `python $VIRTUAL_ENV/../manage.py` (atalho Django) |
| `deletePythonCache` | Remove `__pycache__`, `.pytest_cache`, `.tox`, `.egg-info`, `build`, `dist` |

---

## 🧹 Sistema e Performance

| Comando | Descrição |
|---------|-----------|
| `cleanup` | Limpeza completa: cache pkg, órfãos/autoremove, tmp, logs, npm, pip, thumbnails |
| `sysupdate` | Atualiza TUDO: sistema (distro atual), Zinit plugins, Tmux plugins (TPM) |
| `zshreload` | Recompila configs (.zwc) + recarrega zshenv + zshrc |
| `zshbench` | Benchmark: mede tempo de startup do zsh (10 execuções) |
| `zcompile_configs` | Compila manualmente todos `.zsh` para `.zwc` |

> **💡 Dica**: Para recarregar variáveis de ambiente novas, use `exec zsh` (substitui o shell).
> `zshreload` é ideal para aliases/funções, mas `exec zsh` garante ambiente 100% limpo.

---

## 📦 Pacotes (Multi-distro)

| Alias | Comando | Descrição |
|-------|---------|-----------|
| `atualiza` | `pkg_update` | Atualiza sistema conforme distro |
| `instala` | `pkg_install` | Instala pacote(s) conforme distro |
| `remove` | `pkg_remove` | Remove pacote(s) conforme distro |
| `busca` | `pkg_search` | Busca pacote conforme distro |
| `info` | `pkg_info` | Info do pacote conforme distro |
| `limpa-yay` / `limpa-pkg` | `pkg_cache_clean` | Limpa cache de pacotes conforme distro |

Mapeamento atual dos wrappers:
- Arch/Manjaro/Endeavour: `yay` ou `pacman`
- Ubuntu/Debian: `apt-get`
- Fedora/RHEL-like: `dnf`
- openSUSE/SLE: `zypper`

---

## 🔍 FZF — Navegação Turbo

| Atalho | Ação |
|--------|------|
| `Ctrl+T` | Buscar arquivos no diretório atual (preview com bat/eza) |
| `Ctrl+R` | Buscar no histórico de comandos |
| `Alt+C` | Navegar para diretórios via FZF |

### Dentro do FZF

| Tecla | Ação |
|-------|------|
| `Tab` | Selecionar múltiplos itens |
| `Ctrl+Space` | Toggle preview |
| `Ctrl+U` | Preview meia página acima |
| `Ctrl+D` | Preview meia página abaixo |
| `Alt+S` | Abrir no VS Code (aborta fzf) |
| `Alt+E` | Abrir no $EDITOR (aborta fzf) |
| `Ctrl+Y` | Copiar para clipboard |

### FZF Config

- **Busca padrão**: `fd --type f --hidden --follow` (ignora `.git`, `node_modules`, `target`)
- **Preview**: `bat` para arquivos, `eza --tree` para diretórios
- **Tema**: Tokyo Night cores

---

## 🧭 Windows / WSL

| Comando | Descrição |
|---------|-----------|
| `explorer` | Abre Explorer na pasta atual |
| `pbcopy` | Copia para clipboard do Windows |
| `meuip` | Mostra IP público |
| `meuip-all` | Mostra todas as infos de IP (JSON) |

> ⚠️ `explorer` e `pbcopy` só funcionam no WSL.
> `BROWSER='chrome.exe'` só é definido no WSL.

---

## 🔑 SSH

| Alias | Descrição |
|-------|-----------|
| `agentssh` | Inicia ssh-agent |
| `patresio` | Adiciona chave GitHub (patresio) |
| `ssh-aws-connect` | Adiciona chave AWS |
| `patrese` | Adiciona chave pessoal (patrese) |

---

## 💻 Editor & Workspace

| Alias | Comando |
|-------|---------|
| `co.` | `code .` |
| `agy.` | `antigravity .` |
| `agy` | `antigravity` |
| `lg` | `lazygit` |

---

## 🛡️ Segurança

| Alias | Comando | Descrição |
|-------|---------|-----------|
| `rm` | `rm -I` | Prompt apenas para 3+ arquivos (menos intrusivo) |
| `cp` | `cp -i` | Confirma sobrescrita |
| `mv` | `mv -i` | Confirma sobrescrita |
| `grep` | `grep --color=auto` | Destaca matches |
| `mkdir` | `mkdir -p` | Cria diretórios pai automaticamente |

---

## 🎮 Tmux — Multiplexador de Terminal

> **Prefix**: `Ctrl+a` (mais ergonômico que `Ctrl+b`)

### ⌨️ Keybindings Principais

| Sequência | Ação |
|-----------|------|
| `Prefix + c` | Nova janela |
| `Prefix + \|` | Split vertical |
| `Prefix + -` | Split horizontal |
| `Prefix + h/j/k/l` | Navegar painéis (vim-style) |
| `Prefix + H/J/K/L` | Redimensionar painéis |
| `Prefix + a` | Sincronizar painéis (digita em todos) |
| `Prefix + r` | Recarrega config |
| `Prefix + D` | Cria layout Dev + AI |
| `Prefix + p` | Popup de sessões (fzf) |
| `Prefix + P` | Popup de projetos (fzf) |
| `Prefix + g` | LazyGit em popup grande (95%) no diretório atual |
| `Prefix + u` | Popup de URLs do pane |
| `Prefix + ?` | Histórico do pane em popup com fzf |
| `Prefix + /` | Busca clássica no histórico do pane |
| `Prefix + I` | Instala plugins TPM (o instalador já tenta rodar isso automaticamente) |
| `Prefix + U` | Atualiza plugins TPM |
| `Prefix + [` | Modo cópia (navegue com vim keys) |
| `Prefix + d` | Detach da sessão |
| `Prefix + x` | Fecha painel atual |

### 📋 Modo Cópia (Vi Mode)

| Tecla | Ação |
|-------|------|
| `v` | Inicia seleção |
| `y` | Copia e sai |
| `q` | Sai sem copiar |

### 🔌 Plugins Tmux Ativos

| Plugin | Uso |
|--------|-----|
| `tmux-prefix-highlight` | Mostra visualmente quando o prefix está ativo |
| `tmux-copycat` | Busca/copia padrões úteis no histórico do pane |
| `tmux-yank` | Integra cópia do tmux com clipboard do sistema |
| `vim-tmux-navigator` | Navegação integrada entre splits do Neovim e panes do tmux |
| `tmux-resurrect` | Salva/restaura sessões tmux |
| `tmux-continuum` | Salva sessões automaticamente |

### 🛠️ Funções Tmux

| Comando | Descrição |
|---------|-----------|
| `tdev [nome]` | Cria layout de desenvolvimento: **terminal 30% (esquerda) \\| nvim 70% (direita)**, com auto-venv em projetos Python |

> 💡 `tdev` é uma **função Zsh**, não um bind do tmux. Funciona em qualquer sessão tmux ativa.

---

## 📝 Neovim

| Sequência | Ação |
|-----------|------|
| `<leader>e` | Explorer do Snacks à direita |
| `<leader>gg` | LazyGit dentro do Neovim |
| `<leader>ft` | Terminal flutuante/alternável |
| `<leader>xx` | Diagnósticos com Trouble |
| `K` | Hover do LSP ou popup do diagnóstico da linha |
| `<leader>cd` | Popup explicando erro/warning da linha |
| `<leader>ca` | Code action/correção sugerida pelo LSP |
| `<leader>cI` | Copia o diagnóstico atual e abre IA disponível |
| `]d` / `[d` | Próximo/anterior diagnóstico com popup |

---

## 🖥️ Alacritty — Terminal

| Atalho | Ação |
|--------|------|
| `Ctrl+Shift+N` | Nova instância |
| `Ctrl+Shift+C` | Copiar |
| `Ctrl+Shift+V` | Colar |
| `Ctrl + +` | Aumentar fonte |
| `Ctrl + -` | Diminuir fonte |
| `Ctrl + 0` | Resetar fonte |
| `Ctrl+Shift+F` | Buscar no terminal |
| `Ctrl+Shift+K` | Limpar histórico |
| `Shift+PageUp` | Scroll acima |
| `Shift+PageDown` | Scroll abaixo |

---

## ⚡ Variáveis de Ambiente

| Variável | Descrição |
|----------|-----------|
| `EDITOR` | Editor padrão (`nvim` por padrão) |
| `TABSIZE` | Tamanho do tab (2) |
| `PIPENV_VENV_IN_PROJECT` | Pipenv cria `.venv` no projeto (1) |
| `GIT_PRIMARY_BRANCH` | Nome do branch principal (`main`) |
| `NINEROUTER_MODEL` | Modelo padrão da IA (`combo-cheap`) |
| `OPENROUTER_API_KEY` | Chave da API OpenRouter (em `~/.zshenv.local`) |
| `SSH_CONNECTION` / `SSH_CLIENT` | Detectadas pelo prompt para mostrar origem de acesso SSH |
| `PATH` | Inclui `$HOME/.local/bin`, `$HOME/.cargo/bin`, `$HOME/go/bin` |

---

## 🔄 Recarga de Configurações (Guia Rápido)

> **Escolha o comando certo dependendo do que mudou:**

| O que mudou | Comando | Explicação |
|-------------|---------|------------|
| Aliases (`~/.zsh_aliases`) | `zshreload` | Recarrega aliases na sessão |
| Funções (`~/.zsh_functions*`) | `zshreload` | Recarrega funções na sessão |
| Opções Zsh (`~/.zsh_config.zsh`) | `zshreload` | Recarrega opções do shell |
| Starship (`starship.toml`) | `zshreload` | Starship lê TOML a cada prompt |
| Tmux (`.tmux.conf`) | `Prefix + r` | Recarrega config do tmux |
| Variáveis (`~/.zshenv`) | `exec zsh` | Ambiente herdado precisa de shell novo |
| PATH | `exec zsh` | PATH novo só funciona do zero |
| Plugins Zinit (`~/.zshrc`) | `exec zsh` | Plugins já carregados não recarregam |
| Segredos (`~/.zshenv.local`) | `exec zsh` | Variáveis só funcionam do início |

```bash
# Aliases/funções/opções — rápido, sem fechar terminal
zshreload

# Variáveis/PATH/plugins — recarga completa
exec zsh

# Quando nada funciona — feche e abra o terminal
```

> **Regra prática**: código → `zshreload`. variável/PATH → `exec zsh`.

---

## 🔄 Ciclo de Vida do Zsh

| Comando | Descrição |
|---------|-----------|
| `zshconfig` | Abre `~/.zshrc` no VS Code |
| `zshreload` | Recompila + recarrega configs |
| `zshbench` | Mede tempo de startup (10x) |
| `exec zsh` | Reinicia o shell completamente (melhor para env vars novas) |

---

## 📁 Estrutura de Arquivos

```
~/.zshenv              → Variáveis de ambiente (auto-carregado)
~/.zshenv.local        → Segredos/API keys (NÃO versionado)
~/.zshrc               → Config principal (plugins, aliases, funções)
~/.zsh_config.zsh      → Opções do zsh (histórico, completions)
~/.zsh_aliases         → Atalhos rápidos
~/.zsh_functions       → Funções gerais + logging + cleanup
~/.zsh_functions_git   → Funções Git (gnewb, gct, gdone, etc)
~/.zsh_functions_docker→ Funções Docker interativas
~/.zsh_functions_ai    → Funções IA (ask, explain, review)
~/.zsh_functions_extra → Funções extras (sysupdate)
~/.fzf.zsh             → Setup FZF
~/.fzf_options.zsh     → Opções visuais FZF
~/.config/nvim         → Config do Neovim (symlink para nvim/)
```

---

_Se está no terminal, está no comando.
Se está no comando, está no controle._ 🧠⚡
