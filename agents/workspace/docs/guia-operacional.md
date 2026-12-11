# Workspace de engenharia — guia operacional

Um único workspace para Pi, Claude Code e Codex. O usuário abre o cliente na raiz do projeto e fala em português; o workspace resolve agentes, skills, worktrees, dependências, evidências e revisão. Slash commands, quando existirem, são atalhos opcionais.

## Papéis

| Peça | Papel |
|---|---|
| Usuário | Product Owner: decide produto, autoriza publicação |
| `orchestrator` | gestão: entende o pedido no contexto do projeto, escolhe engenheiros e skills, delega, recebe achados, coordena integração |
| `spec-writer` | produto e requisitos, documentos, Second Brain (`docs`, `requirements-engineering`, `graph-investigation`) |
| `architect` | fronteiras, contratos, ADRs, diagramas, alternativas (`software-architecture`, `docs`, `graph-investigation`) |
| `worker` | backend, banco, segurança aplicada, bugs, refactors (`tdd`, `backend-engineering`, `database-engineering`, `security-engineering`, `diagnosing-bugs`, `refactor-safe`) |
| `frontend` | UI e design system, validados no navegador (`frontend-engineering`, `impeccable`, `unslop`, `playwright-cli`, `tdd`; motion, layout e dados hostis por especialista) |
| `qa` | verificação independente: casos, testes, exploratório, regressões (`qa-engineering`, `tdd`, `playwright-cli`, `break-ui`, `fix-layout-shift`) |
| `reviewer` | revisão independente (`review`, `delegate`, `security-engineering`) |
| `devops` | CI, PR, release, integração (`delivery`, `docs`) |
| JEV (`jev-decide`) | controle de qualidade para trabalho governado: evidência ligada ao diff, recibo de revisão independente, fatos Git tipados |
| Herdr | execução paralela visível (`herdr-delegate`) |
| GitHub | Issues, PRs, CI, revisão e integração |
| Second Brain | índice do conhecimento operacional de cada projeto (não duplica especificações) |

A definição canônica de cada agente está em `agents/pi/agents/` (frontmatter do Pi: skills centrais, ferramentas, modelo). O Claude Code e o Codex usam adaptadores finos no formato nativo (`agents/workspace/claude/agents/*.md`, `agents/workspace/codex/agents/*.toml`), gerados por `agents-sync` a partir da definição canônica, sem fixar modelo, e instalados por `workspace-install`. No Claude Code e no Codex o próprio cliente é o orquestrador (subagentes não delegam) e usa a tabela de roteamento da skill `orchestrate`. Builtins úteis do Pi: `scout`, `researcher`, `oracle`.

## Proporção

O método nunca é obstáculo. Script, utilitário, protótipo, aplicação pequena ou correção simples: implementa-se e valida-se direto, com as skills de competência que o trabalho pedir, sem documento formal, ADR, Second Brain, worktree, Issue, PR, delegação nem revisão independente. O gate de entrega do JEV só atua onde existe política: repositório em `~/.config/jev/projects.json`, demanda registrada explicitamente (`jev-decide task`, `/demand`, `jev-run`) ou execução orquestrada. Projeto complexo (documentos com dependências, vários módulos, segurança/tenant/schema) usa o fluxo completo abaixo. O tamanho vem do entendimento do pedido e do projeto, nunca do tamanho do texto; `plan.mjs` só lista sinais de competência e formas de delegar.

## Ferramentas (MCPs e instrumentos)

| Ferramenta | Usuários | Escopo | Disponibilidade |
|---|---|---|---|
| `git`, `gh` (CLI) | devops, reviewer, orchestrator | global | instalado; `gh` autenticado. Sem MCP do GitHub: a CLI já cobre PR, checks e merge |
| `herdr`, `herdr-delegate` | orchestrator (paralelo visível) | global, opcional | instalado; sem Herdr usa-se subagent nativo |
| `playwright-cli` (skill + CLI) | frontend, qa, reviewer | por projeto (precisa de Playwright) | instalado. Sem Playwright MCP: a CLI já cobre navegar, capturar e depurar; adicione-o só se um projeto precisar de sessão de navegador persistente com acompanhamento do agente |
| code-review-graph (`graph-investigation`) | spec-writer, architect, qa | por repositório com grafo | skill canônica |
| **context7** (MCP, `@upstash/context7-mcp@4.9.9`) | todos os agentes (documentação de bibliotecas antes de codar) | global nos três clientes | conectado em Claude Code, Codex e Pi; 2 ferramentas (`resolve-library-id`, `query-docs`); sem chave (limite público) |
| **shadcn** (MCP, `shadcn@4.24.1 mcp`) | frontend (e worker em tarefa de UI) | global nos três clientes; só age em projeto com `components.json` | conectado; 7 ferramentas; registro `@react-bits` verificado |
| `team-delegate codex|grok` | reviewer, orchestrator | global | CLIs instaladas; login do usuário |
| `jev-decide`, `jev-run` | orchestrator, devops, reviewer | global | instalados por `workspace-install` |

