# Pi agent — configuração versionada

Fonte da verdade da config autoral do [pi](https://github.com/earendil-works/pi)
(`~/.pi/agent`). O instalador cria os symlinks listados em
`manifests/links.conf` (componente `pi`).

## O que está aqui

| Arquivo | Função |
|---------|--------|
| `settings.json` | Pacotes (`packages`), provider/modelo padrão, memória observacional, LSP, codemode |
| `AGENTS.md` | Princípios de engenharia + política JEV de Explore |
| `keybindings.json` | `tui.editor.yank` em `ctrl+shift+y` (libera `ctrl+y` para o pi-nolo) |
| `pi-searxng-suite.json` | Busca web via SearXNG |
| `agents/worker.md`, `agents/reviewer.md` | Subagents (pi-subagents) |
| `extensions/context-manager.ts` (+ `.config.json`) | Compactação/contexto com MongoDB |
| `extensions/jev-skill-router.shadow.ts` (+ `.config.json`) | Roteamento JEV + comparação shadow com Laya |
| `extensions/pi-rtk-optimizer/config.json` | Compactação da saída de ferramentas |
| `extensions/package.json` | Dependências das extensões locais (`mongodb`) |

## O que fica de fora (de propósito)

- **Segredos:** `auth.json`, `9router-config.json`, `models-store.json`, `laya-shadow.key`
- **Estado/cache:** `sessions/`, `mcp-cache.json`, `run-history.jsonl`, `workflows/state.sqlite`
- **Gerados por ferramentas** (gitignored em `extensions/`):
  - `herdr-agent-state.ts` → `herdr integration install pi`
  - `ai-memory-pi.ts` → `ai-memory install-hooks --agent pi --apply`

## Restaurar numa máquina nova

```bash
./install.sh --yes                                 # symlinks (componente pi)
pi update --extensions                             # reinstala os pacotes de settings.json
npm install --prefix ~/.pi/agent/extensions        # mongodb das extensões locais
herdr integration install pi                       # estado do agente na sidebar do herdr
terminal/herdr/plugins.sh                          # plugins do herdr (versões fixadas)
ai-memory install-hooks --agent pi --apply         # hooks de memória
# segredos: copiar auth.json, 9router-config.json e laya-shadow.key para ~/.pi/agent/
```

## Regras

- Extensão `.ts` solta em `extensions/` **carrega sempre**. Para desativar,
  tire da pasta — renomear para `.ts.off` também funciona. Backups `*.bak` não carregam.
- Duas extensões que registram o mesmo comando (`/jev-last`) entram em conflito.
  Mantenha só uma versão do roteador JEV.
