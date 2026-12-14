# JEV: decisão no checkpoint de entrega

O JEV responde uma pergunta: o que foi pedido está atendido? `ACCEPT`, `CONTINUE` ou `BLOCKED`, com motivo curto e próxima ação. Não administra demandas, não registra evidência, não bloqueia ferramentas, não continua sessões. O orquestrador executa e corrige; o GitHub publica e integra; o Second Brain registra.

```sh
jev-decide evaluate --request @pedido.md --report @relatorio.md \
  --doc docs/spec.md --check "npm test=0" --tests @saida.txt --review @revisao.md \
  --accept "critério 1;critério 2"
```

- **Quando:** uma vez, ao fechar um trabalho que justifique uma segunda conferência. Projeto simples não precisa.
- **Juiz:** modelo Jev da TypeSafe (`judge.ts`, `TYPESAFE_API_KEY`). Pedido, docs, relatório, testes e achados saem da máquina, com segredos e dados pessoais redigidos; a redação é por padrões, então não passe arquivo de segredo nem dump de dados.
- **Pisos locais:** verificação com saída diferente de 0 ou `REVIEW_RESULT: FAIL` nunca viram `ACCEPT`; confiança abaixo de 0,6 vira `CONTINUE`.
- **Publicação:** falta de autorização para push/PR/merge/deploy não invalida trabalho local concluído.
- **Sem avaliação** (sem chave ou rede): `verdict: null`, código 3. Não é aceite nem bloqueio; diga no resumo.
- `jev-decide hook` existe só para configurações antigas e não faz nada.

Os demais arquivos desta pasta não são o JEV: `orchestration.ts` (sinais de competência para a skill `orchestrate`), `worktree-lock.ts`, `router-drift.ts`, `shared.ts`.
