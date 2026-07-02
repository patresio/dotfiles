**[Continued from previous chunk...]**

### CTX11-CTX32

Full detailed CTX11-CTX32 entries are available in `docs/cheatsheet/operacional.json` and searchable in the Interactive Cheatsheet `Operational Map` tab.

## Operational Rules

- Route by user intent first, not by folder name.
- Prefer primary skill and primary agent from the context.
- Use source policy to constrain MCP retrieval.
- Use project field only after intent/context is clear.
- Do not inject whole books; retrieve focused excerpts.
- Preserve `when_use` and `when_not` as routing boundaries.

## Source of Truth

- Human-readable: this file
- Machine-readable: `docs/cheatsheet/operacional.json`
- SQLite snapshot: `docs/cheatsheet/operacional.db`
- Original spreadsheet: `docs/cheatsheet/mapa_operacional.xlsx`
