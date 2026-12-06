> Cópia pública sanitizada. Identidades, caminhos e referências originais estão preservados no backup privado; os resultados históricos não foram reexecutados.

# Workspace agêntico: estado operacional (2026-12-04, finalização)

> Registro histórico de evidências. O guia operacional atual (instalação, modos, recuperação) é `guia-operacional.md`.

Legenda: **I** instalado · **D** descoberto pelo runtime · **C** consultado · **A** efetivamente aplicado · **V** validado em sessão real.
Evidência = execução real (telemetria em `~/.claude/state/jev-decisions/` ou nos diretórios de estado das sessões de validação).
Sessões de validação: `claude -p`, `codex exec` e `grok -p` no worktree novo do Projeto A (sem nenhuma configuração local do projeto).

## 1. Matriz por componente e agente

| Componente | Claude Code | Codex 0.173 | Grok 1.0.100 | Evidência e limite |
|---|---|---|---|---|
| Hooks JEV (um comando, nível de usuário) | I D A V | I D A V | I D A V | Instalados em `~/.claude/settings.json`, `~/.codex/hooks.json`, `~/.grok/hooks/jev.json`; valem para todas as worktrees; só atuam onde há overlay `projects`. |
| Trust dos hooks | não exige | **resolvido** pelo mecanismo oficial (TUI "Trust all", grava `[hooks.state]`) | não exige | `--dangerously-bypass-hook-trust` e `--trust` **não** servem (o 2º não cobre hooks). |
| Entrega de contexto JEV | no prompt | no prompt | **adiada** ao 1º PostToolUse | Doc oficial do Grok: stdout do UserPromptSubmit é descartado. Entrega por `hookSpecificOutput.additionalContext` do PostToolUse (`delivered:true, deferred:true`). Sem nenhuma ferramenta no turno, o aviso do Grok não chega. |
| Skills compartilhadas (fonte única) | D V | D V | D V | `<dotfiles>/agents/skills` (7). `~/.claude/skills` e `~/.agents/skills` só têm links. `skills-check` valida a spec. |
| Skill selecionada → carregada | V (portão) | V | V | Claude ignorou o aviso em 2 de 3 rodadas (na 2ª o portão negou 1 chamada e ele carregou; na 3ª, depois de corrigir o texto da skill, carregou sozinho). Codex e Grok carregaram sem portão; no Codex o portão também atuou uma vez numa chamada de `crg-sync`. |
| Skills do projeto no worktree | D V | D V | D V | 9 skills versionadas em `.agents/skills`; Claude as vê por symlink criado no SessionStart. |
| code-review-graph | I A V (MCP+CLI) | I A V (**só CLI**, por política "sem MCP") | I A V (MCP do `.mcp.json` + CLI) | Os 3 usaram grafo + `rg` por nome e citaram o ponto cego do alias. |
| `crg-sync` (inclui arquivos novos) | V | **parcial** | V | No sandbox do Codex o `git add -N` não grava o índice do worktree: arquivo novo não entra (agora avisa). O SessionStart roda fora do sandbox e cobre o que existe ao abrir a sessão. |
| MCP real | V (CRG: 6.516 nós; Context7: `/django/django`) | n/a (sem MCP) | V (CRG) | Grok também lista `rea` (projeto projeto-c, escopo global). |
| Second Brain (camadas) | V | V | V | Os 3 responderam o próximo passo do HANDOFF e a política de leitura nova do AGENTS.md. |
| Prevenção de loops (PreToolUse) | V | V | V | Negação real nos 3 runtimes com limite forçado (`JEV_LIMITS`): Claude parou em 2, Codex em 1, Grok em 3 e, no teto, o guard falhou aberto e ele concluiu. |
| Stop gate (conclusão sem evidência) | V só no experimento anterior | apenas doc | doc oficial permite bloquear; **não** exercitado | Em SHADOW no projeto. |
| Continuidade entre agentes | V | V | V | Revezamento Claude → Codex → Grok por arquivo de handoff, mesmo worktree: 157 arquivos de teste → 3 maiores → 1.396 linhas. `git status` limpo. |
| Herdr / team-delegate | I D | — | — | `herdr-projects` removido (ver §5). `herdr-delegate` ok. |

