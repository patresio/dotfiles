# Ferramentas de documentos (`jev-run`)

Apoio à skill `docs`: resolve documentos, dependências e pré-requisitos, planeja workers, tria eventos do GitHub e ordena a fila de merge. Não conduz demandas, não julga entrega, não publica e não integra: isso é do orquestrador, do JEV (`jev-decide evaluate`) e do GitHub.

```sh
jev-run docs-check PATH...        jev-run docs-deps          jev-run docs-plan ID
jev-run docs-id PREFIXO           jev-run docs-dispatch ID   jev-run docs-route DECISAO.json
jev-run docs-integrate ID --merged-sha SHA                   jev-run event FILE --name NOME
jev-run queue --deliveries F.json --baseline REF@SHA
```

Sem dependências npm. Detalhes no cabeçalho de `src/cli.ts`.
