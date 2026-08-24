# Auditoria de Aplicações — Performance, Visual e Método de Uso

> Data: 2026-08-21  
> Escopo: aplicações gerenciadas/configuradas pelo perfil `desktop` deste repositório.  
> Método: versão/config efetiva, CLI `--help`, schemas/docs embarcadas, diagnósticos, benchmarks e testes runtime.

## Legenda

- **P0:** quebrado ou config incompatível; corrigir imediatamente.
- **P1:** ganho objetivo de performance, segurança ou confiabilidade.
- **P2:** melhoria de workflow/visual; aplicar conforme preferência.
- **Manter:** configuração atual já é adequada.

## Resumo executivo

| App | Versão | Estado | Principal recomendação |
|---|---:|---|---|
| Zsh | 5.9.2 | saudável | manter light-mode e ownership único de teclas |
| Starship | 1.26.0 | otimizado | não adicionar custom commands no prompt |
| FZF | 0.74.3 | saudável | manter como dono de Ctrl+R/Ctrl+T/Alt+C |
| Television | 0.15.9 | sobreposto | usar por canais explícitos, não disputar binds globais |
| Atuin | 18.19.0 | saudável | banco/sync; avaliar daemon só com DB grande |
| Zoxide | 0.10.0 | saudável | 45 diretórios; usar `zi` para ambiguidades |
| Mise | 2026.6.11 | atenção | atualizar e corrigir precedência do PATH |
| Direnv | 2.37.1 | saudável | adicionar layouts por linguagem só quando necessário |
| Tmux | 3.7c | otimizado | não adicionar mais session/clipboard plugins |
| Ghostty | 1.3.1 | otimizado | reiniciar para novos limites de scrollback |
| Alacritty | 0.17.0 | fallback | manter simples; Ghostty é terminal principal |
| Neovim | 0.12.4 | saudável | 59 plugins/7 carregados; evitar expansão sem necessidade |
| Git | 2.55.0 | rápido | status 1,8ms; não ativar fsmonitor neste repo pequeno |
| Delta | 0.19.2 | ativo | avaliar tema Ayu em vez de Gruvbox |
| LazyGit | 0.64.1 | sem custom | adicionar config visual Ayu mínima, opcional |
| GitHub CLI | 2.97.0 | saudável | usar aliases/extensões só para fluxos repetitivos |
| gh-dash | 4.25.0 | saudável | adicionar keybindings apenas após observar uso |
| Yazi | 26.5.6 | **P0 corrigido** | `sort_by=mtime`; adicionar plugins git/smart-enter |
| Herdr | 0.8.0 | melhorado | detach direto e lifecycle explícito |
| Wiremix | 0.11.0 | ajustável | 30 FPS + lazy capture para reduzir CPU |
| LazyJournal | 0.8.6 | defaults | criar config apenas para fontes usadas |
| LazySQL | dev | sem config | default read-only para conexões de produção |
| wrkflw | 0.8.0 | saudável | validar antes de executar; preservar containers em falha |
| Clin | 0.9.9 | saudável | alinhar tema visual apenas por preferência |
| Pi | 0.84.2 | ativo | manter extensões mínimas e contexto por projeto |
| OpenCode | 1.18.18 | ativo | evitar duplicar plugins de IA no Neovim |
| Claude | 2.1.185 | ativo | usar guard e contexto mínimo |
| Docker | 29.7.2 | **P1 alto** | revisar 68GB recuperáveis; configurar log rotation |
| CLI tools | atuais | saudável | manter como comandos composáveis, não aliases globais |

---

# 1. Shell, prompt e histórico

## Zsh 5.9.2

**Papel:** host de linha de comando e integração de todas as ferramentas.

**Método recomendado:** ZLE para edição; FZF para busca; Atuin para persistência; Zoxide para salto; funções do repo para workflows.

**Performance medida:** startup mediano ~86–90ms após `zinit light-mode` e compaudit diário.

**Melhorias:**

- **Manter:** plugins síncronos essenciais; evita glitches de redraw.
- **Manter:** vi-mode com KEYTIMEOUT=20; valor baixo demais quebra SSH.
- **P2:** cachear `mise hook-env` somente se o prompt ultrapassar 15ms; hoje custa ~4,6ms quente e preserva env local.
- **Não recomendar:** frameworks completos (Oh My Zsh, Prezto) sobre o setup atual; voltariam a adicionar startup e conflitos.

**Visual:** cursor por modo e Starship já entregam feedback suficiente. Evitar mensagens no startup.

