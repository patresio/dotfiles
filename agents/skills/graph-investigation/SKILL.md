---
name: graph-investigation
description: Investigate who calls a function, what depends on a symbol, which tests cover it or what a change impacts, using the code-review-graph before reading files. Use for questions like "quem chama X", "o que quebra se eu mudar X", "quais testes cobrem X", "mapeie as dependências de Y" in a repository that has a graph. Do not use for single-file questions, prose/docs questions, or when the answer is already in context.
metadata:
  author: patrese
  version: "3"
---

# Investigação com o grafo

Objetivo: responder estrutura (chamadores, dependências, testes, impacto) sem ler arquivos inteiros.

## Procedimento

1. **Sincronize:** `crg-sync` (na raiz do repositório ou worktree). Cria o grafo se não existir (~7 s; cada worktree tem o seu, isolado), atualiza o incremental e **inclui arquivos novos não rastreados**. Escreve **somente** em `.code-review-graph/` (cache ignorado pelo git) e devolve o índice do git como estava, então **não é alteração de arquivos do projeto** e vale também quando o pedido diz "não altere arquivos". É o único comando de atualização; não use `code-review-graph update` direto. Só pule o sync se o ambiente for estritamente somente-leitura: consulte o grafo existente e declare que ele pode estar defasado.
2. **Acesso por agente**
   - Claude Code: ferramentas MCP `mcp__code-review-graph__*` (comece por `get_minimal_context_tool`).
   - Codex e Grok (sem MCP do grafo): CLI via shell, sempre com `--repo <raiz>`.
3. **Ordem**
   1. `code-review-graph search "<nome>" --kind Function` para achar o nó.
   2. `code-review-graph query callers_of "<qualified_name>"` e `tests_for "<qualified_name>"`. Se responder com desambiguação, repita **uma vez** com o `qualified_name` indicado.
   3. `code-review-graph impact --files <arquivos> --depth 2` para o raio de impacto de uma mudança.
   4. `rg -n "<nome do símbolo>"` **só pelo nome**, para pegar o que o grafo não resolve (abaixo).
   5. Leia apenas as funções/linhas citadas (com offset/limit), nunca o arquivo inteiro que o grafo já resumiu.
4. **Pontos cegos medidos** (complete sempre com o `rg` por nome do passo 3.4, que é obrigatório quando o símbolo é importado por alias)
   - Chamadas via alias de módulo (`modulo.simbolo(...)`) e re-exports (`from x import y as y`).
   - Referências por string (ex.: listas de compatibilidade em testes).
   - Arquivos novos não rastreados: cobertos pelo `crg-sync` (rode de novo depois de criar/editar arquivos).
5. **Não repita** a mesma consulta nem releia o que o grafo devolveu. Se a segunda formulação não trouxe fato novo, pare e responda com o que há.

## Entrega
Liste chamadores por função (não por linha), testes que cobrem, o que o `rg` acrescentou e os pontos cegos aplicáveis. Diga o que não foi verificado.
