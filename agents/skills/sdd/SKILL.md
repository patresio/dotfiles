---
name: sdd
description: Cria, revisa, atualiza e valida documentação de engenharia (Product Brief, HLD, LLD, ADR, glossário, PRD, specs, tarefas, design system, roadmap, Second Brain) em Spec-Driven Development. Use when the user asks to write, review, update or validate project documentation, an ADR or a spec, or when a code change makes existing docs stale.
---

# Documentação em Spec-Driven Development

Documento é entrega: tem objetivo, critérios de aceite, validação e PR, como o código. Vale para projeto novo e existente; nunca reconstrua o que já existe, atualize só o que a mudança tornou falso.

## Antes de escrever

1. Leia o que já existe (`docs/`, `README`, ADRs, glossário, `CLAUDE.md`/`AGENTS.md` do projeto). Cada informação tem um único dono: se já está num documento, referencie, não copie.
2. Ancore em evidência: arquivo, teste, configuração ou grafo de código (`graph-investigation`). Sem fonte, a afirmação não entra como fato.
3. Pergunte ao JEV só para classificar e priorizar (`jev-decide audit-docs` aponta documentos relevantes, desatualizados ou conflitantes). O julgamento semântico é dele; a validação final é regra determinística (`jev-run docs-check`).

## Tipos e conteúdo mínimo

| Documento | Responde | Mínimo |
|---|---|---|
| Product Brief | por que e para quem | problema, público, resultado esperado, fora de escopo |
| PRD | o que entregar | requisitos verificáveis, critérios de aceite, métricas |
| HLD | como, em alto nível | contexto, componentes, fluxos, integrações, riscos |
| LLD | como, em detalhe | contratos, dados, erros, sequência, testes |
| ADR | por que decidimos | contexto, alternativas, decisão, consequências, Status |
| Glossário | o que as palavras significam | termo, definição, onde vive no código |
| Spec/Tarefas | o que implementar e em que ordem | critérios, dependências, evidência de pronto |
| Roadmap, Design System | quando e com que padrões | itens com dono e estado |
| Second Brain | onde paramos | estado real, próxima ação, pendências; sem segredos |

## Fatos, decisões, propostas e pendências

Marque o que cada afirmação é. Seção `## Fatos comprovados`: cada item cita a fonte entre crases ou em link. Decisão aprovada cita o ADR. Proposta diz que é proposta. O que falta saber vai para `## Pendências`, nunca como fato. Não use `TBD`/`TODO` em documento entregue: o validador reprova.

## ADR

Arquivo `docs/adr/NNNN-titulo.md`, com `Status: Proposta|Aceita|Rejeitada|Substituída|Descontinuada` e seções Contexto, Alternativas, Decisão, Consequências. Você registra como **Proposta**; só o proprietário aceita. Se faltar uma decisão que só ele pode tomar, não invente: termine a resposta com uma linha exata

`DECISAO_PENDENTE: <pergunta objetiva>`

O `jev-run` estaciona a demanda (`awaiting_owner`) com o estado preservado e a retoma com `jev-run answer RUNID --text "..."`.

## Entrega

- Critérios de aceite verificáveis; `jev-run docs-check <caminhos>` precisa passar (links, ADR, fatos com fonte, sem marcadores abertos).
- Demanda inteira: `jev-run start --kind docs --goal ... --accept ... --scope docs/ [--publish]`. Documentação atualizada junto da mudança que a motivou vai no mesmo PR.
- Segredo, dado pessoal e nome interno de cliente nunca entram em documento versionado; vão para o overlay privado.
