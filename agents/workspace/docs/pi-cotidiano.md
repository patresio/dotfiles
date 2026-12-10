# Pi cotidiano: configuração nativa

## Fatos comprovados

- O shell não seleciona um perfil paralelo; o Pi usa `~/.pi/agent` por padrão e limpa somente o override legado `~/.pi/agent-lean`. A configuração nativa versionada fica em [settings.json](../pi/settings.json). Pi instalado: 1.8.0. A ativação ainda aguarda a verificação segura das sessões Herdr; até lá, o runtime atual continua no perfil já carregado.
- [settings.json](../pi/settings.json) mantém quatro pacotes existentes: pi-9router-ext 0.2.4, pi-mcp-adapter 7.0.1, pi-rtk-optimizer 0.9.0 e pi-lens 4.5.3. O MCP nativo fica desligado para não duplicar o adapter. Na validação anterior do lean, Context7 estava bloqueado pela confiança do projeto; não alterei a confiança global.
- A configuração consolidada seleciona destructive-guard, herdr-agent-state, pi-rtk-optimizer e a extensão [workspace.ts](../pi/extensions/workspace.ts), que encaminha eventos ao [hook JEV existente](../jev/hook.ts). Roteador por prompt, context-manager, pi-review, subagents, herdsman e worktrunk não são carregados automaticamente; permanecem preservados no backup do diretório anterior.
- A descoberta nativa de skills lê `~/.agents/skills`, `<agent-dir>/skills`, `.agents/skills` e `.pi/skills`, respeitando a confiança do projeto. A exclusão global `!**` foi removida de [settings.json](../pi/settings.json). O Pi apresenta nome/descrição e lê o corpo só quando necessário. `/skill:nome` continua disponível. Duplicidades e frontmatter inválido aparecem como diagnósticos do carregador; não copie as skills para outra árvore.
- A fonte compartilhada contém 14 skills; [open-code-review-delegate](../../skills/open-code-review-delegate/SKILL.md) foi adicionada e ligada aos diretórios de skills usados pelos runtimes. O Pi carrega a mudança em uma nova sessão; a invocação é por demanda e não chama modelo automaticamente.
- A auditoria do carregador neste checkout encontrou os AGENTS global e do repositório, sem SYSTEM substituto. [APPEND_SYSTEM.md](../pi/APPEND_SYSTEM.md) acrescenta somente o procedimento diário. Arquivos locais e políticas do projeto continuam prevalecendo conforme o runtime.
- [workspace.ts](../pi/extensions/workspace.ts) não chama `UserPromptSubmit`: não classifica cada prompt nem troca o modelo automaticamente. Remove chamadas SHADOW sem efeito, preserva decisões ACTIVE e guards determinísticos. Eventos paralelos são serializados para preservar o estado da demanda.
- A [política vigente](../AGENTS.md) autoriza Pi/Codex interativo com registro, evidências e gate; LangGraph é opcional. Revisão independente, publicação e integração continuam sujeitas à mesma política.
- No executor headless do LangGraph, Pi roda em bubblewrap com o checkout como única árvore gravável, diretórios pessoais/dados ocultos, ambiente filtrado, configuração temporária mínima do 9Router e uma allowlist de ferramentas de arquivo sem Bash nem MCP. A extensão `orchestrator-guard.ts` ainda bloqueia caminhos fora do repositório, inclusive symlinks. O modo interativo normal não recebe essa restrição; evidências são executadas pelo adaptador JEV.
- A causa da interrupção reportada não era compactação automática desabilitada: a configuração carregada tinha `compaction.enabled=true`, reserva 16384 e retenção 12000. O código anterior de [workspace.ts](../pi/extensions/workspace.ts) emitia ao atingir 75% “finalize a demanda, faça /compact ou abra /new”, mas não criava checkpoint de continuidade nem solicitava outra chamada quando uma resposta final deixava trabalho autorizado. O gate de settle só continuava nas intervenções JEV limitadas por `stopBlocks`. O Pi 1.8.0 inclui docs locais `docs/compaction.md` e `docs/extensions.md`: auto compacta antes da próxima resposta, recupera overflow/`length` uma vez, e disponibiliza `session_before_compact`, `session_compact`, `session_compact_failed`, `agent_end` e `agent_before_settle`.
- As APIs usadas na extensão foram conferidas nos tipos instalados em `@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts`. `agent_before_settle` permite adicionar uma mensagem e solicitar uma próxima requisição; compactação nativa já agenda seu próprio retry, por isso a extensão não cria outro retry em `session_compact`.
- `~/.pi/agent/settings.json` (configuração efetiva consultada) tinha `compaction.enabled=true`, `reserveTokens=16384`, `keepRecentTokens=12000`, provider padrão `9router`, modelo `DEV` e thinking `low`. Não foi encontrado `.pi/settings.json` do projeto no checkout do dotfiles durante esta investigação.
- `pi --list-models 9router` foi consultado neste host: as janelas reportadas de cada candidato atual dos quatro combos principais não são menores que 128k, e as saídas máximas dos aliases não excedem as dos candidatos listados. A extensão 9Router 0.2.4 tem `after_provider_response` e registra headers de roteamento em `9router-last-route`; a extensão workspace agora usa esse dado e consulta o registro do Pi para aplicar apenas limites menores conhecidos à sessão atual.
- Herdr 0.9.5 oferece sessões nomeadas persistentes com `attach`, `stop` e `delete`, e o servidor estava ativo sem agentes Herdr executando durante a investigação. As APIs instaladas do Pi só expõem `newSession` dentro de contexto de comando iniciado pelo usuário; hooks de execução não recebem esse método. Não foi adicionado supervisor paralelo nem rotação automática por comando slash. Renovação fica pendente até existir API de host suportada para preservar e reatar a sessão com segurança.

