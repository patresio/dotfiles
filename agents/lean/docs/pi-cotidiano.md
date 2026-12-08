# Pi cotidiano: perfil agent-lean

## Fatos comprovados

- O shell seleciona `~/.pi/agent-lean` em `shell/zsh/zshenv.zsh`. O binário instalado reporta Pi 1.8.0 (a solicitação citava 1.7.0); não fiz downgrade nem troquei a release instalada. O perfil anterior em `~/.pi/agent` e sua configuração foram preservados.
- [settings.json](../pi/settings.json) carrega quatro pacotes existentes: pi-9router-ext 0.2.4, pi-mcp-adapter 7.0.1, pi-rtk-optimizer 0.9.0 e pi-lens 4.5.3. O MCP nativo fica desligado para não duplicar o adapter. No RPC de verificação, o adapter informou um servidor habilitado e Context7 bloqueado pela confiança do projeto; `pi mcp list` não encontrou configuração MCP no diretório `agent-lean`. Não alterei a confiança global.
- As extensões locais ativas incluem destructive-guard, herdr-agent-state, pi-rtk-optimizer e a extensão [workspace.ts](../pi/extensions/workspace.ts), agora ligada ao perfil `agent-lean`; ela encaminha eventos ao [hook JEV existente](../jev/hook.ts). O roteador por prompt, context-manager, pi-review, subagents, herdsman e worktrunk do perfil anterior não são carregados. Os backups e configurações do perfil anterior permanecem no lugar.
- A descoberta nativa de skills lê `~/.agents/skills`, `<agent-dir>/skills`, `.agents/skills` e `.pi/skills`, respeitando a confiança do projeto. A exclusão global `!**` foi removida de [settings.json](../pi/settings.json). O Pi apresenta nome/descrição e lê o corpo só quando necessário. `/skill:nome` continua disponível. Duplicidades e frontmatter inválido aparecem como diagnósticos do carregador; não copie as skills para outra árvore.
- A fonte compartilhada contém 14 skills; [open-code-review-delegate](../../skills/open-code-review-delegate/SKILL.md) foi adicionada e ligada aos diretórios de skills usados pelos runtimes. O Pi carrega a mudança em uma nova sessão; a invocação é por demanda e não chama modelo automaticamente.
- A auditoria do carregador neste checkout encontrou os AGENTS global e do repositório, sem SYSTEM substituto. [APPEND_SYSTEM.md](../pi/APPEND_SYSTEM.md) acrescenta somente o procedimento diário. Arquivos locais e políticas do projeto continuam prevalecendo conforme o runtime.
- [workspace.ts](../pi/extensions/workspace.ts) não chama `UserPromptSubmit`: não classifica cada prompt nem troca o modelo automaticamente. Remove chamadas SHADOW sem efeito, preserva decisões ACTIVE e guards determinísticos. Eventos paralelos são serializados para preservar o estado da demanda.
- A [política vigente](../AGENTS.md) autoriza Pi/Codex interativo com registro, evidências e gate; LangGraph é opcional. Revisão independente, publicação e integração continuam sujeitas à mesma política.

## Extensões e capacidades

| Componente | Classificação | Uso e limite |
|---|---|---|
| 9Router (`pi-9router-ext`) | Essencial e ativo | Descobre os cinco combos Pi; `agent-lean` inicia em DEV. As rotas Free vêm primeiro e Codex/Grok são fallbacks de assinatura nos combos de tarefa; Claude fica no fim das cadeias avançadas e segue inativo até renovação/validação. `pi-memory` não usa fallback de assinatura. |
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
| Plugins do perfil anterior | Redundantes/inativos no lean | context-manager, pi-review, pi-subagents, pi-herdsman, worktrunk, Nolo e SearXNG permanecem preservados em `~/.pi/agent`, sem carga no `agent-lean`. |
| OpenCode Free | Incompatível com o cliente Pi | Removido das composições, do ciclo nativo e do provider/seletor 9Router por restrição do provedor ao cliente original. |

`APPEND_SYSTEM.md` foi reduzido ao procedimento específico do Pi; AGENTS.md continua sendo a fonte das regras globais de segurança e entrega. O smoke de inicialização confirmou `DEV` com thinking `low`; a extensão e as ferramentas estão prontas no perfil, mas este host não tem checkout FutAnalytic registrado para validar os hooks de projeto.

## Uso diário

Para revisar a mudança atual com a skill `open-code-review-delegate`, peça “Use Open Code Review para revisar minhas mudanças”. O CLI `ocr` precisa estar instalado (`npm install -g @alibaba-group/open-code-review@1.14.9`); a integração validada usa delegação, sem `ocr config provider/model`. A seleção de arquivos e regras é determinística; a leitura e análise usam o modelo ativo do agente, com seu consumo normal. A revisão não substitui `jev-decide deliver` nem o recibo de revisor independente exigido pela política.

```bash
cd /caminho/da/worktree
pi --name "nome-da-demanda"
```

