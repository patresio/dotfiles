---
description: Conduzir uma demanda de código orquestrando o time de agentes (coordenação → especialistas → gate)
argument-hint: "<demanda>"
---
Demanda: $@

O usuário pediu orquestração explicitamente: conduza você mesmo, como coordenador, seguindo a skill `orchestrate`
(mesmo que o plano determinístico indique `direct`). Registre a demanda no JEV, dimensione e delegue a implementação a pelo
menos um worker (o pedido explícito dispensa o critério de ganho) — worker único ou peças sequenciais: ferramenta `subagent` com `agent: "worker"` e **`async: false` explícito**;
toda tarefa enviada a um worker começa com `[TAREFA DELEGADA]`; peças paralelas ou visíveis (máx. 4): `herdr-delegate` pelo bash, um por worktree — e feche com `jev-decide deliver`.
Nunca use `async: true` (filhos assíncronos não resolvem os modelos `9router/*`). Se o gate não aceitar, a entrega fica
pendente e você diz isso no resumo. Não publique, faça merge nem push sem autorização explícita nesta tarefa.
