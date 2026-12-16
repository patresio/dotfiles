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
  --accept "critério 1;critério 2"   # --diff @arquivo; padrão: da base da branch (a principal mais próxima) até a árvore atual
```

- **Quando:** depois de trabalho significativo. Nunca por ferramenta, nunca obrigatório em projeto simples.
- **Pisos locais:** verificação com saída diferente de 0 ou `REVIEW_RESULT: FAIL` nunca viram `ACCEPT`.
- **Incerteza:** confiança abaixo de 0,7 vira `ESCALATE`. Sem chave, rede ou resposta válida: `ESCALATE` com `evaluated: false`.
- **Sem repetição:** a mesma entrada devolve a decisão anterior (`cached: true`, em `~/.local/state/jev`), e o `nextAction` avisa que só uma evidência nova muda a resposta.
- **Publicação:** falta de autorização para push/PR/merge/deploy não invalida trabalho local concluído.
- **Privacidade:** só o que você passa sai da máquina, com segredos e dados pessoais redigidos por padrões. Não passe arquivo de segredo nem dump de dados.
- `jev-decide hook` existe só para configurações antigas e não faz nada.

## Fluxo automático no Pi

`pipeline.ts`, carregado pela extensão do workspace. Você só escreve o pedido:

```
pedido -> (falta detalhe? o agente pergunta) -> agente faz -> Jev compara o resultado pedido com diff e evidências observadas
   -> [review | segurança (se houver risco) | tela/unslop (se mudou tela)] -> QA (se mudou código) -> fim
```

- **Evidência proporcional:** o pedido define o resultado esperado (código, documentação, pesquisa, diagnóstico, Git, infraestrutura, deploy ou misto). O pipeline captura resultados de ferramentas da sessão, limita/redige a saída e envia junto ao relato e ao diff. Operações e investigações podem ser avaliadas sem diff; relato sozinho não comprova execução. Tarefas mistas exigem ambos os resultados. Falha observada não resolvida não pode ser aprovada. Mesma evidência não dispara nova rodada; nunca se exige edição artificial para manutenção. Ausência de modelo/evidência não conta como aceite.
- **Jev sobre as evidências:** abaixo de 0,3 volta para o agente com o motivo (falta parte do pedido, verificação falhando, resultado não demonstrado…); entre 0,3 e 0,6, ou sem resposta, segue e a conclusão diz que não houve validação.
- **Piso local de verificação:** só um executor reconhecido (teste, build, lint, tipos: `npm test`, `pytest`, `cargo test`, `tsc`, `node --test`, `make check`, scripts `*test*.sh`…) cuja última execução conclusiva falhou reprova sem consultar o modelo, citando comando e código (`` `npm test` saiu 1 ``). O comando é lido respeitando aspas, `sh -c`, redirecionamentos e wrappers (`sudo`, `env`, `npx`, `uv run`, `cd`). A falha só some quando a mesma verificação passa de novo; o registro não tem janela.
- **O resto vai para o modelo:** `grep`, `[ ]`, `git diff --check`, cadeias mistas (`git diff --quiet && npm test`) ou outra ferramenta que falhou não zeram a nota sozinhos; seguem visíveis (`failed: true`) para o Jev julgar.
- **Pipe:** o bash do Pi roda sem `pipefail`; `npm test | tail` saindo com 0 não prova sucesso e não limpa uma falha. O agente é orientado a repetir sem pipe.
- **Segurança:** sempre em arquivo ou código sensível; também quando o Jev vê risco (0,2 ou mais), não responde ou o diff não cabe inteiro.
- **Tela:** toda mudança em arquivo de interface (ou marcação/estilo em JS/TS) é auditada com o `unslop`; reprovação volta para correção.
- **Só dano concreto volta:** o Jev julga cada reprovação (pedido não atendido, algo quebrado, falha explorável, perda de dados). O resto aparece como aviso no fim.
- **Documento puro:** só review.
- **Arquivos mudados por revisor ou QA:** o diff final passa de novo por Jev e review; segurança e tela só se o código de produto mudou.
- **Correções:** até 3. A mesma reprovação sobre a mesma árvore (motivo, verificação e conteúdo, não o texto do modelo) para antes; mudança nova é nova tentativa. Revisão sem veredito ou erro interno repetidos também param com relatório. A parada é um relatório de até 6 linhas: status, motivo, evidência, revisões, correções tentadas e próximo passo; a saída completa dos revisores vai só para o agente.
- **Interrupção:** mensagem nova para a verificação, que fica pendente e é refeita ao fim da resposta (enquanto a sessão estiver aberta).
- `JEV_PIPELINE=0` desliga.

O ciclo automático de correção que usa este avaliador é o `jev-run start` (`../orchestrator/README.md`). Os demais arquivos desta pasta não são o JEV: `orchestration.ts`, `worktree-lock.ts`, `router-drift.ts`, `shared.ts`.
