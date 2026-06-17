# 🛰️ **ZSH Dev Environment — Productivity Power Setup**

### _Ambiente de Terminal para Desenvolvedores que Querem Velocidade, Clareza e Atalhos Inteligentes._

<p align="center">
  <img src="https://img.shields.io/badge/OS-Linux%20%7C%20WSL-00A3E0?style=for-the-badge&logo=linux&logoColor=white">
  <img src="https://img.shields.io/badge/Shell-Zsh-FFD300?style=for-the-badge&logo=gnu-bash&logoColor=black">
  <img src="https://img.shields.io/badge/Prompt-Starship-DD0B78?style=for-the-badge&logo=starship&logoColor=white">
  <img src="https://img.shields.io/badge/AI-9Router-FF6B6B?style=for-the-badge&logo=ai&logoColor=white">
  <img src="https://img.shields.io/badge/Navegação-FZF%20%2B%20FD-4BC51D?style=for-the-badge&logo=fzf&logoColor=white">
  <img src="https://img.shields.io/badge/Visualização-BAT-ff6b81?style=for-the-badge">
  <img src="https://img.shields.io/badge/Listagem-EZA-00E7FF?style=for-the-badge">
</p>

<p align="center"><b>Arquitetado para fluxo fluido: navegar, buscar, comitar, gerenciar containers e usar IA — sem fricção.</b></p>

---

## 🎯 **Por que esse setup existe**

Porque terminal **não é só execução** — é **meio de pensamento**.
Esse ambiente foi desenhado para:

✅ Digitar menos — aliases curtos e funções inteligentes
✅ Ver melhor — cores, ícones, previews
✅ Encontrar tudo rápido — FZF + fd + ripgrep
✅ Ter um fluxo Git claro — branch → commit typed → merge seguro
✅ Trabalhar com Python e Docker sem dor
✅ **Usar IA diretamente no terminal** 🤖

Se o terminal é seu **ambiente de batalha**, isso aqui é seu **kit tático**.

---

## 🚀 **Stack Principal**

| Área       | Ferramenta                  | Por quê?                                      |
| ---------- | --------------------------- | --------------------------------------------- |
| Shell      | **Zsh + Zinit**             | Performance modular + plugins rápidos (turbo) |
| Prompt     | **Starship**                | Informativo, bonito e rápido (Rust)           |
| IA         | **9Router**                 | Assistente via API (OpenAI-compatible)        |
| Listagem   | **eza**                     | Ícones, cores, melhor leitura                 |
| Preview    | **bat**                     | Syntax highlight + paginação                  |
| Busca      | **fzf + fd**                | Busca fuzzy instantânea                       |
| Git        | **Funções interativas**     | Branching sem conflito e commits sem vergonha |
| Containers | **Funções Docker custom**   | Controle fino e guiado                        |
| Terminal   | **Alacritty**               | GPU-accelerated, rápido e customizável        |
| Multiplexer| **Tmux**                    | Sessões persistentes + splits vim-style       |

---

## ⚡ **Performance**

- 🚀 **Startup ~140ms** (com zcompile + zinit turbo mode)
- 🔥 **Lazy loading** de plugins pesados
- 💾 **Compilação automática** de configs (.zwc)
- 🧹 **Limpeza de sistema** integrada

---

## 💡 Dicas de Uso — O Flow Ideal

### 1. Workflow Git (o que você vai usar TODO dia)

```bash
# Chegou no projeto — cria uma feature
gnewb                    # Assistente: tipo + nome + ID da tarefa

# Trabalhou? Commit semântico
gct                      # Emoji + escopo + mensagem (interativo)

# Terminou? Finaliza limpo
gdone                    # Push → merge na main → push → remove branch
```

> **3 comandos = 1 fluxo completo.** Simples. Limpo. Sem desculpa.

### 2. Navegação rápida

```bash
# Sem digitar 'cd' — auto_cd ativado
projetos/dev             # Entra direto no diretório

# Subir níveis
...                      # Sobe 2 níveis

# Árvore limpa (sem node_modules, .git, etc)
tr                       # Tree com ignore patterns

# Buscar arquivo (fuzzy, preview com bat)
Ctrl+T                   # Digite parte do nome
```

### 3. IA no terminal — quando usar

```bash
# Não sabe o comando? Pergunta em português
ask "como listar os 10 maiores arquivos do diretório"

# Comando complexo? Peça explicação
explain "tar -czvf backup.tar.gz --exclude='*.log' ./data"

# Código com problema? Revisão rápida
review app.py
```

