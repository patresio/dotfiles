# Workspace global: guia operacional

Origem candidata **WS-002**, baseada no main da release rc.2 e reconciliada com Pi/WS-001. Consulte [WS-002](ws-002.md) para evidências, Git e ativação coordenada. [consolidation-status.md](consolidation-status.md) permanece como registro histórico da rc.2; não autoriza publicação da nova candidata.

## Consolidação do runtime: estado da missão

Esta tabela registra as pendências atuais; testes automatizados não são homologação de runtime. A instalação permanece condicionada à verificação de sessões e à ativação com backup.

| Issue | Causa comprovada | Dono | Ação / evidência | Estado |
|---|---|---|---|---|
| P01 | Shell e runner selecionavam `agent-lean`; o Pi nativo tem outra configuração | Pi / instalador | Configuração DEV apontada para `~/.pi/agent`; testes de plano e Zsh. Ativação pendente | IN_PROGRESS |
| P02 | Links ativos de extensão e executáveis apontam para a worktree candidata | Instalador | Plano usa fontes do checkout oficial; source-copy da pasta `extensions` e backup testado. Runtime ainda não trocado | IN_PROGRESS |
| P03 | Checkout oficial contém WIP preexistente | Git | WIP e worktrees preservados; sem reset, limpeza ou merge automático | VERIFIED |
| P04 | E2E do grafo com provedor e agentes reais não foi executado | LangGraph | Checkpoint e retomada cobertos por fixtures; ciclo real completo permanece sem prova | DEFERRED |
| P05 | `node test.mjs` não casa com `EVIDENCE_CMD`; `incomplete` sempre roteava a `execute` | JEV / LangGraph | `node --test` continua exigido; falha de evidência termina pendente e não repete implementação. Testes de contratos e grafo | VERIFIED |
| P06 | Herdr exige contexto `HERDR_ENV=1` para controle; variável ausente nesta sessão | Herdr | Controle de sessão não executado fora do contexto suportado | BLOCKED |
| P07 | Aviso de contexto obsoleto não foi reproduzido nesta sessão | 9Router | Nenhum efeito funcional foi comprovado; investigar só com reprodução real | DEFERRED |
| P08 | O default local lia `~/.pi/agent/nolo.json` e herdava `full` no perfil sem override | Nolo / permissões | Default agora é `off`; override explícito do projeto permanece; teste regressivo | VERIFIED |
| P09 | Visibilidade headless de skills não pode ser inferida da instalação | Adaptador Pi | Resultado do adaptador mantém `skillVisibilityApplied: false`; testes distinguem decisão de uso | VERIFIED |
| P10 | Entrada pelo checkout oficial não abre worktree automaticamente | JEV / worktrees | O isolamento automático por demanda não foi implementado nesta correção | DEFERRED |
| P11 | Recusa histórica do Base11 não tem causa conclusiva | JEV / contexto | Sem reaplicar gate nem alterar o projeto real; recuperação documental permanece evidência parcial | DEFERRED |
| P12 | Active sem instalação/runtime novo não equivale a homologação operacional | JEV | Fixtures determinísticas passam; smoke de configuração ativa aguarda ativação | IN_PROGRESS |
| P13 | `run()` herdava identidades nativas mesmo quando JEV já recebia `--session` explícito | Identidade JEV | Filtra identidades implícitas e preserva somente as passadas no ambiente da chamada; teste com identidade sentinela | VERIFIED |
| P14 | O executor Pi headless não tinha confinamento de processo; a revisão anterior recusou o estado inseguro | Orquestrador Pi | Bubblewrap oculta diretórios pessoais/dados e deixa gravável somente o checkout; ambiente filtrado, allowlist sem Bash/MCP e guarda de symlinks. Sandbox verificado em fixture; inferência real aguarda ativação | IN_PROGRESS |

## Instalação e atualização

Pré-requisitos: Linux, Git, Node ≥ 24, npm, sqlite3, `flock` (util-linux), `gh` autenticado para publicar e os CLIs dos agentes utilizados. A biblioteca do Pi (`@earendil-works/pi-coding-agent`, ou `JEV_PI_PKG`) fornece o núcleo do JEV; sem ela, vale o piso determinístico e não há julgamento semântico. Nunca configure credenciais em arquivos versionados.

