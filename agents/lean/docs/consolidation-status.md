# Consolidação do workspace global

Registro público sanitizado da continuação de 2026-12-05. O checkout original, o staging do usuário, a candidata anterior e as evidências originais permanecem no backup privado. Nenhum benchmark concluído foi repetido.

## Concluído antes da retomada

Os commits existentes já forneciam JEV, hooks para os três agentes, skills compartilhadas, CRG, gate de entrega com recibos, LangGraph, SQLite, backup restaurável e política privada por projeto. A candidata rc.2 acrescentou publicação, acompanhamento persistente de CI, aprovação por SHA, decisão do proprietário e seguimento do Second Brain. Uma implementação com Claude Code já havia passado por correção, testes e integração real no repositório descartável A.

## Correções da continuação

- Recuperação do estado da worktree rc.2 e das demandas pendentes sem substituir o WIP original.
- Documentação com validação pelo executável da candidata, ADR em português/inglês, índice de ADR e recusa de escopo vazio.
- Seguimento com ID determinístico reconciliado após interrupção, inclusive quando o CLI gera o ID e quando a retomada ocorre por `tick`.
- Identidade exata do host e remoto de push; origem, número, alvo e SHA do PR conferidos também na reconciliação e confirmação de um merge já realizado.
- Aprovação obrigatória para alvos de promoção, independente da omissão desse campo no overlay; árvore limpa e HEAD validado antes da publicação.
- Revisão com achados bloqueantes volta para correção; resultado `FAIL` não emite recibo. Falha ou ausência de resultado comprovado termina pendente.
- Todos os caminhos continuam visíveis ao piso determinístico quando o conteúdo enviado ao julgador é limitado.
- Hash de links novos inclui seu destino; revisão não quebra ao encontrar link para diretório.
- Backup global funciona a partir de outro checkout, inclusive com destinos relativos, e falha se não conseguir incluir um arquivo. Overlays privados incluídos no backup. Dados históricos foram sanitizados para a cópia publicável; gabaritos originais permanecem privados e os avaliadores aceitam `--spec` local.
- Testes de instalação sem clone de dependências; testes de integração com projetos sintéticos e HOME isolado. Arquivos gerados localmente são diferenciados de dependências versionadas.

## Evidências

| Fluxo | Evidência | Limite |
|---|---|---|
| Entrega e gate em dois projetos | Homologação anterior preservada em `delivery-homologation.md` | Não reexecutada |
| Correção, revisão crítica e retomada SQLite | Homologação anterior e testes do grafo | Testes de grafo usam adaptadores simulados; a queda de processo é real |
| Implementação e integração no projeto A | Execução anterior com Claude e GitHub reais | Não repetida |
| ADR proposto e handoff no projeto A | Novo PR integrado, CI verde e confirmação remota | GitHub e JEV reais; executor desta rodada é uma fixture determinística explícita |
| Falha de CI no projeto B | Falha controlada, correção do código, segundo commit no mesmo PR e CI verde | GitHub e JEV reais; executor desta rodada é uma fixture determinística explícita |
| Merge não autorizado no projeto B | Execução estacionada em `awaiting_approval`, sem merge | Não foi concedida aprovação para contornar o bloqueio |
| Backup e restauração | SHA256, bundle, integridade SQLite e overlay restaurado idêntico | Credenciais de login não são copiadas; MongoDB só entra quando a ferramenta e URI estão disponíveis |

Os identificadores de execução, remotos, SHAs e logs integrais ficam em `~/.config/lean/homologation/` e no estado JEV privado. O custo do executor simulado é zero por construção; não representa uma medição de custo de geração.

## Verificações e limites

A suíte do perfil enxuto foi registrada por `jev-decide evidence`; o resumo e o hash do diff ficam na tarefa de continuação. O checklist de shell teve 53 verificações aprovadas; sintaxe Zsh, dry-run do instalador e verificação de credenciais foram executados. As 61 suítes do repositório foram reconciliadas usando as evidências já concluídas e repetindo apenas os testes corrigidos. Consulte o resumo de entrega para os resultados finais e eventuais restrições do ambiente instalado.

O executor do CLI continua sendo Claude Code: a quota semanal impediu uma nova geração headless com ele. Os testes determinísticos de integração não são apresentados como novas sessões autônomas de Claude, Codex ou Grok. O recuperador documental segue opt-in, e os limites históricos de Stop no Codex/Grok e aliases no CRG permanecem explícitos.

## Release e publicação

A árvore operacional e seu histórico original são privados. A branch publicável é preparada a partir da base pública, sem carregar os commits intermediários que continham identidades e caminhos locais. A aprovação técnica requer testes pertinentes e recibo independente sobre o diff exato. A publicação da branch, tag e PR do workspace requer autorização específica; nenhum merge do workspace é autorizado por homologações em repositórios descartáveis.