## Extensões e capacidades

| Componente | Classificação | Uso e limite |
|---|---|---|
| 9Router (`pi-9router-ext`) | Essencial e ativo | Descobre os cinco combos Pi; a configuração consolidada inicia em DEV. As rotas Free vêm primeiro e Codex/Grok são fallbacks de assinatura nos combos de tarefa; Claude fica no fim das cadeias avançadas e segue inativo até renovação/validação. `pi-memory` não usa fallback de assinatura. |
| workspace/JEV | Essencial e ativo | `/demand`, hooks, `/profile`, telemetria, `/knowledge` e gate. `/profile PI-MEMORY` escolhe o combo econômico para síntese após retrieval; `/knowledge` em si permanece determinístico. A política só aplica gates quando o repositório está cadastrado. |
| RTK optimizer | Essencial e ativo | Reescreve comandos e compacta resultados localmente; não chama modelo. Saída truncada no limite configurado de 24k caracteres. |
| Pi Lens | Essencial e ativo | Read guard ativo; contexto, testes e análises de duplicação/ciclos/código morto automáticos desligados; ferramentas situacionais são lazy. |
| Skills | Disponível sob demanda | Nome/descrição no catálogo; corpo carregado quando a skill é usada. Compartilhadas e `.agents/skills` do projeto seguem a descoberta nativa. |
| MCP Adapter | Disponível sob demanda | MCP nativo desligado para evitar duplicação. Context7 do projeto exige confiança; não liberei confiança global. |
| CRG | Disponível sob demanda | `crg-sync`/graph-investigation são explícitos; não rodam em cada prompt. Uma sincronização do checkout atual confirmou o CLI. |
| Second Brain | Disponível sob demanda | `/knowledge` chama retrieval determinístico de docs locais; a saída foi limitada a 6k caracteres. Não carrega banco ou resumo generativo paralelo. |
| Delegação/revisão | Disponível sob demanda | `team-delegate` e `herdr-delegate` continuam instalados; nenhum worker se abre sozinho. `REVIEW` não substitui revisor independente. |
| Open Code Review | Disponível sob demanda | Skill `open-code-review-delegate` usa `ocr delegate preview/rule` para selecionar arquivos e regras; o modelo do Pi executa a revisão. Não configura provider próprio nem faz chamada de LLM pelo CLI. |
| Compactação nativa | Essencial e ativo | Única estratégia: reserva 16.384 tokens, mantém 12.000 recentes. `context-manager` não está carregado. |
| Plugins do perfil anterior | Preservados sem carga automática | context-manager, pi-review, worktrunk e SearXNG permanecem no backup (pi-subagents está habilitado desde a WS-003; pi-herdsman foi removido na WS-005) do diretório anterior. Nolo permanece disponível com default `off`. |
| OpenCode Free | Incompatível com o cliente Pi | Removido das composições, do ciclo nativo e do provider/seletor 9Router por restrição do provedor ao cliente original. |

