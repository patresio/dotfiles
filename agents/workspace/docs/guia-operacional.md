# Manual operacional do workspace agentic

Este é o procedimento de instalação, manutenção e recuperação do workspace Pi/JEV. A configuração versionada está em `agents/workspace`; dados privados continuam no HOME. HEAD operacional de referência antes desta tarefa: `c49906b1e78e4e826cbcecf584a7c4d1cf6724ef` (`fix/agentic-workspace-consolidation`). Os tags anteriores são `v0.13.0`, `v0.14.0-rc.1` e `v0.14.0-rc.2`. A release reproduzível desta tarefa será `v0.14.1`, local até publicação autorizada; a branch não tem upstream configurado.

## Máquina nova

### Requisitos confirmados pelo código

- Linux ou WSL2 para o fluxo completo do repositório; Git, Bash, Python 3, Node.js 24 ou superior, npm, SQLite CLI e `flock` (util-linux).
- `bwrap` é necessário para delegação isolada. Se não estiver disponível, a instalação de configurações ainda funciona, mas `team-delegate` não pode ser considerado operacional.
- A versão Pi homologada neste workspace foi 1.8.0; Herdr 0.9.5; LangGraph 1.7.7 e `@langchain/langgraph-checkpoint-sqlite` 1.1.1 estão fixados no lockfile. Esses valores são a referência validada, não uma promessa de compatibilidade com versões futuras.
- As extensões npm Pi são fixadas em `agents/workspace/pi/npm/package-lock.json`; `workspace-install --deps` as instala com `npm ci` e a ativação copia a árvore para `~/.pi/agent/npm`. A versão diretamente usada de cada extensão é a registrada nesse lockfile. O arquivo foi reconciliado com `npm ci`; o lock privado anterior não era instalável.
- Pi, Herdr e CLIs de agentes são ferramentas externas e não são instaladas por `workspace-install`. JEV, extensões do workspace, skills e scripts são versionados aqui. `workspace-install --deps` instala dependências npm travadas com `npm ci` e requer rede.

O candidato desta branch/tag ainda não foi publicado no remoto. Para instalar a release transferida como bundle:

```sh
git bundle verify /caminho/recebido/dotfiles-v0.14.1.bundle
git clone --branch v0.14.1 /caminho/recebido/dotfiles-v0.14.1.bundle dotfiles
```

Depois que a tag estiver publicada no remoto autorizado, o clone pela rede é:

```sh
git clone --branch v0.14.1 git@github.com:patresio/dotfiles.git
cd dotfiles
./install.sh --profile desktop --dry-run --yes
./install.sh --profile desktop --yes
agents/workspace/bin/workspace-install --plan
agents/workspace/bin/workspace-install --deps
agents/workspace/bin/workspace-install --activate --sessions-closed
```

O instalador desktop pode instalar pacotes do sistema e pede as permissões próprias da máquina. A simulação isolada deste manual não executou instalação privilegiada; confira o dry-run no destino antes da instalação real. Em um HOME recém-criado, `--sessions-closed` é verdadeiro apenas se não houver sessões Pi/Herdr/agent em execução. Em HOME existente, feche as sessões que usam as fontes anteriores e confirme os processos antes de ativar. O backup criado é impresso pelo instalador.

Configure os provedores pelo fluxo oficial de login de cada CLI/plugin; não copie `auth.json`, tokens ou chaves privadas para o repositório. A configuração de projeto e autorização do JEV é privada em `~/.config/jev/projects.json`. Pi lê `~/.pi/agent`; execute `pi` dentro da pasta oficial do projeto.

Herdr documenta estes comandos na CLI 0.9.5 homologada:

```sh
herdr status
herdr session list
herdr --session <nome>
herdr session stop <nome>
herdr server stop
```

`herdr --session <nome>` abre ou anexa à sessão persistente. Sair do cliente não encerra a sessão. Pare primeiro somente a sessão de teste com `herdr session stop <nome>`; `herdr server stop` encerra o servidor persistente e afeta todas as sessões desse servidor.


## Renomeação `lean` → `workspace`

O diretório `agents/lean` passou a `agents/workspace`; `lean-install`/`lean-backup` viraram `workspace-install`/`workspace-backup`; variáveis `LEAN_*` viraram `WORKSPACE_*`/`JEV_*`; o marcador de commit `Lean-Run` virou `Workspace-Run`; o overlay privado `~/.config/lean` virou `~/.config/jev`. Não há runtime duplicado. Compatibilidade temporária, somente leitura: o JEV e o orquestrador ainda leem `~/.config/lean/projects.json` se `~/.config/jev/projects.json` não existir, o `forge` reconhece commits com `Lean-Run` e o backup copia o overlay legado. Migração do host: copie o overlay (`cp -a ~/.config/lean ~/.config/jev`), reative a partir do checkout permanente e remova os links antigos `~/.local/bin/lean-*`. Os registros históricos (`ws-001`, `ws-002`, `workspace-status`, homologações) mantêm os nomes antigos por serem evidência datada.

