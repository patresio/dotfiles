# Gaps & Roadmap — Evolução do Sistema

Identificação de lacunas na biblioteca e plano de implementação para 2026.

## Lacunas Prioritárias

| ID | Área | Por que importa | Prioridade | Agent / Skill | Tipo de recurso |
|---|---|---|---|---|---|
| G01 | Vendas consultivas B2B | Base11, Patrese Tech e freelas exigem diagnóstico, proposta e fechamento | alta | AG03; AG04 / SK05; SK06 | livro prático de vendas consultivas e discovery comercial |
| G02 | Negociação e pricing | Definir preço, concessões, escopo e contrapropostas sem improviso | alta | AG03; AG04 / SK04; SK05; SK06 | negociação baseada em interesses e precificação de serviços/produtos |
| G03 | Contratos e operação de serviços | Projetos comerciais precisam de mudança de escopo, aceite, propriedade intelectual e suporte | alta | AG03 / SK05 | referência jurídica/contratual brasileira validada por profissional |
| G04 | Fluxo de caixa empresarial e contabilidade | Separar finanças pessoais, prefeitura, freelas e futura empresa | alta | AG03 / SK04 | finanças para pequenas empresas no Brasil |
| G05 | Marketing B2B e posicionamento | SEO atual é insuficiente para aquisição e posicionamento de serviços complexos | média | AG03; AG04 / SK05; SK07 | posicionamento, conteúdo B2B e estudos de caso |
| G06 | Observabilidade moderna | VOD e homelab precisam de tracing, métricas e logs correlacionados | média | AG07 / SK12 | OpenTelemetry e observabilidade orientada a SLO |
| G07 | Acessibilidade digital | Base11, SIGA e HealthVault precisam de interfaces acessíveis | média | AG10 / SK13 | WCAG e acessibilidade aplicada a produtos web |

## Plano de Implementação — Fases

### Fase 0: Congelar biblioteca e snapshot
- Manter estrutura física atual; não mover livros durante implementação.
- Registrar snapshot e contagens em `catalog/source_snapshot.json`.

### Fase 1: Reconciliar IDs reais do MCP
- Cruzar `file_atual` da planilha com MANIFESTO_FONTES/Qdrant.
- Substituir IDs derivados do caminho pelos `source_id` reais.
- Arquivos: `catalog/source_registry.yaml`, `tools/reconcile_source_ids.py`.

### Fase 2: Publicar contextos semânticos
- Converter 32 contextos em arquivos legíveis pela aplicação.
- Incluir triggers, filtros, bundles e output esperado.
- Arquivos: `contexts/CTX01.yaml` ... `contexts/CTX32.yaml`.

### Fase 3: Criar source selector
- Implementar função que recebe contexto, título, projeto, `rag_status` e bundle.
- Evitar variantes redundantes e bloquear fontes desabilitadas.
- Arquivos: `tools/source_selector.py`, `tests/test_source_selector.py`.

### Fase 4: Criar context-router skill
- Classificar intenção da pergunta e selecionar contexto, skill, agent, projeto e bundle.
- Arquivos: `skills/context-router/SKILL.md`, `evals/context-router.jsonl`.

### Fase 5: Implementar 18 skills
- Criar `SKILL.md` com trigger, inputs, workflow, consulta MCP, output schema, falhas e testes para SK01–SK18.
- Arquivos: `skills/<skill_name>/SKILL.md`, `evals/skills/<skill_name>.jsonl`.

### Fase 6: Implementar 12 agents
- Criar agent prompts com papel, skills, fontes autorizadas, workflow, contrato de saída e limites.
- Arquivos: `agents/<agent_name>.md`, `evals/agents/<agent_name>.jsonl`.

### Fase 7: Validar e monitorar
- Dataset de 50+ casos reais para roteamento de contexto.
- Dataset de 50+ casos reais para cada skill.
- Dataset de 50+ casos reais para cada agent.
- Métricas: acurácia de roteamento, latência de recuperação,覆盖率.

## Critérios de Qualidade

- **Roteamento:** >90% de acurácia em 50+ casos reais por contexto/skill/agent.
- **Latência:** <200ms p95 para recuperação + roteamento.
- **Cobertura:** 100% dos contextos com source_primary definido e priorizado.
- **Manutenção:** Auditório semanal automático de inconsistências no mapa operacional.

## Source of Truth

- Human-readable: este arquivo
- Machine-readable: `docs/cheatsheet/operacional.json` (tabelas `10_LACUNAS` e `09_IMPLEMENTACAO`)
- SQLite snapshot: `docs/cheatsheet/operacional.db`
- Original spreadsheet: `docs/cheatsheet/mapa_operacional.xlsx`