Comece com objetivo, critérios verificáveis e escopo. O agente registra uma vez com `jev-decide task`; o usuário pode usar `/demand objetivo | aceite 1;aceite 2 | app/,tests/`. `/demand` mostra o ID. A extensão mantém o vínculo entre demanda, sessão nativa e worktree e expõe `PI_WORKSPACE_TASK_ID` aos comandos filhos. Use `--session "$PI_WORKSPACE_TASK_ID"` nos comandos JEV executados pelo agente.

O projeto precisa estar habilitado: `jev-decide status` deve mostrar `projectMatched: true`; `jev-decide enroll /caminho/da/worktree` habilita o projeto uma vez. A extensão avisa quando os hooks não estão habilitados. Não assume que uma worktree fora do prefixo cadastrado herda a política. A política privada de publicação permanece no mecanismo existente; esta extensão não implementa publicação.

Para investigar relações entre símbolos, carregue `graph-investigation`, execute `crg-sync --repo /caminho/da/worktree` e consulte o CLI do CRG. Não há nova camada de MCP ou atualização obrigatória do grafo em toda sessão. Para conhecimento, `/knowledge pergunta` usa a recuperação determinística existente em `docs/`, `second-brain/` e `agents/lean/docs/`, com trechos originais limitados e deduplicados por demanda. O agente pode executar `jev-decide retrieve --strategy det --session "$PI_WORKSPACE_TASK_ID" --task 'pergunta'`. Conhecimento fora dessas pastas continua acessível por busca explícita. O índice e o chunking são os mesmos do JEV.

Implemente e valide com o teste da área afetada:

```bash
jev-decide evidence --session "$PI_WORKSPACE_TASK_ID" --cmd 'node --test caminho/do/teste.mjs'
jev-decide deliver --session "$PI_WORKSPACE_TASK_ID"
```

`/deliver` é o atalho do usuário para o mesmo gate. Saída `accept` autoriza declarar aceite técnico; `incomplete` e `review_required` permanecem pendentes. O fim do agent loop também usa o Stop existente, com no máximo duas continuações de correção. Não cria uma revisão nova se a política não exigir. Mudanças de segurança exigem `team-delegate codex review --uncommitted` ou Grok com recibo válido para o diff.

Prefira uma demanda por sessão. Após aceite, `/new` abre contexto limpo. Para continuar a mesma demanda use `pi -c`, `pi -r` ou o ID exato em `pi --session ID`, sempre na worktree correspondente. A retomada lê o vínculo registrado na própria sessão. Faça handoff curto: resultado, evidência, arquivos e próxima ação. `/delegar` e os CLIs `herdr-delegate`/`team-delegate` ficam disponíveis sob demanda; não carregamos os coordenadores antigos.

`/tree` restaura o vínculo do ramo selecionado e libera a recuperação de trechos que podem ter saído do contexto. Forks recebem outro ID de demanda, inclusive na mesma worktree: registre critérios próprios antes de editar. O estado mutável JEV não é compartilhado com a sessão original. O aceite automático é registrado na sessão para sobreviver à retomada.

## Contexto e consumo

A compactação é nativa, automática, com reserva de 16384 tokens e 12000 recentes; `/compact` continua disponível. Não há um segundo mecanismo de resumo ou fallback de modelos. O context-manager anterior acrescenta armazenamento MongoDB, JEV e outra cadeia de modelos para resumir; não há evidência de benefício adicional nesta configuração. A recuperação seletiva já existe no JEV e a telemetria local cobre a observação necessária, portanto ele permanece desativado, sem exclusão de dados.

O aviso de contexto aparece a partir de 75% da janela reportada pelo modelo (fallback de 80 mil tokens se a janela não estiver disponível). Compactar abaixo desse patamar não dispara o aviso de novo; ele só reaparece se o contexto crescer novamente até o limiar. É um aviso de consumo, não um teto rígido. A compactação nativa continua governando a redução automática do contexto.

Retries do agente: no máximo dois, espera máxima de 15 segundos; retries adicionais do provedor: zero. Cache warming fica desligado para evitar requisições entre demandas. RTK mantém a política existente de limite de saída e preservação de código/skills; não instalamos outro filtro. Codemode tem orçamento de descrição de 1500 tokens para operações agregadas.

O [perfil Lens](../pi/lens.json) mantém LSP, formatação, read guard e verificações de segurança existentes; desliga injeções automáticas, ampliação de leituras, testes a cada escrita e análises gerais de duplicação/ciclos/código morto. Os testes da demanda são executados explicitamente e registrados como evidência. Configuração local do projeto pode sobrepor esses valores. Um arquivo legado `~/.pi-lens/config.json` também tem precedência, se existir.

## Modelos do 9Router

