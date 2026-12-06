---
name: codex
description: Consulta ou delega ao Codex (OpenAI, CLI nativo). Use quando o usuário pedir "peça ao Codex", "segunda opinião do Codex", "o Codex revisa", "delegue o backend ao Codex", ou quando uma revisão read-only de diff/branch/commit, uma investigação de arquitetura ou uma implementação de backend bem delimitada ganhar com um especialista independente. Não use para tarefas simples que você resolve direto.
allowed-tools: Bash(team-delegate codex:*)
---

# Codex como especialista

Uma chamada, um resultado. Você continua responsável pela tarefa e valida o que voltar.

## Comandos (adaptador `team-delegate`, configuração oficial do Codex)

Revisão read-only (sandbox `read-only` do Codex, `codex review`):

```bash
team-delegate codex review --uncommitted
team-delegate codex review --base main
team-delegate codex review --commit <sha> --task "foco em concorrência"
```

Investigação ou segunda opinião read-only (`codex exec -s read-only`):

```bash
team-delegate codex investigate --task '<contrato da tarefa, pode ter várias linhas>'
```

Implementação (`codex exec -s workspace-write`; escreve só no `--cwd`):

```bash
team-delegate codex implement --cwd /backup/workingtrees/<repo>/<branch> --task '<contrato da tarefa, pode ter várias linhas>'
```

- Passe a tarefa inline em `--task '...'` (aspas simples, várias linhas; sem `mktemp`, heredoc ou `$PWD`, que exigem aprovação manual) com: objetivo, diretório/worktree, branch e SHA, arquivos sob responsabilidade do Codex, restrições, critérios de aceite, testes a rodar e operações proibidas. Não repasse o histórico da conversa nem segredos.
- Implementação concorrente com o seu trabalho exige worktree própria (ver skill `team`). Nunca dois escritores no mesmo diretório.
- Tarefas longas: rode o Bash com `run_in_background` e continue trabalhando; não faça loops de espera.
- `--timeout SEG` (padrão 1200). Saídas: 3 recursão recusada, 4 sem login (peça ao usuário `! codex login`), 5 CLI ausente, 6 índice do Git alterado, 124 timeout.

## Depois

Leia o resultado e verifique as afirmações no código e nos testes antes de aceitá-las. Para revisões, classifique cada achado como confirmado, hipótese ou falso positivo; corrija só o que for confirmado e estiver no escopo autorizado. Uma rodada de revisão por mudança, sem ciclos.