### 4. Docker sem medo

```bash
# Subir containers parados (visual, seguro)
dstartch                 # FZF: selecione quais iniciar

# Entrar no container (detecta bash/sh sozinho)
dexin meu-container

# Limpar sem destruir volumes acidentalmente
dprune                   # ✅ Seguro — só limpa não usado
```

### 5. Manutenção do sistema

```bash
# Atualizar TUDO de uma vez
sysupdate                # distro atual + zinit + tmux plugins

# Limpar caches e espaço
cleanup                  # cache de pacotes + tmp + logs + npm + pip

# Testar velocidade do shell
zshbench                 # 10 execuções, média de tempo
```

---

## 🔄 Como Recarregar Configurações (IMPORTANTE)

> Depende do que você mudou. **Escolha a opção certa:**

| O que mudou | Comando | Por quê? |
|-------------|---------|----------|
| Aliases (`~/.zsh_aliases`) | `zshreload` | Recarrega aliases na sessão atual |
| Funções (`~/.zsh_functions*`) | `zshreload` | Recarrega funções na sessão atual |
| Opções Zsh (`~/.zsh_config.zsh`) | `zshreload` | Recarrega opções do shell |
| Starship (`starship.toml`) | `zshreload` ou novo terminal | Starship lê o TOML a cada prompt |
| Variáveis de ambiente (`~/.zshenv`) | `exec zsh` | O ambiente já está herdado — precisa de shell novo |
| PATH (`~/.zshenv`) | `exec zsh` | PATH novo só funciona em shell novo |
| Plugins Zinit (`~/.zshrc`) | `exec zsh` | Plugins já carregados não recarregam |
| Segredos (`~/.zshenv.local`) | `exec zsh` | Variáveis sensíveis só funcionam do zero |

```bash
# Recarga rápida (aliases, funções, opções)
zshreload

# Recarga completa (ambiente, PATH, variáveis)
exec zsh

# Quando nada funciona — reinicie o terminal
```

> **Regra prática**: Se mudou código → `zshreload`. Se mudou variável/PATH → `exec zsh`.

---

## 🧭 **Fluxo Visual do Prompt**

```
[ SSH origem | diretório | git branch | status | runtimes | docker | kubernetes ]
[ OS shell ] ❯ comando
```

Exemplo local:

```
[ ~/dev/projeto |  feature/api-login | ✎ 2 |  3.12 ]
  ❯
```

Exemplo em SSH:

```
[ 󰣀 patrese@server ← 192.168.1.50 ~/dev/projeto |  feature/api-login ]
  ❯
```

- O contexto SSH aparece sempre na primeira linha.
- Os colchetes usam azul dedicado para contraste melhor que branco puro.
- `scan_timeout = 80` reduz warnings em diretórios lentos ou remotos.
- Cores: Tokyo Night / Neon Storm — suave, legível, sem cansar a vista.

---

## 🎮 **Comandos Essenciais**

> 📚 **Veja o [CHEATSHEET.md](CHEATSHEET.md) completo** com TODOS os comandos!

### 🤖 IA

| Comando                  | O que faz                                |
| ------------------------ | ---------------------------------------- |
| `ask "sua pergunta"`     | Gera comandos shell em português         |
| `explain "comando"`      | Explica o que o comando faz              |
| `review arquivo.py`      | Revisa código (bugs, segurança, melhorias) |

### 🧬 Git

| Comando | O que faz                               |
| ------- | --------------------------------------- |
| `gnewb` | Cria branches semânticos com assistente |
| `gct`   | Commit interativo com emoji             |
| `gcob`  | Seleciona branch via `fzf`              |
| `gdone` | Finaliza branch e faz merge seguro      |
| `gs`    | Status compacto                         |

### 🐳 Docker

| Comando      | Ação                              |
| ------------ | --------------------------------- |
| `dstartch`   | Seleciona containers para iniciar |
| `dexin nome` | Entrar no container               |
| `drmimg`     | Remover imagens via fzf           |
| `dcleanall`  | Limpeza total (⚠️ cuidado!)       |

### 🧹 Sistema

| Comando            | O que faz                                |
| ------------------ | ---------------------------------------- |
| `cleanup`          | Limpeza completa (cache pkg, tmp, logs, npm, pip) |
| `sysupdate`        | Atualiza sistema + plugins + tmux        |
| `zshreload`        | Recompila e recarrega config             |
| `zshbench`         | Testa velocidade de startup              |

---

## ⚡ Instalação