## 2. Skills: descoberta, carregamento e execução (medidos separadamente)

Rodada final, pedido sem citar skill ("Quais funções chamam get_active_membership…"), `skill_selection` ACTIVE:

| Etapa | Claude | Codex | Grok |
|---|---|---|---|
| Descoberta (agente lista a skill no catálogo) | sim | sim (não lista `diagnosing-bugs`: desabilitada de propósito no config.toml) | sim |
| Seleção JEV aplicada (`application.applied`) | sim | sim | sim |
| Carregamento (`skill_loaded`) | `Skill` após negação do portão | `cat SKILL.md` no shell | `read_file` (campo `target_file`) |
| Execução do procedimento (`crg_use` após o carregamento) | `crg-sync` + `query` (após corrigir o texto da skill) | `search`/`query` (sem sync, ver §1) | `crg-sync`, MCP `semantic_search`/`query_graph`, CLI |

Descobertas que mudaram o código: o Grok chama `read_file` com `target_file` (antes invisível ao detector de loop e de edição); o Claude deixava de rodar o `crg-sync` por ler "não altere arquivos" como proibição (a skill agora diz que o sync escreve só no cache ignorado); o catálogo mudou e o gate derrubou `skill_selection` para SHADOW até a reavaliação (acc 1,0; cobertura 0,92; voltou a ACTIVE).

## 3. Camadas de decisão: classificação, recomendação, entrega e aplicação

| Camada | O que é | Onde se vê |
|---|---|---|
| Classificação | resposta do JEV validada | evento `decision` |
| Recomendação | valor efetivo (JEV ou piso determinístico) | `decision.effective` |
| Entrega de contexto | o runtime recebeu o texto | evento `injection` (`delivered`, `deferred`) |
| Aplicação | efeito no fluxo (`applied`) ou barreira (`guard`) | eventos `application` e `guard` |

Nada é declarado aplicado quando o runtime não entrega: Model Router, Reasoning Router, Tool Result Filter e compactação só registram. Os 16 contratos e o auxiliar (`fix_equivalence`) estão preservados; o piso determinístico segue valendo.
ACTIVE no Projeto A (overlay `projects`, inclui `/caminho/worktree-de-validacao`): task_classification, skill_selection, diff_triage, incident_triage, memory_retrieval; loop guard ACTIVE; stop guard SHADOW. `scope_guard` reprovou (acc 0,67) e fica em SHADOW, assim como os pontos sem avaliação.

Prevenção de loops, agora em escada: aviso no limite → negação só da **repetição ociosa** (mesma chamada, mesmo estado do código, sem edição entre elas) → teto de 3 negações por tarefa e depois falha aberto. Pedido explícito do usuário ("três vezes", "de novo", "repita"…) suspende sinais e negações do turno. Portão de skill: 1 negação por turno.

## 4. OFF × SHADOW × ACTIVE (rodada anterior, mantida como registro) (claude -p, sonnet, Projeto A, n=1 por braço)
| Tarefa | Modo | Turnos | Tempo | Custo | Observação |
|---|---|---|---|---|---|
| A: chamadores de get_active_membership | OFF | 11 | 26 s | $0,202 | grafo, 29/29 |
| | SHADOW | 4 | 15 s | $0,103 | só grep, 0/29 funções |
| | ACTIVE | 9 | 25 s | $0,102 | skill carregada, 29/29 |
| B: dependentes de _membership_for_request | OFF | 7 | 18 s | $0,114 | |
| | SHADOW | 6 | 20 s | $0,107 | |
| | ACTIVE | 8 | 20 s | $0,088 | skill **não** carregada |
| Edição em permissions.py | OFF | 3 | 8 s | $0,090 | sem triagem |
| | SHADOW | 3 | 10 s | $0,015 | registra triagem/stop |
| | ACTIVE | 7 | 19 s | $0,079 | triagem injetada; Stop barrou 1x |

