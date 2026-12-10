# WS-004 — Auditoria de delegação, pi-subagents e 9router

Demanda JEV `eb4249d7-48c1-47cd-8f29-eb5b78b80c1c` (prefixo "task") (nova; a consolidação WS-003 permanece como registrada).

## 1. Causa raiz da falha assíncrona (AC02)

`Model "9router/DEV:medium" not found` não vinha do servidor nem de incompatibilidade entre componentes.

| Passo | Evidência |
|---|---|
| Os agentes declaravam `extensions: ["npm:pi-9router-ext"]` | `agents/pi/agents/*.md` (antes) |
| O parser do pi-subagents (`src/agents/frontmatter.js`) trata `extensions` como lista só com vírgulas ou bloco `- item`; um valor que começa com `[` fica como **texto literal** | parser executado sobre quatro sintaxes: `["npm:…"]` → `"[\"npm:pi-9router-ext\"]"` |
| O filho em background (`--no-extensions` + lista explícita) recebeu o caminho literal | log de depuração no filho: `extPaths: ["[\"npm:pi-9router-ext\"]"]`, `errors: Extension path does not exist: <cwd>/["npm:pi-9router-ext"]`, `loaded` sem o 9router, **0 modelos `9router`** no registry |
| A resolução do modelo roda depois do carregamento de extensões e antes de qualquer HTTP | falha em ~72 ms (`subagent.step.failed durationMs:72`); o servidor não registra requisição |
| O filho síncrono funcionava | ele herda os providers registrados pelo pai, então a extensão ausente não importava |

Prova de correção (mesma máquina, mesmo servidor): sem a linha `extensions` o filho assíncrono carrega as 8 extensões ambientes, o registry recebe os 155 modelos e o run termina `DONE ok`. Com o caminho absoluto do `index.ts` também funciona. Com `npm:` ou `["…"]` não funciona. Aplicabilidade upstream: pi-subagents 0.90.0 documenta o comportamento (`docs/agents.md`, seção *Extension loading*); não há bug a corrigir lá e não foi preciso atualizar nenhuma dependência.

Correção: remover a linha `extensions` dos 10 agentes do pi-subagents (os 6 overlays do `pi-herdsman` mantêm contrato próprio) e proteger com teste (`pi-agents.test.mjs`).

## 2. Servidor 9router (AC03/AC04), somente leitura

- Host `srv2185551` (Debian 13, compartilhado com os containers de produção/staging da Futanalytics; nada foi alterado ou reiniciado).
- 9router **0.5.128**, instalado via npm global, serviço systemd `9router.service` (`9router --no-browser --skip-update`, usuário do operador, 0 reinícios, ativo desde 2026-12-08), porta 20128; health `200` em 9 ms; estado em `~/.9router/db/data.sqlite`.
- O catálogo `/v1/models` devolve 155 ids, incluindo `FAST`, `DEV`, `REASON`, `REVIEW` (iguais ao `model-profiles.json` do Pi). A listagem leva ~2 s; o timeout de descoberta no startup da extensão é 5 s (`STARTUP_DISCOVERY_TIMEOUT_MS`), daí o aviso esporádico `startup model discovery skipped: This operation was aborted`: sem cache o Pi sobe sem modelos naquela execução. Com o cache `~/.cache/pi/9router-discovery-cache.json` presente isso não ocorre.
- Homologação direta (`POST /v1/chat/completions`, `max_tokens` mínimo), correlacionada com `usageHistory` do servidor:

| Combo | HTTP | Modelo físico usado | Provider |
|---|---|---|---|
| FAST | 200 | gpt-6.1-sol | codex |
| DEV | 200 | claude-opus-4-8 | claude |
| REASON | 200 | gpt-6.1-sol | codex |
| REVIEW | 200 | gpt-6.1-sol | codex |

- **Divergência encontrada (não corrigida; produção):** o combo `DEV` no banco ativo é `cf/gpt-oss-120b > cf/mistral-small > cc/claude-opus-4-8 > groq/gpt-oss-20b > cx/gpt-6.1-sol > gcli/grok-4.7-build-fast`, enquanto `~/.9router/combos.spec` (a política escrita: assinaturas Claude/Codex/Grok no fim das cadeias) não tem o `cc/claude-opus-4-8`. Em 24 h, 892 requisições foram para `codex/gpt-6.1-sol`, 117 para `claude-opus-4-8` e só 142 para groq/cloudflare, apesar de esses serem o primeiro elo. Ação sugerida ao dono: reconciliar `combos.spec` com o banco. Não alterei o servidor.
- Nenhum Gemini nas cadeias dos quatro combos.

## 3. Inventário e sobreposição (AC01)

