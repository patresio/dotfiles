# Orquestração com LangGraph: decisão técnica

Evidência: `orchestration-poc-run.md` (execução real, 5 cenários, dois repositórios, US$ 0,755) e `agents/workspace/tests/orchestrator.test.mjs` (14 testes). Uso: `orchestrator/README.md`.

## Critérios de aceite (execução real)

| # | critério | resultado |
|---|---|---|
| 1 | demanda concluída e aceita pelo JEV | `accepted`, 1 execução, gate `accept` |
| 2 | incompleta volta para correção e é reavaliada | 1ª tentativa sem alteração (limite de turnos da política), gate recusa, correção com os motivos, `accepted` |
| 3 | alteração crítica ao Codex com recibo real | `review_required` → `team-delegate codex` → recibo → `accept` (`by: codex`) |
| 4 | interrupção e retomada sem repetir | SIGKILL ao entrar em `verify`; `status`=interrupted (exit 10); `resume` em outro processo; `executor.run`×1 |
| 5 | esgota tentativas e termina pendente | 2 execuções, `incomplete`, `pending`, pendência registrada, sem aprovação |

## Achados da própria demonstração (corrigidos)

- Sem nenhuma alteração, o gate devolvia `accept` e o grafo encerrava como `closed`, escondendo uma entrega não feita. Agora é `incomplete`.
- O timeout do `jev-decide evidence` não matava os subprocessos dos testes; agora usa `timeout` (grupo inteiro).
- `getState().next` vem vazio após queda; o estado `interrupted` passou a derivar da ausência do `finalize`.

## Fluxo atual × orquestrado

| etapa | hoje | com `jev-run` |
|---|---|---|
| registrar objetivo/critérios | agente roda `jev-decide task` (hook avisa) | grafo registra, com `baseSha` |
| rodar testes | agente roda e o hook observa; a evidência depende do agente ter rodado | **o orquestrador roda** e registra a evidência amarrada ao diff |
| chamar `deliver` | agente lembra de rodar; o Stop barra no máximo 2 vezes | sempre, a cada ciclo |
| corrigir após recusa | agente lê a mensagem do Stop e decide | grafo reenvia ao executor com os motivos, dentro da política |
| pedir revisão independente | agente decide chamar `team-delegate` | grafo chama quando o gate pede `review_required` |
| limites | `LIMITS` do hook (intervenções), sem orçamento nem prazo | tentativas, revisões, USD por chamada e acumulado, prazo, timeouts: tudo explícito |
| queda da sessão | contexto perdido; pendência só se o Stop rodou | checkpoint; `resume` continua; `abort` registra pendência |
| fim | resumo escrito pelo agente | status final estruturado (accepted/pending/closed/aborted) e exit code |

Responsabilidades que saem do agente executor: registrar a demanda, rodar e declarar testes, lembrar do `deliver`, decidir corrigir ou revisar, contar tentativas.

## Decisão: **adotar, restrito a demandas headless/em lote; preservar o fluxo atual no interativo**

- Há benefício operacional comprovado em quatro pontos que o fluxo atual não cobre: evidência produzida por quem não é o executor, correção e revisão encaminhadas por política, orçamento/prazo, e retomada após queda. O grafo tem ~200 linhas e **não duplica** julgamento, recibo nem pendência (tudo por `jev-decide`/`team-delegate`).
- O LangGraph em si contribui com checkpoint persistente, retomada por `thread_id` e arestas condicionais. O controle de fluxo caberia num laço comum, mas a persistência e a retomada teriam de ser escritas à mão.
- **Não substitui** hooks nem skills: sessões interativas (Claude, Codex, Grok, Herdr) seguem como estão. `jev-run` é opt-in, só para quem entrega a demanda inteira ao orquestrador.

## Limitações reais

- Executor só Claude Code (`claude -p`); revisor Codex ou Grok. Outros executores exigem novo adaptador.
- O executor roda com permissões de edição e verificações declaradas em `--verify`; commit/push/reset ficam negados. Não há isolamento de sistema de arquivos além da worktree que o usuário escolher.
- Custo real: cerca de US$ 0,10 a 0,15 por tentativa nas tarefas pequenas da demonstração; tarefas reais custam mais, daí os tetos.
- Dependência nova: 3 pacotes npm (`@langchain/langgraph`, `-checkpoint-sqlite`, `zod`) com `better-sqlite3` (binário pré-compilado; o npm 11 avisa sobre scripts de instalação, mas funciona).
- O cenário 2 usou o limite de turnos da política para forçar a 1ª tentativa incompleta; em uso real a incompletude vem dos critérios.
- Push, PR e backup remoto não fazem parte do grafo.
