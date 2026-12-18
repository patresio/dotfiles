# Manual: como este repositório está e como instalá-lo em outro lugar

Estado verificado em 2026-12-18 (versão `0.13.1`, `main` em `5a6d6c8`). Este manual é o ponto de partida; os detalhes vivem nos documentos linkados e nos manifests, e não são copiados aqui.

## 1. O que existe aqui

| Camada | Onde | O que faz |
|---|---|---|
| Dotfiles de terminal | `shell/zsh/`, `terminal/`, `editors/nvim/` | Zsh (aliases, funções, loaders por distro), tmux, fzf, starship, ghostty/alacritty, atuin, yazi, Neovim (LazyVim) |
| Instalador | `install.sh`, `bootstrap/`, `manifests/` | Perfis → componentes → pacotes por distro → symlinks para `$HOME` |
| Workspace de agentes | `agents/` | Um conjunto único de regras, agentes e skills para **Pi, Claude Code e Codex** |
| Testes | `tests/` (dotfiles), `agents/workspace/tests/` (workspace) | Bash e `node --test` |

O instalador e o workspace de agentes são **independentes**: o primeiro monta o terminal; o segundo liga os agentes nos clientes de IA.

## 2. Pré-requisitos

- Linux (Arch, Debian/Ubuntu, Fedora, openSUSE) ou WSL2; Bash 4+, Git, curl, sudo.
- Não rode como root (o instalador recusa sem `DOTFILES_ALLOW_ROOT=1`).
- Para o workspace de agentes, além do acima: Node (testado com v24), npm, Python 3 e, conforme o uso, as CLIs `pi`, `claude`, `codex`, `grok`, `herdr`, `gh`. O componente `pi` instala o Pi; as outras CLIs entram pelo login de cada serviço.

## 3. Instalação do terminal (dotfiles)

```bash
git clone git@github.com:patresio/dotfiles.git ~/dotfiles && cd ~/dotfiles
./install.sh --list                              # perfis e componentes
./install.sh --profile desktop --dry-run --yes   # simulação: não altera nada, não chama sudo
./install.sh --profile desktop --yes             # instala
exec zsh
```

| Perfil | Para quê |
|---|---|
| `desktop` | máquina pessoal completa (inclui ghostty, alacritty, nvim, ai, pi) |
| `wsl` | igual ao desktop, sem ghostty, com `wsl-extras` |
| `server` | servidor sem interface (zsh, git, tmux, mise, pi, ferramentas TUI) |
| `minimal` | só `zsh` e `git` |

Flags úteis: `--skip-packages` (sem pacotes do sistema), `--skip-cargo`. O instalador é idempotente; só faz backup quando sobrescreve. Composição exata: `manifests/profiles.conf`; links criados: `manifests/links.conf`. Fonte de verdade dos detalhes: [installation.md](installation.md), [profiles.md](profiles.md), [components.md](components.md).

**Segredos (obrigatório fazer à mão).** Nada de chave vai no Git. O instalador deixa `~/.zshenv.local.example`; copie e preencha:

```bash
cp ~/.zshenv.local.example ~/.zshenv.local && chmod 600 ~/.zshenv.local
```

Variáveis que o workspace usa: `NINE_ROUTER_BASE_URL` e `NINE_ROUTER_API_KEY` (roteador de modelos, seção 5) e `TYPESAFE_API_KEY` (o Jev, que decide no checkpoint de entrega). Sem a do Jev, ele devolve `ESCALATE` com `evaluated: false`, sem quebrar nada.

## 4. Instalação do workspace de agentes

Faça depois do passo 3 e com **Pi, Claude Code e Codex fechados**.

```bash
cd ~/dotfiles
agents/workspace/bin/workspace-install --deps                          # npm ci fixado: Pi, extensões, orquestrador (+ patches versionados)
agents/workspace/bin/workspace-install --plan                          # plano em JSON, revise antes
agents/workspace/bin/workspace-install --activate --sessions-closed    # cria os links
agents/workspace/bin/workspace-install --doctor                        # esperado: failed 0, warnings 0
agents/workspace/bin/skills-check
agents/workspace/bin/agents-sync --check
```

O que a ativação liga (tudo é symlink para este repositório, exceto onde indicado):

| Destino | Origem |
|---|---|
| `~/.agents/skills/*` e `~/.claude/skills/*` | `agents/skills/` (fonte única de skills) |
| `~/.pi/agent/agents/*`, `~/.agents/agents/*` | `agents/pi/agents/` (definição canônica dos 8 agentes) |
| `~/.claude/agents/*`, `~/.codex/agents/*.toml` | adaptadores finos gerados por `agents-sync` (não editar à mão) |
| `~/.pi/agent/AGENTS.md`, `~/.codex/AGENTS.md`, `~/.claude/CLAUDE.md` | `agents/workspace/AGENTS.md` (Claude usa `@import`) |
| `~/.pi/agent/APPEND_SYSTEM.md`, `keybindings.json` | `agents/workspace/pi/`, `agents/pi/` |
| `~/.pi/agent/settings.json`, `extensions`, `npm` | **cópia**, não link |
| `~/.local/bin/{jev-decide,jev-run,jev-registro,team-delegate,team-council,workspace-install,workspace-backup,...}` | `agents/workspace/bin/` |

Desfazer: `workspace-install --rollback`. Servidores MCP globais (context7 e shadcn, versões fixas em `agents/workspace/mcp/servers.json`): `agents/workspace/bin/mcp-sync --check` e `--apply`.

