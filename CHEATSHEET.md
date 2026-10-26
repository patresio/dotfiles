# CHEATSHEET — Dev Environment (Patrese Edition)

> **Filosofia**: terminal como cockpit. Ação fluida. Sem decorar nada.
> **Refcard completa**: [`docs/references/keybinds-and-commands.md`](docs/references/keybinds-and-commands.md) — inventário de todos os apps, keybinds custom, oficiais, e comandos.

---

## Índice

| # | Seção |
|---|-------|
| 1 | IA — 9Router |
| 2 | Git — Aliases + Fluxo + Nativos |
| 3 | Docker |
| 4 | Pickers — FZF + Television |
| 5 | Tmux |
| 6 | Hedr — Agent Multiplexer |
| 7 | Terminal — Ghostty + Alacritty + Starship |
| 8 | Neovim |
| 9 | Navegação & Produtividade |
| 10 | Shell & Segurança |
| 11 | Sistema & Performance |
| 12 | Pacotes (Multi-distro) |
| 13 | Python & Django |
| 14 | SSH |
| 15 | WSL / Windows |
| 16 | Variáveis de Ambiente |
| 17 | Recarga de Configurações |

---

<a name="ia"></a>
## IA — 9Router

> Backend: 9Router (API OpenAI-compatible). Modelo padrão: `combo-cheap` (mude com `export NINE_ROUTER_MODEL=seu_modelo`).

| Comando | O que faz | Exemplo |
|---------|-----------|---------|
| `ask "pergunta"` | Gera comando shell a partir de linguagem natural | `ask "listar arquivos por tamanho"` |
| `explain "cmd"` | Explica o que um comando faz | `explain "tar -xzvf backup.tar.gz"` |
| `review` | Revisa diff unstaged do repositório Git | `review` |
| `review --cached` | Revisa diff staged (preparado para commit) | `review --cached` |
| `ai-health` | Valida configuração da API 9Router | `ai-health` |

**Fluxo do `ask`**: gera o comando -> mostra -> pergunta se quer executar -> executa.

**gct AI**: se o 9router estiver indisponível, `gct` usa o fluxo manual.

---

<a name="git"></a>
## Git — Aliases + Fluxo + Nativos

### Pipeline Principal (3 passos)

| Comando | Significado | O que faz |
|---------|-------------|-----------|
| `gnewb` | Git New Branch | Cria branch guiado: tipo semântico + slug + ID da tarefa (opcional) |
| `gct` | Git Commit Typed | Commit semântico com IA ou manual |
| `gct --wip` | Git Commit WIP | Commit rápido sem interação (stages tudo, mensagem automática) |
| `gct --no-ai` | Git Commit Manual | Força fluxo manual mesmo com IA disponível |
| `gct --no-preview` | Git Commit no preview | Pula preview do diff antes do AI commit |
| `gdone` | Git Done | Finaliza branch: push -> merge na main -> push -> remove branch |

> **Fluxo completo**: `gnewb` -> trabalha -> `gct` -> `gdone`

### Navegação de Branches

| Comando | Descrição |
|---------|-----------|
| `gcob` | Checkout de branch via **FZF** com preview do log (local + remoto) |
| `gcbc <nome>` | Cria branch a partir do branch principal (atualizado com rebase) |
| `gmain` | Vai para o branch principal (`main`/`master`) e faz pull --rebase |
| `gcoall` | `git checkout -- .` (descarta mudanças não staged) |
| `gdelb` | Deleta branches locais via **FZF** (multi-seleção) |

### Log e Histórico

| Comando | Descrição |
|---------|-----------|
| `glgc` | Log gráfico cinematográfico (grafo + cores + autor + tempo relativo) |
| `glogg` | Log compacto: `git log --all --graph --decorate --oneline` |
| `gchc` | Checkout por commit (detached HEAD) via **FZF** com preview |
| `gcheckm` | Pré-merge: mostra commits e diff do que seria mergeado |

### Gerenciamento de Stash

| Comando | Descrição |
|---------|-----------|
| `gstf` | Gerencia stashes via **FZF** (pop, apply, drop, diff) |
| `gst` / `gstash` | `git stash` |
| `gsu` | `git stash push -u` (inclui untracked) |
| `gsl` | `git stash list` |
| `gsp` | `git stash pop` |
| `gsa` | `git stash apply` |

### Aliases Rápidos