## Fechamento da rc.2

Os dois repositórios descartáveis foram removidos após autorização e arquivamento das evidências. A restauração anterior confirmou os 17 arquivos não rastreados, staging, WIP e overlays privados; esses resultados foram reutilizados.

A falha restante do Herdr era incompatibilidade da fixture com o ambiente instalado: `HERDR_SESSION` não substitui um `HERDR_SOCKET_PATH` herdado. O status nativo confirmou o mesmo socket para sessões supostamente diferentes; `herdr --session` confirmou outro socket. As duas fixtures agora passam a sessão explicitamente inclusive aos subprocessos, removem identificadores herdados e verificam o socket antes de operar. Não houve alteração no delegador operacional. Resultados: delegação 16/16 e workspaces 11/11; as outras 59 suítes permanecem cobertas pela evidência anterior.

As revisões anteriores corrigiram integridade do diff completo, checksum, retomada de `running`, identidade física do repositório, renames staged, resultado explícito do revisor e a corrida de publicação do PID. A exclusão final usa `flock`, com testes de concorrência, aliases e recuperação após SIGKILL. A revisão final também reproduziu um executor sobrevivendo ao SIGKILL do orquestrador. A trava agora é uma descrição de arquivo aberta compartilhada: subprocessos dos adaptadores herdam sua posse, e a morte do pai não libera o repositório enquanto aquele escritor vive. O teste mata o pai durante uma execução real, confirma recusa de outro escritor e só permite retomada após a saída do anterior. O aceite requer novo recibo sobre o conteúdo corrigido.

A mesma revisão encontrou um redirecionamento Pi para perfil não provisionado. O Zsh agora conserva configuração explícita, usa o perfil opcional apenas quando já existe e mantém o diretório nativo nas demais instalações; o teste cobre os três casos. A configuração operacional existente foi preservada.

### Catálogo efetivo e contexto inicial

| Agente | Antes | Depois | Medição e limite |
|---|---|---|---|
| Codex | 8 skills | 8 skills | Catálogo nativo de 3.353 caracteres, inalterado; corpos carregados sob demanda |
| Claude | 25 entradas efetivas | Mesmas 25 entradas | Nas 11 skills globais de usuário: aproximadamente 1.200 tokens de descrições passam a aproximadamente 50 para `tdd` mais dez entradas de menos de 20 cada; as outras 14 entradas permanecem iguais |
| Grok | 56 entradas, 54 nomes únicos | 54 entradas, mesmos 54 nomes | Nome e descrição: 22.544 → 20.927 caracteres; duas cópias redundantes filtradas por caminho nativo |

A estimativa Claude vem de `/skill-doctor`, sem chamada à API; não é contagem faturada nem redução do contexto total. O filtro Grok mantém as fontes de plugin e todos os arquivos originais, sem alterar outras configurações. Namespaces distintos do Claude preservam capacidades distintas. O Codex conserva sua configuração de skills desativadas.

No LangGraph, somente seleção JEV ACTIVE efetivamente aplicada chega ao executor e ao checkpoint. O executor Claude usa `skillOverrides` nativo e a ferramenta `Skill`, preservando restrições `off` e `user-invocable-only`; nenhuma skill inteira é injetada no prompt. OFF, SHADOW, falha e seleção desconhecida mantêm o comportamento nativo anterior. Testes cobrem deduplicação, restrições, persistência e retomada. Uma chamada real de roteamento e do adaptador aplicou a visibilidade nativa com `/skill-doctor`, custo zero e zero turnos generativos. Isso comprova seleção e metadados, sem alegar execução generativa do procedimento.

O núcleo teve 175 testes aprovados; os testes afetados de checkpoint e de backup foram repetidos após seus ajustes. O backup passa a incluir os artefatos assinados dos novos recibos dentro do estado JEV. A recuperação verifica os mesmos hashes e assinatura quando a origem temporária já não existe; adulteração continua recusada.

O veredito final, recibo, SHA, tag e localização do backup ficam no resumo de entrega e no registro privado. Este documento não substitui o gate nem autoriza push. A quota Claude continua impedindo nova implementação generativa; MongoDB segue fora do backup sem ferramenta e URI disponíveis.

A revisão do conjunto completo identificou ainda duas lacunas no plano de verificação. O grafo agora recusa aceite e publicação se qualquer comando obrigatório falhou ou ficou sem resultado, mesmo que o CLI de julgamento ainda tenha evidência verde anterior. O wrapper de evidência permite o prazo configurado de até 1.800 segundos e reserva tempo para persistir o resultado; o prazo de cada teste continua controlado pelo CLI interno. Regressões cobrem recusa de um segundo comando sem commit/push/PR/merge, preservação dos argumentos e registro real de um timeout curto, sem benchmark demorado.
