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
| `prompts/delegar.md` | `/delegar`: worker visível na sidebar do herdr via `scripts/herdr-delegate` |
| `extensions/context-manager.ts` (+ `.config.json`) | Compactação/contexto com MongoDB |
| `extensions/jev-skill-router.shadow.ts` (+ `.config.json`) | Roteamento JEV + comparação shadow com Laya |
| `extensions/pi-review.ts` (+ `.config.json`) | Revisão independente ao fim de cada tarefa; reprovado volta para o agente refazer |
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

## pi-review

Quando o agente vai finalizar uma tarefa que **mudou código nesta tarefa**, a extensão:

1. roda os testes do projeto (detectados: `package.json`, `tests/run-tests.sh`,
   `make test`, `go test`, `cargo test`, `pytest`, ou `testCommand`);
2. manda pedido + `AGENTS.md`/`CLAUDE.md` + diff + saída dos testes para o
   revisor `9router/pi-review` (Grok primeiro: cota ociosa);
3. se reprovar, devolve os problemas ao mesmo agente, que precisa **implementar**
   as correções até o revisor aprovar.

**O que conta como mudança:** só arquivos que esta tarefa criou ou alterou
(retrato da árvore no início do pedido), então mudanças que já estavam na pasta
não disparam nem entram na revisão. Tarefa que mexeu só em `ignorePaths`
(`*.md`, `docs/**`, lockfiles, CHANGELOG, LICENSE) não é revisada.

**Insistência:** se o agente responder só descrevendo a correção, sem mudar
arquivo, a revisão volta cobrando a implementação; após `maxIdleRounds` (2)
respostas seguidas sem mudança, encerra e avisa você.

**Gate JEV + Laya:** o roteador publica a classificação de cada pedido
(`pi.events`: `jev:route`, `laya:route`). A revisão só é pulada quando o JEV tem
confiança ≥ 0.8 de que é tarefa `mechanical`/`research` com complexidade ≤ 1.5/4
e nem JEV nem Laya recomendam revisão (~7% dos pedidos no histórico). O Laya só
pode acrescentar motivo para revisar, nunca pular. Sem classificação = revisa.
A classificação também vai para o revisor como contexto. `"gate": false` revisa tudo.

Limite de `maxRounds` (5) por pedido; na última rodada o agente só relata o que
ficou pendente. Qualquer falha (sem git, revisor fora, resposta ilegível) deixa
o agente terminar normalmente. Subagentes (`PI_SUBAGENT_CHILD=1`) não revisam.

- `/pi-review` mostra o estado; `/pi-review off|on` desliga/liga nesta sessão.
- Por projeto: `.pi/review.json` sobrescreve a config (ex.: `{"testCommand": "pnpm test:unit"}`
  ou `{"enabled": false}`).