| Alias | Comando | Uso |
|-------|---------|-----|
| `gs` | `git status -sb` | Status compacto |
| `gst` | `git status` | Status completo |
| `gadd` | `git add` | Adicionar arquivo(s) |
| `gadda` | `git add .` | Adicionar tudo |
| `ga` | `git add -p` | Adicionar por hunk (interativo) |
| `gpull` | `git pull` | Pull normal |
| `gpullr` | `git pull --rebase` | Pull com rebase |
| `gpu` | `git push origin HEAD` | Push do branch atual |
| `gpo` | `git push origin` | Push para origin |
| `gco` | `git checkout` | Checkout |
| `gb` | `git branch` | Lista branches |
| `gba` | `git branch -a` | Todos os branches (incl. remotos) |
| `gr` | `git remote -v` | Lista remotos |
| `gre` | `git reset` | Reset |
| `gdi` | `git diff` | Diff de mudanças |
| `gds` | `git diff --staged` | Diff do staged |
| `gamend` | `git commit --amend --no-edit` | Amend sem editar msg |
| `gamendm` | `git commit --amend` | Amend com edição |
| `gget` | `git clone git@github.com:patresio/...` | Clone rápido dos seus repositórios |

### Operações Destrutivas

| Comando | O que faz | Confirmação |
|---------|-----------|-------------|
| `greset` | `git reset --hard` | Digitar RESET |
| `gclni` | Dry-run `git clean -nd` | Mostra preview |
| `gclni -f` | `git clean -fd` | Digitar sim |
| `gclni -fx` | `git clean -fdx` | Digitar sim com certeza |
| `gdelb` | Deletar branches locais | FZF multi-select |

### Push Seguro

| Comando | Descrição |
|---------|-----------|
| `gpsf` | Push com proteção do branch principal (pergunta antes) |

### Comandos Nativos de Referência

| Comando | Descrição |
|---------|-----------|
| `git init` | Inicia novo repositório |
| `git clone <url>` | Clona repositório remoto |
| `git add <file>` | Adiciona arquivo ao staging |
| `git commit -m "msg"` | Commita com mensagem |
| `git push origin <branch>` | Envia commits para remoto |
| `git pull --rebase` | Atualiza com rebase (histórico limpo) |
| `git fetch` | Baixa referências sem merge |
| `git merge <branch>` | Merge de branch |
| `git rebase <branch>` | Rebase sobre branch |
| `git rebase -i HEAD~n` | Rebase interativo (editar/squash commits) |
| `git reset --soft HEAD~1` | Desfaz último commit (mantém mudanças staged) |
| `git reset --hard HEAD~1` | Desfaz último commit (descarta mudanças) |
| `git revert <commit>` | Cria commit desfazendo outro |
| `git cherry-pick <commit>` | Aplica commit específico no branch atual |
| `git stash` / `git stash pop` | Guarda/recupera mudanças temporariamente |
| `git log --oneline --graph` | Histórico compacto com grafo |
| `git blame <file>` | Mostra quem modificou cada linha |
| `git tag <nome>` | Cria tag |
| `git submodule add <url>` | Adiciona submódulo |
| `git bisect` | Busca binária por commit que introduziu bug |
| `git gc` | Limpeza/otimização do repositório |
| `git reflog` | Histórico de movimentos do HEAD (recuperação) |

---

<a name="docker"></a>
## Docker

### Controle Interativo (FZF)

| Comando | Descrição | Preview |
|---------|-----------|---------|
| `dstartch` | Inicia containers parados via FZF (multi) | `docker inspect` |
| `drmimg` | Remove imagens via FZF (multi) | `docker history` |
| `dtopc` | Stats de containers selecionados via FZF | — |

### Operações Diretas

| Comando | Descrição |
|---------|-----------|
| `dexin <container>` | Entra no container (detecta bash ou sh automaticamente) |
| `dexin <container> <cmd>` | Executa comando no container |
| `dlf <container>` | Logs ao vivo (`docker logs -f`) |
| `dport <container>` | Mostra portas mapeadas |
| `dip <container>` | Mostra IP do container |
| `dinspect <container>` | Inspeciona container (formatado com jq se disponível) |

### Compose

| Alias | Comando |
|-------|---------|
| `dcup` | `docker compose up -d` |
| `dcdown` | `docker compose down` |
| `dclogs` | `docker compose logs -f` |
| `dcps` | `docker compose ps` |
| `dcbuild` | `docker compose build` |
| `dcrestart` | `docker compose restart` |

### Limpeza Docker

