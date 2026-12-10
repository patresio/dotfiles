# Time multiagente no Pi (orquestrador + especialistas)

Referência única de como uma demanda de código é conduzida por vários agentes no perfil enxuto. Os contratos de gate, recibo e pendência continuam no [JEV](../jev/README.md); o fluxo headless/LangGraph está no [orquestrador](../orchestrator/README.md).

## Quando usar cada caminho

| Situação | Caminho |
|---|---|
| Tarefa pequena (um arquivo, uma preocupação) | Pi direto com `DEV`; sem delegação |
| Demanda média ou grande, sessão interativa | `/orquestrar <demanda>` (agente `orchestrator`) |
| Worker que precisa ficar visível na sidebar do Herdr | `/delegar` (`herdr-delegate`), uma worktree por worker |
| Demanda inteira até PR/CI/merge, sem acompanhar | `jev-run start --publish` (LangGraph) |
| Segunda opinião ou revisão independente com recibo | `team-delegate <codex|grok> review` |

## Papéis e modelos

Somente os perfis do catálogo enxuto são usados; os combos legados `pi-main`, `pi-fast` e `pi-review` ainda existem no servidor, mas têm outra cadeia de fallback e não fazem parte do perfil. `agents/workspace/tests/pi-agents.test.mjs` falha se um agente apontar para fora de `enabledModels`.

| Agente | Modelo | Escreve? | Função |
|---|---|---|---|
| `orchestrator` | `REASON` | não | registra a demanda, dimensiona, delega, consolida e roda o gate |
| `architect` | `REASON` | não | nota de design com decisão, propriedade de arquivos, riscos e plano de testes |
| `scout`, `researcher`, `validator`, `ship` | `FAST` | não/escopo mínimo | reconhecimento, pesquisa, execução de testes, empacotamento |
| `worker`, `implementer`, `generalist` | `DEV` | sim, na própria worktree | implementação e testes do pedaço recebido |
| `reviewer` | `REVIEW` | não | revisão consultiva em uma passada (`VERDICT`) |

Papéis adicionais: `analyst` (REASON, causa raiz, somente leitura), `judge` (REVIEW, skill `completion-judge`, somente leitura), `doc-writer`, `refactorer`, `devops` (DEV, escrevem só no escopo recebido) e `pr-manager` (FAST; nunca publica sem autorização na tarefa).

## Skills com script (ferramentas)

| Skill | Script (somente leitura) | Para quê |
|---|---|---|
| `orchestrate` | `plan.mjs` | plano determinístico: modo, papéis, grupos de escopo e comandos `herdr-delegate` |
| `completion-judge` | `judge-pack.mjs` | evidência por critério, paginada: o juiz lê diffs grandes página a página |
| `review-pack` | `review-pack.mjs` | áreas de risco, testes ausentes e se o recibo independente é obrigatório |
| `doc-sync` | `stale-docs.mjs` | documentos que citam o que mudou e não foram atualizados |
| `refactor-safe` | `api-surface.mjs` | exports removidos/adicionados antes e depois do refactor |
| `pr-flow` | `pr-body.mjs` | rascunho de descrição a partir dos commits reais; não publica |
| `devops-preflight` | `preflight.mjs` | árvore, upstream, worktrees, links do runtime em worktree temporária, segredos no diff |

## Orquestração automática

No Pi, a extensão `workspace.ts` (`before_agent_start`) chama o planejador determinístico `jev/orchestration.ts` a cada prompt do usuário, sem modelo e sem alterar a demanda registrada; o hook `UserPromptSubmit` do JEV faz o mesmo nos outros runtimes (o Pi não dispara esse hook). Prompts curtos, comandos `/...`, notificações automáticas, o executor headless do grafo (`JEV_ORCHESTRATED`) e revisões do `team-delegate` ficam de fora. Se a demanda é moderada ou maior, toca áreas sensíveis ou várias áreas, o aviso traz `orquestracao=orchestrate` com papéis, skills e limite de workers; o agente segue o `orchestrator`. Demanda pequena recebe `direct` e nada muda. É um aviso, nunca permissão: o gate e as regras do projeto continuam valendo.

A revisão independente que o gate exige (segurança, autorização, tenant, schema) **não** é o `reviewer`: só vale o recibo emitido por `team-delegate`.

## Fluxo

`register → (scout) → (architect) → workers em paralelo (partes disjuntas) → validator/evidence → reviewer → team-delegate quando exigido → jev-decide deliver`

- No máximo 4 workers simultâneos; nunca dois na mesma worktree ou no mesmo banco de testes. Worktrees em `/backup/workingtrees/<repo>/<branch>`.
- Cada agente responde `DONE`, `FAILED` ou `BLOCKED` e, em seguida, no máximo 30 linhas. O orquestrador processa a resposta assim que chega.
- Gate `incomplete`: até 2 rodadas de correção. Sem aceite, a entrega fica **pendente**; nada força o aceite.
- Sem push, merge ou deploy sem autorização explícita na tarefa.

## Disciplina de contexto (o que travava)

- Passe caminhos e critérios aos agentes, nunca a transcrição. Leia diffs e resumos, não arquivos inteiros; use `/knowledge`.
- O aviso de 75% da janela é informativo: o checkpoint do `workspace.ts` já guarda o estado e a compactação é nativa. Continue do checkpoint.
- O limite de continuação automática é de tempo (4 h por padrão) mais três continuações consecutivas sem progresso; não há teto de turnos.
- Uma demanda por sessão; `/new` após o aceite.
- Se o gate devolver `julgador JEV sem resposta utilizável`, o problema é o classificador, não falta de contexto: reexecute `jev-decide deliver` depois.

## Instalação do runtime: sempre do checkout estável

`workspace-install --activate` aponta `~/.local/bin/jev-*`, `~/.pi/agent/AGENTS.md`, `APPEND_SYSTEM.md` e a extensão `workspace.ts` para o checkout que a executou. **Ative a partir do checkout permanente (`~/dotfiles`), nunca de uma worktree temporária**: remover a worktree depois do merge deixa esses links quebrados. A ativação recusa destinos que resolvem para outra worktree do mesmo repositório (ex.: o link legado `~/.pi/agent/packages`).

```sh
cd ~/dotfiles && git switch <branch-integrada>
agents/workspace/bin/workspace-install --plan
agents/workspace/bin/workspace-install --activate --sessions-closed   # com Pi/Herdr/agentes fechados
workspace-install --doctor
```