Leitura honesta: OFF e SHADOW têm comportamento idêntico por construção e ainda assim variaram 2x em custo e 11 vs 4 turnos, então a variância do modelo supera qualquer efeito medível com n=1. **Não há evidência de economia nem de ganho de qualidade.** Retrabalho: não medido.

## 5. Herdr: causa e decisão
`herdr-projects` estava **desabilitado** desde 03/12 (o teste esperava "disabled") e foi **desinstalado** em 04/12 15:36 na limpeza de ferramentas sem uso (`herdr plugin uninstall`, binário removido), junto com graphify, workmux, worktrunk e pi-coding-agent. Não foi reinstalado: seria desfazer uma remoção aprovada. A falha real era resíduo: o `config.toml` chamava o binário a cada 15 s (erro 127 no log) e mantinha atalho e comentários. Removidos do `terminal/herdr/config.toml`; o log parou de registrar o erro. O teste agora exige a ausência.

## 6. Projeto A: consolidação executada (branch `chore/workspace-agentic-consolidation`, worktree `/caminho/worktree-de-validacao`, base `upstream/develop` [referência no backup privado], 2 commits locais, sem push)
| # | Ação | Resultado |
|---|---|---|
| 1 | Coluna "dono" no docs/README | **Não aplicada**: o repositório não define donos por fonte e inventar contraria a regra. |
| 2 | Estado das waves | Aviso fixo "o Registry prevalece" em **34** cabeçalhos que divergem do Feature Registry (de 110 comparados; 76 já coincidiam). Status original preservado. |
| 3 | Design system | `docs/design-system/README.md`: índice de evidências reais (tokens, primitivos, marca) e lacunas explícitas; sem padrão novo. Linkado no docs/README. |
| 4 | Second Brain | `second-brain/README.md` (camadas, destino de cada registro) e AGENTS.md §6: leitura obrigatória = CONTEXT + topo do HANDOFF. `CURRENT-STATE.md` **não** foi reescrito (fatos de produção que não reverifiquei). |
| 5 | Skills do projeto | 9 skills + `skills-lock.json` versionados (commit `[referência no backup privado]`); `tdd` e `diagnosing-bugs` saem do projeto (fonte única no dotfiles; `agents/openai.yaml` do tdd preservado lá). |
| 6 | `ai-memory-*` | Fora do ar de fato: binário e servidor inexistentes, e a porta 49374 respondia **HTML de outro serviço**. Hook do Grok, MCP do Grok e as 6 skills movidos para backup. Sem referência no repositório. |
Commits: `[referência no backup privado]` (docs) e `[referência no backup privado]` (skills). Foram feitos com `--no-verify`: o hook do repo chama `pre-commit`, removido na limpeza; rodei `pre-commit` via `uvx` e o ruff não tinha arquivo Python para checar.

## 7. Limitações reais
- Gate de ACTIVE fraco: 8 a 12 exemplos por ponto, escritos por mim. Não há evidência de economia ou de ganho de qualidade; rodadas com n=1 variam 2x só por ruído.
- O bloqueio de loop foi provado com **limite forçado** (`denyInvestigation=1`); repetição orgânica improdutiva não ocorreu nas rodadas. A isenção por pedido explícito está coberta por teste unitário, não por sessão real.
- `no_progress`: o falso positivo de edição por script foi corrigido (ver §11); a detecção vale só dentro de repositório git.
- Execução de skill só é provável para `graph-investigation`; para as demais não há sinal confiável.
- `crg-sync` no sandbox do Codex não inclui arquivos novos. O CRG não resolve chamadas por alias (`authorization.get_active_membership`); o `rg` por nome é obrigatório e foi usado.
- Skills vendorizadas `implement` e `retro` têm description sem gatilho de uso; não alterei (divergiria do lock).
- Model/Reasoning router, filtro de resultado e compactação: sem mecanismo suportado pelos runtimes.
- Não cobertos: Stop gate no Codex/Grok, Design Judge (sem catálogo), aprovação humana de lições candidatas.