| Comando | Ação | Perigo |
|---------|------|--------|
| `dprune` | `docker system prune -f` | Seguro |
| `dprune-all` | `docker system prune -af` | Remove tudo não usado |
| `dcleanall` | Remove **TUDO** (containers, redes, imagens, volumes) | Kamikaze — confirmação explícita |
| `drmalli` | Força remoção de TODOS os containers | Confirmação explícita |

### Aliases Rápidos

| Alias | Comando |
|-------|---------|
| `dps` | `docker ps` |
| `dpsa` | `docker ps -a` |
| `di` | `docker images` |
| `dstop` | `docker stop` |
| `dstopall` | `docker stop $(docker ps -q)` |
| `drm` | `docker rm -i` |
| `dusage` | `docker system df` |
| `lazydocker` | TUI para gerenciamento Docker |

---

<a name="pickers"></a>
## Pickers — FZF + Television

### FZF

| Atalho | Ação |
|--------|------|
| `Ctrl+T` | Buscar arquivos no diretório atual (preview com bat/eza) |
| `Ctrl+R` | Buscar no histórico de comandos |
| `Alt+C` | Navegar para diretórios via FZF |

#### Atalhos dentro do FZF

| Tecla | Ação |
|-------|------|
| `Tab` | Selecionar múltiplos itens |
| `Ctrl+Space` | Toggle preview |
| `Ctrl+U` | Preview meia página acima |
| `Ctrl+D` | Preview meia página abaixo |
| `Alt+S` | Abrir no VS Code (aborta fzf) |
| `Alt+E` | Abrir no $EDITOR (aborta fzf) |
| `Ctrl+Y` | Copiar para clipboard |

### Television

| Comando | Descrição |
|---------|-----------|
| `tv` | Abre Television |
| `Ctrl+Alt+T` | Smart autocomplete no shell |
| `Ctrl+Alt+R` | History picker |

| Canal | Uso |
|-------|-----|
| `files` | Arquivos com preview |
| `dirs` | Diretórios |
| `alias` | Aliases do shell |
| `git-branch` | Checkout/merge/rebase/delete de branches |

> Complementa FZF; não substitui. Config em `~/.config/television/config.toml`.

---

<a name="tmux"></a>
## Tmux

> **Prefix local**: `Ctrl+A` (mais ergonômico que `Ctrl+b`)
> **Prefix servidor**: `Ctrl+\` (evita conflito nested — ver `docs/tmux-server-profile.md`)
> **Plugins** (conjunto do omerxx): sensible, sessionx, floax, thumbs, tmux-fzf, fzf-url, yank, resurrect, continuum, vim-tmux-navigator. Visual do catppuccin-tmux reproduzido à mão (Catppuccin Mocha/Latte, `Prefix + T`), barra no topo; a sessão é restaurada sozinha ao abrir. `tmux.reset.conf` volta os atalhos ao padrão a cada reload.

### Keybindings Principais

| Sequência | Ação |
|-----------|------|
| `Prefix + c` | Nova janela (herda o diretório do pane) |
| `Prefix + ,` | Renomear janela atual |
| `Prefix + w` | Troca window/session via FZF |
| `Prefix + s` | sesh: sessões abertas + projetos (sem sesh: popup FZF) |
| `Prefix + n` / `p` | Próxima / janela anterior |
| `Prefix + &` | Fechar janela atual |
| `Prefix + z` | Zoom no painel atual |
| `Prefix + q` | Mostrar números dos painéis |
| `Prefix + v` / `\|` | Split lado a lado |
| `Prefix + -` | Split horizontal |
| `Prefix + "` | Split horizontal (herda diretório) |
| `Prefix + %` | Split vertical (herda diretório) |
| `Prefix + h/j/k/l` | Navegar painéis (vim-style) |
| `Prefix + H/J/K/L` | Redimensionar painéis (5 células) |
| `Prefix + a` | Sincronizar painéis (digita em todos) |
| `Prefix + r` | Recarrega config |
| `Prefix + D` | Cria layout Dev: nvim + shell + git status (3 painéis) |
| `Prefix + A` | claude num split (pede confirmação y/n) |
| `Prefix + T` | Tema Catppuccin Mocha ⇄ Latte (Ghostty, Alacritty, tmux, nvim) |
| `Prefix + e` | Escolhe projeto de /data (FZF) e abre em nova janela |
| `Prefix + C-p` | Popup persistente (sessão `_popup`); repetir dentro dele fecha |
| `Prefix + S` | Cria sessões para cada projeto em /data/pessoais e /data/privados |
| `Prefix + g` | LazyGit em popup grande (95%) no diretório atual |
| `Prefix + o` | tmux-sessionx: gerenciador de sessões com FZF + zoxide |
| `Prefix + p` | tmux-floax: pane flutuante |
| `Prefix + u` | Abrir URL do pane (tmux-fzf-url) |
| `Prefix + F` | tmux-fzf: menu FZF para sessões, janelas, panes e comandos |
| `Prefix + ?` | Histórico do pane em popup com FZF |
| `Prefix + /` | Busca clássica no histórico do pane |
| `Prefix + f` | FZF file picker em popup (80%) |
| `Prefix + I` | Instala plugins TPM |
| `Prefix + U` | Atualiza plugins TPM |
| `Prefix + [` | Modo cópia (navegue com vim keys) |
| `Prefix + d` | Detach da sessão |
| `Prefix + x` | Fecha painel atual |