`APPEND_SYSTEM.md` foi reduzido ao procedimento específico do Pi; AGENTS.md continua sendo a fonte das regras globais de segurança e entrega. O smoke de inicialização confirmou `DEV` com thinking `low`; a extensão e as ferramentas estão prontas no perfil, mas este host não tem checkout FutAnalytic registrado para validar os hooks de projeto.

## Uso diário

Para revisar a mudança atual com a skill `open-code-review-delegate`, peça “Use Open Code Review para revisar minhas mudanças”. O CLI `ocr` precisa estar instalado (`npm install -g @alibaba-group/open-code-review@1.14.9`); a integração validada usa delegação, sem `ocr config provider/model`. A seleção de arquivos e regras é determinística; a leitura e análise usam o modelo ativo do agente, com seu consumo normal. A revisão não substitui `jev-decide deliver` nem o recibo de revisor independente exigido pela política.

```bash
cd /pasta/oficial/do/projeto
pi
```

O registro automático da demanda a partir da linguagem natural ainda não está homologado. Na versão atual, descreva objetivo, critérios verificáveis e escopo; use `/demand objetivo | aceite 1;aceite 2 | app/,tests/` quando a extensão solicitar o registro. A extensão mantém o vínculo entre demanda, sessão nativa e worktree e expõe `PI_WORKSPACE_TASK_ID` aos comandos filhos. Use `--session "$PI_WORKSPACE_TASK_ID"` nos comandos JEV executados pelo agente.

O projeto precisa estar habilitado: `jev-decide status` deve mostrar `projectMatched: true`; `jev-decide enroll /caminho/da/worktree` habilita o projeto uma vez. A extensão avisa quando os hooks não estão habilitados. Não assume que uma worktree fora do prefixo cadastrado herda a política. A política privada de publicação permanece no mecanismo existente; esta extensão não implementa publicação.

Para investigar relações entre símbolos, carregue `graph-investigation`, execute `crg-sync --repo /caminho/da/worktree` e consulte o CLI do CRG. Não há nova camada de MCP ou atualização obrigatória do grafo em toda sessão. Para conhecimento, `/knowledge pergunta` usa a recuperação determinística existente em `docs/`, `second-brain/` e `agents/workspace/docs/`, com trechos originais limitados e deduplicados por demanda. O agente pode executar `jev-decide retrieve --strategy det --session "$PI_WORKSPACE_TASK_ID" --task 'pergunta'`. Conhecimento fora dessas pastas continua acessível por busca explícita. O índice e o chunking são os mesmos do JEV.

Implemente e valide com o teste da área afetada:

```bash
jev-decide evidence --session "$PI_WORKSPACE_TASK_ID" --cmd 'node --test caminho/do/teste.mjs'
jev-decide deliver --session "$PI_WORKSPACE_TASK_ID"
```

`/deliver` é o atalho do usuário para o mesmo gate. Saída `accept` autoriza declarar aceite técnico; `incomplete` e `review_required` permanecem pendentes. O fim do agent loop também usa o Stop existente, com no máximo duas continuações de correção. Não cria uma revisão nova se a política não exigir. Mudanças de segurança exigem `team-delegate codex review --uncommitted` ou Grok com recibo válido para o diff.

Prefira uma demanda por sessão. Após aceite, `/new` abre contexto limpo. Para continuar a mesma demanda use `pi -c`, `pi -r` ou o ID exato em `pi --session ID`, sempre na worktree correspondente. A retomada lê o vínculo registrado na própria sessão. Faça handoff curto: resultado, evidência, arquivos e próxima ação. `/delegar` e os CLIs `herdr-delegate`/`team-delegate` ficam disponíveis sob demanda; não carregamos os coordenadores antigos.

`/tree` restaura o vínculo do ramo selecionado e libera a recuperação de trechos que podem ter saído do contexto. Forks recebem outro ID de demanda, inclusive na mesma worktree: registre critérios próprios antes de editar. O estado mutável JEV não é compartilhado com a sessão original. O aceite automático é registrado na sessão para sobreviver à retomada.