No checkout ou worktree escolhido:

```sh
agents/lean/bin/lean-install --plan
# Após encerrar sessões antigas, em terminal independente:
agents/lean/bin/lean-install --activate --sessions-closed
agents/lean/bin/skills-check
agents/lean/tests/run-tests.sh
```

Os wrappers resolvem o próprio checkout. Por padrão o instalador só prepara o plano, sem trocar configurações ou acessar rede. `--activate --sessions-closed` aplica links/políticas a partir da origem limpa e commitada, com backup reversível; execute depois de verificar e encerrar as sessões anteriores, incluindo a que preparou a mudança. `--pi-only` prepara só o plano Pi; não ativa parcialmente. Dependências travadas são provisionadas separadamente por `--deps` quando faltarem. Para validar sem trocar a configuração operacional, use um HOME temporário. Hooks existentes do Claude, Codex e Grok são lidos na abertura de uma sessão; reinicie após atualizar. Os arquivos de hooks do Codex/Grok e as credenciais continuam locais. O trust dos hooks do Codex é confirmado pelo TUI nativo. Pi usa `~/.pi/agent`; o shell remove somente o valor legado automático `~/.pi/agent-lean` e preserva um override explicitamente diferente.

## Ativar projetos e definir autorizações

```sh
jev-decide enroll /caminho/do/repositorio
jev-decide status
```

O cadastro e a identidade dos projetos vivem em `~/.config/lean/projects.json`, ou `LEAN_PROJECTS_FILE`. Com config JEV isolada, o overlay padrão é `projects.local.json` ao lado dela. Não versione esse arquivo. Caminhos de worktrees podem ser cadastrados como prefixos; identidades e autorização de publicação são privadas.

Sem `publish` no overlay, não há publicação. Exemplo sintético de política:

```json
{
  "projects": {
    "example": {
      "paths": ["/caminho/do/repositorio"],
      "profile": "standard",
      "publish": {
        "repo": "owner/example",
        "remote": "origin",
        "base": "develop",
        "requiredChecks": ["CI"],
        "merge": {"auto": true, "targets": ["develop"], "method": "squash"},
        "approvalTargets": ["staging", "main"],
        "ci": {"waitSec": 0, "pollSec": 15, "maxFixRuns": 2}
      },
      "secondBrain": {"dir": "second-brain", "handoff": "HANDOFF.md", "auto": true}
    }
  }
}
```

`baseRemote` e `prRepo` permitem o fluxo de fork. O remoto de push e o repositório de origem do PR precisam corresponder à política. `main`, `master`, `staging` e `production` exigem aprovação do SHA mesmo que o overlay omita `approvalTargets`.

## Desenvolvimento interativo

O AGENTS.md global define o processo; regras locais especificam o domínio e podem restringir as autorizações. Pi é o executor cotidiano preferencial; veja [pi-cotidiano.md](pi-cotidiano.md). LangGraph é opcional. Registre a demanda uma vez quando o hook pedir, usando a identidade nativa/correlacionada:

```sh
jev-decide task --goal "Objetivo verificável" --accept "critério um;critério dois" --scope "src/,tests/"
jev-decide evidence --cmd "npm test"
jev-decide deliver
```

Em concorrência, use `--session ID` em task/evidence/retrieve/deliver. O Pi expõe `PI_WORKSPACE_TASK_ID`; o Codex pode expor `CODEX_THREAD_ID`. O fallback sem identidade só funciona com uma sessão inequívoca na worktree. Não altere o objetivo de uma demanda registrada para reutilizar suas evidências.

Para execução manual, fora de uma sessão nativa, `jev-decide task --new --goal "..." --accept "..." --scope "..."` devolve um ID novo. Passe esse ID explicitamente em todos os comandos, ou exporte `JEV_TASK_ID` no terminal que lançará o executor. Os hooks de Codex/Claude respeitam esse vínculo explícito. O Pi mantém o vínculo próprio de `PI_WORKSPACE_TASK_ID`; um executor headless mantém a identidade do orquestrador. Retome com o mesmo ID e worktree; uma nova demanda usa outro ID. Estado legado sem worktree não transfere evidência para uma nova demanda.

