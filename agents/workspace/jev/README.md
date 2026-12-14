# JEV: decisão tipada no checkpoint de execução

O Jev (TypeSafe, `POST https://api.typesafe.ai/v1/systemone`) é um modelo de decisão probabilístico. Aqui ele escolhe entre três caminhos, com confiança e probabilidades:

| veredito | significado | código |
|---|---|---|
| `ACCEPT` | seguir | 0 |
| `CONTINUE` | corrigir os `findings` e verificar de novo | 1 |
| `ESCALATE` | o modelo principal resolve a incerteza | 2 |

```sh
jev-decide evaluate --request @pedido.md --report @relatorio.md \
  --doc docs/spec.md --check "npm test=0" --tests @saida.txt --review @revisao.md \
  --accept "critério 1;critério 2"
```

- **Quando:** depois de trabalho significativo. Nunca por ferramenta, nunca obrigatório em projeto simples.
- **Pisos locais:** verificação com saída diferente de 0 ou `REVIEW_RESULT: FAIL` nunca viram `ACCEPT`.
- **Incerteza:** confiança abaixo de 0,7 vira `ESCALATE`. Sem chave, rede ou resposta válida: `ESCALATE` com `evaluated: false`.
- **Sem repetição:** a mesma entrada devolve a decisão anterior (`cached: true`, em `~/.local/state/jev`).
- **Publicação:** falta de autorização para push/PR/merge/deploy não invalida trabalho local concluído.
- **Privacidade:** só o que você passa sai da máquina, com segredos e dados pessoais redigidos por padrões. Não passe arquivo de segredo nem dump de dados.
- `jev-decide hook` existe só para configurações antigas e não faz nada.

## Fluxo automático no Pi

`pipeline.ts`, carregado pela extensão do workspace. Você só escreve o pedido:

```
pedido -> (falta detalhe? o agente pergunta) -> agente faz -> review -> segurança -> QA -> Jev
                                                  ^___________ reprovou: corrige e recomeça ___|
```

Só dispara quando arquivos mudam (pergunta e conversa não passam por revisão). Até 3 correções. Mensagem nova cancela a verificação em andamento. `JEV_PIPELINE=0` desliga.

O ciclo automático de correção que usa este avaliador é o `jev-run start` (`../orchestrator/README.md`). Os demais arquivos desta pasta não são o JEV: `orchestration.ts`, `worktree-lock.ts`, `router-drift.ts`, `shared.ts`.