### tmux-thumbs (seleção visual)

| Tecla | Ação |
|-------|------|
| `[` + `<hint>` | Destaca hints nos painéis, digite o hint para copiar |

### Modo Cópia (Vi Mode)

| Tecla | Ação |
|-------|------|
| `Prefix + [` | Entrar no modo cópia |
| `v` | Inicia seleção |
| `y` | Copia e sai |
| `q` | Sai sem copiar |

### Funções Tmux

| Comando | Descrição |
|---------|-----------|
| `tdev [nome]` | Cria layout de desenvolvimento: **terminal 30% (esquerda) \| nvim 70% (direita)**, com auto-venv em projetos Python |

### Comandos Nativos

| Comando | Descrição |
|---------|-----------|
| `tmux new -s <nome>` | Nova sessão |
| `tmux ls` | Lista sessões |
| `tmux attach -t <nome>` | Anexa à sessão |
| `tmux kill-session -t <nome>` | Mata sessão |
| `tmux neww` | Nova janela (de dentro do tmux) |
| `tmux splitw -h` | Split horizontal |
| `tmux splitw -v` | Split vertical |
| `tmux selectp -L/R/U/D` | Navegar painéis |
| `tmux resize-pane -L/R/U/D <n>` | Redimensionar |
| `tmux swap-pane -U/D` | Trocar painel |
| `tmux kill-pane` | Fechar painel |
| `tmux source ~/.tmux.conf` | Recarregar config |
| `tmux display-popup -w80% -h80% <cmd>` | Popup com comando |

---

<a name="hedr"></a>
## Hedr — Agent Multiplexer

> Terminal multiplexer built for AI coding agents (Claude Code, Codex, Pi, etc). Gerencia workspaces, abas, painéis com visibilidade de estado dos agents.

### Keybindings Principais

| Atalho | Ação |
|--------|------|
| `Ctrl+B c` | Nova aba |
| `Ctrl+B n` / `Ctrl+B p` | Próxima / Anterior aba |
| `Ctrl+B 1..9` | Mudar para aba número |
| `Ctrl+B h/j/k/l` | Navegar painéis |
| `Ctrl+B v` | Split vertical |
| `Ctrl+B -` | Split horizontal |
| `Ctrl+B x` | Fechar painel |
| `Ctrl+B z` | Zoom painel |
| `Ctrl+B w` | Seletor de workspace |
| `Ctrl+B g` | Goto (navegador sessões) |
| `Ctrl+B shift+n` | Novo workspace |
| `Ctrl+B shift+w` | Renomear workspace |
| `Ctrl+B shift+d` | Fechar workspace |
| `Ctrl+B b` | Toggle sidebar |
| `Ctrl+B q` | Detach |
| `Ctrl+B [` | Copy mode |
| `Ctrl+B ?` | Help (keybindings) |
| `Ctrl+H/J/K/L` | Navegar painéis **e** splits do nvim (sem prefix) |
| `Ctrl+1..9` | Pular direto para o workspace N |
| `Ctrl+B shift+j/k` | Próximo / anterior workspace |
| `Ctrl+B Ctrl+L` | Limpar o painel (Ctrl+L sozinho navega) |
| `Ctrl+B alt+s` | Shell flutuante |
| `Ctrl+Shift+1..9` | Focar o agente N da sidebar |
| `Ctrl+B ,` / `Ctrl+B .` | Agente anterior / próximo |
| `Ctrl+B o` | Ir para o agente que acabou de notificar |
| `Ctrl+B Ctrl+V` | nvim em aba nova |
| `Ctrl+B Ctrl+G` | Remover worktree (criar: `Ctrl+B shift+g`) |

### Comparação com Tmux