## FZF 0.74.3

**Papel:** widget funcional de `Ctrl+R`, `Ctrl+T`, `Alt+C` dentro do ZLE.

**Método:** produtor → FZF → consumidor (`fd | fzf | nvim`).

**Performance:** `fd`, `rg`, `bat`, `eza` formam pipeline eficiente; popup tmux nativo evita wrapper legado.

**Melhorias:**

- **Manter:** preview somente em pickers de arquivo.
- **Manter:** Ctrl+U livre para limpar query; preview em Alt+setas/Alt+J/K.
- **P2:** usar `--walker-root`/walker nativo somente se substituir `fd`; hoje não há ganho comprovado.
- **Não recomendar:** adicionar fzf-tab sem revisar completions; adiciona outra camada sobre o menu atual.

## Television 0.15.9

**Papel:** picker multi-canal com ações específicas.

**Método recomendado:** `tv files`, `tv git-branch`, `tv alias`; não como dono de binds globais.

**Sobreposição:** tenta registrar Ctrl+R/Ctrl+T, mas FZF vence deliberadamente.

**Melhorias:**

- **P1:** manter acesso explícito por comando/canais.
- **P2:** adicionar canais só para fontes com ações reais (K8s se kubectl existir; Docker se usado diariamente).
- **Não recomendar:** restaurar Ctrl+R/Ctrl+T para TV enquanto FZF continuar instalado.

## Atuin 18.19.0

**Papel:** banco estruturado, sync e estatísticas do histórico.

**Estado:** sync ativo; daemon desabilitado; SQLite 3.53.4.

**Método:** `atuin search -i`, `atuin stats`, `atuin doctor`; Ctrl+R permanece FZF.

**Melhorias:**

- **Manter:** daemon off enquanto a busca é responsiva.
- **P2:** ativar daemon apenas se DB grande causar latência mensurável.
- **Segurança:** revisar `secrets_filter`; não sincronizar comandos com tokens.

## Zoxide 0.10.0

**Estado:** 45 diretórios no banco — tamanho saudável.

**Método:** `z termo`; `zi` para ambiguidades.

**Melhorias:** nenhuma necessária. Evitar aliases que mascarem `cd` completamente; `cd` literal continua previsível em scripts.

## Starship 1.26.0

**Estado:** prompt ~4ms; zero custom subprocesses no caminho quente.

**Método:** `starship explain` para entender; `starship timings` após mudanças.

**Visual:** Ayu Mirage unificado com Ghostty/tmux; duas linhas; status semântico.

**Melhorias:**

- **Manter:** OS via env_var (<1ms), não módulo nativo (5–6ms).
- **Manter:** cmd_duration >2s, jobs/status apenas quando relevantes.
- **Não recomendar:** módulos cloud/package sempre ativos; scans extras e poluição visual.

---

# 2. Terminais e multiplexadores

## Ghostty 1.3.1

Auditado em detalhe. Aplicado:

- opções macOS-only removidas;
- shell automático;
- clipboard-read=ask;
- scrollback 32MiB/surface;
- blur moderno;
- resize/export/fullscreen no líder.

**Visual:** Ayu, opacidade 0.95, KWin blur global. Não usar shader animado em ambiente de alto desempenho.

## Alacritty 0.17.0

**Papel:** fallback cross-platform/WSL.

**Método:** terminal simples; tmux fornece sessões/splits.

**Melhorias:**

- **P1:** validar com `alacritty migrate --dry-run` após upgrades.
- **P2 visual:** alinhar paleta com Ayu Mirage; hoje config Cyberpunk/Retrowave destoa.
- **Performance:** remover transparência excessiva se GPU/compositor apresentar frame drops.
- **Não recomendar:** duplicar todos os binds do Ghostty; manter fallback simples.

## Tmux 3.7c

**Estado:** visual Ayu; status consolidado em um fork; plugins suficientes.

**Método:** sessões por projeto, janelas por contexto, panes por simultaneidade; popups para ferramentas transitórias.

**Plugins atuais adequados:** resurrect, continuum, yank, navigator, thumbs, fzf-url, sessionx, floax.

**Não recomendar:** tmux-open/copycat/outro session manager; já há cobertura e sobreposição.

## Herdr 0.8.0

**Método:** workspaces/tabs/panes para agentes; detach ≠ stop.

**Aplicado:** Ctrl+Alt+Q, helpers lifecycle, popups LazyGit/btop/Yazi, som desligado.

**Melhorias futuras:**

