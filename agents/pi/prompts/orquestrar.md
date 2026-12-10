---
description: Conduzir uma demanda de código com o time de agentes (orquestrador → especialistas → gate)
argument-hint: "<demanda>"
---
Demanda: $@

Use o agente `orchestrator` (subagent) com esta demanda. Ele registra a demanda no JEV, dimensiona,
delega a `scout`/`architect`/`worker`/`validator`/`reviewer` só quando houver ganho, e fecha com
`jev-decide deliver`. Se o gate não aceitar, a entrega fica pendente e você diz isso no resumo.
Não publique, faça merge nem push sem autorização explícita nesta tarefa.
