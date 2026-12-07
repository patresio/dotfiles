# Pi cotidiano: perfil agent-lean

## Fatos comprovados

- O shell seleciona `~/.pi/agent-lean` em `shell/zsh/zshenv.zsh`. A instalação efetiva auditada em 2026-12-06 é Pi 1.7.0. O perfil anterior em `~/.pi/agent` e a release anterior permanecem preservados.
- [settings.json](../pi/settings.json) carrega quatro pacotes já instalados: pi-9router-ext 0.2.4, pi-mcp-adapter 7.0.1, pi-rtk-optimizer 0.9.0 e pi-lens 4.5.3. O MCP nativo fica desligado para evitar dois adaptadores. O adapter disponibiliza servidores sob demanda; configuração encontrada nesta máquina: Vikunja global e Context7 neste projeto. Presença na configuração não comprova conexão ou uso.
- As extensões locais preexistentes de `agent-lean` incluem o destructive-guard e o estado do Herdr; a extensão [workspace.ts](../pi/extensions/workspace.ts) conecta os eventos Pi ao [hook JEV existente](../jev/hook.ts). O roteador por prompt, context-manager, pi-review, subagents, herdsman e worktrunk do perfil anterior não são carregados por este perfil. Nenhum worker é aberto automaticamente.
- A descoberta nativa de skills lê `~/.agents/skills`, `<agent-dir>/skills`, `.agents/skills` e `.pi/skills`, respeitando a confiança do projeto. A exclusão global `!**` foi removida de [settings.json](../pi/settings.json). O Pi apresenta nome/descrição e lê o corpo só quando necessário. `/skill:nome` continua disponível. Duplicidades e frontmatter inválido aparecem como diagnósticos do carregador; não copie as skills para outra árvore.
- O carregador nativo confirmou 13 skills compartilhadas sem diagnósticos após corrigir a descrição YAML de [playwright-cli](../../skills/playwright-cli/SKILL.md). Apenas esse link compartilhado foi direcionado ao checkout corrigido; a cópia da release anterior não foi editada.
- A auditoria do carregador neste checkout encontrou os AGENTS global e do repositório, sem SYSTEM substituto. [APPEND_SYSTEM.md](../pi/APPEND_SYSTEM.md) acrescenta somente o procedimento diário. Arquivos locais e políticas do projeto continuam prevalecendo conforme o runtime.
- [workspace.ts](../pi/extensions/workspace.ts) não chama `UserPromptSubmit`: não classifica cada prompt nem troca o modelo automaticamente. Remove chamadas SHADOW sem efeito, preserva decisões ACTIVE e guards determinísticos. Eventos paralelos são serializados para preservar o estado da demanda.
- A [política vigente](../AGENTS.md) autoriza Pi/Codex interativo com registro, evidências e gate; LangGraph é opcional. Revisão independente, publicação e integração continuam sujeitas à mesma política.

## Uso diário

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

Um aviso único por ciclo de compactação aparece a partir de 60 mil tokens de contexto. É um aviso de consumo, não um teto rígido. Uma janela anunciada de 1 milhão não vira orçamento de trabalho. As capacidades e os limites do modelo descoberto continuam governando a compactação real.

Retries do agente: no máximo dois, espera máxima de 15 segundos; retries adicionais do provedor: zero. Cache warming fica desligado para evitar requisições entre demandas. RTK mantém a política existente de limite de saída e preservação de código/skills; não instalamos outro filtro. Codemode tem orçamento de descrição de 1500 tokens para operações agregadas.

O [perfil Lens](../pi/lens.json) mantém LSP, formatação, read guard e verificações de segurança existentes; desliga injeções automáticas, ampliação de leituras, testes a cada escrita e análises gerais de duplicação/ciclos/código morto. Os testes da demanda são executados explicitamente e registrados como evidência. Configuração local do projeto pode sobrepor esses valores. Um arquivo legado `~/.pi-lens/config.json` também tem precedência, se existir.

## Modelos do 9Router

O modelo inicial e a lista de modelos anteriores em [settings.json](../pi/settings.json) foram preservados provisoriamente. Não representam homologação nem a seleção definitiva DEV. A extensão 9Router continua usando sua configuração privada existente em `~/.pi/agent/9router-config.json`, mesmo no perfil enxuto; credenciais não são copiadas ou versionadas.

O contrato dos seis perfis está em [model-profiles.example.json](../pi/model-profiles.example.json), sem IDs inventados. Após receber o catálogo validado, crie `~/.pi/agent-lean/model-profiles.json`, com `version: 1`, `validated: true` e cada perfil no formato `{"provider":"9router","model":"ID_VALIDADO","thinking":"off"}`. `thinking` deve refletir a capacidade comprovada. `/profile DEV` chama a seleção nativa do Pi; `/model` e Ctrl+P continuam disponíveis, sem roteamento adicional por request.

Antes de marcar o catálogo validado, confirme contexto, saída, reasoning, tool calling, streaming, cache e metadados reais do combo. O cliente verifica presença do modelo, limites positivos e compatibilidade de reasoning declarada no registro; não homologa capacidades do servidor. O toggle global de reasoning do pi-9router-ext não prova suporte de cada modelo. Contexto/saída inferidos pelo adapter e custos zerados não são evidência de capacidade nem gratuidade. Não sobrescrevemos esses dados com suposições.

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

- Receber o catálogo validado do 9Router, preencher os seis perfis e selecionar DEV como padrão pelos mecanismos nativos.
- Após o catálogo, executar uma melhoria pequena e delimitada no FutAnalytic e observar o consumo até o gate, sem benchmark ou nova investigação do servidor.
- Validação local sem provedor comprova carregamento, contratos, guards e persistência; não comprova inferência ou custos reais do catálogo futuro.
- O registro anterior das falhas de baseline é histórico. O estado consolidado e a validação atual estão em [WS-002](ws-002.md).
