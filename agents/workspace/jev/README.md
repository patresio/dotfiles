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
  --accept "critério 1;critério 2"   # --diff @arquivo ou --base REF (origem da branch: commitado + não commitado); padrão: o que difere do HEAD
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

- **Evidência proporcional:** o pedido define o resultado esperado (código, documentação, pesquisa, diagnóstico, Git, infraestrutura, deploy ou misto). O pipeline captura resultados de ferramentas da sessão, limita/redige a saída e envia junto ao relato e ao diff. Operações e investigações podem ser avaliadas sem diff; relato sozinho não comprova execução. Tarefas mistas exigem ambos os resultados. Toda falha observada na janela chega ao modelo também num campo próprio (`failed_tools`, com comando e código de todas; saída das 12 mais recentes), fora do corte da evidência. Mesma evidência não dispara nova rodada; nunca se exige edição artificial para manutenção. Ausência de modelo/evidência não conta como aceite.
- **Modo SpaceX no julgamento:** toda exigência do pedido precisa estar cumprida ou declarada como não cumprida, com motivo, no relato; exigência pulada em silêncio conta como trabalho faltando. A conferência item a item do relato (sim/não) é verificada contra a evidência, nunca aceita como prova. É instrução ao modelo, não regra local.
- **Jev sobre as evidências:** abaixo de 0,3 volta para o agente com o motivo (falta parte do pedido, verificação falhando, resultado não demonstrado…); entre 0,3 e 0,6, ou sem resposta, segue e a conclusão diz que não houve validação.
- **Falhas observadas:** o que o agente rodou vai como evidência, com `failed: true` e o código de saída que o Pi registrou; quem julga é o modelo. Nenhum comando do agente zera a nota sozinho: interpretar shell livre (pipes, `|| true`, segundo plano, wrappers, monorepos) errava para os dois lados. O bash do Pi roda sem `pipefail`; o modelo é avisado de que `npm test | tail` informa só o código do último comando. Piso local continua só nas verificações declaradas (`jev-decide --check`, `jev-run --verify`).
- **Conselho automático:** mudança claramente sensível (autenticação, permissão, tenant, schema, migration, segredo) é revisada pelo conselho (Claude, Codex, Grok) no lugar do revisor de segurança; Jev em dúvida numa mudança de código chama o conselho para desempatar. Sem quórum, fica pendente. `JEV_COUNCIL=0` desliga (`docs/conselho.md`).
- **Segurança:** sempre em arquivo ou código sensível; também quando o Jev vê risco (0,2 ou mais), não responde ou o diff não cabe inteiro.
- **Tela:** toda mudança em arquivo de interface (ou marcação/estilo em JS/TS) é auditada com o `unslop`; reprovação volta para correção.
- **Só dano concreto volta:** o Jev julga cada reprovação (pedido não atendido, algo quebrado, falha explorável, perda de dados). O resto aparece como aviso no fim.
- **Documento puro:** só review.
- **Arquivos mudados por revisor ou QA:** o diff final passa de novo por Jev e review; segurança e tela só se o código de produto mudou.
- **Decisão ou impedimento externo:** quando o Jev aponta que falta uma decisão sua ou há um impedimento externo, nada volta ao agente: o relatório sai como "⏸ Aguardando você". Antes, se houve mudança de código, review (e segurança/tela quando cabem) olham o que já mudou só como aviso: a linha "Revisões" mostra, por exemplo, uma alteração fora do escopo.
- **Correções:** até 3 por pedido (mensagem que complementa o mesmo pedido não zera a contagem); para antes se a correção não trouxer mudança nem evidência nova (só ferramentas contam; explicar de novo não reabre a verificação). Sem comparação de texto: achado novo sempre volta ao agente. Revisão sem veredito ou erro interno nunca aprovam: relatório curto já na primeira vez, e a verificação fica pendente para a próxima mensagem. A parada é um relatório de até 6 linhas: status, motivo, evidência, revisões, correções tentadas e próximo passo; a saída completa dos revisores vai só para o agente.
- **Quando escrever:** a barra de status do Pi mostra o estágio enquanto roda e, no fim, `pipeline: livre — pode escrever`, `pipeline: correção a caminho — aguarde` (o agente responde sozinho) ou `pipeline: pendente — refeito na próxima mensagem`.
- **Interrupção:** mensagem nova para a verificação, que fica pendente e é refeita ao fim da resposta (enquanto a sessão estiver aberta).
- `JEV_PIPELINE=0` desliga.

O ciclo automático de correção que usa este avaliador é o `jev-run start` (`../orchestrator/README.md`). Os demais arquivos desta pasta não são o JEV: `orchestration.ts`, `worktree-lock.ts`, `router-drift.ts`, `shared.ts`, `council.ts` (conselho de revisão). `registro.ts` é o registro da branch que o Jev lê e grava (`docs/conselho.md`).
