---
description: Executar um documento aprovado e seus pré-requisitos aprovados
argument-hint: "<ID do documento, ex.: ADR-014>"
---
Documento: $@

Use a skill `spec-mode` (Execution Mode) na raiz do projeto, sem trocar de checkout:
1. `jev-run docs-plan <ID>`: se `ok=false` ou nada pronto, relate a causa (ausente, ciclo, não aprovado, aprovação invalidada) e pare.
2. `jev-run docs-dispatch <ID> --apply`: inicia, em worktrees próprias e em paralelo, os workers do primeiro grupo pronto (reaproveita branch e PR existentes).
3. Acompanhe com `herdr agent wait <worker> --until done --until blocked`. Ao terminar, publique pelo caminho normal do projeto (`jev-run`, `pr-flow`) somente se a tarefa autorizar.
4. Revisão independente (`team-delegate`) sobre o SHA exato; achados voltam ao mesmo worker: `jev-run docs-route DECISAO.json --apply`. Três rodadas sem aprovação ou CI persistente = suspender e relatar uma vez.
5. Integração: `jev-run queue ... --second-brain`; após cada merge autorizado, `jev-run docs-integrate <ID> --merged-sha <SHA>` e `docs-dispatch` de novo para liberar os adiados.
