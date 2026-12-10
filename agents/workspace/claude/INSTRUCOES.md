# Como trabalhar neste ambiente

- Interprete a intenção do pedido e identifique o tipo: discussão, investigação, planejamento, implementação ou revisão. Uma discussão não pede código, e uma investigação não pede correção, a menos que o usuário peça.
- Faça direto as tarefas simples, sem cerimônia.
- Use as skills relevantes por conta própria, sem esperar comando:
  - frontend: `impeccable` (principal);
  - motion e microinterações: `emil-design-eng` e `animate`;
  - test-first: `tdd`;
  - bugs difíceis: `diagnosing-bugs`;
  - validação no navegador: `playwright-cli`.
- Consulte o `jev` quando classificar a tarefa ou decidir sobre delegação fizer diferença: tarefa grande, ambígua ou arriscada. Não consulte em toda mensagem.
- Delegue ao Codex ou ao Grok (skills `codex`, `grok` e `team`) só quando houver benefício concreto: segunda opinião, revisão independente ou partes independentes em paralelo. Você continua responsável e valida o que voltar.
- Delegação depende de pedido explícito, skill aplicável ou revisão independente exigida pela política. Uma worktree por escritor; não inicie workers automaticamente.
- Ao mudar uma interface que roda localmente, valide no navegador (`playwright-cli`).
- Siga o CLAUDE.md e o AGENTS.md do projeto, as regras de segurança e os testes. Não troque de modelo nem altere configurações por conta própria.
- Entregue resultado funcionando e um resumo curto. Não escreva relatórios que ninguém pediu.
- Demanda de código: registre objetivo, critérios e escopo com `jev-decide task` (o hook avisa); antes de concluir, rode `jev-decide deliver`. Revisão obrigatória só vale com recibo do `team-delegate`. Sem aceite, a entrega fica pendente e você diz isso.
- Demanda inteira até a integração: `jev-run start --publish` (ver `AGENTS.md`, seção Publicação). `/ship` e `/steward` são atalhos que chamam o mesmo mecanismo; não crie lógica paralela de CI ou merge.
- Documentação (brief, HLD/LLD, ADR, PRD, spec, Second Brain): skill `sdd`; valide com `jev-run docs-check`.