| Aspecto | Hedr | Tmux |
|---------|------|------|
| **Prefix** | `Ctrl+B` | `Ctrl+A` (nossa config) |
| **Foco** | AI agents + estado | Terminal genérico |
| **Sidebar** | Sempre visível | N/A |
| **Agent state** | Detecta automaticamente | N/A |
| **Config** | `~/.config/herdr/config.toml` | `~/.tmux.conf` |

### Integração

Hedr e Tmux rodam juntos sem conflito:
- **Local**: tmux `Ctrl+A`, Hedr `Ctrl+B`
- **Servidor**: tmux `Ctrl+\`, Hedr `Ctrl+B`
- **Uso**: Hedr para orquestrar agents, Tmux para shells/dev genérico

Instalado em: `~/.local/bin/herdr`. Iniciar: `herdr` ou `herdr --session <nome>`.

### Atalhos do Herdr (Linux + Ghostty)

| Atalho | Ação |
|--------|------|
| `Ctrl+Shift+J/K` | Workspace seguinte/anterior |
| `Ctrl+Shift+H/L` | Aba anterior/seguinte |
| `Ctrl+1..9` | Ir ao workspace N |
| `Ctrl+Shift+1..9` | Ir ao agente N |
| `Prefix+1..9` | Ir à aba N |
| `Prefix+N` / `Prefix+D` | Novo / remover worktree (`/backup/workingtrees`) |
| `Prefix+O` | Ir ao agente da notificação |
| `Prefix+, / .` | Agente anterior / seguinte |
| `Ctrl+H/J/K/L` | Navegar entre panes e Neovim |
| `Prefix+T` | Alternar tema (`theme-toggle`) |
| `Prefix+Ctrl+G` | Popup lazygit |
| `Prefix+Alt+B/D/P/Y/N/T` | Popups btop, lazydocker, gh dash, yazi, nvim, tv |
| `Prefix+Shift+C` | Popup de shell |

Sessões: `herdr session list`, `herdr --session <nome>` (cria ou conecta),
`herdr session stop <nome>` (para o servidor). Fechar a janela só desconecta o cliente.
Remoto: `herdr --remote <alvo-ssh> --session <nome>`. Opcional, não instalado: `pet` (snippets).

---

<a name="terminal"></a>
## Terminal — Ghostty + Alacritty + Starship

### Ghostty

> GPU-accelerated, Zig. Tema atual: `ayu`.

| Atalho | Ação |
|--------|------|
| `Ctrl+Shift+Enter` | Novo split (auto) |
| `Ctrl+H/J/K/L` | Navegar entre splits (só se houver split) |
| `Ctrl+Shift+Z` | Toggle zoom split |
| `Ctrl+Shift+P` | Paleta de comandos |
| `Ctrl+Shift+F` | Buscar no terminal |
| `Ctrl+Shift+X` | Modo somente leitura |
| `Ctrl+Backquote` | Quick terminal (quake-style, 40%) |

Sequências `Ctrl+G`:

| Sequência | Ação |
|-----------|------|
| `Ctrl+G > V` | Split à direita |
| `Ctrl+G > S` | Split abaixo |
| `Ctrl+G > Z` | Toggle zoom |
| `Ctrl+G > E` | Equalizar splits |
| `Ctrl+G > R` | Recarregar config |

#### Temas versionados

| Tema | Arquivo |
|------|---------|
| `ayu` (ativo) | `terminal/ghostty/themes/ayu` |
| `cyberdream` | `terminal/ghostty/themes/cyberdream` |
| `github` | `terminal/ghostty/themes/github` |
| `catppuccin` | `terminal/ghostty/themes/catppuccin` |
| `tokyonight` | `terminal/ghostty/themes/tokyonight` |
| `dracula` | `terminal/ghostty/themes/dracula` |

Trocar: edite `theme = <nome>` em `terminal/ghostty/local.ghostty` e rode `Ctrl+G > R`.

### Alacritty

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

### Starship

> Cores ANSI do terminal (seguem o Catppuccin Mocha/Latte do `Prefix + T`). Esquerda: onde estou; direita: runtimes e duração. Comandos já enviados viram só `❯ comando` (prompt transitório).

| Componente | Descrição |
|------------|-----------|
| `$directory` | Diretório (a partir da raiz do repo; ícones em dotfiles, Downloads...) |
| `$git_branch` / `$git_status` | Branch + contadores juntos: `✎` modificado, `☑` staged, `?` novo, `⇡⇣` à frente/atrás |
| `$git_state` | `(REBASE 2/5)`, `(MERGE)` etc. em andamento |
| `$sudo` | `󰌾` quando a senha do sudo está em cache |
| `$jobs` / `$status` | Jobs em background / código de erro do último comando |
| `$character` | `❯` verde (sucesso) / vermelho (erro) / `❮` (vim mode) |
| Direita | `$direnv`, Python+venv, Bun, Node, Go, Rust, duração (> 2s) |
| Só em SSH | `user@host` e o ícone do sistema remoto |

---

<a name="neovim"></a>
## Neovim

> LazyVim. Leader = `<Space>`. Bordas LSP: `winborder=rounded`. Clipboard: OSC 52 (SSH/tmux).

### Navegação

| Sequência | Ação |
|-----------|------|
| `Ctrl+h/j/k/l` | Ir para janela esquerda/inferior/superior/direita |
| `Leader + -` | Split horizontal |
| `Leader + \|` | Split vertical |
| `Leader + wm` | Toggle zoom |
| `Shift+h` | Buffer anterior |
| `Shift+l` | Próximo buffer |
| `Leader + bb` | Trocar para outro buffer |
| `Leader + bd` | Deletar buffer |
| `Leader + bo` | Deletar outros buffers |
| `Alt+j` / `Alt+k` | Mover linha para baixo/cima |

### Snacks Picker

| Sequência | Ação |
|-----------|------|
| `Leader + <space>` | Buscar arquivos |
| `Leader + sf` | Buscar arquivos (explicit) |
| `Leader + sg` | Live grep (buscar texto) |
| `Leader + sb` | Buffers abertos |
| `Leader + sh` | Help tags |
| `Leader + sk` | Keymaps |
| `Leader + sr` | Registros recentes |

### LSP

| Sequência | Ação |
|-----------|------|
| `K` | Hover do LSP |
| `Leader + ca` | Code action |
| `Leader + cd` | Diagnóstico da linha |
| `]d` / `[d` | Próximo/anterior diagnóstico |

### Git no Nvim

| Sequência | Ação |
|-----------|------|
| `Leader + gg` | Abrir LazyGit dentro do Neovim |
| `Leader + gD` | Diffview open |
| `Leader + gb` | Git blame da linha |
| `Leader + gB` | Git browse (abrir no browser) |
| `Leader + gl` | Git log |

### Comandos

| Comando | Ação |
|---------|------|
| `:Lazy` | Gerenciar plugins |
| `:Mason` | Gerenciar LSP servers |
| `:checkhealth` | Verificar saúde do nvim |
| `:Trouble diagnostics` | Lista diagnósticos |
| `:noh` | Limpar highlight de busca |
| `:set spell!` | Toggle spell check |
| `:set wrap!` | Toggle wrap |
| `:set nu!` | Toggle número de linhas |
| `gt` / `gT` | Próxima/anterior tab |

### Tools externas

| Alias | Comando |
|-------|---------|
| `lg` | `lazygit` (TUI) |
| `hx` | `herdr` (agent multiplexer) |

---

<a name="navegacao"></a>
## Navegação & Produtividade

### Navegação de Diretórios

| Comando | Descrição |
|---------|-----------|
| `..` | Sobe 1 nível |
| `...` | Sobe 2 níveis |
| `....` | Sobe 3 níveis |
| `.....` | Sobe 4 níveis |
| `--` | Volta ao diretório anterior (`cd -`) |
| `auto_cd` | Digite o nome do diretório para entrar (sem `cd`) |
| `cx <dir>` | `cd` + `ls` num comando só |
| `fcd` | Find + cd via FZF |
| `fv` | Find + nvim via FZF |

### Listagem (eza)

| Alias | Comando |
|-------|---------|
| `l` | `eza -lag --icons` (long + git + hidden) |
| `ls` | `eza --icons` |
| `lsa` | `eza -a --icons` (inclui ocultos) |
| `ll` | `eza -l --icons` (lista detalhada) |
| `lla` | `eza -la --icons` (detalhada + ocultos) |
| `tree` | `eza --icons --tree` |
| `lt` | `eza --icons --tree -L 2` |

### Arquivos

| Comando | Descrição |
|---------|-----------|
| `cat` | Usa `bat` (syntax highlight, numerado, bonito) |
| `mkcd <dir>` | Cria diretório e entra nele |
| `mkbak <arquivo>` | Cria backup com timestamp (`arquivo.20260414.bak`) |
| `mkbak <dir>` | Cria tar.gz do diretório |
| `dtouch <caminho/arq>` | Cria arquivo criando diretórios pai se necessário |
| `extract <arq(s)>` | Extrai qualquer formato compactado (tar, gz, zip, rar, 7z, zst, etc) |

### Rede

| Comando | Descrição |
|---------|-----------|
| `meuip` | Mostra IP público (via ifconfig.me) |
| `meuip-all` | Mostra JSON completo de info de IP |
| `servehere [porta]` | Servidor HTTP local (padrão: 8000), mostra URL local + rede |
| `ports [tcp/udp]` | Mostra portas em uso (usa `ss` ou `netstat`) |
| `fkill` | Mata processo via **FZF** (ordenado por CPU, multi-seleção) |
| `memoryUsage <regex>` | Mostra uso de memória de um processo (em MB) |

---

<a name="shell"></a>
## Shell & Segurança

### Atalhos do Zsh

| Atalho | Ação |
|--------|------|
| `Ctrl+A` | Início da linha |
| `Ctrl+E` | Fim da linha |
| `Ctrl+U` | Apaga até o início (também: toggle autosuggestion) |
| `Ctrl+K` | Apaga até o fim da linha |
| `Ctrl+W` | Apaga palavra anterior (também: executa autosuggestion) |
| `Ctrl+L` | Limpa tela |
| `Ctrl+R` | Busca no histórico (Atuin fuzzy) |
| `Ctrl+J` | Enter alternativo |
| `Ctrl+D` | Sair do shell (se linha vazia) |
| `Ctrl+Z` | Suspender processo |
| `Ctrl+C` | Interromper comando |
| `jj` / `jk` | Esc (sair do modo insert vi) |
| ↑ / ↓ | Histórico filtrado pelo prefixo digitado |
| `Tab` | Autocompletar |
| `Alt+.` | Último argumento do comando anterior |
| `Alt+F` / `Alt+B` | Avançar/recuar uma palavra |

### Flags de Segurança

| Alias | Comando | Descrição |
|-------|---------|-----------|
| `rm` | `rm -I` | Prompt apenas para 3+ arquivos (menos intrusivo) |
| `cp` | `cp -i` | Confirma sobrescrita |
| `mv` | `mv -i` | Confirma sobrescrita |
| `grep` | `grep --color=auto` | Destaca matches |
| `mkdir` | `mkdir -p` | Cria diretórios pai automaticamente |

---

<a name="sistema"></a>
## Sistema & Performance

| Comando | Descrição |
|---------|-----------|
| `cleanup` | Limpeza completa: cache pkg, órfãos/autoremove, tmp, logs, npm, pip, thumbnails |
| `sysupdate` | Atualiza TUDO: sistema (distro atual), Zinit plugins, Tmux plugins (TPM) |
| `zshreload` | Recompila configs (.zwc) + recarrega zshenv + zshrc |
| `zshbench` | Benchmark: mede tempo de startup do zsh (10 execuções) |
| `zcompile_configs` | Compila manualmente todos `.zsh` para `.zwc` |

### Ferramentas CLI (componente `tools`)

**Disco e Sistema:**

| Comando | Descrição |
|---------|-----------|
| `dust` | Uso de disco com gráfico de barras (alternativa ao `du`) |
| `duf` | Uso de disco formatado (alternativa ao `df`) |
| `btm` | Monitor de processos (alternativa ao `htop`/`top`) |
| `procs` | Lista processos com cores, portas, Docker (alternativa ao `ps`) |
| `fastfetch` | Informação do sistema (alternativa ao `neofetch`) |

**Manipulação de Arquivos:**

| Comando | Descrição |
|---------|-----------|
| `sd` | Substituição de texto tipo sed mas intuitivo |
| `broot` | Navegador de diretórios tipo tree interativo |
| `yazi` | Gerenciador de arquivos TUI com previews, tabs, vim bindings |
| `ouch` | Compressão/descompressão simplificada |

**HTTP e Rede:**

| Comando | Descrição |
|---------|-----------|
| `xh` | HTTP client moderno em Rust (alternativa ao httpie), HTTP/2 |
| `http` | Atalho para `xh` |
| `doggo` | DNS lookup moderno (alternativa ao `dig`) |
| `bandwhich` | Monitor de largura de banda por processo |
| `websocat` | netcat para WebSockets |
| `tldr` | Man pages simplificadas (exemplos práticos) |

**Developer Utilities:**

| Comando | Descrição |
|---------|-----------|
| `just` | Task runner moderno (Makefile alternativo) |
| `hyperfine` | Benchmark de comandos |
| `hexyl` | Hex viewer colorido |
| `grex` | Gera regex a partir de exemplos |
| `fx` | Visualizador JSON interativo |
| `delta` | Git diff com syntax highlight |

### TUI Apps

| Comando | Descrição |
|---------|-----------|
| `yazi` | File manager TUI com previews, tabs, vim bindings |
| `wiremix` | Audio mixer TUI para PipeWire |
| `lazyjournal` | Logs TUI (journald, Docker, K8s) |
| `lazysql` | Database client TUI |
| `wrkflw` | GitHub Actions local runner TUI |
| `ghgrab` | Download arquivos de repos sem clone |
| `clin` | Notas TUI estilo Obsidian |

---

<a name="pacotes"></a>
## Pacotes (Multi-distro)

| Alias | Comando | Descrição |
|-------|---------|-----------|
| `atualiza` | `pkg_update` | Atualiza sistema conforme distro |
| `instala` | `pkg_install` | Instala pacote(s) conforme distro |
| `remove` | `pkg_remove` | Remove pacote(s) conforme distro |
| `busca` | `pkg_search` | Busca pacote conforme distro |
| `info-pkg` | `pkg_info` | Info do pacote conforme distro |
| `limpa-cache` | `pkg_cache_clean` | Limpa cache de pacotes conforme distro |
| `limpa-yay` | `yay -Sc` | Limpa cache yay/pacman (Arch only) |

---

<a name="python"></a>
## Python & Django

| Comando | Descrição |
|---------|-----------|
| `uv` | Gerenciador de projetos Python (Astral) |
| `uvsh [venv]` | Ativa virtualenv (auto-detecta Linux/Windows) |
| `cvenv` | Cria `.venv` no projeto |
| `venv <path>` | Ativa venv específico |
| `manage` | `python $VIRTUAL_ENV/../manage.py` (atalho Django) |
| `deletePythonCache` | Remove `__pycache__`, `.pytest_cache`, `.tox`, `.egg-info`, `build`, `dist` |

---

<a name="ssh"></a>
## SSH

| Comando | Descrição |
|---------|-----------|
| `sshc <host>` | SSH com feedback visual no tmux e `TERM` temporário seguro |
| `ssh-hosts-fzf` | Escolhe host do `~/.ssh/config` via FZF |
| `backup_ssh` | Cria backup criptografado do `~/.ssh` com validação 7z |
| `agentssh` | Inicia ssh-agent |
| `patresio` | Adiciona chave GitHub (patresio) |
| `patrese` | Adiciona chave pessoal (patrese) |
| `ssh-aws-connect` | Adiciona chave AWS |

---

<a name="wsl"></a>
## WSL / Windows

| Comando | Descrição |
|---------|-----------|
| `explorer` | Abre Explorer na pasta atual |
| `pbcopy` | Copia para clipboard do Windows |
| `meuip` | Mostra IP público |
| `meuip-all` | Mostra todas as infos de IP (JSON) |

---

<a name="variaveis"></a>
## Variáveis de Ambiente

| Variável | Descrição |
|----------|-----------|
| `EDITOR` | Editor padrão (`nvim` por padrão) |
| `GIT_PRIMARY_BRANCH` | Nome do branch principal (`main`) |
| `NINE_ROUTER_MODEL` | Modelo padrão da IA (`combo-cheap`) |
| `NINE_ROUTER_API_KEY` | Chave da API (em `~/.zshenv.local`) |
| `GCT_AI_ENABLED` | Habilitar IA no gct (`true`) |
| `GCT_AI_MAX_DIFF_BYTES` | Tamanho máximo do diff enviado à IA (`12288`) |
| `NINE_ROUTER_BASE_URL` | URL base do 9Router |

---

<a name="recarga"></a>
## Recarga de Configurações

> **Escolha o comando certo dependendo do que mudou:**

| O que mudou | Comando | Explicação |
|-------------|---------|------------|
| Aliases/funções | `zshreload` | Recarrega na sessão atual |
| Starship | `zshreload` | Lê TOML a cada prompt |
| Tmux config | `Prefix + r` | Recarrega config do tmux |
| Variáveis/PATH | `exec zsh` | Ambiente novo é necessário |
| Plugins Zinit | `exec zsh` | Plugins já carregados não recarregam |
| Segredos (`.zshenv.local`) | `exec zsh` | Variáveis só funcionam do início |

```bash
# Aliases/funções/opções — rápido, sem fechar terminal
zshreload

# Variáveis/PATH/plugins — recarga completa
exec zsh

# Tmux
Prefix + r

# Ghostty
Ctrl+G > R
```

---

_Se está no terminal, está no comando.
Se está no comando, está no controle._
