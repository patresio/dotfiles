# Orquestrador global (`jev-run`, LangGraph TypeScript)

Conduz uma **demanda de código** da entrada à conclusão, sem depender do executor para a coordenação. O grafo só **coordena**: registro, julgamento, recibo e pendência continuam em `jev-decide` e `team-delegate`.

```
register ─► route ─► execute ─► verify ─► judge ─┬─ accept ─────────────────────────────► finalize
   │          │         ▲                          ├─ incomplete (restam tentativas) ──► execute (com os motivos do gate)
   └─ aborta  └─ closed │                          ├─ review_required (restam revisões) ► review ─► judge
 (sem critério/         └──────────────────────────┘                                     (team-delegate codex, recibo real)
  repo não habilitado)                               └─ limite/orçamento/prazo ──────► finalize (pending)
```

| nó | faz | reutiliza |
|---|---|---|
| register | objetivo, critérios, escopo, `baseSha` | `jev-decide task` |
| route | classifica; pesquisa/revisão pura encerra (`closed`) | `jev-decide route` |
| execute | Pi headless `--mode json --no-session`, perfil `~/.pi/agent-lean` (DEV), allowlist de leitura/edição sem shell nem MCP, escrita restrita ao escopo JEV, prompt por stdin, `JEV_ORCHESTRATED=1` | Pi + 9Router |
| verify | **o orquestrador** roda o comando de teste e registra a evidência amarrada ao diff | `jev-decide evidence` |
| judge | veredito do gate (e grava/limpa a pendência) | `jev-decide deliver` |
| review | revisão independente, recibo emitido pelo `team-delegate` | `team-delegate`, `receipts.ts` |

## Uso

```bash
jev-run start --repo DIR --goal "..." --accept "critério 1;critério 2" --scope "app/,tests/" \
              --verify "pnpm test" [--reviewer codex|grok] [--policy politica.json] [--run-id ID]
jev-run status [RUNID]      # estado persistido
jev-run resume RUNID        # retoma do último checkpoint (nós concluídos não repetem)
jev-run abort RUNID         # encerra sem aceitar; avalia e registra pendência se houver alteração
jev-run list
```
Pré-requisito: o repositório precisa estar habilitado (`jev-decide enroll DIR`). Saída em JSON. Exit: `0` accepted · `1` pending · `2` aborted · `3` closed · `10` interrupted (retomável) · `64` uso.

## Estados finais (nunca se confundem)

- **accepted**: o gate devolveu `accept` com alterações reais (e recibo, quando exigido).
- **pending**: avaliado e não aceito (tentativas, revisões, orçamento ou prazo esgotados). A pendência fica registrada (`jev-decide pending`).
- **closed**: não havia entrega de código (JEV classificou como pesquisa/revisão). Uma demanda de código **sem nenhuma alteração não é `closed`**: volta ao executor e, esgotada, fica `pending`.
- **aborted**: cancelada, repositório não habilitado ou sem critérios.
- **interrupted** (não final): queda, SIGKILL ou `--interrupt-after`; `resume` continua.

## Política (explícita, validada, sobrescrevível com `--policy`)

| item | padrão |
|---|---|
| execuções do executor por demanda | 3 |
| revisões independentes | 2 |
| timeout do executor / verificação / gate / revisão | 600 s / 300 s / 120 s / 480 s |
| turnos por tentativa | 25 (lista `executor.maxTurnsByAttempt`) |
| orçamento medido da demanda | US$ 2,00; custo ausente é `unknown`, nunca zero, e interrompe novas tentativas automáticas |
| prazo total | 2400 s |
| `recursionLimit` do LangGraph | 40 |

Processos são mortos pelo grupo (`SIGKILL`) ao estourar o timeout e interrompidos (`SIGTERM`) ao atingir 25 turnos; esse limite de turnos é aplicado ao fluxo JSON do Pi. Valor desconhecido ou fora de faixa é erro, não é ignorado. A CLI Pi não oferece corte financeiro por chamada: o orçamento de US$ 2 só pode ser contabilizado depois da resposta, portanto não garante um teto rígido para uma chamada individual. Se o provedor não reportar custo, o runtime registra `costKnown: false` e não inicia novas tentativas; não inventa custo zero. O controle de consumo disponível é o combo DEV configurado, o prazo, os turnos, as tentativas e o retry do perfil.

## Persistência e retomada

Checkpoint SQLite (`@langchain/langgraph-checkpoint-sqlite`) em `<stateDir>/orchestrator/checkpoints.sqlite`, um `thread_id` por demanda. Efeitos colaterais reais vão para `<stateDir>/orchestrator/events.jsonl` (separado da telemetria do JEV). Retomada em processo novo continua do último nó concluído: a queda a meio de um nó repete só aquele nó.

## Executor orquestrado e hooks

O executor Pi roda com `JEV_ORCHESTRATED=1`, `PI_WORKSPACE_TASK_ID=orch-RUNID`, `--no-session` e o `agent-dir` configurado. A extensão reutiliza esse ID para hooks de ferramenta e telemetria, mas não cria outra demanda nem repete `SessionStart`; o gate final permanece no grafo/JEV. Sessões interativas continuam no fluxo atual de hooks.

## Instalação e testes

`lean-install` roda `npm ci` aqui se faltar `node_modules` (versões travadas em `package-lock.json`) e linka `jev-run` em `~/.local/bin`. Testes: `agents/lean/tests/run-tests.sh` (`orchestrator.test.mjs`, adaptadores falsos, queda real com SIGKILL e integração com o `jev-decide` real). Demonstração real: `agents/lean/tests/orchestration-demo.mjs --repo A --repo B` (resultado em `docs/orchestration-poc-run.md`).

## Publicação, documentação e acompanhamento

A implementação também coordena `commit → judge → push → PR → CI → merge → confirm → learn`. `--publish` exige política privada por projeto; `--fresh` inicia uma branch da base remota atualizada. CI pendente estaciona em `waiting_ci`; `tick` retoma sem modelo enquanto só consulta checks. `approve` autoriza um SHA e `answer --text` resolve uma decisão do proprietário. `--kind docs` usa a skill `sdd` e a verificação `docs-check`. Achados bloqueantes da revisão retornam para correção dentro dos limites; revisão sem resultado comprovado termina pendente.

O [guia operacional](../docs/guia-operacional.md) é a referência dos comandos, armazenamentos, permissões, backup e limitações. O [estado da consolidação](../docs/consolidation-status.md) distingue testes simulados de homologações reais e registra as pendências da candidata.