| Mecanismo | Responsabilidade real | Processo | Paralelismo | Isolamento | Exclusivo? |
|---|---|---|---|---|---|
| `pi-subagents` 0.90 | ferramenta `subagent` do Pi: filho em processo (síncrono) ou runner destacado (assíncrono), cadeias, `output`, modelos/thinking por agente | filho in-process ou `node subagent-runner` | sim (async, até 4 do planejador) | mesma worktree do pai | integração nativa com a sessão (resultado volta ao contexto, auto-drain no fim do turno) |
| `herdr-delegate` (script do usuário, fora do repo) | abre worktree + pane com um agente visível na sidebar | pane Herdr com `pi`/`claude`/`codex` | sim | uma worktree por worker (agora com lock) | visibilidade e interação humana |
| `team-delegate` (repo) | Codex/Grok headless para revisão/investigação/implementação, emite o **recibo** exigido pelo gate | processo headless, somente leitura em `review` | pontual | diretório de artefatos próprio | recibo independente (sem substituto) |
| `jev-run` / LangGraph (repo) | demanda inteira headless até PR/CI | bubblewrap | por demanda | checkout dedicado | pipeline sem sessão |
| `orchestrator` (agente) + `/orquestrar` + skill `orchestrate` | **instruções**, não mecanismo: a sessão principal coordena usando os três acima | — | — | — | — |
| `pi-herdsman` 0.55 | instalado em `~/.pi/agent/npm`, **não habilitado** em `settings.json` | — | — | — | vestigial; os 6 overlays (generalist, implementer…) só existem para ele |

Cadeia real: prompt → `workspace.ts` (`before_agent_start`: triagem determinística → Complexity Judge se ambíguo → aviso) → sessão principal decide → `subagent` (síncrono/assíncrono) **ou** `herdr-delegate` (agora sob `worktree-lock`) → worker → `jev-decide evidence` → `jev-decide deliver` (Completion Judge por critério) → `team-delegate review` quando exigido.

## 4. Decisão sobre o pi-subagents (AC05/AC06)

**Alternativa A: manter e corrigir.** A causa raiz era configuração nossa, trivial de corrigir. Remover o pi-subagents perderia capacidades que nenhum outro componente cobre: resultado devolvido ao contexto da sessão, agentes com skills/modelo/thinking por papel, auto-drain, cadeias. O Herdr oferece visibilidade e paralelismo de processos, mas não devolve o resultado ao contexto; o `team-delegate` só atende revisão independente. Tornar opcional já é a situação de fato: sem ele, `herdr-delegate` continua operando. A simplificação feita foi eliminar a **regra de contorno** (`async: false` forçado como solução permanente) e documentar o papel de cada mecanismo; os três mecanismos restantes são complementares, não redundantes.

## 5. Lock determinístico de escritor por worktree (AC08)

- Biblioteca `agents/workspace/jev/worktree-lock.ts` e CLI `agents/workspace/bin/worktree-lock` (`acquire|release|status|list|gc`).
- Atômico: `mkdir` do diretório do lock (nome = sha256 do caminho canônico via `realpath`, logo symlinks e caminhos relativos equivalem); `owner.json` com dono, tipo, pid e instante.
- Leitura nunca trava (`--mode read`); escrita é exclusiva; o dono é reentrante.
- Órfão: com Herdr, dono (nome do worker, o mesmo critério do `herdr-delegate`) ausente de `herdr agent list` depois de 180 s de carência; sem Herdr, pid morto ou 30 min (limite de segurança). Recuperação por `rename` atômico: numa corrida só um concorrente vence (teste com 12 processos: exatamente 1 vencedor).
- Integração determinística: o hook `tool_call` de `workspace.ts` interpreta comandos `herdr-delegate` e **bloqueia** a delegação se a worktree já tem outro escritor vivo (`--prepare-only` não escreve, não trava). O `devops-preflight` reporta locks órfãos (`worktree-locks`). O `herdr-delegate` externo não foi modificado.
- Limite residual: quem chama `herdr-delegate` fora de uma sessão Pi com `workspace.ts` (shell puro) não passa pelo hook; nesse caso use `worktree-lock acquire` antes. Proteger isso exigiria alterar o script externo, deixado fora do escopo.

## 6. Matriz experimental (AC07)

Repositório descartável, Pi 1.8.0, pi-subagents 0.90.0, pi-9router-ext 0.2.4, 9router 0.5.128. "Modelo resolvido" = o do agente (`9router/<combo>`); o físico escolhido pelo servidor está na tabela da seção 2.