```bash
# Clone o repositório
git clone git@github.com:patresio/minhas_configs_zsh.git ~/minhas_configs_zsh
cd ~/minhas_configs_zsh

# Instalação automática (recomendado)
./install.sh --yes

# Modo simulação (não altera nada)
./install.sh --dry --yes
```

O `install.sh` vai:
1. ✅ Detectar automaticamente o sistema e gerenciador de pacotes (`yay/pacman`, `apt`, `dnf`, `zypper`)
2. ✅ Instalar dependências de terminal e editor (zsh, git, tmux, fzf, bat, ripgrep, jq, neovim, node, go, python, gh, lazygit, etc); Alacritty só entra em WSL/ambiente com GUI
3. ✅ Fazer bootstrap de `cargo`/`rustup` quando necessário
4. ✅ Instalar ferramentas via cargo/go como fallback (`starship`, `zoxide`, `eza`, `git-delta`, `stylua`, `tree-sitter`, `lazygit`) quando faltarem
5. ✅ Instalar zinit, TPM (Tmux Plugin Manager) e helpers do tmux (`tmux-git-branch`, `tmux-fzf.sh`, `fzf-preview`)
6. ✅ Criar symlinks das configs com backup automático, incluindo `~/.config/nvim`
7. ✅ Rodar `Lazy! sync` no Neovim em modo headless para deixar plugins prontos
8. ✅ Instalar plugins do tmux via TPM automaticamente quando disponível
9. ✅ Copiar template `zshenv.local.example`
10. ✅ Compilar configs para performance (.zwc)
11. ✅ Instalar CLIs de IA (`claude`, `codex`, `opencode`, `9router`) com ordem segura (`npm` antes dos CLIs npm)
13. ✅ Verificar ferramentas configuradas e mostrar pendências opcionais

### Flags úteis

```bash
# Não instala pacotes do sistema
./install.sh --yes --skip-packages

# Não instala/usa cargo
./install.sh --yes --skip-cargo

# Apenas visualizar tudo que faria
./install.sh --dry --yes
```

### Distros suportadas no instalador

- Arch Linux / WSL Arch (`yay` ou `pacman`)
- Ubuntu / Debian (inclui Ubuntu Server) (`apt`)
- Fedora (`dnf`)
- openSUSE (`zypper`)

> Se um pacote não existir no repositório da distro, o script continua e aplica fallback quando possível.

### Após instalar — observações Ubuntu/WSL

- Se `docker` estiver instalado mas pedir `sudo`, adicione seu usuário ao grupo:

```bash
sudo usermod -aG docker "$USER"
# depois faça logout/login (ou reinicie o WSL)
```

- CLIs de IA (`codex`, `claude`, `opencode`, `9router`) são instaladas via `npm` quando possível; se algum pacote mudar de nome ou falhar, o instalador avisa e continua.
- Em sessão SSH, o prompt mostra usuário, host remoto e IP de origem da conexão na primeira linha.

### Após instalar — configure seus segredos

```bash
# Copie o template de segredos
cp ~/.zshenv.local.example ~/.zshenv.local

# Edite com suas chaves de API
code ~/.zshenv.local

# Recarregue o shell
exec zsh
```

### O que mudou

- O instalador antigo era focado em Arch/yay.
- Agora ele é **multi-distro**, idempotente e mais seguro para reinstalações limpas.
- Aliases e funcoes agora estao separados por camadas: `common` + `distro` + `wsl`.

---

## 🧱 Estrutura

