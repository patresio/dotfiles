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
