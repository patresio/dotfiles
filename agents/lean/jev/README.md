# Camada de decisão do JEV

Núcleo do classificador: `agents/pi/extensions/jev-skill-router.shadow.ts` (inalterado).
Esta camada (`decision-layer.ts`) acrescenta modo por ponto, validação, timeout, fallback,
deduplicação, kill switch e telemetria de decisão → aplicação → resultado.

## Pontos
17 pontos (4 originais + 13 contratos em `contracts.ts`). O padrão central é SHADOW em todos; ACTIVE só vem do overlay
`projects` (prefixo do cwd, cobre as worktrees) e só passa se `allowActive`, o ponto for elegível e a avaliação local
rotulada da versão corrente da pergunta (e do catálogo de skills) estiver aprovada (`jev-decide eval`).
Tabela de contratos: `jev-decide contracts`. Estado e evidências: `../docs/workspace-status.md`.

Configuração: `decisions.config.json`. Config ausente/inválida = kill switch. Contexto obrigatório (`mandatoryContext`)
nunca vai ao JEV. Piso determinístico: o JEV só pode aumentar a severidade, nunca baixar.

## Comandos (`bin/jev-decide`)
`status`, `route`, `hook`, `outcome <id> <accepted|rejected|rework>`, `report`, `kill on|off`, `contracts`,
`task [--session ID] --goal ... --accept "a;b" --scope p1,p2`, `diagnose [--session ID] [--repo DIR]`, `deliver`, `review` (consulta recibos), `pending`, `enroll`, `eval [--contract ID]`, `audit-docs --repo DIR`, `baseline [--days N]`, `retrieve --task|--path`.
Kill switch: `jev-decide kill on`, `JEV_DECISIONS_KILL=1` ou `killSwitch: true`. Testes de limite: `JEV_LIMITS='{"denyInvestigation":2}'`.
Telemetria: `~/.claude/state/jev-decisions/events.jsonl` (hash e tamanho, nunca o texto). Eventos: decision, application,
outcome, guard, injection, skill_loaded, crg_use.

## Hooks (instalados, nível de usuário, valem para todas as worktrees)
Um único comando, `jev-decide hook`, para os três agentes. Só atua quando o cwd casa com um overlay de `projects`
(`JEV_HOOK_ALL_PROJECTS=1` desfaz o escopo).
| agente | arquivo | eventos | trust |
|---|---|---|---|
| Claude Code | `~/.claude/settings.json` | SessionStart, UserPromptSubmit, PreToolUse, PostToolUse(+Failure), Stop | não exige |
| Codex | `~/.codex/hooks.json` | idem (sem PostToolUseFailure) | `[hooks.state]` no config.toml, gravado pelo TUI ("Trust all") |
| Grok | `~/.grok/hooks/jev.json` | idem | não exige |

Capacidades por runtime (`CAPS` em `hook.ts`): contexto do `UserPromptSubmit` chega ao modelo no Claude e no Codex; no Grok a doc
oficial descarta esse stdout, então o aviso é guardado e entregue no 1º `PostToolUse` (`deferred:true`). `PreToolUse` nega nos três
(guard de loop e portão de skill). Modelo, raciocínio e compactação não são controláveis por hook: só registro.

Prevenção de loops (`taskstate.ts`): aviso no limite; negação só da repetição ociosa (mesma chamada, mesmo estado do código);
teto de 3 negações por tarefa, depois falha aberto; pedido explícito de repetição do usuário suspende sinais e negações do turno.
Portão de skill: com `skill_selection` ACTIVE, a 1ª investigação antes de carregar a skill selecionada é negada uma única vez.
`SessionStart` também sincroniza o grafo (`crg-sync`, em segundo plano) e liga `.agents/skills` do projeto em `.claude/skills`.

