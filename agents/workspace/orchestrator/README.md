# `jev-run`: ciclo de correção e ferramentas de documentos

## Ciclo (LangGraph)

```sh
jev-run start --repo DIR --goal "..." --verify "npm test" [--accept "a;b"] [--doc docs/x.md] [--review codex|grok|claude] [--attempts 3]
```

```
implement (Pi isolado) -> verify (seus comandos) -> evaluate (Jev) -- CONTINUE --> implement
                                                        └─ ACCEPT: done · ESCALATE: volta ao modelo principal
```

- Só roda quando chamado. Não publica, não faz commit, não registra demanda.
- Área sensível (segurança, autorização, tenant, schema) passa por `team-delegate review` antes da avaliação.
- Tentativa que não altera nada escala sem reavaliar; tentativas esgotadas escalam.
- Um escritor por worktree (mesma trava do `herdr-delegate`). Ctrl-C cancela e mata os processos.
- O executor roda em `bubblewrap`, só lê e edita dentro do repositório, sem shell e sem MCP.
- Não há retomada: rode de novo; o trabalho já feito está na worktree.

Saída JSON; código 0 done, 2 escalado, 130 cancelado. Dependências: `workspace-install --deps`.

## Documentos (skill `docs`)

`jev-run docs-check | docs-deps | docs-plan | docs-id | docs-dispatch | docs-route | docs-integrate | event | queue`. Detalhes no cabeçalho de `src/cli.ts`.
