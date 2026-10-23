---
description: Dividir uma tarefa grande em subagents paralelos em worktrees
argument-hint: "<tarefa>"
---
Tarefa: $@

1. Divida em partes independentes (sem editar os mesmos arquivos) e me mostre a divisão antes de começar.
2. Rode cada parte num subagent `worker` em worktree própria (em /backup/workingtrees).
3. Ao final, revise e integre os resultados, rode os testes e liste o que cada subagent entregou.
Se alguma parte depender de outra, rode-as em sequência (chain) em vez de paralelo.
