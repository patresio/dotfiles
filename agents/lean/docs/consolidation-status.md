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

A remoção dos dois repositórios descartáveis foi autorizada na demanda original, mas depende da permissão `delete_repo` no GitHub. Sem essa permissão, eles permanecem privados, identificados no registro local, sem exclusão parcial ou silenciosa.

### Pendência externa à implementação do núcleo

O teste de delegação no Herdr instalado continuou reprovando a preservação do diretório da pane e da identidade do agente simulado, mesmo com fixture isolada. Os demais testes dessa integração preservaram panes, foco e worktree. Não foi alterado o Herdr operacional para contornar isso; as tentativas de ajuste desse teste foram retiradas. O resultado agregado é 60 de 61 suítes do repositório aprovadas, com essa pendência explícita. O lockfile do Neovim é gerado localmente conforme o `.gitignore`; sua ausência em checkout limpo é aviso, e um lockfile presente continua sendo validado.

O núcleo JEV/LangGraph teve 156 testes aprovados na continuação. Esses resultados não equivalem ao aceite final da release, que ainda exige revisão independente do conteúdo publicável e o veredito do gate.

As evidências remotas foram arquivadas antes da remoção autorizada dos dois repositórios descartáveis, concluída nesta continuação. A comparação da restauração corrigida confirmou os 17 arquivos não rastreados com seus conteúdos, o staging, o WIP rastreado e os overlays privados. O teste de regressão inclui origem diferente do diretório corrente e caminhos relativos.

A revisão independente do Codex identificou três falhas adicionais, confirmadas e corrigidas: o hash de evidência agora cobre todo o diff e todos os arquivos não rastreados; checksum inválido interrompe verificação e restauração; e `tick` reconcilia também execuções cujo índice ficou em `running` após queda. As regressões cobrem diff maior que dois milhões de caracteres, mais de duzentos arquivos novos, arquivo de backup corrompido e retomada sem duplicar execução, commit ou PR. O recibo de uma revisão reprovada não é aceito; o diff corrigido exige nova revisão.

A segunda revisão confirmou lacunas no resultado explícito do revisor, na canonicalização de caminhos de lock e no tratamento de renames staged. As correções exigem PASS final também na validação de recibos existentes, usam a raiz física do repositório como identidade de exclusão e preservam ambos os caminhos de rename para o escopo, sem tentar adicionar novamente uma origem já removida do índice. Os testes cobrem resultado inconclusivo, alias por link e `/.`, além de commit real com nomes contendo espaços.

A terceira revisão confirmou uma corrida na publicação do arquivo de lock antes da escrita do PID. A correção usa exclusão do kernel com `flock`, mantendo o arquivo apenas como metadado. Os testes verificaram concorrência entre processos, aliases e retomada após SIGKILL. **A correção final da trava ainda não possui novo recibo independente**: o limite de três revisões da rodada foi atingido e a release permanece pendente. Também foi corrigido um falso positivo do validador documental, que confundia a palavra portuguesa “todo” com um marcador em letras maiúsculas.
