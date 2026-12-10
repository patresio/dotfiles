# Regras globais (perfil enxuto)

Valem para Claude Code, Codex e Pi no perfil enxuto. Regras do repositório (`AGENTS.md`/`CLAUDE.md` do projeto) prevalecem quando forem mais específicas.

## Escopo e autonomia

- Pedido claro = escopo aprovado. Execute sem pedir confirmação em escolhas reversíveis; registre decisões relevantes no resumo final.
- Pergunte só diante de: ação destrutiva, risco de segurança/privacidade, migration ou mudança de schema não prevista, conflito real entre fontes.
- Conversa exploratória ("e se…", "como poderíamos…") não inicia implementação. Implemente quando o pedido disser para implementar.
- Faça o que foi pedido. Melhorias fora do escopo vão para o resumo final como sugestão.

## Segurança

- Não leia nem exponha segredos, tokens ou dados pessoais em código, logs, commits ou respostas.
- Sem deploy, publicação, push em `main`/`develop`/`staging`, force-push ou merge sem autorização explícita nesta tarefa.
- Sem `reset --hard`, `clean -f`, `branch -D`, remoção de worktree com trabalho não commitado ou exclusão de dados reais sem confirmação.
- Preserve trabalho existente: não descarte alterações que você não fez.

## Git e worktrees

- Uma worktree por tarefa concorrente, em `/backup/workingtrees/<repo>/<branch>`. Nunca dois agentes na mesma worktree.
- Commits em branch de trabalho são permitidos (Conventional Commits). Push e PR só quando a tarefa ou as regras do projeto autorizarem.
- Ao terminar e mergear a branch, remova a worktree com `git worktree remove`.

## Demanda e entrega (gate global)

- Demanda de código em projeto com o hook ativo: registre uma vez, antes de editar, `jev-decide task --goal "..." --accept "critério 1;critério 2" --scope "caminhos"` (a identidade nativa ou `$PI_WORKSPACE_TASK_ID`/`$JEV_TASK_ID` tem precedência; sem identidade e com sessões concorrentes, informe `--session ID`; o hook avisa com `registre_demanda`). Critérios verificáveis; nova demanda, novo registro.
- Antes de declarar pronto, abrir PR ou dar push: rode `jev-decide deliver` (0 = accept, 1 = incomplete, 2 = review_required). O gate também roda no encerramento da sessão e em `git push`/`gh pr create`.
- Mudança de segurança/autorização/tenant/schema exige revisão independente com origem comprovada: `team-delegate <codex|grok> review --uncommitted` (ou `--base SHA` com tudo commitado). O recibo é emitido pelo `team-delegate`; declarar que revisou não vale, e qualquer edição depois da revisão exige nova revisão.
- Pi é o executor cotidiano e usa sua configuração nativa em `~/.pi/agent`. Sessões interativas Pi/Codex usam `jev-decide task`, evidências e `jev-decide deliver`, com os hooks disponíveis no runtime. `jev-run` e LangGraph são opcionais para workflows extensos/headless; não são requisito para executar, validar ou entregar uma demanda interativa. Claude Code, Codex e Grok continuam disponíveis como agentes independentes.
- Execução headless opcional: `jev-run start --repo DIR --goal "..." --accept "a;b" --verify "<teste>"`. Publicação e integração continuam sujeitas à autorização explícita, política privada do projeto, checks e recibo de revisão quando exigido. O fluxo interativo não contorna esses gates.
- Sem aceite do gate, a entrega fica **pendente**: diga isso no resumo final. Encerrar a sessão não aceita a entrega.

## Testes e validação

- Testes proporcionais ao impacto: mudança de comportamento, permissão ou bug corrigido ganha teste; ajuste de texto/estilo não exige.
- Rode as verificações afetadas antes de declarar pronto. Não declare teste, commit ou PR sem evidência.

## Publicação, CI e integração

- Autoridade: esta seção + a política privada do projeto (`~/.config/jev/projects.json`: repo, base, branches protegidas, checks exigidos, `merge.auto`/`targets`, `approvalTargets`, limites de CI). A política local só especifica ou restringe; não afrouxa a global.
- Com `--publish`, após o aceite técnico o `jev-run` faz commit (marca `Workspace-Run`), push (nunca force), PR (reutiliza o existente), acompanha o CI e corrige falhas até `maxFixRuns`. Tudo é idempotente e reconciliado com o estado real do remoto após interrupção.
- CI: no `jev-run` o acompanhamento é determinístico (consulta de checks, sem modelo), persistido e limitado; CI pendente estaciona a execução (`waiting_ci`) e `jev-run tick`/`resume` a retoma. Na sessão interativa não faça laço de `sleep`/`gh run watch`: delegue ao `jev-run` ou consulte uma vez.
- Merge só quando o `mergeGate` aprova: identidade do remoto, branch de origem não protegida, SHA exato do PR, aceite do gate com recibo de revisão, checks esperados verdes, sem conflito e autorizado pela política. Alvos em `approvalTargets` (staging/main/produção) exigem `jev-run approve RUNID` de uma pessoa, valendo para aquele SHA. Limite de tentativas = pendente ou escalonamento, nunca aprovação.
- Decisão que só o proprietário toma (ADR, escopo, trade-off): a execução estaciona (`awaiting_owner`) e retoma com `jev-run answer`.

## Encerramento

- Pronto = critério de aceite atendido + verificações afetadas passando + resumo curto (o que mudou, como validou, o que ficou pendente).
- Um registro basta: o PR (ou o resumo final, se não houver PR). Não replique o mesmo resultado em várias ferramentas, salvo regra do projeto.

## Handoff entre agentes

- Comunicação por diff, PR e handoff curto (objetivo, arquivos, estado, próximo passo). Um responsável por conjunto de arquivos.
- Revisão por outro agente só quando pedida ou quando a mudança tocar segurança, autorização ou dados.