## 8. Pendências do fechamento (ver §11)
Sem pendência técnica de configuração. Restam apenas decisões do usuário: push/PR da branch do Projeto A e commit das alterações anteriores do próprio usuário nos dotfiles (20 arquivos modificados e 7 novos de `agents/pi`, `bootstrap`, `manifests` etc., mais 5 deleções em staging), que não foram tocadas.

## 9. Reinicializar e homologar
Hooks e skills são lidos na abertura da sessão; feche as sessões abertas e inicie novas:
```sh
lean-install && skills-check                                   # links e spec (rc 0)
cd /caminho/worktree-de-validacao   # ou qualquer worktree do Projeto A
claude                                                         # Claude Code: hooks de ~/.claude/settings.json
codex                                                          # Codex: se pedir "Hooks need review", escolha "Trust all and continue"
grok                                                           # Grok: hooks de ~/.grok/hooks/jev.json
node --test <dotfiles>/agents/lean/tests/*.test.mjs            # 64 testes
bash <dotfiles>/agents/lean/tests/test-claude-first.sh         # 53 ok, 0 falhas
jev-decide status; jev-decide report                           # modos e linhagem decision → application → skill_loaded → crg_use
```
Desligar tudo: `jev-decide kill on`. Automação: `claude -p` precisa de `</dev/null` e não sobrevive a processo em segundo plano da ferramenta de shell (403 de autenticação).

## 10. Proposta original de consolidação (histórico)
Achados: (a) governança já boa: AGENTS.md único, docs/README com precedência, histórico separado; (b) 117 dos 145 md de engenharia são waves (38 features × 3 docs) com vocabulário de estado próprio (DRAFT/APPROVED/READY) que colide com o Registry: 41 candidatos, 1 stale confirmado (F014); (c) `.agents/skills` e `.claude/` do projeto não são versionados, então skills e hooks não chegam às worktrees; (d) não há doc canônica de design system (só brand-identity.md); (e) second-brain/CURRENT-STATE repete SHAs e fatos do DELIVERY e envelhece rápido.

Estrutura proposta:
1. **Produto/Arquitetura/Domínio/Operação**: manter como estão. Acrescentar a `docs/README` só a coluna "dono" por fonte.
2. **Estado das waves**: um cabeçalho padronizado `Registry-State: <ref>` em spec/plan/contract no lugar de `Status/State` próprios (ou um aviso fixo de que o Registry prevalece). Corrige a classe de ruído medida; F014 plan/spec primeiro.
3. **Design system**: criar `docs/design-system/README.md` apontando tokens, famílias e componentes reais (hoje implícitos no código das branches 439-ds-*). Fonte do Design Judge.
4. **Second Brain**: três camadas: obrigatória (CONTEXT, CURRENT-STATE enxuto, HANDOFF), consultável por JEV (PRIORITIES, ALCATEIA, DECISIONS, `lessons/`) e histórico (nunca obrigatório). CURRENT-STATE só com fatos datados e com link de evidência, sem SHAs duplicados. Lições candidatas de `lessons-candidates.jsonl` entram por confirmação humana.
5. **Skills do projeto**: versionar `.agents/skills/` (padrão agentskills, lido por Codex e Grok) e ligar ao Claude por symlink; remover as duplicatas de `tdd`/`diagnosing-bugs` após comparar com as lean.
6. **ai-memory-\***: decidir se ficam; hoje competem com o Second Brain e estão habilitadas no Codex.
Executado conforme o §6.

