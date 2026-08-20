# OpenCode — Config Source of Truth

## Problema

Existem **dois** arquivos JSON de configuração OpenCode confundindo
qual é a fonte de verdade:

| Arquivo | Localização | Status |
|---|---|---|
| `opencode.json` | `~/dotfiles/opencode.json` | **DEPRECATED** — template minimalista (apenas `permission: * allow`). Não é lido pelo runtime. |
| `opencode.json` | `~/.config/opencode/opencode.json` | **ATIVO** — configuração completa carregada pelo OpenCode. |

O arquivo versionado no dotfiles (`~/dotfiles/opencode.json`) **não** é
lido pela instalação ativa — OpenCode carrega `~/.config/opencode/opencode.json`.

## Fonte de verdade ATIVA

```text
~/.config/opencode/opencode.json
```

Estende-se de:

```text
~/.dotfiles/.opencstr/  →  source (skills/agents/templates versionados)
~/.config/opencode/opencstr/  →  runtime (instalado via OpenStrut)
```

### Principais diferenças

| Aspecto | dotfiles/opencode.json | ~/.config/opencode/opencode.json |
|---|---|---|
| providers | ❌ (nenhum) | ✅ 9router + env vars |
| models | ❌ | ✅ MODEL_TECH / MODEL_LIGHT |
| agents | ❌ | ✅ 30+ agent definitions |
| instructions | ❌ | ✅ 7 opentrust docs |
| plugins | ❌ | ✅ opentrust.js |
| permissions | `*: allow` (genérico) | permissões granulares |

## Por que o dotfiles/opencode.json existe?

Originalmente era um *template minimalista* para bootstrap rápido.
Foi **superado** pela instalação OpenStrut completa, que sincroniza
skills/agents via checksums (`~/.config/opencode/.opencstr/installation.json`)
do source `~/dotfiles/.opencstr/`.

**NÃO usar `dotfiles/opencode.json` como source de verdade.**
Ele contém `permission: {"*": "allow"}` — **permissão global** — que
não reflete a política granular da config ativa.

## Arquitetura atual (2026-08)

```text
Runtime (máquina-local, NÃO versionado):
  ~/.config/opencode/opencode.json        ← config master (lido pelo OpenCode)
  ~/.config/opencode/tui.json             ← TUI preferences
  ~/.config/opencode/AGENTS.md            ← system prompt
  ~/.config/opencode/.opencstr/           ← OpenStrut runtime (instalado)
  ~/.config/opencode/skills/              ← skills instalados
  ~/.config/opencode/node_modules         ← runtime (61M, gerado)

Versionado no repo (source):
  ~/dotfiles/.opencstr/                   ← OpenStrut source (skills/agents/docs)
  ~/dotfiles/.opencstr/.gitignore         ← protege node_modules/package-lock
  ~/dotfiles/opencode.json                ← DEPRECATED (template minimalista)
  ~/dotfiles/.claude/skills/x-cmd/        ← Claude skill versionada
```

## Recomendação de migração futura

1. Remover `dotfiles/opencode.json` após migrar quem depende dele.
2. Ou transformá-lo em symlink → `~/.config/opencode/opencode.json`
   (não recomendado — config ativo contém env vars específicas da máquina).
