# CHEATSHEET COMPLETO — Dev Environment (Patrese Edition)

> **Filosofia**: terminal como cockpit. Ação fluida. Sem decorar nada.

---

## Índice Rápido

1. [IA (9Router)](#-ia-9router--assistente-de-terminal)
2. [Git — Fluxo Completo](#-git--fluxo-de-trabalho-produtivo)
3. [Git — Comandos Nativos](#git--comandos-nativos-de-referência)
4. [Docker / Compose](#-docker--compose)
5. [Navegação e Produtividade](#-navegação-e-qualidade-de-vida)
6. [Python & Django](#-python--django)
7. [Sistema e Performance](#-sistema-e-performance)
8. [Pacotes (Multi-distro)](#-pacotes-multi-distro)
9. [FZF — Navegação Turbo](#-fzf--navegação-turbo)
10. [WSL / Windows](#-windows--wsl)
11. [SSH](#-ssh)
12. [Editor & Workspace](#-editor--workspace)
13. [Segurança](#-segurança)
14. [Tmux — Multiplexador](#-tmux--multiplexador-de-terminal)
15. [Tmux — Comandos Nativos](#tmux--comandos-nativos)
16. [Neovim](#-neovim)
17. [Neovim — Comandos Nativos](#neovim--comandos-nativos-do-lazyvim)
18. [Zsh — Atalhos Nativos do Shell](#-zsh--atalhos-nativos-do-shell)
19. [Ghostty](#ghostty--terminal-emulator)
20. [Alacritty](#-alacritty--terminal)
21. [Starship](#-starship--prompt)
22. [Hedr — Agent Multiplexer](#-hedr--agent-multiplexer)
23. [Television — Picker TUI](#-television--picker-tui)
24. [Variáveis de Ambiente](#-variáveis-de-ambiente)
25. [Recarga de Configurações](#-recarga-de-configurações-guia-rápido)

---

## IA (9Router) — Assistente de Terminal

> Backend: 9Router (API OpenAI-compatible). Modelo padrão: `combo-cheap` (mude com `export NINEROUTER_MODEL=seu_modelo`).

| Comando | O que faz | Exemplo |
|---------|-----------|---------|
| `ask "pergunta"` | Gera comando shell a partir de linguagem natural | `ask "listar arquivos por tamanho"` |
| `explain "cmd"` | Explica o que um comando faz | `explain "tar -xzvf backup.tar.gz"` |
| `review` | Revisa diff unstaged do repositório Git | `review` |
| `review --cached` | Revisa diff staged (preparado para commit) | `review --cached` |
| `ai-health` | Valida configuração da API 9Router | `ai-health` |

**Fluxo do `ask`**: gera o comando -> mostra -> pergunta se quer executar -> executa.

---

## Git — Fluxo de Trabalho Produtivo

### Pipeline Principal (3 passos)

| Comando | Significado | O que faz |
|---------|-------------|-----------|
| `gnewb` | Git New Branch | Cria branch guiado: tipo semântico + slug + ID da tarefa (opcional) |
| `gct` | Git Commit Typed | Commit semântico com IA ou manual |
| `gct --wip` | Git Commit WIP | Commit rápido sem interação (stages tudo, mensagem automática) |
| `gct --no-ai` | Git Commit Manual | Força fluxo manual mesmo com IA disponível |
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

### Aliases Git Rápidos

| Alias | Comando | Uso |
|-------|---------|-----|
| `gs` | `git status -sb` | Status compacto |
| `gst` | `git status` | Status completo |
| `gadd` | `git add` | Adicionar arquivo(s) |
| `gadda` | `git add .` | Adicionar tudo |
| `gaddp` | `git add -p` | Adicionar por hunk (interativo) |
| `ga` | `git add -p` (atalho) | Adicionar interativo |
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

### Git Clean

| Comando | Descrição |
|---------|-----------|
| `gclni` | Dry-run: mostra o que seria removido |
| `gclni -f` | Remove arquivos não rastreados (com confirmação) |
| `gclni -fx` | Remove não rastreados + ignorados (confirmação extra) |

### Push Seguro

| Comando | Descrição |
|---------|-----------|
| `gpsf` | Push com proteção do branch principal (pergunta antes) |

### Operações Destrutivas Git

| Comando | O que faz | Confirmação |
|---------|-----------|-------------|
| `greset` | `git reset --hard` | Digitar RESET |
| `gclni -f` | `git clean -f` | Digitar sim |
| `gclni -fx` | `git clean -fx` | Digitar sim |
| `gdelb` | Deletar branches | FZF multi-select |

---

## Git — Comandos Nativos de Referência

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
| `git stash` | Guarda mudanças temporariamente |
| `git stash pop` | Recupera último stash |
| `git cherry-pick <commit>` | Aplica commit específico no branch atual |
| `git log --oneline --graph` | Histórico compacto com grafo |
| `git diff` | Mostra mudanças não staged |
| `git diff --cached` | Mostra mudanças staged |
| `git blame <file>` | Mostra quem modificou cada linha |
| `git tag <nome>` | Cria tag |
| `git remote -v` | Lista repositórios remotos |
| `git submodule add <url>` | Adiciona submódulo |
| `git bisect` | Busca binária por commit que introduziu bug |
| `git gc` | Limpeza/otimização do repositório |
| `git reflog` | Histórico de movimentos do HEAD (recuperação) |

---

## Docker / Compose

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

### Aliases Docker Rápidos

| Alias | Comando |
|-------|---------|
| `dps` | `docker ps` |
| `dpsa` | `docker ps -a` |
| `di` | `docker images` |
| `dstop` | `docker stop` |
| `dstopall` | `docker stop $(docker ps -q)` |
| `drm` | `docker rm -i` |
| `dusage` | `docker system df` |

### Docker Comandos Nativos

| Comando | Descrição |
|---------|-----------|
| `docker run -it <imagem>` | Executa container interativo |
| `docker exec -it <id> <cmd>` | Executa comando em container ativo |
| `docker build -t <nome> .` | Cria imagem a partir de Dockerfile |
| `docker compose up -d` | Sobe serviços em background |
| `docker compose logs -f` | Logs em tempo real |
| `docker system df` | Uso de disco do Docker |

---

## Navegação e Qualidade de Vida

### Navegação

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

## Python & Django

| Comando | Descrição |
|---------|-----------|
| `uvsh [venv]` | Ativa virtualenv (auto-detecta Linux/Windows) |
| `cvenv` | Cria `.venv` no projeto |
| `venv <path>` | Ativa venv específico |
| `manage` | `python $VIRTUAL_ENV/../manage.py` (atalho Django) |
| `deletePythonCache` | Remove `__pycache__`, `.pytest_cache`, `.tox`, `.egg-info`, `build`, `dist` |

---

## Sistema e Performance

| Comando | Descrição |
|---------|-----------|
| `cleanup` | Limpeza completa: cache pkg, órfãos/autoremove, tmp, logs, npm, pip, thumbnails |
| `sysupdate` | Atualiza TUDO: sistema (distro atual), Zinit plugins, Tmux plugins (TPM) |
| `zshreload` | Recompila configs (.zwc) + recarrega zshenv + zshrc |
| `zshbench` | Benchmark: mede tempo de startup do zsh (10 execuções) |
| `zcompile_configs` | Compila manualmente todos `.zsh` para `.zwc` |

> **Dica**: Para recarregar variáveis de ambiente novas, use `exec zsh` (substitui o shell).
> `zshreload` é ideal para aliases/funções, mas `exec zsh` garante ambiente 100% limpo.

---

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

## FZF — Navegação Turbo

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

---

## Windows / WSL

| Comando | Descrição |
|---------|-----------|
| `explorer` | Abre Explorer na pasta atual |
| `pbcopy` | Copia para clipboard do Windows |
| `meuip` | Mostra IP público |
| `meuip-all` | Mostra todas as infos de IP (JSON) |

---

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

## Editor & Workspace

| Alias | Comando |
|-------|---------|
| `co.` | `code .` |
| `agy.` | `antigravity .` |
| `agy` | `antigravity` |
| `lg` | `lazygit` |

---

## Segurança

| Alias | Comando | Descrição |
|-------|---------|-----------|
| `rm` | `rm -I` | Prompt apenas para 3+ arquivos (menos intrusivo) |
| `cp` | `cp -i` | Confirma sobrescrita |
| `mv` | `mv -i` | Confirma sobrescrita |
| `grep` | `grep --color=auto` | Destaca matches |
| `mkdir` | `mkdir -p` | Cria diretórios pai automaticamente |
| `backup_ssh` | `7z` + validação | Backup criptografado das chaves SSH |

---

## Tmux — Multiplexador de Terminal

> **Prefix**: `Ctrl+a` (mais ergonômico que `Ctrl+b`)
> **Plugins**: sessionx, floax, thumbs, fzf-url, yank, vim-tmux-navigator

### Keybindings Principais

| Sequência | Ação |
|-----------|------|
| `Prefix + c` | Nova janela |
| `Prefix + ,` | Renomear janela atual |
| `Prefix + w` | Lista de janelas |
| `Prefix + s` | Alterna sessão em popup (FZF) |
| `Prefix + n` / `p` | Próxima / janela anterior |
| `Prefix + &` | Fechar janela atual |
| `Prefix + z` | Zoom no painel atual |
| `Prefix + q` | Mostrar números dos painéis |
| `Prefix + \|` | Split vertical |
| `Prefix + -` | Split horizontal |
| `Prefix + "` | Split horizontal (herda diretório) |
| `Prefix + %` | Split vertical (herda diretório) |
| `Prefix + h/j/k/l` | Navegar painéis (vim-style) |
| `Prefix + H/J/K/L` | Redimensionar painéis (5 células) |
| `Prefix + a` | Sincronizar painéis (digita em todos) |
| `Prefix + r` | Recarrega config |
| `Prefix + D` | Cria layout Dev: nvim + git + codex (3 painéis) |
| `Prefix + g` | LazyGit em popup grande (95%) no diretório atual |
| `Prefix + o` | tmux-sessionx: gerenciador de sessões com FZF + zoxide |
| `Prefix + p` | tmux-floax: pane flutuante |
| `Prefix + u` | Extrai URLs do pane via FZF |
| `Prefix + ?` | Histórico do pane em popup com FZF |
| `Prefix + /` | Busca clássica no histórico do pane |
| `Prefix + C-l` | Troca window/session via FZF |
| `Prefix + f` | FZF file picker em nova janela |
| `Prefix + C-f` | FZF file picker em popup (60%) |
| `Prefix + I` | Instala plugins TPM |
| `Prefix + U` | Atualiza plugins TPM |
| `Prefix + [` | Modo cópia (navegue com vim keys) |
| `Prefix + d` | Detach da sessão |
| `Prefix + x` | Fecha painel atual |

### tmux-thumbs (seleção visual)

| Tecla | Ação |
|-------|------|
| `[` + `<hint>` | Destaca hints nos painéis, digite o hint para copiar |

### tmux-fzf-url

| Atalho | Ação |
|--------|------|
| `Prefix + u` | Extrai URLs visíveis no painel via FZF |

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

---

## Tmux — Comandos Nativos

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

## Neovim

> Baseado em LazyVim. Leader = `<Space>`. Bordas LSP: `winborder=rounded`. Clipboard: OSC 52 (SSH/tmux).

### Navegação de Janelas

| Sequência | Ação |
|-----------|------|
| `Ctrl+h` | Ir para janela esquerda |
| `Ctrl+j` | Ir para janela inferior |
| `Ctrl+k` | Ir para janela superior |
| `Ctrl+l` | Ir para janela direita |

### Smart Splits

| Sequência | Ação |
|-----------|------|
| `Alt+h` / `Ctrl+h` | Mover cursor para split esquerdo |
| `Alt+j` / `Ctrl+j` | Mover cursor para split inferior |
| `Alt+k` / `Ctrl+k` | Mover cursor para split superior |
| `Alt+l` / `Ctrl+l` | Mover cursor para split direito |
| `Alt+Shift+h` | Redimensionar split esquerdo (5 células) |
| `Alt+Shift+j` | Redimensionar split inferior (5 células) |
| `Alt+Shift+k` | Redimensionar split superior (5 células) |
| `Alt+Shift+l` | Redimensionar split direito (5 células) |

### Splits

| Sequência | Ação |
|-----------|------|
| `Leader + -` | Split horizontal |
| `Leader + \|` | Split vertical |
| `Leader + wm` | Toggle zoom |

### Buffers

| Sequência | Ação |
|-----------|------|
| `Shift+h` | Buffer anterior |
| `Shift+l` | Próximo buffer |
| `Leader + bb` | Trocar para outro buffer |
| `Leader + bd` | Deletar buffer |
| `Leader + bo` | Deletar outros buffers |

### Mover Linhas

| Sequência | Ação |
|-----------|------|
| `Alt+j` | Mover linha para baixo |
| `Alt+k` | Mover linha para cima |

### OpenCode no Nvim

| Sequência | Ação |
|-----------|------|
| `Leader + ot` | Toggle embedded OpenCode |
| `Leader + oa` | Ask sobre o cursor |
| `Leader + oe` | Explain código sob cursor |
| `Leader + on` | Nova sessão |
| `Leader + os` | Selecionar prompt |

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

---

## Neovim — Comandos Nativos do LazyVim

| Sequência | Ação |
|-----------|------|
| `:Telescope find_files` | Buscar arquivos |
| `:Telescope live_grep` | Buscar texto nos arquivos |
| `:Telescope buffers` | Lista buffers abertos |
| `:Telescope help_tags` | Buscar help |
| `:Lazy` | Gerenciar plugins |
| `:Mason` | Gerenciar LSP servers |
| `:Trouble diagnostics` | Lista diagnósticos |
| `:checkhealth` | Verificar saúde do nvim |
| `Ctrl+ws` | Split horizontal |
| `Ctrl+wv` | Split vertical |
| `Ctrl+wq` | Fechar janela |
| `Ctrl+ww` | Alternar janelas |
| `Ctrl+w=` | Equalizar splits |
| `gt` / `gT` | Próxima/anterior tab |
| `:noh` | Limpar highlight de busca |
| `:set spell!` | Toggle spell check |
| `:set wrap!` | Toggle wrap |
| `:set nu!` | Toggle número de linhas |

---

## Zsh — Atalhos Nativos do Shell

| Atalho | Ação |
|--------|------|
| `Ctrl+A` | Início da linha |
| `Ctrl+E` | Fim da linha |
| `Ctrl+U` | Apaga até o início (também: toggle autosuggestion) |
| `Ctrl+K` | Apaga até o fim da linha |
| `Ctrl+W` | Apaga palavra anterior (também: executa autosuggestion) |
| `Ctrl+L` | Limpa tela (também: vi-forward-word) |
| `Ctrl+R` | Busca no histórico (FZF turbinado) |
| `Ctrl+J` | Enter alternativo |
| `Ctrl+D` | Sair do shell (se linha vazia) |
| `Ctrl+Z` | Suspender processo |
| `Ctrl+C` | Interromper comando |
| `jj` / `jk` | Esc (sair do modo insert vi) |
| `Ctrl+E` (autosuggest) | Aceitar sugestão automática |
| `↑` / `↓` | Histórico filtrado pelo prefixo digitado |
| `Tab` | Autocompletar |
| `Alt+.` | Último argumento do comando anterior |
| `Alt+F` / `Alt+B` | Avançar/recuar uma palavra |
| `Ctrl+T` | FZF file picker |
| `Alt+C` | FZF cd |

---

## Ghostty — Terminal Emulator

> GPU-accelerated, written in Zig.

### Keybindings Principais

| Atalho | Ação |
|--------|------|
| `Ctrl+Shift+Enter` | Novo split (auto) |
| `Ctrl+Shift+H/J/K/L` | Navegar entre splits |
| `Ctrl+Shift+Z` | Toggle zoom split |
| `Ctrl+Shift+P` | Paleta de comandos |
| `Ctrl+Shift+F` | Buscar no terminal |
| `Ctrl+Shift+X` | Modo somente leitura |
| `Ctrl+Backquote` | Quick terminal (quake-style, 40%) |

### Sequências (Ctrl+G)

| Sequência | Ação |
|-----------|------|
| `Ctrl+G > V` | Split à direita |
| `Ctrl+G > S` | Split abaixo |
| `Ctrl+G > Z` | Toggle zoom |
| `Ctrl+G > E` | Equalizar splits |
| `Ctrl+G > R` | Recarregar config |

### Temas versionados

| Tema | Arquivo |
|------|---------|
| `cyberdream` | `terminal/ghostty/themes/cyberdream` |
| `ayu` | `terminal/ghostty/themes/ayu` |
| `github` | `terminal/ghostty/themes/github` |
| `catppuccin` | `terminal/ghostty/themes/catppuccin` |
| `tokyonight` | `terminal/ghostty/themes/tokyonight` |
| `dracula` | `terminal/ghostty/themes/dracula` |

Trocar tema: edite `theme = <nome>` em `terminal/ghostty/local.ghostty` e rode `Ctrl+G > R`.

---

## Hedr — Agent Multiplexer

> Terminal multiplexer built for AI coding agents (Claude Code, Codex, OpenCode, etc). Manages workspaces, tabs, panes with real-time agent state visibility.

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

### Diferenças do Tmux

| Aspecto | Herdr | Tmux |
|--------|-------|------|
| **Prefix** | `Ctrl+B` | `Ctrl+A` (nossa config) |
| **Foco** | AI agents + estado | Terminal genérico |
| **Sidebar** | Sempre visível | N/A |
| **Agent state** | Detecta automaticamente | N/A |
| **Config** | `~/.config/herdr/config.toml` | `~/.tmux.conf` |

### Integração com Tmux

Herdr e Tmux podem rodar juntos:
- **Local**: tmux usa `Ctrl+A`, Hedr usa `Ctrl+B` (sem conflito)
- **Servidor**: tmux usa `Ctrl+\`, Hedr usa `Ctrl+B` (ver `docs/tmux-server-profile.md`)
- **Uso**: Herdr para orchestrar múltiplos agents, Tmux para shells/dev genérico

### Setup

Instalado em: `~/.local/bin/herdr`

Config em: `~/.config/herdr/config.toml`

Iniciar: `herdr` ou `herdr session new <name>`

Docs: https://herdr.dev

---

## Alacritty — Terminal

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

---

## Starship — Prompt

> Catppuccin Mocha. Left prompt minimal (diretório + carácter), right prompt com tudo.

| Componente | Descrição |
|------------|-----------|
| `$directory` | Diretório atual (truncado a 3 níveis) |
| `$character` | `❯` verde (sucesso) / vermelho (erro) / `❮` (vim mode) |
| `$git_branch` | Branch git atual |
| `$git_status` | Status: modificado, staged, conflitos, etc |
| `$python` | Versão Python + virtualenv |
| `$nodejs` | Versão Node.js |
| `$golang` | Versão Go |
| `$rust` | Versão Rust |
| `$kubernetes` | Contexto K8s + namespace |
| `$os` | Ícone do SO (Arch, Ubuntu, etc) |

---

## CLI Tools Modernas

> Ferramentas CLI extras instaladas pelo componente `tools`.

### Disco e Sistema

| Comando | Descrição |
|---------|-----------|
| `dust` | Uso de disco com gráfico de barras (alternativa ao `du`) |
| `duf` | Uso de disco formatado (alternativa ao `df`) |
| `btm` | Monitor de processos (alternativa ao `htop`/`top`) |
| `procs` | Lista processos com cores, portas, Docker (alternativa ao `ps`) |
| `fastfetch` | Informação do sistema (alternativa ao `neofetch`) |

### Manipulação de Arquivos

| Comando | Descrição |
|---------|-----------|
| `sd` | Substituição de texto tipo sed mas intuitivo |
| `broot` | Navegador de diretórios tipo tree interativo |
| `yazi` | Gerenciador de arquivos TUI com previews, tabs, vim bindings |
| `ouch` | Compressão/descompressão simplificada |

### HTTP e Rede

| Comando | Descrição |
|---------|-----------|
| `xh` | HTTP client moderno em Rust (alternativa ao httpie), HTTP/2 |
| `doggo` | DNS lookup moderno (alternativa ao `dig`) |
| `bandwhich` | Monitor de largura de banda por processo |
| `websocat` | netcat para WebSockets |
| `tldr` | Man pages simplificadas (exemplos práticos) |

### Developer Utilities

| Comando | Descrição |
|---------|-----------|
| `hyperfine` | Benchmark de comandos |
| `hexyl` | Hex viewer colorido |
| `grex` | Gera regex a partir de exemplos |
| `fx` | Visualizador JSON interativo |

---

## Television — Picker TUI

> Picker TUI multi-channel para arquivos, diretórios, aliases, branches Git, histórico e shell integration.

| Comando | Descrição |
|---------|-----------|
| `tv` | Abre Television |
| `Ctrl+T` | Smart autocomplete no shell |
| `Ctrl+R` | History picker |

### Canais úteis

| Canal | Uso |
|-------|-----|
| `files` | Arquivos com preview |
| `dirs` | Diretórios |
| `alias` | Aliases do shell |
| `git-branch` | Checkout/merge/rebase/delete de branches |

### Config local

| Caminho | Descrição |
|---------|-----------|
| `~/.config/television/config.toml` | Config principal |
| `~/.config/television/cable/` | Canais customizados |

### Integração shell

- `Ctrl+T` em comandos como `cd`, `nvim`, `git checkout`
- `Ctrl+R` para histórico
- Complementa FZF; não substitui

---

## Variáveis de Ambiente

| Variável | Descrição |
|----------|-----------|
| `EDITOR` | Editor padrão (`nvim` por padrão) |
| `GIT_PRIMARY_BRANCH` | Nome do branch principal (`main`) |
| `NINEROUTER_MODEL` | Modelo padrão da IA (`combo-cheap`) |
| `NINEROUTER_API_KEY` | Chave da API (em `~/.zshenv.local`) |
| `GCT_AI_ENABLED` | Habilitar IA no gct (`true`) |
| `GCT_AI_MAX_DIFF_BYTES` | Tamanho máximo do diff enviado à IA (`12288`) |
| `BASE_URL_9ROUTER` | URL base do 9Router |

---

## Recarga de Configurações (Guia Rápido)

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
prefix + r
```

---

## Ciclo de Vida do Zsh

| Comando | Descrição |
|---------|-----------|
| `zshconfig` | Abre `~/.zshrc` no VS Code |
| `zshreload` | Recompila + recarrega configs |
| `zshbench` | Mede tempo de startup (10x) |
| `exec zsh` | Reinicia o shell completamente |

---

## Estrutura de Arquivos

```
~/.zshenv              Variáveis de ambiente (auto-carregado)
~/.zshenv.local        Segredos/API keys (NÃO versionado)
~/.zshrc               Config principal (plugins, aliases, funções)
~/.zsh_config.zsh      Opções do zsh (histórico, completions)
~/.zsh_aliases         Atalhos rápidos
~/.zsh_functions       Funções gerais + logging + cleanup
~/.zsh_functions_git   Funções Git (gnewb, gct, gdone, etc)
~/.zsh_functions_docker Funções Docker interativas
~/.zsh_functions_ai    Funções IA (ask, explain, review)
~/.zsh_functions_extra Funções extras (sysupdate)
~/.fzf.zsh             Setup FZF
~/.fzf_options.zsh     Opções visuais FZF
~/.config/nvim         Config do Neovim (symlink para nvim/)
```

---

_Se está no terminal, está no comando.
Se está no comando, está no controle._
