# Workspace de engenharia — guia operacional

Um único workspace para Pi, Claude Code e Codex. O usuário abre o cliente na raiz do projeto e fala em português; o workspace resolve agentes, skills, worktrees, dependências, evidências e revisão. Slash commands, quando existirem, são atalhos opcionais.

## Papéis

| Peça | Papel |
|---|---|
| Usuário | Product Owner: decide produto, autoriza publicação |
| `orchestrator` | gestão: entende o pedido, resolve documentos e dependências, delega, recebe achados, coordena integração |
| `spec-writer` | produto, requisitos, arquitetura, ADRs, specs, Second Brain (skills `docs`, `graph-investigation`) |
| `worker` | implementação backend/frontend/banco/segurança/testes (skills `tdd`, `diagnosing-bugs`, `refactor-safe`; outras por tarefa) |
| `reviewer` | revisão independente (skills `review`, `delegate`) |
| `devops` | CI, PR, release, integração (skills `delivery`, `docs`) |
| JEV (`jev-decide`) | controle de qualidade: evidência ligada ao diff, recibo de revisão independente, fatos Git tipados |
| Herdr | execução paralela visível (`herdr-delegate`) |
| GitHub | Issues, PRs, CI, revisão e integração |
| Second Brain | índice do conhecimento operacional de cada projeto (não duplica especificações) |

Agentes customizados existem só no Pi (pi-subagents lê `skills:` no frontmatter). Claude Code e Codex usam as mesmas skills sem agentes próprios. Builtins úteis: `scout`, `researcher`, `oracle`.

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
