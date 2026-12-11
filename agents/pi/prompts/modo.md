---
description: Escolher o modo de trabalho no projeto: projetar documentação ou executar documentos aprovados
argument-hint: "[especificar <pedido> | executar <ID>]"
---
Argumento: $@

Os dois modos são independentes e funcionam em qualquer raiz de projeto (novo ou existente):

1. **Especificação** (`/especificar <pedido|#Issue>`): só documentação — README, PRD, requisitos, arquitetura, ADRs, dados, APIs, UI, segurança, testes, implementação e dependências — sempre como DRAFT, sem alterar código. O proprietário aprova a revisão exata (`jev-run docs-approve ID --by LOGIN`, ou `--with-prerequisites` para um módulo inteiro).
2. **Execução** (`/executar-doc <ID>`): executa o documento aprovado e seus pré-requisitos aprovados (`docs-plan` → `docs-dispatch`), com revisão independente e integração autorizada.

Se o argumento já indicar o modo, siga-o. Se não, pergunte uma vez qual dos dois e rode `jev-run docs-deps` para mostrar o que há (DRAFT, aprovado, integrado) antes de decidir. Nunca misture: especificar não implementa; executar não reescreve requisitos.