- `previous_agent`/`next_agent` somente após agentes nomeados consistentes.
- `focus_agent = prefix+alt+1..9` se houver muitos agentes simultâneos.
- Não habilitar nested tmux (`allow_nested=false` está correto).

---

# 3. Editor

## Neovim 0.12.4 + LazyVim

**Inventário:** 59 plugins; apenas 7 carregados no startup headless. Lazy-loading saudável.

**Método:** picker → LSP → code action → diagnostics → Git.

**Performance:** sem erros/warnings no health headless. Treesitter branch main compatível com 0.12.

**Melhorias:**

- **Manter:** smart-splits Ctrl para navegar, Alt para resize.
- **P2:** medir `:Lazy profile` em sessão real antes de remover/adicionar plugins.
- **Plugins condicionais:** Neotest se testes são rotina; Overseer se builds/tasks complexos; DAP apenas se debugging integrado for usado.
- **Não recomendar:** outro picker/explorer/AI plugin; Snacks/FZF/OpenCode/Supermaven já cobrem.

**Visual:** Ayu no terminal, mas Neovim usa tema próprio. Para unificação, adotar tema Ayu/Mirage; preferência, não performance.

---

# 4. Git e GitHub

## Git 2.55.0

**Performance medida:** `git status --short` ~1,8ms neste repo.

**Config ativa:** delta, histogram, zdiff3, rerere, rebase, autoSetupRemote.

**Melhorias:**

- **Manter:** não ativar fsmonitor/untrackedCache aqui; status já é rápido.
- **P1 em monorepos grandes:** `feature.manyFiles=true`, untrackedCache e builtin fsmonitor, mas somente após benchmark por repo.
- **P2:** maintenance incremental/commit-graph para repos muito grandes.

## Delta 0.19.2

**Estado:** ativo, side-by-side, line numbers, decorations; tema Gruvbox.

**Visual:** trocar syntax-theme para tema compatível com Ayu é opcional. Confirmar temas com `bat --list-themes` antes.

## LazyGit 0.64.1

**Estado:** config vazia; usa defaults.

**Melhorias P2:** criar config mínima com tema Ayu, nerd font e paging delta. Evitar mapear teclas que conflitem com defaults sem consultar `?` dentro da versão instalada.

## GitHub CLI 2.97.0 / gh-dash 4.25.0

**Estado:** extensão gh-dash 4.25.0; seções úteis; refetch 5min adequado.

**Melhorias:**

- P2: seções Drafts/CI Failed/Mentioned somente se houver volume.
- P2 visual: ajustar largura repo/preview para monitor; atual 84 colunas favorece preview.
- Não adicionar extensões GitHub redundantes sem workflow recorrente.

## ghgrab

Componente no perfil, mas binário não encontrado. **P1:** instalador/verificação precisa confirmar nome/path ou falha de instalação.

---

# 5. Ambiente e runtimes

## Mise 2026.6.11

**Doctor:** nova versão 2026.8.10; paths do mise não são primeiros porque `~/.pi/agent/bin` precede.

**P1:** atualizar com `mise self-update` e revisar ordem de activate após injeções de PATH do Pi.

**Método:** `mise use` fixa por projeto; `mise install`; `mise doctor`; tasks no mise.toml.

**Não trocar por shims globalmente** sem avaliar perda de env hooks.

## Direnv 2.37.1

**Estado:** hook saudável, nenhum envrc atual.

**Melhorias:** templates seguros por linguagem; `source_env_if_exists .envrc.local`; nunca versionar segredos; manter allow explícito.

## Python/Django

**Método:** venv local, pyproject, mise para runtime, direnv para ativação opcional.

**Melhorias:** consolidar em `uv` se realmente usado; evitar pipenv+venv+uv simultaneamente. O repo ainda exporta PIPENV, mas fluxo principal parece venv/mise.

## Docker 29.7.2

**P1 alto:**

```text
Images: 58.3GB, 45.91GB reclaimable
Containers: 85 parados, 22.88GB reclaimable
Volumes: 1.036GB reclaimable
```

**Ação segura proposta:** relatório/seleção antes de prune. Não executar automaticamente.

**P1:** configurar rotação do logging driver `json-file` (`max-size`, `max-file`) no daemon para evitar crescimento futuro.

**Método:** Compose por projeto; `dcup`, `dclogs`, `dcdown`; prune apenas guiado.

---

# 6. Pickers, arquivos e TUIs

## Yazi 26.5.6

