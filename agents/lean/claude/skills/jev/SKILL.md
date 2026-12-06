---
name: jev
description: Consulta o JEV, o classificador de roteamento que já é usado no Pi, para saber intenção, complexidade, tier, necessidade de revisão e skill sugerida. Use quando o usuário pedir "consulte o JEV", ou antes de decidir estratégia, delegação ou revisão em tarefa grande, ambígua ou arriscada. Não use em toda mensagem nem em pedidos simples, conversas ou perguntas rápidas.
allowed-tools: Bash(jev-consult:*)
---

# JEV consultivo

O `jev-consult` chama o núcleo real do JEV (`agents/pi/extensions/jev-skill-router.shadow.ts`). Ele usa a mesma configuração, os mesmos limiares e políticas, o fallback Laya e o registro no Mongo do Pi. O catálogo de skills sai dos `SKILL.md` deste perfil.

```bash
printf '%s' "<pedido do usuário, literal>" | jev-consult --cwd "$PWD" --context "<stack e resumo curto do projeto, opcional>"
```

Saída em JSON:
- `task`: mechanical, implementation, debugging, architecture, review ou research.
- `complexity`: de 0 a 4.
- `tier`: fast, main ou deep.
- `review.recommended`.
- `skill.effective`.
- `claude`: o mapeamento para este ambiente, com modo, especialistas sugeridos, revisão e CLIs disponíveis.

## Como usar a resposta

- É uma recomendação. Você decide. Não troque de modelo e não mude configurações por causa dela.
- `tier` fast ou `complexity` baixa: resolva direto, sem delegar.
- `review.recommended=true`: faça uma revisão independente depois de implementar e validar, e não abra nova rodada sobre as correções.
- `ok:false`, timeout ou erro: siga o seu próprio julgamento. A falha é aberta e não bloqueia o trabalho.
- Cada consulta é uma chamada ao classificador. Não repita para o mesmo pedido.

## Entrega

Não é consulta de roteamento: depois de implementar, `jev-decide deliver` (código de saída 0 accept, 1 incomplete, 2 review_required) é o veredito que vale. Registre antes a demanda (`jev-decide task --goal ... --accept ... --scope ...`). `review_required` se resolve com `team-delegate <codex|grok> review --uncommitted` (skill `team`), nunca por declaração.