## 11. Fechamento operacional (etapa de configuração encerrada)
| # | Decisão | Resultado |
|---|---|---|
| 1 | 9 skills não rastreadas do checkout principal | Comparadas com a branch: **9 de 9 idênticas**; backup em `~/.cache/skills-migration-backup-[referência no backup privado]/project-agents`. `.agents/` e `skills-lock.json` estão em `.git/info/exclude` (ignorados), então a integração os sobrescreve sem conflito e sem perda. Mantidas no lugar até lá, para o checkout principal não perder as skills. |
| 2 | pre-commit e Graphify | `pre-commit` reinstalado (`uv tool install`); `git hook run pre-commit` e `pre-commit run --files` (62 arquivos da branch) funcionam (ruff sem arquivo Python a checar). Graphify é **residual**: o Makefile não tem `graphify-update`, a doc o chama de opcional e só os hooks locais `post-commit` e `post-checkout` o chamavam (já quebrados); removidos, com backup em `.../git-hooks`. A frase condicional do AGENTS.md ("se `graphify` existir") continua correta e não foi alterada. `--no-verify` não é mais necessário. |
| 3 | MCP | CRG definido uma vez: `.mcp.json` do projeto (Claude e Grok o leem; Grok validado depois da mudança: 6.516 nós). `~/.mcp.json` (duplicata via `uvx`) removido, com backup. `rea` saiu do `~/.grok/config.toml` e vive em `/caminho/privado/projeto-c/.grok/config.toml`: `grok mcp list` mostra `rea (project)` só no Projeto Exemplo e nada no projeto-a. Context7 segue no escopo de usuário do Claude. |
| 4 | `herdr-projects` e `ai-memory-*` | Seguem removido e desativado. Second Brain é a memória do projeto (camadas no `second-brain/README.md`). |
| 5 | Falso positivo do `no_progress` | Corrigido por assinatura da árvore git (`status -uall` + `diff HEAD --shortstat`) a cada chamada de shell: mudança conta como edição e progresso, seja qual for o script. Teste real em repositório temporário. |
| 6 | Commits dos dotfiles | 3 commits locais seletivos (abaixo). `settings.json` entrou só com os hooks, via índice temporário; as alterações do usuário continuam não commitadas e o staging dele ficou intacto. |
| 7 | Branch do Projeto A | 2 à frente e 0 atrás de `upstream/develop` ([referência no backup privado]), `merge-tree` sem conflitos, árvore limpa, pre-commit ok. Sem push e sem merge. |
| 8 | Execução | `lean-install` ok, `skills-check` rc 0, 64 testes, regressão 53 ok / 0 falhas. |

Commits locais
- dotfiles (`chore/claude-first`): `[referência no backup privado]` camada JEV + hooks + ferramentas; `[referência no backup privado]` fonte única de skills; `[referência no backup privado]` resíduos do herdr-projects.
- Projeto A (`chore/workspace-agentic-consolidation`): `[referência no backup privado]` docs (Registry, design system, Second Brain); `[referência no backup privado]` skills do projeto. Ambos feitos com `--no-verify` antes de o pre-commit voltar; o hook foi reexecutado sobre todos os arquivos da branch com sucesso.

Estado das working trees
- `/caminho/privado/projeto-a` (develop, [referência no backup privado]): só `.playwright-mcp/` não rastreado (preexistente) e as 9 skills ignoradas.
- `/caminho/worktree-de-validacao`: limpa, 2 commits locais.
- `<dotfiles>`: apenas trabalho anterior do usuário pendente (32 entradas); nenhuma alteração desta integração fora de commit.

Impedimentos reais: nenhum de configuração. Permanecem as limitações do §7 (gate com poucos exemplos, loop provado com limite forçado, `crg-sync` sem arquivos novos dentro do sandbox do Codex).
