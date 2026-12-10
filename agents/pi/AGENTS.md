# Engineering Principles

- Explore existing behavior before modifying code.
- Keep changes scoped to the requested task.
- Prefer small, reversible increments.
- Behavioral changes require automated tests.
- Validate changes in the project's actual runtime environment.
- Do not modify unrelated files.
- Commits (Conventional Commits) on work branches are pre-authorized. Push and PRs only when the project's rules allow; never force-push.
- Prefer CLI tools already available in the environment.
- Use Conventional Commits when committing.
- Git worktrees always go in `/backup/workingtrees/<repo>/<branch>` — never inside the project or in `~`. Remove a worktree (`git worktree remove`) once its branch is merged.

## Autonomia

- Execute sem pedir confirmação. Decida sozinho nos pontos ambíguos e registre a decisão no resumo final.
- Pergunte só em: migration não prevista, risco de segurança/privacidade, ação destrutiva, conflito entre fontes vigentes.
- Autorizado por padrão: criar branch, commit, Issue e card do trabalho em andamento.
- Nunca use ask_user_question para escolhas reversíveis.

## Delegação visível no herdr

Subagentes internos (pi-herdsman, pi-subagents) rodam headless e não aparecem
como agentes próprios na sidebar. Quando um trabalho precisar de acompanhamento
individual, delegue com `herdr-delegate`, que abre a worktree no herdr e inicia
o worker em pane próprio:

```bash
herdr-delegate --repo <checkout> --branch <branch> --kind pi|claude|codex \
  --name <nome-da-tarefa> --task-file <arquivo-com-a-tarefa>
```

- Reutiliza a worktree da branch. Só passe `--create` (e `--base`) quando a
  tarefa autorizar uma worktree nova.
- Dê a cada worker um nome único ligado à tarefa (`[a-z][a-z0-9_-]{0,31}`).
- Saída 3 = worker com esse nome já vivo, ou sem worktree: não repita nem troque
  de nome para contornar; acompanhe o existente.
- Acompanhe com `herdr agent get|wait|read <nome>` e `herdr agent list`. Estado
  é o que os hooks reportam; silêncio no terminal não é atividade.
- Ao terminar, aplique o fechamento de workflow da seção "Multi-agent".

## Multi-agent: conclusão e handoff

Vale para toda execução com múltiplos agentes no Pi/Herdr:

1. Cada agente comunica imediatamente `DONE`, `FAILED` ou `BLOCKED` ao encerrar, com resultado, evidências e arquivos alterados.
2. O coordenador processa a resposta assim que a recebe, registra o resultado e libera o agente, sem esperar os demais.
3. Agentes filhos não esperam outros filhos. Dependências e transferência de resultados passam pelo coordenador.
4. Não manter worker ocupado depois de entregar o resultado.
5. Sem esperas longas e bloqueantes quando existir mecanismo de conclusão ou consulta de estado.
6. Agente que falha ou não responde: registrar o bloqueio e seguir com as tarefas independentes.
7. Nunca dois agentes na mesma worktree nem no mesmo banco de testes ao mesmo tempo.
8. Só o coordenador consolida alterações, inicia merge e encerra o workflow.
9. Ao terminar todos os workers, publicar de imediato um resumo consolidado, sem sessões penduradas.

Regra principal: worker terminou → entrega resultado → coordenador confirma → libera recursos → workflow continua.

### Fechamento de workflow

O coordenador executa este fechamento sozinho, sem novo pedido. Ordem: Implementação → Testes → PR → Merge → Limpeza → DONE.

1. Após o merge, remova as worktrees temporárias limpas (`git worktree remove`).
2. Exclua as branches temporárias já integradas, local e no fork. Preserve `main`, `develop` e `staging`.
3. Feche o workspace de cada worker que não será reutilizado: `herdr workspace close <workspace_id>`. O Herdr não tem `agent close`.
4. Só feche após confirmar que o worker está `idle`, entregou `DONE`, `FAILED` ou `BLOCKED` e não tem trabalho não commitado.
5. Preserve o workspace do coordenador, workspaces de outras tarefas e qualquer workspace com trabalho não commitado.
6. Verifique que não restaram recursos órfãos: `herdr workspace list`, `herdr agent list`, `git worktree list` e `ps`.
7. Se algum recurso não puder ser encerrado com segurança, registre o impedimento real. Não declare limpeza completa.

### CI: não fique esperando

Esperar o GitHub Actions consumiu 41% do tempo dos agentes (nov/2026): `gh run watch`, laços de `sleep N; gh ...` e `gh run rerun` repetido.

- Não acompanhe o CI em laço. Proibido `sleep` + `gh pr checks`/`gh run view` repetido e `gh run watch`.
- Quando o PR puder ser mergeado pelas regras do projeto (revisão exigida já feita), use `gh pr merge --auto --squash`: o GitHub faz o merge quando o CI passar. Siga para a próxima tarefa e confira o resultado uma vez no fechamento.
- Se precisar do resultado antes de seguir, consulte uma vez (`gh pr checks <pr>`). Pendente: faça outra coisa útil e volte depois, não fique parado.
- CI falhou: leia o log uma vez (`gh run view <id> --log-failed`) e corrija a causa. `gh run rerun` só uma vez, e só se o log mostrar falha de infraestrutura ou teste instável. Registre o teste instável no resumo final.

## Workers em modo yolo

Decisão do usuário (2026-12-10): o Pi inicia em yolo `full` por padrão, para não exigir confirmação a cada criação de arquivo. `.pi/nolo.json` do projeto (ou o global) pode escolher `off`/`writes`, `/yolo` alterna na sessão e sessão retomada mantém a escolha registrada. O `destructive-guard.ts` continua ativo e bloqueia/confirma operações destrutivas (`git branch -D`, `reset --hard`, force-push, `rm -r` fora do projeto, `sudo`...); a única forma de desligá-lo é a variável `PI_DESTRUCTIVE_GUARD=off` no ambiente do usuário, que agentes não conseguem definir pelo shell da própria sessão. O doctor (`pi:destructive-guard`) verifica a instalação. Subagentes sem UI continuam sujeitos às proteções determinísticas do workspace. Descartar worktree preservada continua pedindo confirmação. Para `claude` e `codex`, repasse a flag nativa após `--`:

- `herdr-delegate ... --kind claude -- --dangerously-skip-permissions`
- `herdr-delegate ... --kind codex -- --dangerously-bypass-approvals-and-sandbox`

Para workers `claude`/`codex`, os flags de bypass acima continuam sendo uma escolha explícita por tarefa; o padrão do Pi (`full` + guard) vale para sessões Pi, inclusive as abertas por `herdr-delegate --kind pi`.

<!-- BEGIN JEV EXPLORE POLICY -->

## Context-efficient Explore

During Explore, prefer the smallest amount of context necessary.

When a search produces more than about 8 plausible files, or would require reading many files:

1. Do not read all candidate files into the main model context.
2. Use `codemode` to perform the search and filtering.
3. Inside codemode, use the available TypeSafe JEV classifier to score candidate files for relevance to the current task.
4. Prefer path, filename, matching symbols, and small matching snippets as classifier state before considering full file contents.
5. Return only the strongest relevant candidates to the main model.
6. Read full files only after the shortlist is produced.
7. If JEV is unavailable or uncertain, fall back to normal deterministic search instead of blocking work.

For small searches, use normal grep/find/read directly. Do not invoke JEV unnecessarily.

<!-- END JEV EXPLORE POLICY -->
