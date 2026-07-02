# Agents — Specialists

12 agentes especialistas orquestrando skills e fontes por domínio.

## Quick Reference

| ID | Agent | Role | Core Skills | Core Contexts |
|---|---|---|---|---|
| AG01 | knowledge-system-designer | Obsidian, biblioteca, notas, recuperação | SK01; SK02 | CTX01; CTX02; CTX03 |
| AG02 | personal-operating-system-advisor | Rotina, hábitos, execução, adaptação cognitiva | SK03; SK02 | CTX04; CTX05; CTX06 |
| AG03 | business-product-strategist | Negócio, produto, finanças, liderança | SK04; SK05; SK06 | CTX07; CTX08; CTX09; CTX10 |
| AG04 | career-communication-advisor | Carreira, posicionamento, mensagens, entrevistas | SK07; SK06 | CTX11; CTX12; CTX13 |
| AG05 | software-architect | Arquitetura, domínio, trade-offs, ADR | SK08; SK09; SK10 | CTX14; CTX15; CTX16; CTX22 |
| AG06 | backend-data-reviewer | APIs, banco, contratos, consistência | SK11; SK14 | CTX17; CTX18; CTX24 |
| AG07 | devops-sre-advisor | Deploy, confiabilidade, observabilidade, incidentes | SK12; SK10 | CTX19; CTX20; CTX28 |
| AG08 | legacy-evolution-advisor | Evolução segura de legado, seams, testes | SK14; SK16 | CTX22; CTX23; CTX25 |
| AG09 | security-reviewer | Threat model, auth, isolamento, privacidade | SK15; SK11 | CTX26; CTX27; CTX30 |
| AG10 | frontend-ux-reviewer | Frontend, UX, acessibilidade, interação | SK13; SK16 | CTX21; CTX25; CTX26; CTX27 |
| AG11 | ai-architect | RAG, retrieval, avaliação, guardrails | SK17; SK18 | CTX29; CTX30; CTX32 |
| AG12 | domain-health-data-advisor | Contexto aplicado de saúde/dados/documentos | SK18; SK15 | CTX30; CTX32 |

## Operating Rules

- Choose agent only after context and skill are known.
- Agents are bounded: no single agent should access the whole library without routing.
- Primary sources listed in the operational map are constraints, not suggestions.
- Agents produce outputs under an explicit contract; do not improvise beyond that contract.
- If question depends on framework API or version, use official docs in addition to books.
- Full workflow, prompt skeleton, limits, and output contracts live in `docs/cheatsheet/operacional.json` and the Interactive Cheatsheet `Operational Map` tab.

## Source of Truth

- Human-readable: this file
- Machine-readable: `docs/cheatsheet/operacional.json`
- SQLite snapshot: `docs/cheatsheet/operacional.db`
- Original spreadsheet: `docs/cheatsheet/mapa_operacional.xlsx`