## Avaliação de entrega (`delivery.ts`)
Fluxo único, reaproveitando contratos existentes (nenhum contrato novo): **critérios de aceite** + **diff sanitizado** + **evidências** (comandos de teste/lint/build observados pelo hook, com resumo curto da saída e o hash do diff em que rodaram) → `diff_triage` (classe de risco) + `completion_judge` v2 (cobertura dos critérios) + `scope_guard` (aviso) → veredito `accept | incomplete | review_required`.
**Registro da demanda**: o hook grava a sessão ativa do repositório e a HEAD de partida; no 1º prompt de trabalho avisa `registre_demanda`, e o agente roda `jev-decide task --goal ... --accept "a;b" --scope ...` **sem `--session`**. A regra está no `AGENTS.md` do perfil e nas skills `team` e `jev`. Aceita a entrega, a próxima demanda recomeça sem objetivo/critérios.
**Onde o veredito é aplicado** (todos usam a mesma `evaluateDelivery`):
1. hook **Stop**: barra a conclusão (`decision:block`), no máx. 2 vezes e nunca dentro de `stop_hook_active`, quando `guards.stop` é ACTIVE;
2. hook **PreToolUse**: nega `git push` e `gh pr create|ready` (início de segmento do shell) enquanto o gate não aceita, no máx. 2 negações por sessão; depois falha aberto e registra pendência;
3. `jev-decide deliver [--session ID] [--repo DIR] [--base REF]`: código de saída 0 accept, 1 incomplete, 2 review_required (uso em CI/merge).
**Pendência**: sem aceite, a entrega é registrada como pendente (`stateDir/pending/`, evento `delivery_pending`), nunca como aceita. O Claude recebe `systemMessage` no Stop; toda nova sessão do repositório recebe a lista no SessionStart (Grok: adiada ao 1º PostToolUse); `jev-decide pending [--repo DIR] [--all]` lista; aceite (Stop, gate de push ou `deliver`) limpa.
**Não aceita**: evidência registrada em outro diff (hash, vale também para alterações feitas fora do hook) ou antes da última edição; a verificação mais recente falhando; ausência de evidência; **ausência de critérios em mudança de código** (`requireCriteria`, ligado no perfil `standard`; doc-only não exige); revisão de outro diff, outra base ou outro repositório. O diff é medido desde a HEAD da demanda, então trabalho já commitado continua avaliado.
**Diagnóstico de completude**: `jev-decide diagnose --session ID --repo DIR` é explícito e somente leitura. Usa o mesmo construtor sanitizado do `completion_judge`, informa hash/tamanho, arquivos, trechos, evidências e omissões do payload, além dos critérios e da cobertura por critério. Os estados são `SATISFIED`, `PARTIAL`, `MISSING_EVIDENCE`, `NOT_IMPLEMENTED`, `INSUFFICIENT_CONTEXT` e `EVALUATOR_ERROR`. A saída inclui próximos passos; `availableFiles` mostra arquivos apresentados, enquanto `relevantFiles` fica vazio porque o classificador atual não devolve atribuição confiável por critério. Critérios/evidências/diff que excedam o orçamento resultam em `INSUFFICIENT_CONTEXT`, sem inferir lacuna nem chamar o modelo. Evidência ausente, stale ou falha impede `complete` efetivo e aparece separada da cobertura semântica. O comando faz uma chamada por lote de até nove critérios; não roda no hook, não altera o gate nem grava conteúdo em telemetria/estado. A rastreabilidade comprova o payload entregue à camada classificadora, não o prompt interno eventualmente reconstruído pelo provedor.
**Revisão independente com origem comprovada**: mudança `security_sensitive`/`schema_change` (piso por caminho; o JEV escala, nunca rebaixa) só é aceita com **recibo** emitido pelo `team-delegate <codex|grok> review --uncommitted` (ou `--base SHA`, árvore limpa) ao terminar com sucesso, com árvore e índice intactos (`receipts.ts`, `jev-decide receipt`, interno: recusa fora do `team-delegate`). O recibo amarra agente, repositório, base, hash do diff, hash do resultado e do comando gravados nos artefatos, assinados com HMAC. Não há comando para declarar revisão (`jev-decide review` só consulta). Sem recibo válido, o estado é `review_required`.
Garantias do JEV: só **escala**; sem evidência verde para o diff atual nunca é `complete`. Escopo é só aviso. Sem critérios o JEV não é consultado.
Privacidade e cobertura do diff: o piso determinístico considera os caminhos e as contagens de **todos** os arquivos alterados. O payload semântico obedece a `maxInputChars`, inclui amostra distribuída de caminhos/trechos e declara quantos itens ficaram fora; se houver omissão relevante ao orçamento, o resultado é `unverified`/`INSUFFICIENT_CONTEXT`. Segredos, `.env`, dados (`csv/json/sql/...`, `fixtures|data|seeds|uploads/`) e binários saem só como caminho e contagem. A amostra de conteúdo é limitada; ela não equivale a uma leitura integral de diffs grandes.

**Identidade e argumentos**: `-h`/`--help` retorna antes de carregar estado. `deliver`, `evidence` e `diagnose` validam opções e exigem uma demanda registrada para o mesmo repositório/worktree; sessão ausente ou incompatível retorna código 2 antes de gravar evidência ou pendência.
Homologação em dois repositórios com revisão real: `docs/delivery-homologation.md` (gerada por `tests/homologate-delivery.mjs`).