**Não está no repositório (configuração pessoal, refaça no novo ambiente):**
- logins de `claude`, `codex`, `grok` e `gh auth login`;
- `~/.pi/agent/models.json`, que define o provedor `freellmapi` (usado pelo agente `qa`, modelo `nemotron-3.5-bolt-e4b`) e `~/.pi/agent/9router-config.json`;
- `~/.pi/agent/auth.json` e demais chaves. Se faltar o `freellmapi`, o `qa` não tem modelo e o Pi acusa na hora.

## 5. Roteador de modelos (9Router)

Os modelos do Pi são **combos** servidos por um 9Router, hoje no servidor `futanalytic` (serviço systemd `9router`, porta 20128, dados em `~/.9router`). Os clientes só precisam de `NINE_ROUTER_BASE_URL` e `NINE_ROUTER_API_KEY`.

Combos atuais (fonte: `~/.9router/combos.spec` no servidor, conferido igual ao banco; `>` é fallback em ordem):

| Combo | Cadeia |
|---|---|
| `FAST` | gcli/grok-4.7-build-fast > cx/gpt-6.1-sol > groq/gpt-oss-20b |
| `QA_FREE` | groq/gpt-oss-20b > gcli/grok-4.7-build-fast > cx/gpt-6.1-sol |
| `DEV` | cx/gpt-6.1-sol > cc/claude-sonnet-5-5 > gcli/grok-4.7-build-fast |
| `FRONTEND` | cc/claude-sonnet-5-5 > cx/gpt-6.1-sol > gcli/grok-4.7-build-fast |
| `REVIEW` | gcli/grok-4.7 > cc/claude-opus-5-5 > cx/gpt-6.1-sol |
| `REASON` | cc/claude-opus-5-5 > cx/gpt-6.1-sol > gcli/grok-4.7 |

Prefixos: `cc` = Claude, `cx` = Codex/ChatGPT, `gcli` = Grok. Agentes → modelo: `orchestrator`, `architect`, `spec-writer` em `REASON`; `worker`, `devops` em `DEV`; `frontend` em `FRONTEND`; `reviewer` em `REVIEW`; `qa` em `freellmapi/nemotron-3.5-bolt-e4b`. Todo `model:` de agente precisa estar em `enabledModels` de `agents/workspace/pi/settings.json` (há teste para isso).

Operação no servidor: editar `combos.spec` e rodar `python3 ~/.9router/scripts/apply-combos-db.py` (faz backup em `~/.9router/audit/`, para e sobe o serviço; usa `sudo -n`; `--dry-run` só mostra). Teste ponta a ponta: `POST $NINE_ROUTER_BASE_URL/v1/chat/completions` com `model` igual ao nome do combo. Para instalar um 9Router novo, use `~/.9router/scripts/upgrade-9router.sh` como referência e reconecte cada provedor (OAuth/chave) pelo painel; esses estados não estão no Git.

Atenção: [9router-catalogo-final.md](../agents/workspace/docs/9router-catalogo-final.md) está **defasado** (cita `pi-memory` e Cloudflare, que não existem mais). Vale esta seção, ou `router-drift` (somente leitura) para comparar.

## 6. Como o workspace funciona no dia a dia

- **Tarefa simples** (1–3 arquivos, sem schema/auth): o agente edita direto e roda só o teste da área. Sem orquestrador, worktree ou Jev.
- **Tarefa complexa** (vários módulos, schema, auth/tenant, documento com dependências): o `orchestrator` decompõe, delega a `worker`/`frontend`/`qa`/`reviewer`/`devops`, uma worktree por escritor em `/backup/workingtrees/<repo>/<branch>`.
- **No Pi** o pipeline roda sozinho depois de alterar arquivos (review, segurança, QA, Jev); ninguém chama `jev-decide` ou `team-delegate review` à mão. Fora do Pi, o `orchestrator`/`devops` decide quando avaliar.
- **Conselho:** `team-council investigate|review` pergunta a Claude, Codex e Grok em paralelo, só leitura; sem quórum nunca aprova ([conselho.md](../agents/workspace/docs/conselho.md)).
- **Skills sob demanda:** `audit-spacex` (só se você pedir "modo spacex"), `grill-me` (uma rodada de até 4 perguntas), `doc-writer`.
- **Segurança:** sem push em `main`, force-push, merge ou deploy sem autorização; `main` é protegida, então o caminho é branch → PR → CI → merge pela PR.

Documentos de referência: [guia operacional](../agents/workspace/docs/guia-operacional.md), [Jev](../agents/workspace/jev/README.md), [índice](README.md).

## 7. Validar uma instalação nova

```bash
bash tests/run-tests.sh                              # esperado: 61 de 61
bash agents/workspace/tests/run-tests.sh             # esperado: 195 de 195
agents/workspace/bin/workspace-install --doctor      # esperado: failed 0
agents/workspace/bin/agents-sync --check             # esperado: saída 0
zsh -n shell/zsh/zshenv.zsh shell/zsh/zshrc.zsh      # sintaxe
```

Rode os testes na raiz do repositório (alguns usam o diretório atual). O CI (`deterministic`) roda o scanner de segredos: nunca escreva um token, nem de exemplo, em texto literal; monte-o em tempo de execução.

## 8. Manutenção e recuperação

- Recarregar: `zshreload` (aliases/funções) ou `exec zsh` (PATH/variáveis); nunca edite `.zwc`, use `zcompile_configs`.
- Checkpoint antes de mudanças grandes: `agents/workspace/bin/workspace-backup create`; conferir com `verify DIR`; `restore DIR ALVO` nunca sobrescreve o `$HOME` real.
- Commits em Conventional Commits; a branch de trabalho segue para PR.
- Pendência conhecida: a branch local `docs/9router-dev-review` (2 commits e uma worktree em `/backup/workingtrees/dotfiles/`) não foi integrada à `main`.
