---
name: grill-me
description: Desambiguação rápida com trava anti-loop. Use quando houver ambiguidade real de produto/escopo ou quando o usuário pedir "grill-me".
---

# Grill-Me (Anti-Loop)

1. **Gatilho:** Use apenas quando faltar decisão de produto/escopo impossível de inferir do código, ou quando o usuário pedir `"grill-me"`.
2. **Regra de ouro (1 rodada):** Faça **apenas 1 rodada** com no máximo 4 perguntas numeradas e objetivas, cada uma com uma **opção padrão recomendada**:
   - Exemplo: `1. O endpoint deve exigir autenticação? (Padrão: Sim, JWT)`
3. **Trava anti-loop:**
   - Nunca repita uma pergunta já respondida.
   - Se o usuário responder parcialmente ou disser `"pode seguir"` / `"tanto faz"`, assuma o padrão recomendado para o restante, registre a decisão em 1 linha e **vá direto para a execução**.
