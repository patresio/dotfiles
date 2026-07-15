# CHEATSHEET COMPLETO — ZSH Dev Environment (Patrese Edition)

> **Filosofia**: terminal como cockpit. Acao fluida. Sem decorar nada.

---

## Indice Rapido

1. [IA (9Router)](#-ia-9router--assistente-de-terminal)
2. [Git — Fluxo Completo](#-git--fluxo-de-trabalho-produtivo)
3. [Docker / Compose](#-docker--compose)
4. [Navegacao e Produtividade](#-navegacao-e-qualidade-de-vida)
5. [Python & Django](#-python--django)
6. [Sistema e Performance](#-sistema-e-performance)
7. [Pacotes (Multi-distro)](#-pacotes-multi-distro)
8. [FZF — Busca Turbo](#-fzf--navegacao-turbo)
9. [WSL / Windows](#-windows--wsl)
10. [SSH](#-ssh)
11. [Editor & Workspace](#-editor--workspace)
12. [Seguranca](#-seguranca)
13. [Tmux](#-tmux--multiplexador)
14. [Neovim](#-neovim)
15. [Ghostty](#ghostty--terminal-emulator)
16. [Alacritty](#-alacritty--terminal)
17. [Variaveis de Ambiente](#-variaveis-de-ambiente)
18. [Recarga de Configuracoes](#-recarga-de-configuracoes-guia-rapido)

---

## IA (9Router) — Assistente de Terminal

> Backend: 9Router (API OpenAI-compatible). Modelo padrao: `combo-cheap` (mude com `export NINE_ROUTER_MODEL=seu_modelo`).

| Comando | O que faz | Exemplo |
|---------|-----------|---------|
| `ask "pergunta"` | Gera comando shell a partir de linguagem natural | `ask "listar arquivos por tamanho"` |
| `explain "cmd"` | Explica o que um comando faz | `explain "tar -xzvf backup.tar.gz"` |
| `review` | Revisa diff unstaged do repositorio Git | `review` |
| `review --cached` | Revisa diff staged (preparado para commit) | `review --cached` |
| `ai-health` | Valida configuracao da API 9Router | `ai-health` |

**Fluxo do `ask`**: gera o comando -> mostra -> pergunta se quer executar -> executa.

---

## Git — Fluxo de Trabalho Produtivo

### Pipeline Principal (3 passos)

| Comando | Significado | O que faz |
|---------|-------------|-----------|
| `gnewb` | Git New Branch | Cria branch guiado: tipo semantico + slug + ID da tarefa (opcional) |
| `gct` | Git Commit Typed | Commit semantico com mensagem gerada por IA |
| `gdone` | Git Done | Finaliza branch: push -> merge na main -> push -> remove branch |

> **Fluxo completo**: `gnewb` -> trabalha -> `gct` -> `gdone`

### Navegacao de Branches

| Comando | Descricao |
|---------|-----------|
| `gcob` | Checkout de branch via **FZF** com preview do log (local + remoto) |
| `gcbc <nome>` | Cria branch a partir do branch principal (atualizado com rebase) |
| `gmain` | Vai para o branch principal (`main`/`master`) e faz pull --rebase |
| `gdelb` | Deleta branches locais via **FZF** (multi-selecao) |

### Log e Historico

| Comando | Descricao |
|---------|-----------|
| `glgc` | Log grafico cinematografico (grafo + cores + autor + tempo relativo) |
| `glogg` | Log compacto: `git log --all --graph --decorate --oneline` |
| `gchc` | Checkout por commit (detached HEAD) via **FZF** com preview |
| `gcheckm` | Pre-merge: mostra commits e diff do que seria mergeado |

### Gerenciamento de Stash

| Comando | Descricao |
|---------|-----------|
| `gstf` | Gerencia stashes via **FZF** (pop, apply, drop, diff) |
| `gst` | `git stash` |
| `gsu` | `git stash push -u` (inclui untracked) |
| `gsl` | `git stash list` |
| `gsp` | `git stash pop` |
| `gsa` | `git stash apply` |

### Aliases Git Rapidos

| Alias | Comando | Uso |
|-------|---------|-----|
| `gs` | `git status -sb` | Status compacto |
| `gadd` | `git add` | Adicionar arquivo(s) |
| `gadda` | `git add .` | Adicionar tudo |
| `ga` | `git add -p` | Adicionar por hunk (interativo) |
| `gpull` | `git pull` | Pull normal |
| `gpullr` | `git pull --rebase` | Pull com rebase |
| `gamend` | `git commit --amend --no-edit` | Amend sem editar msg |
| `gamendm` | `git commit --amend` | Amend com edicao |
| `gget` | `git clone git@github.com:patresio/...` | Clone rapido dos seus repos |

### Git Clean

| Comando | Descricao |
|---------|-----------|
| `gclni` | Dry-run: mostra o que seria removido |
| `gclni -f` | Remove arquivos nao rastreados (com confirmacao) |
| `gclni -fx` | Remove nao rastreados + ignorados (confirmacao extra) |

### Push Seguro

| Comando | Descricao |
|---------|-----------|
| `gpsf` | Push com protecao do branch principal (pergunta antes) |

### Operacoes Destrutivas Git

| Comando | O que faz | Confirmacao |
|---------|-----------|-------------|
| `greset` | `git reset --hard` | Digitar RESET |
| `gclni -f` | `git clean -f` | Digitar sim |
| `gclni -fx` | `git clean -fx` | Digitar sim |
| `gdelb` | Deletar branches | FZF multi-select |

---

## Docker / Compose

### Controle Interativo (FZF)

| Comando | Descricao | Preview |
|---------|-----------|---------|
| `dstartch` | Inicia containers parados via FZF (multi) | `docker inspect` |
| `drmimg` | Remove imagens via FZF (multi) | `docker history` |
| `dtopc` | Stats de containers selecionados via FZF | — |

### Operacoes Diretas

| Comando | Descricao |
|---------|-----------|
| `dexin <container>` | Entra no container (detecta bash ou sh automaticamente) |
| `dexin <container> <cmd>` | Executa comando no container |
| `dlf <container>` | Logs ao vivo (`docker logs -f`) |
| `dport <container>` | Mostra portas mapeadas |
| `dip <container>` | Mostra IP do container |
| `dinspect <container>` | Inspeciona container (formatado com jq se disponivel) |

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

| Comando | Acao | Perigo |
|---------|------|--------|
| `dprune` | `docker system prune -f` | Seguro |
| `dprune-all` | `docker system prune -af` | Remove tudo nao usado |
| `dcleanall` | Remove **TUDO** (containers, redes, imagens, volumes) | Kamikaze — confirmacao explicita |
| `drmalli` | Forca remocao de TODOS os containers | Confirmacao explicita |

### Aliases Docker Rapidos

| Alias | Comando |
|-------|---------|
| `dps` | `docker ps` |
| `dpsa` | `docker ps -a` |
| `di` | `docker images` |
| `dstop` | `docker stop` |
| `dstopall` | `docker stop $(docker ps -q)` |
| `drm` | `docker rm -i` |
| `dusage` | `docker system df` |

### Operacoes Destrutivas Docker

| Comando | O que faz | Confirmacao |
|---------|-----------|-------------|
| `dcleanall` | Remove tudo Docker | Digitar sim |
| `drmalli` | Forca remocao de todos containers | Digitar sim |
| `drmimg` | Remove imagens Docker | FZF multi-select |

---

## Navegacao e Qualidade de Vida

### Navegacao

| Comando | Descricao |
|---------|-----------|
| `..` | Sobe 1 nivel |
| `...` | Sobe 2 niveis |
| `....` | Sobe 3 niveis |
| `.....` | Sobe 4 niveis |
| `--` | Volta ao diretorio anterior (`cd -`) |
| `auto_cd` | Digite o nome do diretorio para entrar (sem `cd`) |

### Listagem (eza)

| Alias | Comando |
|-------|---------|
| `ls` | `eza --icons` |
| `lsa` | `eza -a --icons` (inclui ocultos) |
| `ll` | `eza -l --icons` (lista detalhada) |
| `lla` | `eza -la --icons` (detalhada + ocultos) |
| `tree` | `eza --icons --tree` |
| `lt` | `eza --icons --tree -L 2` |
| `tr` | Tree ignorando `__pycache__`, `node_modules`, `.git`, `.venv`, `dist` |

### Arquivos

| Comando | Descricao |
|---------|-----------|
| `cat` | Usa `bat` (syntax highlight, numerado, bonito) |
| `mkcd <dir>` | Cria diretorio e entra nele |
| `mkbak <arquivo>` | Cria backup com timestamp (`arquivo.20260414.bak`) |
| `mkbak <dir>` | Cria tar.gz do diretorio |
| `dtouch <caminho/arq>` | Cria arquivo criando diretorios pai se necessario |
| `extract <arq(s)>` | Extrai qualquer formato compactado (tar, gz, zip, rar, 7z, zst, etc) |

### Rede

| Comando | Descricao |
|---------|-----------|
| `meuip` | Mostra IP publico (via ifconfig.me) |
| `meuip-all` | Mostra JSON completo de info de IP |
| `servehere [porta]` | Servidor HTTP local (padrao: 8000), mostra URL local + rede |
| `ports [tcp/udp]` | Mostra portas em uso (usa `ss` ou `netstat`) |
| `fkill` | Mata processo via **FZF** (ordenado por CPU, multi-selecao) |
| `memoryUsage <regex>` | Mostra uso de memoria de um processo (em MB) |

---

## Python & Django

| Comando | Descricao |
|---------|-----------|
| `uvsh [venv]` | Ativa virtualenv (auto-detecta Linux/Windows) |
| `cvenv` | Cria `.venv` no projeto |
| `venv <path>` | Ativa venv especifico |
| `manage` | `python $VIRTUAL_ENV/../manage.py` (atalho Django) |
| `deletePythonCache` | Remove `__pycache__`, `.pytest_cache`, `.tox`, `.egg-info`, `build`, `dist` |

---

## Sistema e Performance

| Comando | Descricao |
|---------|-----------|
| `cleanup` | Limpeza completa: cache pkg, orfaos/autoremove, tmp, logs, npm, pip, thumbnails |
| `sysupdate` | Atualiza TUDO: sistema (distro atual), Zinit plugins, Tmux plugins (TPM) |
| `zshreload` | Recompila configs (.zwc) + recarrega zshenv + zshrc |
| `zshbench` | Benchmark: mede tempo de startup do zsh (10 execucoes) |
| `zcompile_configs` | Compila manualmente todos `.zsh` para `.zwc` |

> **Dica**: Para recarregar variaveis de ambiente novas, use `exec zsh` (substitui o shell).
> `zshreload` e ideal para aliases/funcoes, mas `exec zsh` garante ambiente 100% limpo.

---

## Pacotes (Multi-distro)

| Alias | Comando | Descricao |
|-------|---------|-----------|
| `atualiza` | `pkg_update` | Atualiza sistema conforme distro |
| `instala` | `pkg_install` | Instala pacote(s) conforme distro |
| `remove` | `pkg_remove` | Remove pacote(s) conforme distro |
| `busca` | `pkg_search` | Busca pacote conforme distro |
| `info-pkg` | `pkg_info` | Info do pacote conforme distro |
| `limpa-cache` | `pkg_cache_clean` | Limpa cache de pacotes conforme distro |
| `limpa-yay` | `yay -Sc` | Limpa cache yay/pacman (Arch only) |

Mapeamento dos wrappers:
- Arch/Manjaro/Endeavour: `yay` ou `pacman`
- Ubuntu/Debian: `apt-get`
- Fedora/RHEL-like: `dnf`
- openSUSE/SLE: `zypper`

---

## TUI Apps

| Comando | Descricao |
|---------|-----------|
| `yazi` | File manager TUI com previews, tabs, vim bindings |
| `wiremix` | Audio mixer TUI para PipeWire |
| `lazyjournal` | Logs TUI (journald, Docker, K8s) |
| `lazysql` | Database client TUI |
| `wrkflw` | GitHub Actions local runner TUI |
| `ghgrab` | Download arquivos de repos sem clone |
| `clin` | Notas TUI estilo Obsidian |

---

## FZF — Navegacao Turbo

| Atalho | Acao |
|--------|------|
| `Ctrl+T` | Buscar arquivos no diretorio atual (preview com bat/eza) |
| `Ctrl+R` | Buscar no historico (Atuin fuzzy) |
| `Alt+C` | Navegar para diretorios via FZF |

### Dentro do FZF

| Tecla | Acao |
|-------|------|
| `Tab` | Selecionar multiplos itens |
| `Ctrl+Space` | Toggle preview |
| `Ctrl+U` | Preview meia pagina acima |
| `Ctrl+D` | Preview meia pagina abaixo |
| `Alt+S` | Abrir no VS Code (aborta fzf) |
| `Alt+E` | Abrir no $EDITOR (aborta fzf) |
| `Ctrl+Y` | Copiar para clipboard |

### FZF Config

- **Busca padrao**: `fd --type f --hidden --follow` (ignora `.git`, `node_modules`, `target`)
- **Preview**: `bat` para arquivos, `eza --tree` para diretorios (fallbacks: `sed`/`ls`)
- **Cores**: adaptativas — truecolor quando disponivel, 256 cores como fallback

---

## Windows / WSL

| Comando | Descricao |
|---------|-----------|
| `explorer` | Abre Explorer na pasta atual |
| `pbcopy` | Copia para clipboard do Windows |
| `meuip` | Mostra IP publico |
| `meuip-all` | Mostra todas as infos de IP (JSON) |

> `explorer` e `pbcopy` so funcionam no WSL.
> `BROWSER='chrome.exe'` so e definido no WSL.

---

## SSH

| Comando | Descricao |
|---------|-----------|
| `sshc <host>` | SSH com feedback visual no tmux e `TERM` temporario seguro |
| `ssh-hosts-fzf` | Escolhe host do `~/.ssh/config` via FZF |
| `backup_ssh` | Cria backup criptografado do `~/.ssh` com validacao 7z |
| `agentssh` | Inicia ssh-agent |
| `patresio` | Adiciona chave GitHub (patresio) |
| `patrese` | Adiciona chave pessoal (patrese) |
| `ssh-aws-connect` | Adiciona chave AWS |

---

## Editor & Workspace

| Alias | Comando |
|-------|---------|
| `lg` | `lazygit` |
| `oc` | `opencode` |
| `hx` | `herdr` |

---

## Seguranca

| Alias | Comando | Descricao |
|-------|---------|-----------|
| `rm` | `rm -I` | Prompt apenas para 3+ arquivos (menos intrusivo) |
| `cp` | `cp -i` | Confirma sobrescrita |
| `mv` | `mv -i` | Confirma sobrescrita |
| `grep` | `grep --color=auto` | Destaca matches |
| `mkdir` | `mkdir -p` | Cria diretorios pai automaticamente |
| `backup_ssh` | `7z` + validacao | Backup criptografado das chaves SSH |

---

## Tmux — Multiplexador de Terminal

> **Prefix**: `Ctrl+a` (mais ergonomico que `Ctrl+b`)

### Keybindings Principais

| Sequencia | Acao |
|-----------|------|
| `Prefix + c` | Nova janela |
| `Prefix + ,` | Renomear janela atual |
| `Prefix + w` | Lista de janelas |
| `Prefix + s` | Lista de sessoes |
| `Prefix + n` / `p` | Proxima / janela anterior |
| `Prefix + &` | Fechar janela atual |
| `Prefix + z` | Zoom no painel atual |
| `Prefix + q` | Mostrar numeros dos paineis |
| `Prefix + \|` | Split vertical (atalho) |
| `Prefix + -` | Split horizontal (atalho) |
| `Prefix + "` | Split horizontal (herda diretorio) |
| `Prefix + %` | Split vertical (herda diretorio) |
| `Prefix + h/j/k/l` | Navegar paineis (vim-style) |
| `Prefix + H/J/K/L` | Redimensionar paineis (5 celulas) |
| `Prefix + a` | Sincronizar paineis (digita em todos) |
| `Prefix + r` | Recarrega config |
| `Prefix + D` | Cria layout Dev: nvim + git + codex (3 paineis) |
| `Prefix + C` | Abre Codex em split horizontal |
| `Prefix + O` | Abre OpenCode em split horizontal |
| `Prefix + A` | Abre Claude em split horizontal |
| `Prefix + p` | Popup de sessoes (FZF) |
| `Prefix + C-p` | Popup persistente com sessao dedicada |
| `Prefix + P` | Popup de projetos (FZF) |
| `Prefix + S` | Cria sessoes para roots de projeto conhecidas |
| `Prefix + g` | LazyGit em popup grande (95%) no diretorio atual |
| `Prefix + u` | Extrai URLs do pane via FZF |
| `Prefix + ?` | Historico do pane em popup com FZF |
| `Prefix + /` | Busca classica no historico do pane |
| `Prefix + C-l` | Troca window/session via FZF |
| `Prefix + f` | FZF file picker em nova janela |
| `Prefix + C-f` | FZF file picker em popup (60%) |
| `Prefix + I` | Instala plugins TPM |
| `Prefix + U` | Atualiza plugins TPM |
| `Prefix + [` | Modo copia (navegue com vim keys) |
| `Prefix + d` | Detach da sessao |
| `Prefix + x` | Fecha painel atual |

### Modo Copia (Vi Mode)

| Tecla | Acao |
|-------|------|
| `Prefix + [` | Entrar no modo copia |
| `v` | Inicia selecao |
| `y` | Copia e sai |
| `q` | Sai sem copiar |

### Plugins Tmux Ativos

| Plugin | Uso |
|--------|-----|
| `tmux-yank` | Integra copia do tmux com clipboard do sistema |
| `vim-tmux-navigator` | Navegacao integrada entre splits do Neovim e panes do tmux (`C-h/j/k/l` sem prefix) |
| `tmux-resurrect` | Salva/restaura sessoes tmux |
| `tmux-continuum` | Salva sessoes automaticamente (intervalo: 15 min) |

### Funcoes Tmux

| Comando | Descricao |
|---------|-----------|
| `tdev [nome]` | Cria layout de desenvolvimento: **terminal 30% (esquerda) \| nvim 70% (direita)**, com auto-venv em projetos Python |

> `tdev` e uma **funcao Zsh**, nao um bind do tmux. Funciona em qualquer sessao tmux ativa.

---

## Neovim

> Baseado em LazyVim. Leader = `<Space>`. Bordas LSP: `winborder=rounded`. Clipboard: OSC 52 (SSH/tmux).

### Navegacao de Janelas

| Sequencia | Acao |
|-----------|------|
| `Ctrl+h` | Ir para janela esquerda |
| `Ctrl+j` | Ir para janela inferior |
| `Ctrl+k` | Ir para janela superior |
| `Ctrl+l` | Ir para janela direita |

### Smart Splits

| Sequencia | Acao |
|-----------|------|
| `Alt+h` / `Ctrl+h` | Mover cursor para split esquerdo |
| `Alt+j` / `Ctrl+j` | Mover cursor para split inferior |
| `Alt+k` / `Ctrl+k` | Mover cursor para split superior |
| `Alt+l` / `Ctrl+l` | Mover cursor para split direito |
| `Alt+Shift+h` | Redimensionar split esquerdo (5 celulas) |
| `Alt+Shift+j` | Redimensionar split inferior (5 celulas) |
| `Alt+Shift+k` | Redimensionar split superior (5 celulas) |
| `Alt+Shift+l` | Redimensionar split direito (5 celulas) |

### Redimensionamento de Janelas

| Sequencia | Acao |
|-----------|------|
| `Ctrl+Up` | Aumentar altura da janela |
| `Ctrl+Down` | Diminuir altura da janela |
| `Ctrl+Left` | Diminuir largura da janela |
| `Ctrl+Right` | Aumentar largura da janela |

### Splits

| Sequencia | Acao |
|-----------|------|
| `Leader + -` | Split horizontal |
| `Leader + \|` | Split vertical |
| `Leader + wd` | Fechar janela |
| `Leader + wm` | Toggle zoom |

### Zen Mode

| Sequencia | Acao |
|-----------|------|
| `Leader + uz` | Toggle modo Zen (escrita sem distracao) |

### Buffers

| Sequencia | Acao |
|-----------|------|
| `Shift+h` | Buffer anterior |
| `Shift+l` | Proximo buffer |
| `[b` | Buffer anterior (alternativo) |
| `]b` | Proximo buffer (alternativo) |
| `Leader + bb` | Trocar para outro buffer |
| `Leader + bd` | Deletar buffer |
| `Leader + bo` | Deletar outros buffers |
| `Leader + bi` | Deletar buffers invisiveis |
| `Leader + bD` | Deletar buffer e janela |

### Mover Linhas

| Sequencia | Acao |
|-----------|------|
| `Alt+j` | Mover linha para baixo (insert/visual/normal) |
| `Alt+k` | Mover linha para cima (insert/visual/normal) |

### Geral

| Sequencia | Acao |
|-----------|------|
| `Ctrl+s` | Salvar arquivo |
| `Escape` | Sair e limpar highlight de busca |
| `ga` | Alinhar texto (mini.align) |
| `gA` | Alinhar com preview (mini.align) |
| `gco` | Adicionar comentario abaixo |
| `gcO` | Adicionar comentario acima |

### Multi-cursor

| Sequencia | Acao |
|-----------|------|
| `Ctrl+n` | Selecionar proxima correspondencia (vim-visual-multi) |
| `Ctrl+Down` | Adicionar cursor abaixo |
| `Ctrl+Up` | Adicionar cursor acima |

### Codigo

| Sequencia | Acao |
|-----------|------|
| `Leader + cf` | Formatar codigo |
| `Leader + fn` | Novo arquivo |
| `Leader + ur` | Abrir terminal Runner (30% inferior) |
| `Leader + ui` | Inspecionar posicao (highlights sob cursor) |
| `Leader + uI` | Inspecionar arvore treesitter |

### Quickfix

| Sequencia | Acao |
|-----------|------|
| `[q` | Quickfix anterior |
| `]q` | Proximo quickfix |
| `Leader + xq` | Toggle lista quickfix |
| `Leader + xl` | Toggle location list |

### Toggles

| Sequencia | Acao |
|-----------|------|
| `Leader + us` | Toggle spell checking |
| `Leader + uw` | Toggle wrap |
| `Leader + uL` | Toggle numeros de linha relativos |
| `Leader + ul` | Toggle numeros de linha absolutos |
| `Leader + ud` | Toggle diagnosticos |
| `Leader + ug` | Toggle guias de indentacao |
| `Leader + uh` | Toggle inlay hints |
| `Leader + uf` | Toggle format on save |
| `Leader + ub` | Toggle fundo dark/light |
| `Leader + ua` | Toggle animacoes |
| `Leader + uS` | Toggle scroll animations |

### Explorer / Git

| Sequencia | Acao |
|-----------|------|
| `Leader + e` | Abrir file explorer (Snacks sidebar direita) |
| `Leader + gg` | Abrir LazyGit dentro do Neovim |
| `Leader + gG` | Abrir LazyGit (cwd) |
| `Leader + gD` | Diffview open |
| `Leader + gH` | Historico do arquivo (diffview) |
| `Leader + gC` | Diffview close |
| `Leader + gL` | Git log (cwd) |
| `Leader + gl` | Git log (root dir) |
| `Leader + gb` | Git blame da linha |
| `Leader + gf` | Historico do arquivo atual |
| `Leader + gB` | Git browse (abrir no browser) |
| `Leader + gY` | Git browse (copiar URL) |

### IA

| Sequencia | Acao |
|-----------|------|
| `<M-l>` (insert) | Aceitar sugestao IA (supermaven) |
| `<C-]>` (insert) | Limpar sugestao IA |
| `<M-j>` (insert) | Aceitar proxima palavra IA |
| `Leader + cI` | Copiar diagnostico e enviar para IA corrigir |

### Terminal

| Sequencia | Acao |
|-----------|------|
| `Leader + ft` | Toggle terminal |
| `Leader + fT` | Abrir terminal (cwd) |
| `Ctrl+/` | Focar terminal |

### LSP

| Sequencia | Acao |
|-----------|------|
| `K` | Hover do LSP ou popup do diagnostico da linha |
| `Leader + ca` | Code action / correcao sugerida pelo LSP |
| `Leader + cd` | Popup explicando erro/warning da linha |
| `]d` | Proximo diagnostico |
| `[d` | Diagnostico anterior |
| `]e` | Proximo erro |
| `[e` | Erro anterior |
| `]w` | Proximo warning |
| `[w` | Warning anterior |

### Aerial / Symbols

| Sequencia | Acao |
|-----------|------|
| `Leader + a` | Toggle Aerial outline (janela de simbolos) |
| `Leader + fs` | Buscar simbolos via Snacks picker (Aerial backend) |
| `{` / `}` | Simbolo anterior / proximo quando Aerial anexado |

### Trouble

| Sequencia | Acao |
|-----------|------|
| `Leader + xx` | Trouble: diagnosticos |
| `Leader + xX` | Trouble: diagnosticos do buffer |
| `Leader + cs` | Trouble: simbolos |
| `Leader + cS` | Trouble: referencias LSP |

### LazyVim

| Sequencia | Acao |
|-----------|------|
| `Leader + l` | Abrir Lazy (plugin manager) |
| `Leader + L` | LazyVim changelog |
| `Leader + qq` | Sair de tudo |

### Tabs

| Sequencia | Acao |
|-----------|------|
| `Leader + <tab><tab>` | Nova tab |
| `Leader + <tab>]` | Proxima tab |
| `Leader + <tab>[` | Tab anterior |
| `Leader + <tab>d` | Fechar tab |
| `Leader + <tab>o` | Fechar outras tabs |

### Performance

| Sequencia | Acao |
|-----------|------|
| `Leader + dpp` | Toggle profiler |
| `Leader + dph` | Toggle profiler highlights |

---

## Ghostty — Terminal Emulator

> GPU-accelerated, written in Zig. Config em `terminal/ghostty/local.ghostty`.

### Keybindings Principais

| Atalho | Acao |
|--------|------|
| `Ctrl+Shift+Enter` | Novo split (auto) |
| `Ctrl+Enter` | Envia Enter normal (`\r`) para shell/TUI |
| `Ctrl+Shift+H/J/K/L` | Navegar entre splits |
| `Ctrl+Shift+Z` | Toggle zoom split |
| `Ctrl+Shift+P` | Paleta de comandos |
| `Ctrl+Shift+F` | Buscar no terminal |
| `Ctrl+Shift+X` | Modo somente leitura |
| `Ctrl+Backquote` | Quick terminal (quake-style, 40%) |

### Sequencias (Ctrl+G)

| Sequencia | Acao |
|-----------|------|
| `Ctrl+G > V` | Split a direita |
| `Ctrl+G > S` | Split abaixo |
| `Ctrl+G > Z` | Toggle zoom |
| `Ctrl+G > E` | Equalizar splits |
| `Ctrl+G > R` | Recarregar config |

### Tmux Integration (prefix = Ctrl+a)

| Atalho | Acao |
|--------|------|
| `Ctrl+A > Ctrl+S` | Salva buffer tmux |
| `Ctrl+A > Ctrl+Z` | Toggle zoom pane tmux |

> `copy-on-select = false` para evitar conflito com tmux copy-mode.
> `Ctrl+Enter` sobrescreve fullscreen padrao do Ghostty para voltar a funcionar como quebra de linha/confirmacao em shell e TUI.

### Visual

| Opcao | Valor | Efeito |
|-------|-------|--------|
| `background-opacity` | 0.85 | Translucido |
| `background-blur` | true | Blur no fundo |
| `font-thicken` | true | Texto mais nitido |
| `font-feature = -calt/-dlig/-liga` | desativado | Sem ligatures no codigo |
| `cursor-style-blink` | true | Cursor mais visivel |
| `adjust-cell-height` | 1 | Espacamento entre linhas |
| `scrollback-limit` | 64MB | Historico por terminal |

### Ghostty + Tmux

- Ghostty = camada externa (janela, fonte, tema)
- Tmux = camada interna (sessoes, persistencia, layouts)
- `sshc` marca sessoes SSH no status do tmux
- `Prefix + C-p` abre popup persistente com sessao dedicada
- Fechar janela Ghostty = sessao tmux continua rodando
- `tmux attach` para reconectar

---

## Alacritty — Terminal

| Atalho | Acao |
|--------|------|
| `Ctrl+Shift+N` | Nova instancia |
| `Ctrl+Shift+C` | Copiar |
| `Ctrl+Shift+V` | Colar |
| `Ctrl + +` | Aumentar fonte |
| `Ctrl + -` | Diminuir fonte |
| `Ctrl + 0` | Resetar fonte |
| `Ctrl+Shift+F` | Buscar no terminal |
| `Ctrl+Shift+K` | Limpar historico |
| `Shift+PageUp` | Scroll acima |
| `Shift+PageDown` | Scroll abaixo |

---

## Variaveis de Ambiente

| Variavel | Descricao |
|----------|-----------|
| `EDITOR` | Editor padrao (`nvim` por padrao) |
| `TABSIZE` | Tamanho do tab (2) |
| `PIPENV_VENV_IN_PROJECT` | Pipenv cria `.venv` no projeto (1) |
| `GIT_PRIMARY_BRANCH` | Nome do branch principal (`main`) |
| `NINE_ROUTER_MODEL` | Modelo padrao da IA (`combo-cheap`) |
| `OPENROUTER_API_KEY` | Chave da API OpenRouter (em `~/.zshenv.local`) |
| `SSH_CONNECTION` / `SSH_CLIENT` | Detectadas pelo prompt para mostrar origem de acesso SSH |
| `PATH` | Inclui `$HOME/.local/bin`, `$HOME/.cargo/bin`, `$HOME/go/bin` |

---

## Recarga de Configuracoes (Guia Rapido)

> **Escolha o comando certo dependendo do que mudou:**

| O que mudou | Comando | Explicacao |
|-------------|---------|------------|
| Aliases (`~/.zsh_aliases`) | `zshreload` | Recarrega aliases na sessao |
| Funcoes (`~/.zsh_functions*`) | `zshreload` | Recarrega funcoes na sessao |
| Opcoes Zsh (`~/.zsh_config.zsh`) | `zshreload` | Recarrega opcoes do shell |
| Starship (`starship.toml`) | `zshreload` | Starship le TOML a cada prompt |
| Tmux (`.tmux.conf`) | `Prefix + r` | Recarrega config do tmux |
| Variaveis (`~/.zshenv`) | `exec zsh` | Ambiente herdado precisa de shell novo |
| PATH | `exec zsh` | PATH novo so funciona do zero |
| Plugins Zinit (`~/.zshrc`) | `exec zsh` | Plugins ja carregados nao recarregam |
| Segredos (`~/.zshenv.local`) | `exec zsh` | Variaveis so funcionam do inicio |

```bash
# Aliases/funcoes/opcoes — rapido, sem fechar terminal
zshreload

# Variaveis/PATH/plugins — recarga completa
exec zsh

# Quando nada funciona — feche e abra o terminal
```

> **Regra pratica**: codigo -> `zshreload`. variavel/PATH -> `exec zsh`.

---

## Ciclo de Vida do Zsh

| Comando | Descricao |
|---------|-----------|
| `zshreload` | Recompila + recarrega configs |
| `zshbench` | Mede tempo de startup (10x) |
| `exec zsh` | Reinicia o shell completamente (melhor para env vars novas) |

---

## Estrutura de Arquivos

```
~/.zshenv              Variaveis de ambiente (auto-carregado)
~/.zshenv.local        Segredos/API keys (NAO versionado)
~/.zshrc               Config principal (plugins, aliases, funcoes)
~/.zsh_config.zsh      Opcoes do zsh (historico, completions)
~/.zsh_aliases         Atalhos rapidos
~/.zsh_functions       Funcoes gerais + logging + cleanup
~/.zsh_functions_git   Funcoes Git (gnewb, gct, gdone, etc)
~/.zsh_functions_docker Funcoes Docker interativas
~/.zsh_functions_ai    Funcoes IA (ask, explain, review)
~/.zsh_functions_extra Funcoes extras (sysupdate)
~/.fzf.zsh             Setup FZF
~/.fzf_options.zsh     Opcoes visuais FZF
~/.config/nvim         Config do Neovim (symlink para nvim/)
```

---

_Se esta no terminal, esta no comando.
Se esta no comando, esta no controle._