| Caminho | FAST | DEV | REASON | REVIEW | Observação |
|---|---|---|---|---|---|
| API direta `/v1/chat/completions` (combo virtual) | 200 · 1,9 s | 200 · SSE · ~2 s | 200 · 1,7 s | 200 · 1,6 s | servidor registra cada chamada com provider/modelo físico |
| Pi headless `--model 9router/<combo>` | ok · 3,3 s | ok · 3,7 s | ok · 3,9 s | ok · 3,5 s | extensões ambientes carregadas |
| `subagent` síncrono | DONE · 8 s | DONE · 10 s | DONE · 8 s | DONE · 8 s | FAST e REVIEW repetidos 3× cada: 6/6 DONE |
| `subagent` **assíncrono** (antes: falhava em 70 ms) | DONE · 9 s | DONE · 11 s | DONE · 9 s | DONE · 9 s | 4/4; filho carrega as extensões ambientes |
| Worker Herdr (`herdr-delegate --kind pi`) | provado nos cenários B–E da WS-003 | | | | mesmo `9router/*`; sessão Pi completa |
| `team-delegate codex review` | n/a (usa o Codex nativo, sem 9router) | | | | 5 execuções, recibo `1c0a179ac75c` |

Erratum: duas linhas da primeira rodada automática apareceram como "falha" (FAST e REVIEW síncronos) porque meu classificador casava o texto "not found" em campos auxiliares do resultado; o texto do resultado era `ok` / `DONE`, e a repetição 3× confirmou. Não houve requisição rejeitada pelo servidor em nenhuma célula; nenhum modelo inexistente no registry local ocorreu nas execuções com a correção.

Aviso esporádico `[pi-9router-ext] startup model discovery skipped: This operation was aborted`: vem do refresh em background (cache já carregado, os modelos continuam registrados) e não impediu nenhuma execução.

## 7. Dívidas remanescentes

- Divergência `combos.spec` × banco no servidor (item 2) e predominância de `codex/gpt-6.1-sol` em vez dos primeiros elos das cadeias.
- Timeout de descoberta de 5 s da extensão `pi-9router-ext` sem cache (aviso esporádico).
- `herdr-delegate` externo, sem lock próprio; `pi-herdsman` instalado e não usado.
- Eval `scope_guard` pré-existente.

## 8. Encerramento (2026-12-10)

**Classificação: `COMPLETE_WITH_KNOWN_LIMITATIONS`.** Regime de manutenção corretiva: novas mudanças só por problemas concretos nos projetos reais.

- PRs: #17 (merge `c23e1ef`) e #18 (merge `57f890c`), merge commits; `main` = `57f890c1b14249837cf65f301e0e24a22f1b9514`, igual ao estado revisado (Codex PASS, recibo `46e4df974939`) e aceito pelo gate (a única diferença após a revisão é documentação).
- Runtime ativado de `~/dotfiles` na `main` (commit instalado `57f890c`); doctor 35/35; 16 agentes; nenhum link quebrado, lock, agente Herdr ou worktree temporária do workspace.
- Regressão: suíte do workspace 335/335, Pi 34/34, secrets OK, `install.sh --profile desktop --dry-run` 0.
- Smoke real (runtime da `main`): pedido simples; pedido moderado (3 arquivos + testes, 6/6 verdes, `orchestration_route` registrado); `subagent` síncrono e assíncrono com o `worker` real (DONE); delegação Herdr (`smk1` concluiu) e **segundo escritor na mesma worktree bloqueado** pelo fluxo gerenciado (`Delegação bloqueada: worktree ocupada por smk1`); `git branch -D` bloqueado pelo `destructive-guard` com yolo `full`; gate JEV `accept` em repositório de homologação com commit inicial.
- Achado de homologação: arquivos de log de ferramentas (`.pi-lens-probe-home`) **versionados** num repositório invalidam as evidências do gate. O gate já ignora esses diretórios quando não versionados; em projetos novos mantenha `.pi-lens*/` no `.gitignore`.

### Dívidas técnicas (registro canônico; nenhuma resolvida por esta demanda)
1. Servidor 9router: combo `DEV` no banco diverge de `~/.9router/combos.spec` e as requisições predominam em `codex/gpt-6.1-sol`. Fora do escopo; decisão do dono.
2. Timeout de descoberta de 5 s da extensão `pi-9router-ext` sem cache (aviso esporádico, sem impacto observado).
3. `herdr-delegate` externo sem lock próprio: o bloqueio vale dentro de sessões Pi com `workspace.ts`; em shell puro use `worktree-lock acquire`.
4. Lock: dono identificado pelo nome do worker; sem Herdr expira em 30 min (limite de segurança).
5. `pi-herdsman` instalado e não habilitado; 6 overlays existem só para ele.
6. Eval `scope_guard` falhando desde antes da consolidação.
7. Dependências externas de instalação em HOME novo: catálogo privado do 9router e configuração do Herdr.
8. Sem CI remoto nem proteção de `main`.
9. Diretórios `lean-homolog-a/b`, `a` e outros em `/backup/workingtrees` não pertencem ao registro de worktrees do dotfiles; não foram tocados.

### Rollback
`workspace-install --rollback <backup> --sessions-closed` (backups em `~/.local/state/agent-workspace/activation/`, 28 preservados); para o código, reverter os merges `57f890c` (#18) e `c23e1ef` (#17). Branch `preserve/ws-stabilization-wip` preservada.
