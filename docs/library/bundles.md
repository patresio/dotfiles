# Bundles — Source Packs

Bundles group books, official docs, and retrieval order around recurring problem types.

## Core Bundles

| ID | Bundle | Problem Target | Skills | Agents |
|---|---|---|---|---|
| B01 | knowledge-core | Obsidian, notas, recuperação de conhecimento | SK01; SK02 | AG01 |
| B02 | personal-execution-core | Hábitos, retomada, execução pessoal | SK03 | AG02 |
| B03 | personal-finance-core | Orçamento, fluxo de caixa, metas | SK04 | AG03 |
| B04 | business-validation-core | Oportunidade, modelo, MVP, validação | SK05; SK04 | AG03 |
| B05 | leadership-team-core | Feedback, cultura, liderança | SK06 | AG03; AG04 |
| B06 | career-core | Narrativa profissional e posicionamento | SK07 | AG04 |
| B07 | interview-core | Entrevistas técnicas e respostas curtas | SK07; SK02 | AG04; AG05 |
| B08 | architecture-core | Arquitetura, DDD, trade-offs | SK08; SK09 | AG05 |
| B09 | domain-modeling-core | Linguagem, invariantes, context map | SK09 | AG05 |
| B10 | distributed-systems-core | Filas, coordenação, consistência | SK10 | AG05; AG07 |
| B11 | backend-api-core | APIs, contratos, banco, transações | SK11 | AG06 |
| B12 | legacy-evolution-core | Legado, characterization, seams | SK14; SK16 | AG08 |
| B13 | devops-sre-core | CI/CD, SLO, incidentes | SK12 | AG07 |
| B14 | infra-reliability-core | Infra, runtime, rollback, operação | SK12; SK10 | AG07 |
| B15 | frontend-core | Componentes, forms, UX | SK13 | AG10 |
| B16 | testing-quality-core | Estratégia de testes, regressão | SK16 | AG08; AG10 |
| B17 | security-core | Auth, privacidade, controles | SK15 | AG09 |
| B18 | health-data-security-core | Dados sensíveis, isolamento, risco | SK15; SK18 | AG09; AG12 |
| B19 | homelab-core | Linux, containers, networking | SK12; SK17 | AG07; AG11 |
| B20 | mcp-routing-core | Contexto, roteamento, recuperação | SK01; SK17 | AG01; AG11 |
| B21 | ai-engineering-core | RAG, evals, guardrails | SK17; SK18 | AG11; AG12 |
| B22 | vod-throughput-core | GPU, filas, throughput, operação | SK10; SK12 | AG05; AG07 |
| B23 | medical-documents-core | Documentos médicos, OCR/RAG, privacidade | SK17; SK18; SK15 | AG11; AG12 |
| B24 | product-ops-core | Produto + operação + evolução | SK05; SK06; SK16 | AG03; AG08 |

## Operating Rules

- Bundle selection comes after context routing.
- Retrieval order inside each bundle is authoritative.
- Do not combine many bundles by default; use smallest effective pack.
- Official docs complement books when API/version matters.
- Full bundle prompts and source ordering live in `docs/cheatsheet/operacional.json` and the Interactive Cheatsheet `Operational Map` tab.

## Source of Truth

- Human-readable: this file
- Machine-readable: `docs/cheatsheet/operacional.json`
- SQLite snapshot: `docs/cheatsheet/operacional.db`
- Original spreadsheet: `docs/cheatsheet/mapa_operacional.xlsx`