## Limites e limitações por runtime
Prevenção de loops e limites (mecanismos existentes, nenhum novo): Stop ≤ 2 bloqueios por tarefa (no Claude na prática 1, porque a continuação chega com `stop_hook_active`); gate de push/PR ≤ 2 negações por sessão; aviso de loop de revisão na 3ª `team-delegate review` da tarefa (`review_loop`); loop guard (negação de repetição ociosa, teto de 3 negações); no máx. 8 intervenções injetadas por tarefa. Esgotado o limite, o guard falha aberto **e a entrega fica pendente**.
| Capacidade | Claude Code | Codex | Grok |
|---|---|---|---|
| Contexto do prompt chega ao modelo | sim | sim | **não** (adiado ao 1º PostToolUse) |
| `PreToolUse` nega (portão de skill, loop, push/PR) | sim | sim | sim |
| `Stop` bloqueia a conclusão | sim (execução real) | doc oficial, **não exercitado** | doc oficial, **não exercitado** |
| Aviso de pendência ao usuário no fim da sessão (`systemMessage` do Stop) | sim | **não confirmado**: só registro | **não confirmado**: só registro |
| Lista de pendências na nova sessão (SessionStart) | sim | contexto de SessionStart não verificado | adiada ao 1º PostToolUse |
Limitações que valem para todos: `PostToolUse` de comando em segundo plano (`run_in_background`) traz só a mensagem de início, por isso o recibo vem do próprio `team-delegate`, não do hook; modelo, raciocínio e compactação não são controláveis por hook; só são reconhecidos como evidência os comandos de `EVIDENCE_CMD` (taskstate.ts: pytest, vitest, jest, `node --test`, npm/pnpm test|lint|typecheck|build, make, tsc, ruff, mypy, eslint, go/cargo test); outro comando de teste do projeto não conta e o gate pede evidência; o recibo prova origem contra autodeclaração e reuso em outro diff, **não** contra um agente que, como o mesmo usuário do sistema, forje artefatos e assinatura de propósito; o conteúdo da revisão não é interpretado (um revisor que aponta achados e é ignorado ainda gera recibo; o resultado fica em `runDir/result.md`); `team-delegate` exige login nativo do Codex/Grok e `bwrap`; o gate só atua em repositórios com overlay (`jev-decide enroll`), e `deliver` roda em qualquer um.

## Perfil global e ativação por repositório
`decisions.config.json` tem `profiles.standard` (política padrão: ACTIVE nos pontos avaliados, loop e stop ACTIVE). Um repositório entra com `jev-decide enroll DIR [--profile standard]`, que só grava `projects[DIR] = {profile}` na config global (nada muda no repositório). Overlay próprio ainda sobrepõe o perfil. Sem overlay, o hook não atua e nada é enviado ao JEV. Convenção opcional do Second Brain (`second-brain/`, `docs/`) é lida só se existir.

## Recuperação de contexto (`context-retrieval.ts`)
Entrega ao agente **trechos originais** do Second Brain e da documentação (`docs/**`, `second-brain/**`), sem que o LLM repita a seleção.
1. Busca determinística (BM25) sobre seções (títulos, tabelas por linhas), com peso menor para o que não está na tabela "Fontes vigentes" de `docs/README.md` e para documento `superseded`/`rejected`.
2. `doc_relevance` (ponto existente, v2) classifica os candidatos em **lote** (até 10 por chamada, uma pergunta por trecho). Só a camada aplica: ACTIVE usa o JEV; SHADOW/OFF entregam o ranking determinístico.
3. Os trechos selecionados são relidos do arquivo (linhas originais) e entregues com `arquivo:Lini-fim`, classe e score, dentro do `additionalContext` do `UserPromptSubmit`.
Garantias: fontes de `mandatoryContext` nunca vão ao JEV nem são filtradas/entregues de novo; piso de segurança (trecho de tenant/autorização entre os 3 melhores lexicais não cai a `irrelevant`); legado nunca é `essential` e vem marcado `[LEGADO]`; trecho já entregue não volta dentro da mesma identidade de projeto, agente e sessão (livro-razão em `stateDir/retrieval/`, zerado em `SessionStart` com `source` compact/clear somente para essa identidade; arquivo alterado reentrega). Worktrees/projetos e runtimes com o mesmo ID nativo mantêm livros-razão separados.
Recuperação integral: `jev-decide retrieve --path docs/x.md` (documento inteiro) e `jev-decide retrieve --task "..." --full` (todos os candidatos, sem seleção). `jev-decide retrieve --task "..." --session ID` faz nova seleção sem repetir o entregue.
**Opt-in** (padrão desligado no hook): `JEV_RETRIEVAL=det|jev`. A medição A/B/C não mostrou economia sobre o fluxo atual e `det` iguala `jev` em correção sem gastar tokens do JEV; o padrão do CLI `retrieve` é `det`. Telemetria: evento `retrieval` (ids, classe, score, chars, chamadas e tokens do JEV, latência; nunca o texto).
### Uso pelo Pi (`agent-lean`)
O Pi preserva `jevModel: jev-1.14.0`, classificador TypeSafe do núcleo; ele não é roteado pelo 9Router. `/knowledge` faz retrieval local determinístico sem chamar modelo. Quando a tarefa exigir transformar os trechos recuperados em uma síntese de memória, selecione `/profile PI-MEMORY`, que aponta para o combo `9router/pi-memory` (Groq Free → Cloudflare Free). Essa seleção é explícita e não altera a estratégia de retrieval, o classificador, os gates nem a telemetria JEV.
Gabarito e comparação A/B/C: `evals/retrieval-tasks.json`, `evals/retrieval-eval.ts` (só recuperação) e `evals/retrieval-runs.py` (execuções reais).

## Testes
`agents/lean/tests/run-tests.sh` (roda `node --test` e liga o `node_modules` do núcleo do JEV em worktrees limpas; sem ele os testes que chamam o núcleo falham por falta de `mongodb`) e `agents/lean/tests/test-claude-first.sh`.
