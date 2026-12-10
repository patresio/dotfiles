# Pi agent — configuração versionada

O comando `pi` cotidiano usa o perfil nativo `~/.pi/agent` (o antigo `~/.pi/agent-lean` é apenas limpo do ambiente).
Este diretório descreve o perfil anterior, preservado para recuperação e uso explícito.
A configuração vigente e o fluxo diário estão no [guia do Pi enxuto](../workspace/docs/pi-cotidiano.md).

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
| `agents/{orchestrator,architect,worker,reviewer}.md` | Papéis do time (pi-subagents): modelos do perfil enxuto (FAST/DEV/REASON/REVIEW). Veja [multiagente](../workspace/docs/multiagente.md); o `reviewer` também é a sobreposição do reviewer do pi-herdsman |
| `agents/{scout,researcher,implementer,generalist,validator,ship}.md` | Sobreposições do pi-herdsman: modelo do perfil enxuto (`9router/FAST` ou `DEV`; nunca os combos legados `pi-*`) + `npm:pi-9router-ext` (o herdsman 0.55 abre agentes com `--no-extensions`). Sem `description`, o pi-subagents ignora |
| `prompts/orquestrar.md` | `/orquestrar`: a sessão principal coordena a demanda (delegação síncrona/Herdr) até o gate do JEV |
| `prompts/delegar.md` | `/delegar`: worker visível na sidebar do herdr via `scripts/herdr-delegate` |
| `extensions/context-manager.ts` (+ `.config.json`) | Compactação/contexto com MongoDB |
| `extensions/jev-skill-router.shadow.ts` (+ `.config.json`) | Roteamento JEV + comparação shadow com Laya |
| `extensions/pi-review.ts` (+ `.config.json`) | Revisão independente ao fim de cada tarefa; reprovado volta para o agente refazer |
| `extensions/destructive-guard.ts` | Pede confirmação (ou bloqueia sem UI) para `sudo`, `rm -r` fora do projeto, `git push --delete/--force`, `git branch -D`, `reset --hard`, `clean -f`, `worktree remove --force`, mesmo em yolo. `PI_DESTRUCTIVE_GUARD=off` desliga |
| `extensions/pi-rtk-optimizer/config.json` | Compactação da saída de ferramentas |
| `extensions/package.json` | Dependências das extensões locais (`mongodb`) |
| `extensions/subagent/config.json` | Política de autoridade do pi-subagents |
| `packages/nolo-default-yolo.ts` | Abre toda sessão nova em yolo (ver abaixo) |

## O que fica de fora (de propósito)

- **Segredos:** `auth.json`, `9router-config.json`, `models-store.json`, `laya-shadow.key`
- **Estado/cache:** `sessions/`, `mcp-cache.json`, `run-history.jsonl`, `workflows/state.sqlite`
- **Gerados por ferramentas** (gitignored em `extensions/`):
  - `herdr-agent-state.ts` → `herdr integration install pi`

## Restaurar numa máquina nova

```bash
./install.sh --yes                                 # symlinks (componente pi)
pi update --extensions                             # reinstala os pacotes de settings.json
npm install --prefix ~/.pi/agent/extensions        # mongodb das extensões locais
herdr integration install pi                       # estado do agente na sidebar do herdr
terminal/herdr/plugins.sh                          # plugins do herdr (versões fixadas)
# segredos: copiar auth.json, 9router-config.json e laya-shadow.key para ~/.pi/agent/
```

## Regras

- Extensão `.ts` solta em `extensions/` **carrega sempre**. Para desativar,
  tire da pasta — renomear para `.ts.off` também funciona. Backups `*.bak` não carregam.
- Duas extensões que registram o mesmo comando (`/jev-last`) entram em conflito.
  Mantenha só uma versão do roteador JEV.

## Yolo por padrão

O pi-nolo 1.5.0 sempre abre em `nolo` (pede confirmação) e não lê nenhum padrão.
`packages/nolo-default-yolo.ts` grava o modo inicial na sessão nova, com o
`defaultYoloMode` de `.pi/nolo.json` do projeto. Sem um modo explícito no projeto,
fica `full` (yolo, decisão do usuário); `nolo.json` do projeto ou global pode escolher `off`/`writes`. O `destructive-guard.ts` continua confirmando operações destrutivas. Ele é um **pacote** listado antes de `npm:pi-nolo` em
`settings.json` porque pacotes carregam antes de `extensions/` e o nolo lê o modo no
`session_start`. Sessão retomada mantém o que você escolheu com `/yolo`.

- Sem UI (subagentes, `pi -p`) o nolo já não pede nada.
- `extensions/subagent/config.json`: o pi-subagents libera sozinho mais lançamentos
  (`spawnBudgetGrant`) e painéis do herdr (`projectOpen`). Descartar worktree
  preservada e limpeza destrutiva continuam pedindo confirmação.
- Para ativar yolo numa sessão, use `/yolo`. Um `nolo.json` de projeto pode definir um modo inicial explícito.

## Roteador JEV

A cada prompt do usuário (≥ 16 caracteres, início de turno), o JEV classifica
tarefa, complexidade, tier, revisão e skill. O `patrese/auto` usa o tier para
escolher `pi-fast`/`pi-main`/`pi-deep`. Mensagens enviadas com o agente rodando
reaproveitam a rota do turno.

- **Versão fixa:** `jevModel` (`jev-1.14.0`). Erro na 1ª chamada → 2ª em `jev-latest`,
  dentro do mesmo prazo. Ao trocar de versão, refaça o replay dos limiares.
- **Prazo:** `jevTimeoutMs` (3000; latência normal 0,2–0,6 s), contando as duas tentativas.
- **Limiares** (fast 0,75/0,70, deep 0,85, skill 0,65/0,90) comparam a **probabilidade da
  opção escolhida**, não `confidence` (que vem ~0,18 menor). Replay de 300 prompts em
  30/10: deep 11%→17%, fast 11%→13%, main 78%→70%.
- **Fallback Laya:** só quando o JEV falha (indisponível, timeout, erro, exceção).
  `enabled` no `.config.json` liga/desliga. Laya fora também → turno sem rota, em `pi-main`.
  O Laya não escolhe skill. É o `laya-serve` no pop-os (mesmo protocolo do JEV, só
  inferência: `/v1/systemone`, `/batch`, `/health`; API em `/docs`). O código e o treino
  não estão nesta máquina.
- **Prompt gigante:** acima de 60 mil caracteres vai cortado ao JEV (fim + começo).
- **Revisão:** com `recommended=true`, o agente faz uma única revisão independente
  depois de validar; corrige o que for bloqueante e não revisa as correções de novo.
- **Mongo (`pi_routing`):** toda rota vai para `routing_decisions` (motor, scores
  `confidence` e `probability`, latência); falhas e o resultado do fallback vão para
  `routing_failures`. Esc do usuário não conta. `shadow_decisions` é histórico.
- **`/jev-last`:** última rota, motor, latência e última falha.
- **Testes:** `tests/test-pi-extensions.sh` (roda os `agents/pi/tests/*.test.mjs` e o `tsc`).