**P0 corrigido:** `sort_by="modified"` era inválido; agora `mtime`.

**Melhorias recomendadas:**

- plugin oficial `git` para status;
- `smart-enter` para comportamento arquivo/diretório;
- `mount` se volumes removíveis forem usados;
- tema Ayu para consistência.

Evitar muitos plugins Lua que aumentem startup sem uso diário.

## Wiremix 0.11.0

**Atual:** 60 FPS, peaks auto, monitora nós.

**P1:** `fps=30`, `lazy_capture=true`; reduz CPU/atividade PipeWire, diferença visual mínima em TUI.

**Visual:** tema default é o único colorido built-in relevante; custom theme é possível, mas não necessário.

## LazyJournal 0.8.6

**Atual:** sem config, defaults de 10K linhas/update 5s.

**Método:** filtrar fonte antes de abrir volume alto; usar boot/priority/unidade.

**P1:** limitar linhas para uso normal (2K–5K) e carregar 10K sob demanda; tailspin/bat apenas se custo aceitável.

## LazySQL (build dev)

**Estado:** sem config, versão não fixada (`dev`).

**P1:** instalar release versionada; usar `--read-only` por padrão para produção; conexões via env/secret manager, nunca no repo.

**Visual:** tema/config somente após fixar versão.

## wrkflw 0.8.0

**Método:** `validate` antes de `run`; em falha usar `--preserve-containers-on-failure`; `watch` para iteração.

**Performance:** em workflows leves, runtime emulation evita containers; para fidelidade use Docker/Podman.

## Clin 0.9.9

**Estado:** config mínima, TokyoNight, line numbers, mouse.

**Visual P2:** tema Ayu não aparece entre opções declaradas; OneDark/Kanagawa são mais próximos. Troca é preferência.

**Método:** usar `clin keybinds show/export`; versionar template de keybinds somente se customizar.

---

# 7. Observabilidade e ferramentas CLI

## btop, dust, duf, procs, sd, broot, tealdeer

**Papel:** ferramentas pequenas e composáveis.

**Método recomendado:**

- btop: visão contínua;
- procs: snapshot/process filter;
- dust/duf: uso de disco por diretório/filesystem;
- sd: substituição simples e segura;
- broot: navegação em árvores grandes;
- tldr: exemplos antes do man.

**Performance/visual:** evitar aliases que substituam comandos POSIX em scripts; usar interativamente. Temas podem ser alinhados, mas retorno é baixo.

## hyperfine

Use para validar qualquer alegação de performance com warmup e comando sem shell quando operações <5ms.

## ouch/hexyl/grex/fastfetch/xh

Ferramentas saudáveis; configuração global geralmente desnecessária. Preferir flags por caso e exemplos no Learning Hub.

---

# 8. IA e agentes

## OpenCode 1.18.18 / Claude 2.1.185 / Pi 0.84.2

**Método:** um agente principal por tarefa; contexto mínimo; validação local; segredos em zshenv.local.

**Performance:** múltiplos plugins/agents simultâneos aumentam Node runtimes, watchers e memória. Evitar iniciar OpenCode+Claude+Supermaven para a mesma função sem necessidade.

**Visual:** usar tmux/Herdr para layout, não adicionar wrappers visuais redundantes.

## OMP

Componente instalado por script, mas o binário não foi identificado pelo nome `omp` no inventário. **P1:** documentar comando real e verificar instalação no bootstrap.

---

# Backlog priorizado

## P0 — feito

1. Yazi: `modified` → `mtime`; app voltou a iniciar.

## P1 — recomendado para próxima implementação

1. Docker: relatório guiado e log rotation (economia potencial ~68GB).
2. Mise: update + ordem PATH.
3. Wiremix: 30 FPS + lazy capture.
4. ghgrab/OMP: corrigir verificação/instalação.
5. LazySQL: release versionada + read-only workflow.
6. LazyJournal: config enxuta por fonte/linhas.

## P2 — visual/workflow

1. Alacritty → Ayu Mirage.
2. LazyGit → tema Ayu + delta.
3. Yazi → plugins git/smart-enter + tema.
4. Clin → OneDark/Kanagawa se quiser coerência.
5. Neovim → tema Ayu somente se desejar unificação total.

## Não recomendar

- Mais plugins tmux de sessão/clipboard.
- Mais pickers Neovim/FZF.
- Mais agentes de IA simultâneos.
- Prune Docker automático.
- Ativar performance Git global sem benchmark por repo.
- Shaders animados no Ghostty em ambiente focado em desempenho.