`deliver`: 0 aceito, 1 incompleto, 2 revisão exigida. O gate usa objetivo, critérios, escopo, conteúdo sanitizado, evidências e recibos do diff atual. Encerrar a sessão ou esgotar intervenções não aceita a demanda. `/ship` e `/steward` são interfaces do mesmo processo e não podem dispensar o gate.

## Execução headless opcional

```sh
jev-run start --repo /caminho/do/repositorio --goal "Objetivo" \
  --accept "critério um;critério dois" --scope "src/,tests/" --verify "npm test" \
  --reviewer grok --run-id exemplo
```

O executor disponível no CLI é Claude Code. Codex e Grok fazem revisão por `team-delegate`. Os limites do executor são 3 tentativas, 25 turnos por chamada, US$ 0,60 por chamada, US$ 2 acumulados e 40 minutos por demanda; `--policy arquivo.json` especifica exceções validadas. Quota semanal do executor impede novas execuções generativas; não há fallback automático para outro provedor.

O grafo registra, classifica, executa, verifica, julga, pede revisão e devolve achados bloqueantes para correção. Sem evidência ou revisão válida, termina pendente. Todos os comandos obrigatórios de verificação precisam de resultado aprovado; uma recusa ou falha bloqueia publicação mesmo quando há evidência verde anterior no julgador. `verifyTimeoutSec` controla cada comando (1 a 1.800 segundos); o wrapper reserva margem para gravar o resultado. A recuperação documental experimental segue opt-in (`JEV_RETRIEVAL=det|jev`); o benchmark concluído não foi repetido nem justifica ativação automática.

## Skills e contexto

`agents/skills` é a fonte das 14 skills compartilhadas. Impeccable é a entrada de frontend amplo; animate cobre animação nova; emil-design-eng refina interação existente. Design-taste, pick-ui-library e review-animations são alternativas de invocação explícita. SDD cobre documentação proporcional, TDD o pedido test-first, graph-investigation somente relações entre símbolos com grafo, e `open-code-review-delegate` organiza revisão de diffs com seleção/regras determinísticas do OCR e análise do agente ativo. Não carregue essas famílias juntas por hábito.

O [índice](../../../docs/README.md) define fontes vigentes. `jev-decide retrieve --strategy det --task "pergunta" --session ID` reutiliza BM25 e chunking em docs/, second-brain/ e agents/lean/docs; não há novo banco. Fontes obrigatórias não dependem de similaridade. Consultas CLI sem identidade inequívoca são independentes e não compartilham deduplicação. Histórico de auditoria não é regra vigente.

Os catálogos são descobertos pelos próprios agentes. O Codex mantém divulgação progressiva nativa e suas opções de skills habilitadas; o Grok elimina cópias redundantes com `[skills].ignore` por caminho, conservando a fonte preferida e os arquivos. Não desative por nome uma capacidade que deseja preservar.

No executor Claude do LangGraph, a seleção JEV só vale quando ACTIVE e aplicada. Ela persiste na retomada e gera um perfil nativo efêmero `skillOverrides`: skill escolhida disponível, demais descrições globais em `name-only`, restrições manuais preservadas. O corpo é carregado pela ferramenta `Skill`. Sem seleção válida não se aplica perfil. `jev-run status RUNID` apresenta a seleção e a decisão; eventos distinguem seleção de aplicação da visibilidade. Isso não comprova execução integral do procedimento da skill.

Para conferir sem benchmark generativo:

```sh
claude -p '/skill-doctor' --output-format json
codex debug prompt-input 'Report ready only; do not run tools.'
grok inspect --json
```