**MCPs globais = os dois da tabela, declarados em `agents/workspace/mcp/servers.json` (versões fixas, sem credenciais).** `agents/workspace/bin/mcp-sync` confere (`--check`) ou registra (`--apply`) em Pi (`~/.pi/agent/mcp.json`), Claude Code (escopo de usuário) e Codex (`~/.codex/config.toml`) pelo mecanismo nativo de cada um, e, só com `--apply --prune`, remove os servidores listados em `retired`. Em Pi a associação a agentes é por instrução (o agente chama a ferramenta pelo adaptador); a skill `frontend-engineering` e o agente `frontend` já mandam usar o shadcn, e todos os engenheiros consultam o context7 conforme as instruções do servidor.

**Por projeto, sob demanda (nunca globais):** banco (Neon, Postgres), infraestrutura e deploy (Vercel, Cloudflare), design (Figma) e serviços do próprio produto. Registre no `.mcp.json` do projeto (Claude Code, Pi) ou em `.codex/config.toml` do projeto, com versão fixa e credencial por referência a variável de ambiente (`${VAR}`), nunca o valor. Ao iniciar um projeto que os use, o agente propõe a entrada; ela vive no repositório do projeto.

React Bits é fonte opcional de componentes (registro shadcn `@react-bits`, gratuito): adicione `"registries": {"@react-bits": "https://reactbits.dev/r/{name}.json"}` ao `components.json` do projeto que o usar e instale um componente por vez com `npx shadcn@latest add @react-bits/<Nome>-TS-TW`, revisando o código. React Bits Pro é pago e exige autorização do proprietário. Nada é instalado globalmente nem em projetos que não o usam.

## Fluxo

1. Pedido em linguagem natural. Documentação não inicia implementação; execução explícita autoriza a revisão atual do documento e seus pré-requisitos, sem etapa de aprovação.
2. `docs` resolve documento/módulo e dependências (`jev-run docs-plan`/`docs-deps`); `orchestrate` planeja e delega (até 4 workers, uma worktree cada em `/backup/workingtrees/<repo>/<branch>`).
3. Hooks (`jev-decide hook`) registram edições, evidência de testes e protegem contra repetição de comandos que falharam; nada chama modelo. O gate `jev-decide deliver` roda no encerramento, em `git push` e `gh pr create`.
4. Revisão: `reviewer`; segurança/autorização/tenant/schema exigem o recibo do `team-delegate codex|grok review`. Achados vão para a PR e voltam ao worker responsável (mesma branch e PR), são revalidados e repetidos enquanto houver progresso.
5. Integração só com autorização e política do projeto (`~/.config/jev/projects.json`); alvos protegidos exigem `jev-run approve`. Depois: verificar a revisão integrada e atualizar o Second Brain.

## Hooks (Claude Code e Codex)

`SessionStart` (entregas pendentes), `UserPromptSubmit` (objetivo da demanda), `PreToolUse` só `Bash` (anti-repetição e gate de push/PR), `PostToolUse`/`PostToolUseFailure` (edições e evidência), `Stop` (gate). Kill switch: `jev-decide kill on`. Configuração: `agents/workspace/jev/jev.config.json`; política privada de projetos: `~/.config/jev/projects.json`.

## Instalação e manutenção

```sh
./install.sh --profile desktop --dry-run --yes      # instalador do dotfiles
agents/workspace/bin/workspace-install --deps       # dependências npm fixadas (Pi, extensões, orquestrador)
agents/workspace/bin/workspace-install --plan       # plano revisável
agents/workspace/bin/workspace-install --activate --sessions-closed   # só com as sessões Pi/Claude/Codex fechadas
agents/workspace/bin/workspace-install --doctor     # confere links, config do Pi e links quebrados
agents/workspace/bin/skills-check                   # valida as skills canônicas e os links nos clientes
agents/workspace/bin/workspace-backup create        # checkpoint (git, WIP, configs, estado do JEV)
bash agents/workspace/tests/run-tests.sh            # testes do workspace
```

Fonte única de skills: `agents/skills/` (ligada em `~/.claude/skills` e `~/.agents/skills`, que Codex, Grok e Pi leem). Agentes: `agents/pi/agents/`. Instruções globais: `agents/workspace/AGENTS.md` (Pi e Codex por link; Claude por `@import` em `~/.claude/CLAUDE.md`). Modelos e provedores (9router, assinatura Claude, login Codex) são configuração pessoal e não são tocados. Referência dos combos do 9router: `9router-catalogo-final.md`.

## Recuperação

`workspace-backup verify DIR` e `workspace-backup restore DIR ALVO` (nunca sobrescreve o HOME real). Histórico no Git.
