# Desenvolvimento cotidiano no Pi

Trabalhe na worktree atual. Leia só o AGENTS, as skills e os trechos de docs pertinentes.

- Registre a demanda uma vez (`/demand` ou `jev-decide task`) antes de editar; use `PI_WORKSPACE_TASK_ID` nos comandos JEV.
- Use `/knowledge` para recuperação determinística. Para relações entre símbolos, carregue `graph-investigation` e execute CRG explicitamente.
- Implemente, teste a área afetada, registre `/evidence` e rode `/deliver`. Falha ou revisão requerida fica pendente.
- `/profile DEV` é o padrão. Use outros perfis conscientemente; perfis premium podem consumir quotas/créditos existentes.
- Use `/session` para contexto e tokens, a compactação nativa ou `/compact`; prefira `/new` entre demandas e deixe handoff curto.
- Delegação é explícita (`/delegar`, `team-delegate` ou `herdr-delegate`) quando a política ou o risco pedir. Não inicie workers automaticamente.
- A sessão deve permanecer na worktree da demanda; forks recebem ID próprio. Não publique sem autorização e gates.