## Contexto e consumo

A compactação é nativa e automática, com reserva de 16384 tokens e 12000 recentes; `/compact` continua disponível como ação manual. A configuração global está em `~/.pi/agent/settings.json`; a versão do workspace está em [settings.json](../pi/settings.json), e um `.pi/settings.json` do projeto pode sobrescrevê-la. Pi 1.8.0 compacta antes da próxima resposta quando a projeção canônica cruza `contextWindow - reserveTokens`; overflow e resposta final truncada (`stopReason: length`) têm uma tentativa interna de compactar e repetir. Não há um segundo mecanismo de resumo. O context-manager anterior acrescenta armazenamento MongoDB, JEV e outra cadeia de modelos para resumir; não há evidência de benefício adicional nesta configuração, portanto continua desativado.

A extensão [workspace.ts](../pi/extensions/workspace.ts) persiste um checkpoint por ID JEV sob o `stateDir` do JEV, com escrita atômica e modo 0600. Ela grava o estado antes e depois da compactação nativa e retoma o mesmo contrato usando `agent_before_settle` quando uma resposta terminou, a demanda permanece ativa, não há mensagem aguardando, o usuário não pediu parada e os limites de continuidade ainda permitem outra tentativa. A continuação traz uma ação derivada do checkpoint. Não há teto por número de turnos nem por duração: a contagem de continuações é telemetria e, por padrão, uma demanda que continua produzindo progresso material segue por tempo indeterminado, atravessando compactações e delegações. Configuração (lida a cada uso, sem reiniciar):

| Variável | Padrão | Significado |
| --- | --- | --- |
| `PI_WORKSPACE_MAX_AUTO_CONTINUE_MS` | `0` | `0` = sem limite temporal; inteiro positivo = orçamento explícito em ms. Valor inválido equivale a `0`. Não há teto de 24 h. |
| `PI_WORKSPACE_MAX_STALLED_CONTINUES` | `0` | `0` = nunca estaciona por estagnação (padrão); inteiro positivo = limite opt-in de continuações seguidas sem progresso material. |
| `PI_WORKSPACE_MAX_COMPACTIONS_WITHOUT_PROGRESS` | `0` | `0` = nunca cancela compactação (padrão); inteiro positivo = limite opt-in tolerado antes de cancelar e estacionar. |

Por padrão a continuidade só para por: pedido do usuário, autorização obrigatória pendente, bloqueio JEV não resolvível, impedimento externo/limite real do provider, ACCEPT do JEV, ou limite que você mesmo configurou. A estagnação não para nada: a partir de 10 continuações sem progresso material a própria instrução de continuação ganha um aviso para mudar de abordagem.

Progresso material = nova edição, nova evidência válida para o diff atual, ou nova atividade de investigação **única**: arquivo/consulta/comando ainda não vistos, ou resultado novo de subagente/worker (`subagent`, `herdr`, `team-delegate`). Reler o mesmo arquivo, repetir o mesmo comando ou duplicar evidência não conta. As impressões digitais ficam no checkpoint (`activityKeys`, as 2000 atividades únicas mais recentes: uma repetição só passa despercebida após 2000 passos distintos, o que já é trabalho material). Ao estacionar, o motivo é gravado no checkpoint (`stopReason`, `blockers`) e no ledger (`demands.jsonl`, evento `continuation_limited`/`continuation_stopped`/`compaction_guard`) e o aviso o nomeia, com continuações, tempo decorrido, último progresso material e próxima ação: `EXECUTION_BUDGET_EXHAUSTED`, `NO_MATERIAL_PROGRESS`, `COMPACTION_WITHOUT_PROGRESS`, `USER_STOPPED`, `WAITING_AUTHORIZATION`, `EXTERNAL_BLOCKER`, `PROVIDER_LIMIT`, `JEV_NON_RESOLVABLE_BLOCK`. Uma demanda estacionada retoma pelo mesmo ID com uma nova instrução do usuário (ex.: "retome a demanda"), que reinicia as janelas dos guards (e a do orçamento de tempo, se foi ele). `pare`, `stop`, `pause`, `cancel` e equivalentes exatos interrompem a automação. Compactação e continuação não alteram o estado de aceite do JEV.