Inspecione essas saídas localmente: podem conter instruções privadas. Compare nomes efetivos e metadados, sem publicar prompts integrais. Referências nativas: [Claude skills](https://code.claude.com/docs/en/skills), [Codex skills](https://developers.openai.com/codex/skills) e [Grok skills](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/08-skills.md). A medição pequena desta release está no estado da consolidação.

## Documentação e decisões

A skill compartilhada `sdd` cobre Product Brief, HLD, LLD, ADR, glossário, PRD, specs, tarefas, Design System, roadmap e Second Brain. Atualize só o que a demanda exige. Fatos citam código, testes, configuração ou CRG; decisões aprovadas citam sua autoridade; propostas e pendências ficam explícitas.

```sh
jev-run start --kind docs --repo /caminho/do/repositorio --goal "Registrar decisão em ADR" \
  --accept "ADR com contexto, alternativas, decisão, consequências e status" --scope "docs/adr/"
jev-run docs-check docs/adr/
jev-run answer RUNID --text "Decisão do proprietário"
```

ADR novo começa como Proposta. `DECISAO_PENDENTE: pergunta` estaciona a execução em `awaiting_owner`; não use esse recurso para dúvidas de ferramenta ou formato. `docs-check` verifica estrutura e referências; a veracidade e a suficiência dos fatos continuam exigindo evidência e julgamento. Ele não aceita uma pasta sem documentos como verificação bem-sucedida.

## Publicação e integração

```sh
jev-run start --repo /caminho/do/repositorio --goal "Objetivo" \
  --accept "critério um;critério dois" --verify "npm test" --publish --fresh
jev-run approve RUNID
```

`--fresh` começa de uma branch nova sobre a base remota atualizada; publicação exige árvore limpa. Após aceite: commit com `Lean-Run`, novo julgamento, push sem force, criação/reutilização do PR, CI, gate de merge, confirmação e aprendizado. Aprovação vale para um SHA exato e não autoriza outro conteúdo. Mudanças em repositórios de homologação não autorizam a publicação do workspace.

O gate confere identidade, branches, SHA do PR, revisão do conteúdo atual, checks exigidos, ausência de conflito e autorização. Sem autorização, estaciona em `awaiting_approval`. Só uma revisão concluída com a linha final `REVIEW_RESULT: PASS` produz recibo de aprovação; resultado inconclusivo ou achado bloqueante não produz. O wrapper usa o mesmo contrato estruturado para Codex e Grok. Recibos antigos sem esse resultado explícito exigem nova revisão.

## Acompanhamento, CI e retomada

```sh
jev-run list
jev-run status RUNID
jev-run report RUNID
jev-run resume RUNID
jev-run tick --max 5
jev-run abort RUNID
jev-decide pending --all
jev-run handoff RUNID
```

CI é consultado por código determinístico, sem modelo. Com `waitSec: 0`, uma consulta pendente estaciona em `waiting_ci`; `tick` ou `resume` faz a próxima. Use um timer do sistema somente se precisar de acompanhamento sem terminal aberto: execute `jev-run tick --max 5` por minuto. Nenhum daemon adicional é obrigatório. `tick` não concede aprovação nem responde decisões do proprietário.

Falha de CI retorna ao executor com o log, dentro do limite `maxFixRuns`; nova correção passa novamente por verificação e gate. Na sessão interativa, não acompanhe CI em laços de shell nem com `gh run watch`.

O Second Brain é atualizado só após integração confirmada, como demanda filha com ID determinístico, branch nova e o mesmo gate. A retomada reconcilia esse ID e preserva filhos abortados ou concluídos. SQLite mantém os checkpoints; JSON de resumo é índice operacional e não substitui o checkpoint.

## Responsabilidade dos armazenamentos

| Armazenamento | Responsabilidade |
|---|---|
| Git do projeto | Código, testes, documentação de negócio, ADR e Second Brain |
| Overlay privado | Identidade, caminhos e autorizações de cada projeto |
| SQLite do LangGraph | Checkpoints e fases retomáveis, isolados por execução |
| Estado JEV | Objetivo, critérios, evidências, decisões, pendências, recibos e chave de assinatura |
| Eventos do orquestrador | Correlação por runId; sessão JEV `orch-RUNID`, tentativas, custo e efeitos |
| MongoDB do Pi | Persistência já utilizada pelo roteador; não duplica checkpoints do LangGraph |

Uma trava do kernel (`flock`) por raiz física do repositório impede dois escritores simultâneos; metadados JSON não controlam sua posse. Os subprocessos dos adaptadores herdam a descrição aberta: após queda do orquestrador, aguarde o escritor anterior terminar antes de retomar. Não apague o arquivo de lock para tentar liberar a execução. Use uma worktree por tarefa concorrente. Conhecimento de negócio permanece no projeto; procedimento reutilizável vira skill; lição candidata não é promovida automaticamente a decisão ou verdade documental.

## Backup e recuperação

```sh
lean-backup create
lean-backup verify DIRETORIO
lean-backup restore DIRETORIO /caminho/vazio/de/recuperacao
```

O backup privado contém todas as refs, WIP staged/unstaged e não rastreado, hooks, overlay privado, estado JEV e SQLite via `.backup`. Novos recibos incluem cópias dos artefatos assinados no estado, permitindo verificar a revisão após desaparecerem os arquivos temporários originais. `receipt.key` é um segredo necessário para verificar recibos antigos: o diretório usa 0700 e não deve ser publicado. A candidata anterior permanece preservada. Para mais de uma worktree com WIP, faça um backup por worktree com `LEAN_REPO` apontando para cada uma.

MongoDB entra somente com `mongodump` e `LEAN_MONGO_URI`; a ausência é registrada explicitamente. Credenciais de login dos agentes não são copiadas: autentique novamente após recuperação. Dependências npm são reinstaladas pelos lockfiles. Um backup externo deve ser criptografado antes do envio; por exemplo, transmita um tar do diretório para `age -r CHAVE_PUBLICA -o backup.tar.age`, confira a descriptografia local e só então copie o arquivo criptografado ao destino autorizado.

Restaurar nunca sobrescreve o HOME operacional. Confira refs, staging, arquivos não rastreados, overlays e `PRAGMA integrity_check` antes de usar a cópia recuperada. Os backups atuais e os caminhos privados de homologação estão no registro local de continuidade, não neste documento público.

## Desativação e limites conhecidos

`jev-decide kill on` desativa os hooks reversivelmente; `kill off` reativa. Remover o projeto do overlay desativa sua política. `jev-run abort RUNID` cancela uma demanda sem aceitá-la.

Hooks de Stop no Codex/Grok e economia de tokens continuam com as limitações históricas documentadas. CRG não resolve todos os aliases: complete com `rg`. O recibo protege contra erro e reuso de outro diff, não contra falsificação deliberada por um processo com o mesmo usuário do sistema. O executor Claude continua sujeito à quota do serviço. A existência de testes simulados não substitui as homologações remotas indicadas no estado da consolidação.

## Ativação, rollback e encerramento

Antes de trocar os links globais, encerre Pi, Claude e as sessões Codex que usam as fontes anteriores. Revise `lean-install --plan` na origem candidata commitada. Aplique `lean-install --activate --sessions-closed` em um terminal independente e guarde o diretório de backup impresso. Nenhuma sessão em andamento é reiniciada automaticamente. Para desfazer, encerre as novas sessões e use `lean-install --rollback DIRETORIO --sessions-closed`; edições posteriores são preservadas por recusa de sobrescrita.

Codex config.toml/hooks, Claude settings, auth, sessões e modelos privados ficam preservados. Os comandos e as fontes de política passam a ter uma origem. Skills do host continuam sob seu mecanismo nativo. A configuração privada RTK sai da dependência de uma worktree antiga por cópia local, sem entrar no Git.

Encerre quando os critérios e o gate passarem, ou registre uma pendência concreta com próximo passo. Handoff curto: objetivo/ID, arquivos, teste, veredito e próxima ação. Não copie transcrições ou todo o Second Brain. Depois de duas verificações equivalentes sem informação nova, mude a hipótese ou registre o bloqueio. Uma worktree por escritor continua obrigatória.

Os cinco perfis Pi (FAST, DEV, REASON, REVIEW e PI-MEMORY) e as composições efetivas do 9Router estão no [catálogo final](9router-catalogo-final.md); DEV é o padrão e o instalador migra o catálogo privado de `~/.pi/agent-lean/model-profiles.json` para `~/.pi/agent/model-profiles.json` com backup. Claude permanece desativado enquanto aguarda renovação/validação.
