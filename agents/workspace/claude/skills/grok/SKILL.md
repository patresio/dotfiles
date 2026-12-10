---
name: grok
description: Usa o Grok (xAI, CLI nativo) como especialista. Use quando o usuário pedir "utilize o Grok", "pergunte ao Grok", "investigue com o Grok", ou quando pesquisa ampla no código, investigação, diagnóstico paralelo de bug, uma revisão independente adicional ou uma implementação delimitada ganhar com outro modelo. Não use para tarefas simples que você resolve direto.
allowed-tools: Bash(team-delegate grok:*)
---

# Grok como especialista

Uma chamada, um resultado. Você continua responsável e valida o que voltar.

## Comandos (adaptador `team-delegate`, `grok -p` headless)

```bash
# pesquisa, investigação, diagnóstico (sandbox de kernel team-review: só leitura)
team-delegate grok investigate --task '<contrato da tarefa, pode ter várias linhas>'

# revisão independente das mudanças (diff gerado sem tocar o índice)
team-delegate grok review --uncommitted
team-delegate grok review --base main --task "foco em segurança"

# implementação delimitada (sandbox team-write: escreve só no --cwd; git de escrita negado)
team-delegate grok implement --cwd /backup/workingtrees/<repo>/<branch> --task '<contrato da tarefa, pode ter várias linhas>'
```

- Isolamento real: perfis `team-review` (base `read-only`) e `team-write` (base `workspace`) em `~/.grok/sandbox.toml`, aplicados pelo kernel (Landlock/bwrap), com bloqueio de leitura de credenciais, `.env` e chaves. Sem sub-agentes (`--no-subagents`) e sem memória (`--no-memory`).
- Tarefa inline em `--task '...'` (aspas simples; sem `mktemp`, heredoc ou `$PWD`): objetivo, diretório, branch/SHA, arquivos sob responsabilidade, restrições, critérios de aceite, testes, operações proibidas. Sem histórico da conversa nem segredos.
- Longas: Bash com `run_in_background`. `--timeout SEG` (padrão 1200). Saídas: 3 recursão, 4 sem login (`! grok login`), 5 CLI ausente, 6 índice/árvore alterados, 124 timeout.

## Depois

Confirme no código o que o Grok afirmar. Em revisões, classifique os achados (confirmado, hipótese ou falso positivo) e corrija só os confirmados dentro do escopo.