O aviso de contexto aparece a partir de 75% da janela reportada pelo modelo (fallback de 80 mil tokens se a janela não estiver disponível). Ele informa que o Pi administra a compactação e que o checkpoint foi gravado; não solicita `/compact` nem `/new`. Compactar abaixo desse patamar reseta o aviso, que só reaparece quando o contexto voltar ao limiar. O aviso é informativo, não um teto rígido.

### Limites do roteamento

O processo Pi identifica o modelo selecionado como `9router/DEV` (ou outro combo); a variável nativa `PI_MODEL` identifica o modelo selecionado no cliente, não o upstream escolhido dentro do router. Os combos e limites publicados ficam em [9router-catalogo-final.md](9router-catalogo-final.md). O catálogo ativo de `pi --list-models 9router` mostra os combos principais com janela de 128k; os candidatos atuais de FAST, DEV, REASON e REVIEW também têm janela reportada mínima de 128k. Os tetos de saída dos combos são 16k (64k em REVIEW), iguais ou menores que os limites mostrados para seus candidatos atuais. Isso valida a metadata contra o catálogo descoberto, não contra um SLA do provedor. A extensão 9Router instalada captura o upstream por header e registra a entrada `9router-last-route`. O workspace registra esse upstream e, se o modelo também estiver no registro com limites menores, reduz `contextWindow` e `maxTokens` do modelo ativo da sessão para o menor valor observado. Não troca o combo, não aumenta limites e não altera settings globais. Se o header ou a metadata do upstream estiverem indisponíveis, a janela efetiva permanece não verificável; a extensão não inventa limites.

Retries do agente: no máximo dois, espera máxima de 15 segundos; retries adicionais do provedor: zero. Cache warming fica desligado para evitar requisições entre demandas. RTK mantém a política existente de limite de saída e preservação de código/skills; não instalamos outro filtro. Codemode tem orçamento de descrição de 1500 tokens para operações agregadas.

O [perfil Lens](../pi/lens.json) mantém LSP, formatação, read guard e verificações de segurança existentes; desliga injeções automáticas, ampliação de leituras, testes a cada escrita e análises gerais de duplicação/ciclos/código morto. Os testes da demanda são executados explicitamente e registrados como evidência. Configuração local do projeto pode sobrepor esses valores. Um arquivo legado `~/.pi-lens/config.json` também tem precedência, se existir.

## Modelos do 9Router

O [settings.json](../pi/settings.json) inicia em `9router/DEV` e limita a seleção a FAST, DEV, REASON, REVIEW e `pi-memory`. `/profile PI-MEMORY` escolhe o combo econômico para sintetizar trechos recuperados pelo JEV; o próprio retrieval permanece determinístico. A extensão 9Router continua usando sua configuração privada existente em `~/.pi/agent/9router-config.json`; credenciais não são copiadas ou versionadas.

O contrato dos cinco perfis principais está em [model-profiles.example.json](../pi/model-profiles.example.json); composições, limites, quotas e pendências estão em [9router-catalogo-final.md](9router-catalogo-final.md). O padrão é `9router/DEV`, thinking `low`; Ctrl+P contém FAST, DEV, REASON, REVIEW e `pi-memory`. O instalador migra o catálogo privado para `~/.pi/agent/model-profiles.json` (0600), preservando o arquivo original no backup. `/profile <nome>` seleciona FAST, DEV, REASON, REVIEW ou PI-MEMORY. Os aliases legados do servidor permanecem preservados, mas não fazem parte da lista principal do Pi.

O catálogo registra contexto, saída, reasoning e tools conforme o endpoint e as provas específicas; limites publicados são metadados do router, não SLA do upstream. Não há teto monetário por combo no 9Router. FAST, DEV, REASON e REVIEW usam fallback sequencial com contas Free primeiro e quotas de assinatura Codex/Grok ao final; Claude só está nos dois perfis avançados e permanece inativo até renovação/validação. `pi-memory` usa Groq Free com fallback Cloudflare Free e não tem rota de assinatura.

## Telemetria por demanda

