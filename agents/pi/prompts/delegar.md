---
description: Delegar uma tarefa a um worker visível na sidebar do herdr
argument-hint: "<branch> <tarefa>"
---
Tarefa: $@

1. Identifique a branch/worktree e o agente (pi, claude ou codex; padrão pi).
   Só crie worktree nova se a tarefa autorizar (`--create`).
2. Grave a tarefa completa num arquivo temporário e delegue:
   `herdr-delegate --repo <checkout> --branch <branch> --kind <kind> --name <nome-único> --task-file <arquivo>`
3. Mostre o JSON devolvido (workspace_id, pane_id, nome) e siga trabalhando;
   acompanhe com `herdr agent wait <nome>` e `herdr agent read <nome> --source recent-unwrapped`.
4. Se sair com código 3, o worker já existe ou falta worktree: relate, não duplique.
