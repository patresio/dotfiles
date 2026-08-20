# OpenCode — Config Source of Truth

## Problema

Existem **três** arquivos `opencode.json` confundindo a fonte de verdade:

| Arquivo | Localização | Status |
|---|---|---|
| `opencode.json` | `~/dotfiles/opencode.json` | **LEGADO** — template minimalista (`permission: * allow`). NENHUM sistema o lê. |
| `opencode.json` | `~/.config/opencode/opencode.json` | **RUNTIME** — configurado pelo OpenCode, materializado pelo OpenStrut. |
| `opencode.json` | NPM package `@patrese/openstrut/global/opencode.json` | **SOURCE** — config de referência versionada no pacote OpenStrut. |

## Fonte de verdade real

A arquitetura é **OpenStrut → OpenCode**, não um arquivo isolado:

```text
@patrese/openstrut (npm pkg v0.6.1)
  │ global/opencode.json  ← SOURCE (versionado no pacote)
  │ global/agents/*.md    ← SOURCE (40 agent definitions)
  │ global/skills/        ← SOURCE
  │ global/plugins/       ← SOURCE
  ├── OpenStrut install
  │   (sync via checksums em installation.json)
  ↓
~/.config/opencode/
  ├── opencode.json       ← RUNTIME (materializado, pode driftar)
  ├── tui.json
  ├── AGENTS.md
  ├── agents/             ← 40+ agent definitions
  ├── skills/
  ├── plugins/
  ├── .openstrut/installation.json  ← sync state (checksums)
  └── node_modules          ← runtime (61M, gerado)
```

### Prova concreta

```bash
# checksums — source = runtime (materializado) = installation.json.sourceChecksum
sha256sum ~/.config/opencode/.openstrut/installation.json \
         # sourceChecksum = caaa4d5a9f9d5f24...

sha256sum ~/.npm/_npx/.../@patrese/openstruct/global/opencode.json
         # caaa4d5a9f9d5f24...  ← MATCH sourceChecksum

sha256sum ~/.config/opencode/opencode.json
         # 0d68b4b88c93f60b...  ← installedChecksum (driftado do source)

# OpenStrut reconhece e gerencia este arquivo:
openstrut plan   # → "opencode.json: update needed"
openstrut check   # → exit 0 (valida drift vs source)
```

`sourceChecksum ≠ installedChecksum` é **comportamento esperado** —
ocorre quando OpenCode ou o usuário edita a config pós-install.
OpenStrut detecta via `plan`/`check`.

## `~/dotfiles/opencode.json` — por que é legado

| Critério | `dotfiles/opencode.json` | `openstruct source` |
|---|---|---|
| Lido pelo OpenCode? | ❌ | → materializa via OpenStrut |
| Gerenciado por OpenStrut? | ❌ | ✅ (sourceChecksum match) |
| Contém providers? | ❌ | ✅ (9router, MCPs) |
| Contém agents? | ❌ | ✅ (40 definições) |
| Contém plugins? | ❌ | ✅ (opentrust.js) |
| Checksum match source? | ❌ | ✅ |

**Conclusão:** `~/dotfiles/opencode.json` **não é lido por nada**.
É um artefato de template pré-OpenStrut. Contém
`permission: {"*": "allow"}` — permissão global que **não reflete**
a política granular da config ativa (risco de percepção equivocada).

## Arquitetura por categoria

### A. SOURCE VERSIONADO (source of truth)

- `@patrese/openstrut@0.6.1` (npm package)
  - `global/opencode.json`
  - `global/agents/*.md`
  - `global/skills/`
  - `global/commands/`
  - `global/opentrust/`
- `~/dotfiles/.claude/skills/x-cmd/` (Claude skill versionada)

### B. RUNTIME GERADO (reproduzível via OpenStrut)

- `~/.config/opencode/opencode.json`
- `~/.config/opencode/tui.json`
- `~/.config/opencode/AGENTS.md`
- `~/.config/opencode/agents/`
- `~/.config/opencode/skills/`
- `~/.config/opencode/plugins/`
- `~/.config/opencode/node_modules/` (61M, reinstalável)
- `~/.config/opencode/.openstrut/installation.json` (sync state)

### C. LOCAL / MACHINE-SPECIFIC

- `{env:MODEL_TECH}` / `{env:MODEL_LIGHT}` / `{env:NINE_ROUTER_API_KEY}` etc.
  → referenciados via env vars no source, resolvidos no runtime
- `tui.json` preferences (state local)

### D. BACKUP (sem política de retenção — ver P7)

- `~/.backup-opencode/`
- `~/.backup-opencode-20260619/`
- `~/.opencode-gnome-backup-*`, `~/.opencode-shell-env-backup-*`

## Recomendação

1. **Remover** `~/dotfiles/opencode.json` após confirmar que nada o referencia
   (verificado: OpenStrut não o gerencia, OpenCode não o lê, nenhum teste
   depende — gap de cleanup para P7).
2. **NÃO** versionar diretamente `~/.config/opencode/opencode.json` — ele
   é **reproduzível** via OpenStrut (não "não versionado").
3. **NÃO** usar `dotfiles/opencode.json` como source — é legado.

## Comandos de diagnóstico

```bash
# Verificar sync state
cat ~/.config/opencode/.openstrut/installation.json

# Verificar drift (read-only validation)
openstrut plan   # o que mudaria
openstrut check  # valida checksums

# Ver source do openstrut (npm)
npm ls -g @patrese/openstrut
# ou: find ~/.npm/_npx -path "*@patrese/openstruct*" -name opencode.json
```
