# Time multiagente no Pi (orquestrador + especialistas)

Referência única de como uma demanda de código é conduzida por vários agentes no perfil enxuto. Os contratos de gate, recibo e pendência continuam no [JEV](../jev/README.md); o fluxo headless/LangGraph está no [orquestrador](../orchestrator/README.md).

## Quando usar cada caminho

| Situação | Caminho |
|---|---|
| Tarefa pequena (um arquivo, uma preocupação) | Pi direto com `DEV`; sem delegação |
| Demanda média ou grande, sessão interativa | basta pedir no `pi`: o aviso automático faz a sessão principal coordenar; `/orquestrar <demanda>` força a orquestração |
| Worker que precisa ficar visível na sidebar do Herdr | `/delegar` (`herdr-delegate`), uma worktree por worker |
| Demanda inteira até PR/CI/merge, sem acompanhar | `jev-run start --publish` (LangGraph) |
| Segunda opinião ou revisão independente com recibo | `team-delegate <codex|grok> review` |

## Papéis e modelos

Somente os perfis do catálogo enxuto são usados; os combos legados `pi-main`, `pi-fast` e `pi-review` ainda existem no servidor, mas têm outra cadeia de fallback e não fazem parte do perfil. `agents/workspace/tests/pi-agents.test.mjs` falha se um agente apontar para fora de `enabledModels`.

| Agente | Modelo | Escreve? | Função |
|---|---|---|---|
| `orchestrator` | `REASON` | não | papel opcional de coordenação (a sessão principal coordena por padrão); não confie nele para delegar: só `subagent` síncrono, e verifique o resultado |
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

### Como a decisão é tomada (híbrido)

1. **Triagem determinística** (`triage`/`resolveComplexity`): pedido curto e sem sinais → `simple` (direto, sem modelo); vários grupos de escopo, muitos sinais ou área sensível com 2+ sinais → `complex` (orquestra, sem modelo).
2. **Ambíguo** → `complexity_judge` do JEV (ativo no perfil `standard`; avaliação oficial: acurácia 0,917, cobertura 0,923; timeout 3 s, entrada ≤1500 caracteres). Em repositório não matriculado o ponto fica em shadow e vale o fallback.
3. **Fallback rastreável**: juiz ausente, em timeout, erro, shadow ou com baixa confiança → `normal` se sensível ou com 2+ sinais, senão `simple`. Área sensível nunca fica abaixo de `normal` e sempre exige revisão independente.
4. Cada decisão grava `orchestration_route` no ledger (`complexity`, `source` = deterministic|judge|fallback, `judgeStatus`, `latencyMs`). Uma consulta por prompt; nenhuma em tarefa delegada, comando, notificação ou executor headless.

Quem coordena é a **sessão principal**: worker único ou etapas sequenciais → `subagent` com `agent: "worker"` e `async: false`; trabalho paralelo ou que deve ficar visível → `herdr-delegate` pelo bash (máx. 4, uma worktree cada). Toda tarefa enviada a um worker começa com `[TAREFA DELEGADA]`, o que impede reorquestração e recursão.

### Subagentes assíncronos (causa raiz corrigida em WS-004)

A falha `Model "9router/DEV:medium" not found` em subagentes `async: true` **não** era incompatibilidade entre pi-subagents e 9router. Os agentes declaravam `extensions: ["npm:pi-9router-ext"]`; o pi-subagents lê esse campo como texto (lista só com vírgulas ou bloco `- item`), então o filho em background tentava carregar a extensão `["npm:pi-9router-ext"]`, que não existe. Sem a extensão o filho não tinha o provider `9router`, e a resolução do modelo falhava em ~70 ms, antes de qualquer requisição HTTP (o servidor não registrava nada). O filho em primeiro plano nunca falhava porque herda os providers do pai. Correção: os agentes não declaram `extensions`, e o filho assíncrono carrega as extensões ambientes (9router, `destructive-guard`, `workspace.ts`). Um teste impede a sintaxe de lista nos agentes. Detalhes e evidências: [ws-004](ws-004-delegacao.md).

Quem coordena continua sendo a sessão principal: `async: false` para etapas sequenciais; `async: true` serve a execução em segundo plano (o Pi aguarda e drena no fim do turno). Paralelismo visível na sidebar continua via `herdr-delegate`, agora com **lock determinístico de escritor por worktree** (`jev/worktree-lock.ts`, `bin/worktree-lock`): a extensão `workspace.ts` bloqueia um segundo `herdr-delegate` de escrita na mesma worktree antes de o comando rodar. Fora de uma sessão Pi, use `worktree-lock acquire` antes de delegar; o `herdr-delegate` em si (script externo) não foi alterado.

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

## Fluxo document-driven (Spec Mode)

A documentação define o trabalho; a skill `spec-mode` e os agentes `spec-writer` (rascunha a especificação, nunca implementa) e `integrator` (fila de merge e Second Brain) usam só `jev-run`, `jev-decide`, `team-delegate` e `gh`. Sem outro gerenciador de tarefas: o GitHub (Issue, PR, CI, review) é a plataforma; o Vikunja não é exigido para trabalho novo.

| Comando (`jev-run`) | Faz |
|---|---|
| `docs-id PREFIXO` | aloca a próxima identidade estável (ex.: `ADR-014`) |
| `docs-deps` / `docs-plan ID` | lê `id`, `status`, `depends_on` do front matter; ausentes, ciclos, ordem, grupos paralelos, adiados e bloqueados |
| `docs-approve ID --by LOGIN` / `docs-integrate ID --merged-sha SHA` | DRAFT→APPROVED (ato do proprietário: exige terminal interativo e o ID digitado; agentes são recusados) / →INTEGRATED e lista o que reavaliar; integrado nunca reabre |
| `event FILE --name N` | triagem de evento do GitHub: deduplica, evita laço, trata texto externo como dado, só pede a ação |
| `queue --deliveries F --baseline REF@SHA --second-brain FILE` | ordem de merge por dependência e bloco `docflow:queue` do Second Brain |

Template: `agents/workspace/templates/spec.md`. Prova do cenário completo (ideia → spec → aprovação → pré-requisitos → paralelo → rejeição → correção no mesmo PR → merge → Second Brain → adiado liberado): `tests/docflow.test.mjs`. Limite conhecido: a ligação com webhooks/Actions reais (job que chama `jev-run event` com `contents: read`, `issues: write`, `pull-requests: write`) não foi exercitada contra o GitHub; o teste usa payloads.

### Modelo de ameaça das aprovações (o que o fluxo garante e o que não)

- Protege contra: texto de Issue/PR/comentário virando instrução; agente sem terminal aprovando (`docs-approve` exige TTY e o ID digitado); login alheio (`docflow.owners` no overlay privado); aprovação forjada no conteúdo do repositório (com `docflow.approvalKey`, HMAC por documento, revisão e aprovador); mudança de requisito depois de aprovar; integração sem prova de merge em branch oficial.
- Raiz de confiança: a conta do SO do proprietário e o overlay privado (`~/.config/jev/projects.json`). Quem controla esse terminal e essa chave **é** o proprietário para a ferramenta; autenticar além disso exigiria identidade externa (GitHub/assinatura), fora do escopo deste fluxo. Sem `approvalKey`, a aprovação vale tanto quanto o controle de quem commita em `docs/` (CODEOWNERS e proteção de branch).