No perfil `agent-lean`, [settings.json](../pi/settings.json) inicia em `9router/DEV` e limita a seleção a FAST, DEV, REASON, REVIEW e `pi-memory`. `/profile PI-MEMORY` escolhe o combo econômico para sintetizar trechos recuperados pelo JEV; o próprio retrieval permanece determinístico. A extensão 9Router continua usando sua configuração privada existente em `~/.pi/agent/9router-config.json`; credenciais não são copiadas ou versionadas.

O contrato dos cinco perfis principais está em [model-profiles.example.json](../pi/model-profiles.example.json); composições, limites, quotas e pendências estão em [9router-catalogo-final.md](9router-catalogo-final.md). O padrão é `9router/DEV`, thinking `low`; Ctrl+P contém FAST, DEV, REASON, REVIEW e `pi-memory`. O catálogo privado ativo fica em `~/.pi/agent-lean/model-profiles.json` (0600). `/profile <nome>` seleciona FAST, DEV, REASON, REVIEW ou PI-MEMORY. Os aliases legados do servidor permanecem preservados, mas não fazem parte da lista principal do Pi.

O catálogo registra contexto, saída, reasoning e tools conforme o endpoint e as provas específicas; limites publicados são metadados do router, não SLA do upstream. Não há teto monetário por combo no 9Router. FAST, DEV, REASON e REVIEW usam fallback sequencial com contas Free primeiro e quotas de assinatura Codex/Grok ao final; Claude só está nos dois perfis avançados e permanece inativo até renovação/validação. `pi-memory` usa Groq Free com fallback Cloudflare Free e não tem rota de assinatura.

## Telemetria por demanda

`/session` permanece a fonte nativa de contexto, tokens e custos da sessão. A extensão grava eventos em `${XDG_STATE_HOME:-~/.local/state}/pi/demands.jsonl`, arquivo 0600: ID da demanda, ID Pi, worktree, provider/model/API reportados, tokens de entrada/saída/cache disponíveis, falhas de respostas/ferramentas, contagem de compactações, crescimento do contexto e veredito/hash do gate. Não grava prompts, argumentos, conteúdo de arquivos nem saídas de ferramentas nesse arquivo.

```bash
node ~/dotfiles/agents/lean/pi/usage.mjs          # agregado por demanda/worktree
node ~/dotfiles/agents/lean/pi/usage.mjs ID       # uma demanda
```

O agregado informa o último veredito observado e seu hash, não substitui um gate fresco. `requests` conta respostas de assistant observadas, inclusive falhas reportadas; retries HTTP internos do 9Router não são visíveis. `failedResponses` e `toolFailures` são sinais de tentativas, não uma interpretação de quantas correções o agente fez. Cache ausente fica desconhecido, não zero medido. Custos nativos podem ser estimativas do catálogo. Se o 9Router só devolver o nome do combo, o upstream real continua desconhecido no cliente. Uso de compactação é contado; os totais completos de uso fora do loop devem ser consultados em `/session`. Sessões antigas não são reclassificadas retrospectivamente como demandas concluídas.

## Instalação e recuperação

```bash
# Execute na origem consolidada; --pi-only apenas prepara o plano:
agents/lean/bin/lean-install --pi-only
# A ativação, após encerrar as sessões antigas, é coordenada para os executores:
agents/lean/bin/lean-install --activate --sessions-closed
# Reinicie o Pi para recarregar configuração, recursos e política.
node --test ~/dotfiles/agents/lean/tests/pi-workspace.test.mjs
~/dotfiles/agents/pi/extensions/node_modules/.bin/tsc -p ~/dotfiles/agents/lean/pi/tsconfig.json
```

A ativação guarda os destinos anteriores e liga settings, política, APPEND_SYSTEM, extensão workspace e perfil Lens à origem consolidada. O plano não altera arquivos reais. Os pacotes já instalados são reutilizados por caminho local; uma máquina nova precisa instalá-los antes. O histórico compartilhado e as configurações privadas não são alterados. Para desativar somente a integração, retire `workspace.ts` da lista `extensions`; os gates obrigatórios continuam sendo responsabilidade do executor e da política. Para voltar ao perfil anterior explicitamente, use `PI_CODING_AGENT_DIR=~/.pi/agent pi`.

## Pendências

- Abrir Pi a partir da worktree FutAnalytic cadastrada no JEV. Nenhum checkout FutAnalytic ou entrada de projeto com esse nome foi encontrado neste host durante a consolidação; o RPC de smoke foi feito no dotfiles e corretamente informou que os gates não estavam habilitados para esse repositório.
- Ao abrir o checkout FutAnalytic, confirmar `jev-decide status`; se não estiver cadastrado, seguir o procedimento de enrollment autorizado no guia operacional antes da primeira demanda.
- A configuração atual oferece cinco perfis Pi (FAST, DEV, REASON, REVIEW, PI-MEMORY). O catálogo inclui histórico de provas por modelo; esta alteração não repetiu inferências nem realizou homologação extensa dos provedores.
- O registro anterior das falhas de baseline é histórico. O estado consolidado e a validação atual estão em [WS-002](ws-002.md).
