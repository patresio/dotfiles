# Projects — Active Implementations

Projects map to real-world implementations (SIGA, HealthVault, Base11, Siscrono, VOD Pipeline, Homelab, MCP/RAG).

## Active Projects

| ID | Name | Objective | Primary Contexts |
|---|---|---|---|
| PRJ01 | VOD Pipeline | Processamento massivo de VOD com GPU, filas, storage, operação distribuída | CTX14; CTX16; CTX18; CTX19; CTX20; CTX28; CTX31 |
| PRJ02 | SIGA | Sistema municipal com autenticação, roles, avaliações, dashboards | CTX14; CTX15; CTX17; CTX18; CTX21; CTX23; CTX25; CTX26; CTX27 |
| PRJ03 | HealthVault | Gestor de documentos médicos com FastAPI, Angular, isolamento, OCR/RAG | CTX14; CTX15; CTX17; CTX18; CTX21; CTX26; CTX27; CTX30; CTX32 |
| PRJ04 | Base11 | Plataforma para academias com dados de menores, responsáveis, consentimentos | CTX08; CTX09; CTX10; CTX14; CTX15; CTX17; CTX18; CTX21; CTX26; CTX27; CTX29; CTX30 |
| PRJ05 | Siscrono | Sistema de software real a evoluir com arquitetura, backend, dados e qualidade | CTX14; CTX15; CTX17; CTX18; CTX23; CTX25; CTX27 |
| PRJ06 | Homelab | Infraestrutura pessoal com Linux, containers, Tailscale, serviços, segurança | CTX19; CTX20; CTX22; CTX28; CTX30 |
| PRJ07 | MCP/RAG | Servidor de recuperação com Qdrant, livros, documentação oficial e roteamento | CTX01; CTX14; CTX16; CTX18; CTX20; CTX29; CTX30; CTX31 |

## Operating Rules

- Projects drive bundle selection, skill usage, and agent routing.
- Use `source_priorities` in `docs/cheatsheet/operacional.json` to understand which books take precedence.
- Typical questions and expected outputs define acceptance criteria.
- Full source priorities, typical questions, and expected outputs are in `docs/cheatsheet/operacional.json` and the Interactive Cheatsheet `Operational Map` tab.

## Source of Truth

- Human-readable: this file
- Machine-readable: `docs/cheatsheet/operacional.json`
- SQLite snapshot: `docs/cheatsheet/operacional.db`
- Original spreadsheet: `docs/cheatsheet/mapa_operacional.xlsx`