## Diagnóstico não mutável

```sh
workspace-install --doctor
```

Emite JSON de verificações de origem/HEAD, versões de Git/Node/Python/SQLite/bwrap e pacote Pi, caminhos dos CLIs sem executá-los, instalação dos executáveis JEV, configuração principal Pi e DEV, extensão workspace, pacote Nolo, catálogo privado do 9Router, versões instaladas das extensões npm contra o lockfile, dependências travadas do LangGraph, configuração Herdr e symlinks quebrados. Não executa gates, não cria ou altera demandas e não lê nem imprime credenciais. `FAIL` indica dependência ou configuração ausente; uma configuração privada ausente em instalação nova precisa ser provisionada/autenticada antes do uso correspondente. O comando retorna código 1 se alguma verificação falhar. Versões de CLIs externos sem metadados locais (incluindo Herdr) ainda precisam ser consultadas individualmente com seu comando de versão.

## Atualização segura

Atualize a fonte primeiro em branch/candidato isolado. Não atualize Pi, extensões, Herdr, JEV ou dependências do grafo no lugar em que as sessões estão usando. Mantenha os pares do lockfile e use `npm ci` somente quando o lockfile/dependências versionadas mudarem.

```sh
git clone --branch <tag-ou-commit> <remoto-ou-bundle> /tmp/dotfiles-candidate
cd /tmp/dotfiles-candidate
CANDIDATE_HOME="$(mktemp -d)"
HOME="$CANDIDATE_HOME" agents/workspace/bin/workspace-install --plan
HOME="$CANDIDATE_HOME" agents/workspace/bin/workspace-install --deps
agents/workspace/tests/run-tests.sh
HOME="$CANDIDATE_HOME" agents/workspace/bin/workspace-install --activate --sessions-closed
HOME="$CANDIDATE_HOME" PATH="$CANDIDATE_HOME/.local/bin:$PATH" workspace-install --doctor
```

Antes de atualizar um CLI externo, consulte sua versão e changelog e valide a compatibilidade Pi/extensões, o formato dos checkpoints LangGraph e os contratos JEV/Herdr na fixture/HOME isolado. Para atualizar dependências travadas, rode `agents/workspace/bin/workspace-install --deps` no candidato. Com a árvore candidata limpa e validada, faça backup privado; feche as sessões que realmente usam a instalação; então rode `agents/workspace/bin/workspace-install --activate --sessions-closed`. Abra um terminal novo, rode `workspace-install --doctor` e faça um smoke test `pi` em projeto de teste antes de retomar trabalho. O workspace não possui um atualizador automático para CLIs externos.

## Backup, migração e recuperação

O backup privado inclui todas as refs Git, alterações staged/unstaged e arquivos não rastreados do checkout indicado, hooks selecionados, overlay JEV privado e estado JEV/SQLite (incluindo checkpoints do orquestrador quando mantidos no diretório JEV). MongoDB só entra com `mongodump` disponível e `JEV_MONGO_URI`; caso contrário, a ausência fica registrada. O backup não copia autenticação de agentes, histórico de sessões Pi/Herdr, configuração privada do Pi ou worktrees externas. Os perfis privados do Pi e dados privados de outros diretórios precisam de cópia separada protegida. Reautentique provedores e recrie as sessões conforme necessário. Preserve cada worktree com WIP separadamente; seus caminhos e binds são específicos de cada máquina.

```sh
WORKSPACE_REPO="$PWD" workspace-backup create /caminho/seguro/backup-workspace
workspace-backup verify /caminho/seguro/backup-workspace
workspace-backup restore /caminho/seguro/backup-workspace /caminho/vazio/recuperacao
```

Armazene cópia externa criptografada e com acesso restrito: o backup inclui identidade, autorizações privadas e estado assinado JEV. Restauração cria `recuperacao/home/dotfiles` e estado privado em uma pasta nova; nunca restaure sobre o HOME operacional. Em outra máquina, valide o bundle e SQLite, reinstale dependências travadas, ajuste o overlay privado para os caminhos novos, reautentique os provedores e valide com `workspace-install --doctor`. Recibos são preservados como registros históricos, mas sua validade precisa ser reavaliada contra o diff/identidade do novo contexto.