`/session` permanece a fonte nativa de contexto, tokens e custos da sessão. A extensão grava eventos em `${XDG_STATE_HOME:-~/.local/state}/pi/demands.jsonl`, arquivo 0600: ID da demanda, ID Pi, worktree, provider/model/API reportados, tokens de entrada/saída/cache disponíveis, falhas de respostas/ferramentas, contagem de compactações, crescimento do contexto e veredito/hash do gate. Não grava prompts, argumentos, conteúdo de arquivos nem saídas de ferramentas nesse arquivo. O checkpoint separado mantém apenas contrato, identidade do repositório/worktree, HEAD-base, progresso JEV, evidências, arquivos de referência, próxima ação e identidade da sessão; não copia o histórico conversacional nem credenciais.

```bash
node ~/dotfiles/agents/workspace/pi/usage.mjs          # agregado por demanda/worktree
node ~/dotfiles/agents/workspace/pi/usage.mjs ID       # uma demanda
```

O agregado informa o último veredito observado e seu hash, não substitui um gate fresco. `requests` conta respostas de assistant observadas, inclusive falhas reportadas; retries HTTP internos do 9Router não são visíveis. `failedResponses` e `toolFailures` são sinais de tentativas, não uma interpretação de quantas correções o agente fez. Cache ausente fica desconhecido, não zero medido. Custos nativos podem ser estimativas do catálogo. Se o 9Router só devolver o nome do combo, o upstream real continua desconhecido no cliente. Uso de compactação é contado; os totais completos de uso fora do loop devem ser consultados em `/session`. Sessões antigas não são reclassificadas retrospectivamente como demandas concluídas.

## Instalação e recuperação

```bash
# Execute na origem consolidada; --pi-only apenas prepara o plano:
agents/workspace/bin/workspace-install --pi-only
# A ativação, após encerrar as sessões antigas, é coordenada para os executores:
agents/workspace/bin/workspace-install --activate --sessions-closed
# Reinicie o Pi para recarregar configuração, recursos e política.
node --test ~/dotfiles/agents/workspace/tests/pi-workspace.test.mjs
~/dotfiles/agents/pi/extensions/node_modules/.bin/tsc -p ~/dotfiles/agents/workspace/pi/tsconfig.json
```

A ativação guarda os destinos anteriores e liga settings, política, APPEND_SYSTEM, extensão workspace e perfil Lens à origem consolidada. O plano não altera arquivos reais. Os pacotes já instalados são reutilizados por caminho local; uma máquina nova precisa instalá-los antes. O histórico compartilhado e as configurações privadas são preservados. Para rollback, use o backup emitido por `workspace-install --activate` com `workspace-install --rollback` após verificar as sessões.

## Pendências

- Abrir Pi a partir da worktree FutAnalytic cadastrada no JEV. Nenhum checkout FutAnalytic ou entrada de projeto com esse nome foi encontrado neste host durante a consolidação; o RPC de smoke foi feito no dotfiles e corretamente informou que os gates não estavam habilitados para esse repositório.
- Ao abrir o checkout FutAnalytic, confirmar `jev-decide status`; se não estiver cadastrado, seguir o procedimento de enrollment autorizado no guia operacional antes da primeira demanda.
- A configuração consolidada oferece cinco perfis Pi (FAST, DEV, REASON, REVIEW, PI-MEMORY). O catálogo inclui histórico de provas por modelo; esta manutenção não repetiu inferências nem realizou homologação extensa dos provedores.
- O registro anterior das falhas de baseline é histórico. O estado consolidado e a validação atual estão em [WS-002](ws-002.md).

## Uso diário: só `pi`

Dentro de qualquer repositório, rode `pi` e descreva a demanda. Sem comandos extras: a sessão abre em yolo (`full`; `/yolo` alterna; `.pi/nolo.json` do projeto sobrepõe), registra a demanda no JEV, decide sozinha entre executar direto ou coordenar workers (`subagent` síncrono ou `herdr-delegate`) e fecha com `jev-decide deliver`. `/orquestrar <demanda>` é apenas um complemento para forçar a orquestração. Operações destrutivas continuam sob `destructive-guard.ts`; revisão independente (`team-delegate`) é exigida em segurança, autorização, tenant e schema.