```
minhas_configs_zsh/
 ├─ zshrc.zsh                    # Config principal (zinit + plugins)
 ├─ zshenv.zsh                   # Variáveis de ambiente (PATH, EDITOR, etc)
 ├─ zsh_config.zsh               # Opções do zsh (histórico, completions)
 ├─ zsh_aliases.zsh              # Loader de aliases (common+distro+wsl)
 ├─ zsh_aliases_common.zsh       # Aliases universais
 ├─ zsh_aliases_arch.zsh         # Aliases Arch
 ├─ zsh_aliases_debian.zsh       # Aliases Debian/Ubuntu
 ├─ zsh_aliases_fedora.zsh       # Aliases Fedora
 ├─ zsh_aliases_suse.zsh         # Aliases openSUSE
 ├─ zsh_aliases_wsl.zsh          # Aliases WSL
 ├─ zsh_functions_platform.zsh   # Detecção de plataforma + loader pkg
 ├─ zsh_functions.zsh            # Loader de funções (common+distro)
 ├─ zsh_functions_common.zsh     # Funções universais
 ├─ zsh_functions_pkg_arch.zsh   # Wrappers de pacote Arch
 ├─ zsh_functions_pkg_debian.zsh # Wrappers de pacote Debian/Ubuntu
 ├─ zsh_functions_pkg_fedora.zsh # Wrappers de pacote Fedora
 ├─ zsh_functions_pkg_suse.zsh   # Wrappers de pacote openSUSE
 ├─ zsh_functions_git.zsh        # Funções Git interativas
 ├─ zsh_functions_docker.zsh     # Funções Docker interativas
 ├─ zsh_functions_ai.zsh         # Funções IA (9Router)
 ├─ zsh_functions_extra.zsh      # Funções extras (sysupdate)
 ├─ nvim/                        # Config do Neovim (~/.config/nvim)
 ├─ starship.toml                # Config do prompt
 ├─ .tmux.conf                   # Config do Tmux
 ├─ tmux-git-branch              # Script para status bar do tmux
 ├─ tmux-fzf.sh                  # Seletor de sessões/janelas via FZF
 ├─ fzf-preview                  # File picker com preview (bat/eza)
 ├─ install.sh                   # Script de instalação
 ├─ zshenv.local.example         # Template para segredos
 ├─ COMPATIBILIDADE_DISTROS.md   # Matriz de compat por distro
 ├─ CHEATSHEET.md                # Todos os comandos
 └─ README.md                    # Este arquivo
```

---

## 🔄 Atualização

```bash
cd ~/minhas_configs_zsh
git pull
zshreload
```

---

## 🎨 Customização

### Starship
Edite `starship.toml`. O prompt usa duas linhas: contexto de trabalho na primeira, OS/shell/character na segunda. Em SSH, a origem da conexão aparece no início da primeira linha. Recarregue com `zshreload`.

### Tmux
- **Prefix**: `Ctrl+a` (mais ergonômico que `Ctrl+b`)
- **Splits**: `|` (vertical) e `-` (horizontal)
- **Navegação**: `hjkl` (vim-style)
- **Popups**: sessões/projetos com FZF, URLs do pane e LazyGit em popup grande (`Prefix + g`)
- **Status bar**: branch git + load + hora

### Neovim
- Base LazyVim mantida sem troca pesada de tema/statusline.
- Explorer do Snacks abre à direita com `<leader>e`.
- Diagnósticos no estilo VS Code: pare o cursor numa linha com erro/warning para abrir o popup; use `K` para hover/diagnóstico e `<leader>cd` para forçar a explicação da linha.
- Correção rápida: `<leader>ca` abre code actions do LSP e `<leader>cI` copia o diagnóstico atual para a IA disponível (`claude`, `codex` ou `opencode`).
- Atalhos sob demanda para LazyGit (`<leader>gg`), terminal (`<leader>ft`) e diagnósticos/Trouble (`<leader>xx`).
- Completion mostra documentação automaticamente quando o backend ativo suporta.

### Alacritty
- Usado principalmente no Windows/WSL; em Ubuntu Server/headless o instalador ignora Alacritty.
- **Tema**: Tokyo Night (dark hacker clean)
- **Opacidade**: 0.85
- **Font**: CaskaydiaCove Nerd Font

---

## 📚 Documentação

- **[CHEATSHEET.md](CHEATSHEET.md)** — TODOS os comandos, funções, aliases e atalhos
- Comentários inline em todos os arquivos de configuração

---

## 🛠️ Requisitos

### Essenciais
- Zsh
- Git
- Starship
- Cargo (ou rustup/cargo, o instalador resolve automaticamente)
- Zinit (o instalador resolve automaticamente)

### Recomendados
- eza (listagem moderna)
- bat (cat com syntax highlight)
- fzf (busca fuzzy)
- fd (find moderno)
- ripgrep (grep rápido)
- zoxide (cd inteligente)
- lazygit (git TUI)
- tmux (multiplexer)
- Neovim + Node/Go/Python para LazyVim
- Alacritty
- 9Router (IA via API — sem dependência local)

> 💡 O `install.sh` agora instala automaticamente em Arch, Ubuntu/Debian, Fedora e openSUSE.

---

## 🔒 Segurança

- **Segredos em `~/.zshenv.local`** — NUNCA versionado, ignorado pelo `.gitignore`
- API keys (OpenRouter, etc) ficam apenas na sua máquina local
- Template `zshenv.local.example` no repositório para referência

---

_Se está no terminal, está no comando.
Se está no comando, está no controle._ 🧠⚡