Cada ativação cria um diretório de backup sob `~/.local/state/agent-workspace/activation/`. Guarde o caminho impresso. Para desfazer uma ativação, feche as sessões que usam a configuração nova e execute:

```sh
workspace-install --rollback /caminho/do/backup --sessions-closed
workspace-install --doctor
```

Rollback recusa sobrescrever destinos que mudaram depois da ativação. Backup de ativação e backup privado `workspace-backup` têm finalidades diferentes; mantenha ambos para migração/recuperação completa.

## O que vai no Git e o que fica privado

| Classe | Tratamento |
|---|---|
| `VERSIONED_CONFIGURATION` | `agents/workspace`, skills compartilhadas, scripts, Nolo default-off e lockfile das extensões Pi: Git. |
| `PRIVATE_CONFIGURATION` | `~/.config/jev` e hooks selecionados: incluídos no backup privado; perfis/overlays do Pi e settings locais exigem cópia privada separada; não versionar. |
| `CREDENTIALS` | Login nativo dos provedores/CLIs: não copiar; autenticar novamente no destino. |
| `SESSION_HISTORY` | Histórico Pi/Herdr não incluído pelo backup atual; preserve separadamente se necessário. |
| `JEV_STATE` | Identidades, evidências, decisões, recibos e chave de assinatura: backup privado. |
| `LANGGRAPH_CHECKPOINTS` | Incluídos quando residem em SQLite sob o diretório de estado JEV; verificar `PRAGMA integrity_check` via `workspace-backup verify`. |
| `PROJECT_WORKTREES` | Não são movidas pelo backup de workspace; preservar/recriar por projeto e validar HEAD/WIP separadamente. |
| `EXTERNAL_SERVICES` | MongoDB opcional via `mongodump`; serviços remotos exigem credenciais/configuração próprias. |
| `TEMPORARY_CACHE` | Recriar; não é necessário para recuperar a configuração versionada. |

O runtime aponta para o checkout escolhido por `workspace-install`; não mova o checkout após ativar sem replanejar e reativar. Ative sempre a partir do checkout permanente, nunca de uma worktree temporária que será removida após o merge; a ativação recusa destinos que resolvem para outra worktree do mesmo repositório. Não versione arquivos gerados de autenticação ou sessões.

## Entrega em fases e fatos remotos

O gate de `git push`/`gh pr create` avalia a **autorização de publicação** do candidato (`deliver --phase publish`): critérios cujo fato só existe depois da publicação (push confirmado, merge do PR, baseline oficial) ficam *adiados*, não dispensados. O aceite da entrega (`jev-decide deliver`, fase `final`) continua exigindo todos os critérios; `deliveryAccepted` só é verdadeiro nele.

Critérios com predicado Git (commit, push, merge, baseline) nunca passam por evidência genérica nem pelo julgador: só por fato tipado, gravado por `jev-decide verify-remote --kind push|merge|baseline` (observa o remoto; amarrado ao commit candidato e à demanda). Ordem: push → merge (`--pr N --target B`) → baseline (`--target B`).

Verificações aceitam `--criterion N,M` em `jev-decide evidence`: a falha vinculada bloqueia só esses critérios até a mesma verificação passar. Comando composto (`;`, `&&`, `||`, `|`) que passa não vira evidência; rode cada verificação isolada.

Continuação: a próxima ação nunca vem de arquivo vizinho. O mesmo bloqueio do gate sobre o mesmo candidato/evidência/fatos estaciona a demanda (`LOGICAL_BLOCKER`) após 2 continuações, com uma notificação; ela acorda quando o estado material muda. `jev-decide suspend|resume --session ID` usa o mesmo checkpoint e preserva critérios, evidência e recibos.

## Evidência da validação e referências

`workspace-install` deriva a raiz do próprio checkout e aceita `WORKSPACE_REPO` para seleção explícita. Instalação, segunda execução, diagnóstico e rollback devem ser exercitados em HOME temporário antes de promover uma mudança. Um HOME temporário não prova instalação privilegiada de pacotes nem login em serviços externos.

Referências detalhadas: [JEV](../jev/README.md), [orquestrador/LangGraph](../orchestrator/README.md), [Pi cotidiano](pi-cotidiano.md), [time multiagente](multiagente.md), [catálogo 9Router](9router-catalogo-final.md), [evidência da consolidação](ws-002.md), [instalação geral do dotfiles](../../../docs/installation.md).
