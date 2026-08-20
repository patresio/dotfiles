# Auditoria de Gaps e Melhorias — Dotfiles

> **Status:** Diagnóstico completo. Nenhuma alteração aplicada ainda.
> **Repo auditado:** `v0.13.1` · 50/50 testes passando · startup zsh **0.16s**
> **Máquina de referência:** Fedora 44, zsh 5.9, tmux 3.7b, Ghostty 1.3.1, nvim 0.12.4, Starship 1.25.1, Atuin 18.16.1

## Como usar este documento

Cada item traz: **evidência** (comando + saída real), **causa raiz**, e **patch pronto**.
A ordem de execução recomendada está na [tabela final](#ordem-de-execucao-recomendada).

Após cada bloco de mudanças:

```bash
bash tests/run-tests.sh                              # 50 suítes
zsh -n shell/zsh/zshrc.zsh shell/zsh/config/options.zsh
./install.sh --profile desktop --dry-run --yes
```

---

## Metodologia e fontes

Toda validação veio de **documentação oficial instalada localmente** — nada foi inventado:

| Fonte | Usada para |
|---|---|
| `man zshoptions` | `INC_APPEND_HISTORY`, `SHARE_HISTORY`, `INC_APPEND_HISTORY_TIME` |
| `man zshzle` | `KEYTIMEOUT`, keymaps `viins`/`vicmd`/`main` |
| `man zshparam` | `HISTFILE`, `HISTORY_IGNORE` |
| `man 5 ghostty` | seção `FILES` — path canônico do config |
| `ghostty +show-config --docs` | semântica de `config-file` e prefixo `?` |
| `man tmux` | `allow-passthrough`, `extended-keys`, `default-shell` |
| `git help config` | seção *Includes* (`[include] path`) |
| Comentários oficiais em `lua/config/lazy.lua` | `defaults.lazy` do LazyVim |

> **Nota:** as ferramentas de busca web (`ninerouter_web_search` / `web_fetch`) **não estavam
> configuradas** no ambiente da auditoria — retornaram *"No 9router web search route is configured"*.
> A validação usou as mesmas fontes oficiais, via man pages e docs embarcadas. Se quiser
> complementar com docs online (ex.: opções novas do Starship 1.25 / Atuin 18.16), configure
> uma rota web no 9router e reexecute a análise.

---

# 🔴 GAPS CRÍTICOS

## 1. `git/gitconfig.base` é código morto — nunca executado

### Evidência

```bash
$ grep -rn "gitconfig" install.sh bootstrap/
# → zero resultados
```

O arquivo existe com 30 linhas de configuração Git, e **nenhum ponto do instalador o executa**.
As únicas referências no repo estão em `tests/test-git-identity-safe.sh` e `manifests/links.conf`
(este último apenas num comentário dizendo que não é symlinkado).

### Impacto medido no `~/.gitconfig` real

```bash
$ git config --global --get core.pager
cat
$ git config --global --get delta.features
# (vazio, exit 1)
```

| Configurado em `gitconfig.base` | Valor real no sistema |
|---|---|
| `core.pager = delta` | `core.pager = cat` ❌ |
| `pull.rebase true` | ausente ❌ |
| `push.autoSetupRemote true` | ausente ❌ |
| `init.defaultBranch main` | ausente ❌ |
| `fetch.prune true` | ausente ❌ |
| `delta.features` / `delta.syntax-theme` | ausentes ❌ |
| `help.autocorrect 1` | ausente ❌ |

`delta 0.19.1` está instalado e **não está sendo usado**.

### Agravante

O arquivo referencia `code --wait` como `core.editor`, `difftool` e `mergetool` — mas:

```bash
$ command -v code
# VS Code NOT installed
```

Se o script fosse executado hoje nesta máquina, **quebraria** `git commit`, `git difftool` e
`git mergetool`. Também contradiz `shell/zsh/zshenv.zsh:68` que define `EDITOR=nvim`.

### Causa raiz

Abordagem de "script que roda `git config --global`" é imperativa e não-idempotente.
`git help config` documenta o mecanismo declarativo correto: **includes**.

### Patch

**Passo 1** — substituir `git/gitconfig.base` por um arquivo de config declarativo:

```ini
# git/gitconfig.base — incluído via [include] no ~/.gitconfig
# NÃO contém identidade pessoal (user.name/user.email ficam no ~/.gitconfig)

[core]
	editor = nvim
	pager = delta

[init]
	defaultBranch = main

[pull]
	rebase = true

[push]
	autoSetupRemote = true

[fetch]
	prune = true

[help]
	autocorrect = 1

[color]
	ui = auto

[interactive]
	diffFilter = delta --color-only

[delta]
	features = side-by-side line-numbers decorations
	syntax-theme = gruvbox
	navigate = true

[merge]
	conflictStyle = zdiff3

[diff]
	algorithm = histogram

[rerere]
	enabled = true
```

**Passo 2** — adicionar função no instalador (ex.: `bootstrap/components.sh`):

```bash
configure_git() {
  component_is_active git || return 0

  local base_src="$DOTFILES_ROOT/git/gitconfig.base"
  local base_dst="$HOME_DIR/.config/git/config.base"

  mkdir -p "$(dirname "$base_dst")"
  link_with_backup "$base_src" "$base_dst"

  # Idempotente: git config --get retorna o path se já existir
  if ! git config --global --get-all include.path 2>/dev/null | grep -qx "$base_dst"; then
    git config --global --add include.path "$base_dst"
  fi
}
```

### Notas sobre as escolhas

- **`zdiff3`** (Git ≥ 2.35) — mostra a base comum em conflitos, superior a `diff3`. Você tem Git 2.55.
- **`histogram`** — algoritmo de diff que produz hunks mais legíveis que o `myers` padrão.
- **`rerere`** — reusa resoluções de conflito já feitas; útil com `pull.rebase = true`.
- **`delta.navigate`** — habilita `n`/`N` para pular entre arquivos no diff (doc oficial do delta).
- **Includes são sobrescritos por config posterior**, então sua identidade no `~/.gitconfig` sempre vence.

### Validação

```bash
git config --global --get core.pager          # → delta
git config --global --list --show-origin | grep config.base
git log -1 -p | head -20                      # deve renderizar com delta
```

---

## 2. Vi mode quebra `^A` / `^E` / Backspace

### Evidência

`shell/zsh/config/options.zsh:53` executa `bindkey -v`. No shell real:

```bash
$ zsh -i -c 'bindkey "^A"; bindkey "^E"; bindkey "^W"; bindkey "^U"'
"^A" self-insert          ← deveria ser beginning-of-line
"^E" self-insert          ← deveria ser end-of-line
"^W" vi-backward-kill-word
"^U" vi-kill-line

$ zsh -i -c 'bindkey -lL main'
bindkey -A viins main     ← main virou alias de viins
```

### Causa raiz

`man zshzle`: em `bindkey -v`, o keymap `main` passa a ser alias de `viins`, que **não herda**
os bindings emacs. `Ctrl+A` e `Ctrl+E` caem em `self-insert` — inserem caractere de controle
literal no buffer em vez de mover o cursor.

### Inconsistência documental

`shell/zsh/config/options.zsh:63-65` afirma:

```zsh
bindkey '^f' autosuggest-accept    # Ctrl+F (no lugar de ^e que é end-of-line)
bindkey '^g' autosuggest-toggle    # Ctrl+G (no lugar de ^u que é kill-whole-line)
```

Mas `^E` **não é** `end-of-line` neste setup (é `self-insert`), e `^U` **não é**
`kill-whole-line` (é `vi-kill-line`). Os comentários documentam premissas falsas.

### Patch

Em `shell/zsh/config/options.zsh`, logo após `bindkey -v`:

```zsh
bindkey -v

# --- Restaura navegação emacs essencial dentro do viins ---
# man zshzle: keymaps são independentes; viins não herda binds do emacs.
bindkey -M viins '^A' beginning-of-line
bindkey -M viins '^E' end-of-line
bindkey -M viins '^K' kill-line
bindkey -M viins '^Y' yank
bindkey -M viins '^_' undo
# Backspace sobre texto pré-existente (bug clássico do vi mode)
bindkey -M viins '^?' backward-delete-char
bindkey -M viins '^H' backward-delete-char
```

O `^?` é o mais importante: sem ele, o Backspace **não apaga além do ponto onde o insert
mode começou** — comportamento vi puro que quase ninguém quer num shell.

E corrigir os comentários enganosos das linhas 63-65 para refletir a realidade.

### Validação

```bash
zsh -i -c 'bindkey -M viins "^A"; bindkey -M viins "^?"'
# → "^A" beginning-of-line
# → "^?" backward-delete-char
```

---

## 3. `KEYTIMEOUT` não definido — 400ms de lag ao digitar `j`

### Evidência

```bash
$ zsh -i -c 'echo $KEYTIMEOUT'
40                        # = 400 ms (unidade é centésimo de segundo)

$ zsh -i -c 'bindkey -M viins "jj"'
"jj" vi-cmd-mode
```

### Causa raiz

`man zshzle`:

> *"When ZLE is reading a command from the terminal, it may read a sequence that is bound to
> some command and is also a prefix of a longer bound string. In this case ZLE will wait a
> certain time to see if more characters are typed... This timeout is defined by the
> KEYTIMEOUT parameter; its default is 0.4 sec."*

Como `j` é prefixo de `jj`, **cada `j` digitado espera 400ms** antes de ser exibido.
Digite `javascript` e o `j` inicial trava visivelmente.

O mesmo timeout se aplica ao `ESC` para sair do insert mode — 400ms de espera.

### Patch

Em `shell/zsh/config/options.zsh`, **antes** de qualquer `bindkey`:

```zsh
# man zshzle: KEYTIMEOUT em centésimos de segundo (default 40 = 400ms).
# 20 (200ms) é o valor de consenso para vi-mode: responsivo sem quebrar
# sequências de escape multi-byte (setas, F-keys) em SSH/terminais lentos.
KEYTIMEOUT=20
```

> ⚠️ **Não use `KEYTIMEOUT=1`.** É comum em blogs, mas quebra as sequências de escape das
> setas (`^[[A`) em conexões SSH e terminais lentos, porque o `^[` é prefixo delas.

### Validação

```bash
zsh -i -c 'echo $KEYTIMEOUT'   # → 20
# Teste manual: digite "javascript" — sem travamento no j inicial
```

---

## 4. Ghostty — config split invertido semanticamente

### Evidência

```bash
$ man 5 ghostty | grep -A2 FILES
FILES
       $XDG_CONFIG_HOME/ghostty/config.ghostty
              Location of the default configuration file.

$ wc -l terminal/ghostty/config.ghostty
1 terminal/ghostty/config.ghostty

$ cat terminal/ghostty/config.ghostty
config-file = local.ghostty

$ wc -l terminal/ghostty/local.ghostty
100 terminal/ghostty/local.ghostty
```

### Causa raiz

O arquivo **canônico** (`config.ghostty`) tem 1 linha de indireção; 100% do conteúdo real
está em `local.ghostty` — nome que sugere "override local não-versionado", mas está
versionado e é a config principal. Semântica invertida, indireção sem benefício.

### Lixo de migração remanescente

```bash
$ ls ~/.config/ghostty/legacy-backup/
config.pre-config-ghostty-migration
```

### Patch

`ghostty +show-config --docs` documenta o prefixo `?`:

> *"Prepend a `?` character to the file path to suppress errors if the file does not exist."*

**Passo 1** — mover todo o conteúdo de `local.ghostty` para `config.ghostty`.

**Passo 2** — no fim de `config.ghostty`, usar a indireção de forma útil:

```ini
# Overrides por máquina (opcional). O prefixo ? suprime erro se ausente.
# Doc: ghostty +show-config --docs → config-file
config-file = ?local.ghostty
```

**Passo 3** — `.gitignore`:

```gitignore
# Ghostty: overrides por máquina (não versionado)
terminal/ghostty/local.ghostty
```

**Passo 4** — `manifests/links.conf`: remover a linha de `local.ghostty` ou torná-la
condicional (o `?` já cobre a ausência).

**Passo 5** — limpar `~/.config/ghostty/legacy-backup/`.

> ⚠️ **Atenção:** `tests/test-ghostty-audit.sh` valida a estrutura atual. Ajustar as
> asserções junto com esta mudança.

### Validação

```bash
ghostty +show-config | grep -E "^theme|^font-family"
bash tests/test-ghostty-audit.sh
```

---

# 🟡 GAPS DE CONFIABILIDADE

## 5. `unsetopt SHARE_HISTORY` — comentário contradiz o código

### Evidência

`shell/zsh/config/options.zsh:14`:

```zsh
unsetopt SHARE_HISTORY        # Compartilha o histórico entre todos os terminais abertos
```

O comentário descreve o que a opção faz **quando ligada** — mas ela está **desligada**.

### A escolha está correta

`man zshoptions` confirma que são mutuamente exclusivas:

> *"SHARE_HISTORY ... causes your typed commands to be appended to the history file
> (the latter is like specifying INC_APPEND_HISTORY, which should be turned off if
> this option is in effect)."*

Como você usa Atuin para busca cross-sessão, manter `SHARE_HISTORY` desligado é acertado.
Só o comentário engana.

### Patch

```zsh
# Desativado intencionalmente: cada terminal mantém histórico próprio.
# Busca global entre sessões é responsabilidade do Atuin.
unsetopt SHARE_HISTORY
```

### Melhoria adicional — `INC_APPEND_HISTORY_TIME`

`man zshoptions`:

> *"This option is a variant of INC_APPEND_HISTORY in which, where possible, the history
> entry is written out to the file after the command is finished, so that the time taken
> by the command is recorded correctly in EXTENDED_HISTORY format. ... This option is only
> useful if INC_APPEND_HISTORY and SHARE_HISTORY are turned off."*

Você já usa `setopt EXTENDED_HISTORY` (linha 11) e tem `SHARE_HISTORY` desligado — o
pré-requisito está satisfeito. A duração real de cada comando passa a ser registrada:

```zsh
unsetopt INC_APPEND_HISTORY
setopt INC_APPEND_HISTORY_TIME   # grava após o comando, com duração correta
```

### Bônus — `HISTORY_IGNORE`

`man zshparam` documenta o filtro de escrita no histórico:

```zsh
HISTORY_IGNORE='(ls|ll|cd|pwd|exit|clear|zshreload)'
```

---

## 6. Atuin sequestra `k` e `j` no keymap `vicmd`

### Evidência

```bash
$ zsh -i -c 'bindkey -M vicmd "k"'
"k" atuin-up-search-vicmd

$ atuin init zsh | grep bindkey
bindkey -M vicmd 'k' atuin-up-search-vicmd
bindkey -M vicmd '/' atuin-search
```

### Causa raiz

Com `bindkey -v` ativo, `k` deveria mover o cursor uma linha acima no modo normal.
O `atuin init zsh` sobrescreve, quebrando a navegação vi mais básica em buffers multi-linha.
O `/` (busca no buffer) também é capturado.

### Patch

Você já tem o **padrão correto** estabelecido em `zshrc.zsh:103-104`, onde restaura `^R`/`^T`
depois do `tv init`. Aplique o mesmo ao Atuin:

```zsh
if command -v atuin >/dev/null 2>&1; then
  eval "$(atuin init zsh)"
  # Atuin sobrescreve k/j/'/' no vicmd; restaura navegação vi nativa.
  # ^R (viins/emacs) continua no Atuin — é o binding que queremos dele.
  bindkey -M vicmd 'k' up-line-or-history
  bindkey -M vicmd 'j' down-line-or-history
  bindkey -M vicmd '/' vi-history-search-backward
fi
```

> **Decisão em aberto:** `zshrc.zsh:103` força `^R` para `fzf-history-widget`, o que também
> desabilita o `atuin-search` do `^R`. Se a intenção é usar Atuin como history search,
> há um conflito de design a resolver: hoje o Atuin está instalado, configurado
> (`terminal/atuin/config.toml` com `enter_accept`, `filter_mode_shell_up_key_binding`)
> e **desabilitado no `^R`** pelo fzf. Vale decidir qual dos dois é o history search oficial.

---

## 7. `bindkey -v` executa *depois* dos plugins

### Evidência

Ordem real de carregamento em `shell/zsh/zshrc.zsh`:

```
 3) FZF          → registra bindings
 5) Atuin        → registra bindings
 6) Television   → registra bindings
    bindkey ^R/^T  ← correção manual (linhas 103-104)
 7) ~/.zsh_config.zsh → bindkey -v   ← TROCA O KEYMAP INTEIRO
```

### Causa raiz

`bindkey -v` no passo 7 reaponta `main` → `viins`. Bindings registrados nos passos 3-6 que
foram para o keymap `main`/`emacs` ficam em keymap órfão.

Funciona hoje **por coincidência**: fzf e atuin registram em múltiplos keymaps
(`-M emacs`, `-M viins`, `-M vicmd`). Mas é frágil — qualquer plugin que registre só em
`main` será silenciosamente perdido.

### Patch

Mover a definição de keymap e timeout para o **topo** do `zshrc.zsh`, antes de qualquer plugin:

```zsh
# zshrc.zsh — logo após o bloco do Zinit, antes de FZF/Atuin/Television
# Keymap deve ser definido ANTES dos plugins para que eles registrem
# seus widgets no keymap correto (viins), não no emacs órfão.
bindkey -v
KEYTIMEOUT=20
```

E remover `bindkey -v` de `config/options.zsh`, deixando lá apenas os binds de widget
(que dependem dos plugins já carregados).

### Validação

```bash
bash tests/run-tests.sh
zsh -i -c 'bindkey -lL main; bindkey -M viins "^A"'
```

---

## 8. tmux: falta `allow-passthrough` — quebra a cadeia OSC 52 / imagens

### Evidência

```bash
$ grep -c "allow-passthrough" terminal/tmux/tmux.conf
0
```

`man tmux` — padrão é `off`:

> *"allow-passthrough [on | off | all] — Allow programs in the pane to bypass tmux using a
> terminal escape sequence (\ePtmux;...\e\\)."*

### Por que importa neste setup

Você configurou **as duas pontas** da cadeia e esqueceu o meio:

| Camada | Config | Arquivo |
|---|---|---|
| Terminal | `clipboard-read = allow` / `clipboard-write = allow` | `terminal/ghostty/local.ghostty` |
| Terminal | comentário: *"necessário para yank do nvim via SSH/tmux/herdr"* | idem |
| **tmux** | **`allow-passthrough` ausente → bloqueia** | ❌ |
| Editor | provider OSC 52 explícito (`vim.g.clipboard`) | `editors/nvim/lua/config/options.lua` |

Yazi (instalado, no perfil desktop) também depende de passthrough para preview de imagens.

### Patch

Em `terminal/tmux/tmux.conf`, na seção de performance/terminal:

```conf
# OSC 52 e sequências gráficas (imagens do Yazi, clipboard do nvim via SSH).
# man tmux: default é off, o que bloqueia \ePtmux;...\e\\
set -g allow-passthrough on
```

### Validação

```bash
tmux source-file ~/.tmux.conf
tmux show-options -g allow-passthrough    # → allow-passthrough on
# Teste: dentro do tmux, yank no nvim deve chegar ao clipboard do host
```

---

## 9. tmux: `default-shell` hardcoded quebra portabilidade multi-distro

### Evidência

`terminal/tmux/tmux.conf`:

```conf
set -g default-shell /usr/bin/zsh
set -g default-command "/usr/bin/zsh -l"
```

### Causa raiz

O repo suporta 4 perfis de distro (`arch|debian|fedora|suse`) — este hardcode contradiz isso:

| Plataforma | Path do zsh |
|---|---|
| Fedora / Arch | `/usr/bin/zsh` ✅ |
| Debian / Ubuntu | `/bin/zsh` ❌ |
| macOS (Homebrew) | `/opt/homebrew/bin/zsh` ❌ |
| NixOS | path em `/nix/store/...` ❌ |

**Problema adicional:** `default-command "zsh -l"` força **login shell em todo pane**,
re-executando `/etc/profile` e `~/.zprofile` a cada split. Custo desnecessário — o
`~/.zshenv` já garante o PATH em qualquer invocação (é carregado sempre, por design).

### Patch

```conf
# Resolve o shell do usuário em runtime (portável entre distros).
set -g default-shell "$SHELL"

# default-command vazio (padrão do tmux) evita login shell redundante por pane.
# ~/.zshenv já cobre PATH em toda invocação de zsh.
set -g default-command ""
```

### Validação

```bash
tmux kill-server && tmux new -d && tmux show-options -g default-shell
```

---

## 10. Duplicação `tmux.conf` ↔ `tmux.server.conf`

### Evidência

```bash
$ wc -l terminal/tmux/tmux.conf terminal/tmux/tmux.server.conf
271 terminal/tmux/tmux.conf
136 terminal/tmux/tmux.server.conf
```

~118 linhas em comum (prefix, tema, bindings de navegação, copy-mode) mantidas em dois
arquivos independentes. Toda mudança precisa ser feita duas vezes — vai divergir.

### Patch

Extrair a base comum e usar `source-file -q` (o `-q` silencia se o arquivo não existir):

```
terminal/tmux/
├── tmux.common.conf   ← prefix, tema, navegação, copy-mode, performance
├── tmux.conf          ← source-file -q + plugins TPM + popups + layouts dev
└── tmux.server.conf   ← source-file -q + ajustes headless
```

```conf
# tmux.conf
source-file -q ~/.tmux.common.conf
# ... plugins TPM, popups, bind D (layout dev), bind C/O/A (AI panes)

# tmux.server.conf
source-file -q ~/.tmux.common.conf
# ... sem plugins gráficos, sem popups que dependem de GUI
```

Requer adicionar `terminal/tmux/tmux.common.conf` em `manifests/links.conf`.

> ⚠️ `install.sh:1074` faz a troca `tmux.conf` → `tmux.server.conf` para o perfil `server`.
> Essa lógica continua válida; só o `tmux.common.conf` precisa ser linkado em ambos os casos.

---

# 🟢 MELHORIAS DE QUALIDADE

## 11. `local` fora de função

### Evidência

- `shell/zsh/zshenv.zsh:15` → `local _target`
- `terminal/fzf/setup.zsh:22` → `local fzf_bin_dir`
- `terminal/fzf/setup.zsh:32` → `local _fzf_shell_dir`

Zsh tolera quando o arquivo é *sourced* (testado: `zsh -c 'local x=1'` → ok), mas o
comportamento não é garantido pela documentação e falha sob `emulate sh`.

### Patch

Usar `typeset -g` + `unset` explícito, ou o prefixo `_df_` que você já adota corretamente
em `zshrc.zsh:52` (`typeset _dotfiles_lscolors_file` ... `unset _dotfiles_lscolors_file`).

---

## 12. PATH exportado duas vezes — escapa da deduplicação

### Evidência

`shell/zsh/zshenv.zsh` linhas 44-56 constroem o array corretamente:

```zsh
typeset -U path PATH
path=( "$HOME/.local/bin" "$HOME/.bun/bin" ... $path )
export PATH
```

Mas a linha 122 refaz por fora:

```zsh
export PATH="$HOME/.mimocode/bin:$PATH"
```

### Causa raiz

Isso escapa do `typeset -U` (dedup automático). O commit `e17aebf`
(*"fix(zsh): remove duplicate PATH export from zshrc"*) já corrigiu um caso idêntico —
este sobreviveu.

### Patch

```zsh
path=(
  "$HOME/.local/bin"
  "$HOME/.mimocode/bin"    # ← movido para cá
  "$HOME/.bun/bin"
  "$HOME/.cargo/bin"
  "$HOME/go/bin"
  "$HOME/.opencode/bin"
  "$HOME/.npm-global/bin"
  $path
)
```

E remover a linha 122. Há teste relacionado: `tests/test-path-in-zshenv.sh`.

---

## 13. Três mecanismos de `LS_COLORS` competindo

### Evidência

| # | Local | Conteúdo |
|---|---|---|
| 1 | `zshenv.zsh:118` | `export LS_COLORS='...'` — **~10 KB inline** |
| 2 | `zshenv.zsh:116` | outro export, comentado |
| 3 | `zshrc.zsh:57-67` | carrega `~/.local/share/lscolors.sh` |

```bash
$ zsh -i -c 'echo ${#LS_COLORS}'
10586
$ wc -c ~/.local/share/lscolors.sh
10617
```

### Causa raiz

O mecanismo (3) é o correto: fonte versionada em `shell/ls-colors/` (upstream `trapd00r`
com commit e SHA-256 fixados em `UPSTREAM`), gerador em `scripts/generate-ls-colors.sh`,
overrides em `OVERRIDES`, e teste dedicado (`tests/test-ls-colors-audit.sh`).

Os exports (1) e (2) são legado pré-refatoração. Funcionam apenas por acidente de ordem
(`zshenv` carrega antes do `zshrc`, então o valor do `zshrc` vence).

### Patch

Remover as linhas 116 e 118 de `shell/zsh/zshenv.zsh`. Ganho: ~10 KB a menos de parsing em
**toda** invocação de zsh, incluindo shells não-interativos (scripts, hooks de git, `zsh -c`).

### Validação

```bash
bash tests/test-ls-colors-audit.sh
zsh -i -c 'echo ${#LS_COLORS}'   # deve continuar ~10586
```

---

## 14. Binários versionados em `docs/cheatsheet/`

### Evidência

```bash
$ git ls-files docs/cheatsheet/ | grep -E "\.(db|xlsx)$"
docs/cheatsheet/mapa_operacional.xlsx
docs/cheatsheet/operacional.db

$ du -sh docs/cheatsheet/ .git
2,2M	docs/cheatsheet/
3,2M	.git
```

### Causa raiz

Binários não se beneficiam de delta compression — cada alteração armazena o arquivo
inteiro de novo. Dois arquivos binários representam a maior parte do peso de um repo cujo
`.git` tem 3,2 MB.

### Patch

```gitignore
# Artefatos binários gerados (regenerar via script)
docs/cheatsheet/operacional.db
docs/cheatsheet/mapa_operacional.xlsx
```

```bash
git rm --cached docs/cheatsheet/operacional.db docs/cheatsheet/mapa_operacional.xlsx
```

Alternativa: mover para release assets do GitHub, ou gerar a partir de `operacional.json`
(que é texto e já está versionado) via script.

---

## 15. `omerxx-dotfiles/` — 1,4 MB no working tree

### Evidência

```bash
$ du -sh omerxx-dotfiles/
1,4M	omerxx-dotfiles/
$ git ls-files omerxx-dotfiles | wc -l
0                          # corretamente ignorado
```

### Causa raiz

Está no `.gitignore` (correto), mas ocupa espaço e **polui buscas do dia a dia** —
`grep`, `find`, `fd` e o próprio fzf varrem essa árvore, e ferramentas que respeitam
`.gitignore` (rg, fd) a excluem, mas as que não respeitam, não.

### Patch

Mover para fora do repo (`~/refs/omerxx-dotfiles`) ou converter em git submodule/subtree
se o histórico importar. O conteúdo já foi destilado em
`docs/omerxx-starship-television-tmux-zshrc.md`.

---

## 16. Neovim: `lazy = false` desabilita lazy-loading de todos os plugins customizados

### Evidência

`editors/nvim/lua/config/lazy.lua:27`, com o comentário oficial do LazyVim logo acima:

```lua
defaults = {
  -- By default, only LazyVim plugins will be lazy-loaded. Your custom plugins
  -- will load during startup. If you know what you're doing, you can set this
  -- to `true` to have all your custom plugins lazy-loaded by default.
  lazy = false,
```

18 arquivos em `lua/plugins/`, os maiores sendo:

```
157  aerial.lua
123  diagnostics-trouble.lua
120  snacks-qol.lua
 93  smart-splits.lua
```

### Patch

Migrar os pesados para carregamento sob demanda. `aerial` já é candidato natural — você
define o keymap em `config/keymaps.lua`:

```lua
-- lua/plugins/aerial.lua
{
  "stevearc/aerial.nvim",
  cmd = { "AerialToggle", "AerialOpen", "AerialNavToggle" },
  keys = {
    { "<leader>a", "<cmd>AerialToggle!<CR>", desc = "Aerial Toggle" },
  },
  opts = { ... },
}
```

`trouble` → `cmd = "Trouble"`. `smart-splits` → `keys = { ... }`.

### Validação

```bash
nvim --headless '+Lazy! sync' '+qa'
nvim --headless '+checkhealth' '+qa'
# Medir antes/depois:
nvim --startuptime /tmp/nvim-start.log +qa && tail -1 /tmp/nvim-start.log
# Dentro do nvim: :Lazy profile
```

---

## 17. Starship: 13 blocos `custom.os_*` forkam a cada prompt

### Evidência

`terminal/starship/starship.toml` define 13 módulos custom para detecção de distro.
O `custom.os_linux` sozinho encadeia 10 `test` negados:

```toml
[custom.os_linux]
when = "test $(uname) = Linux && ! test -f /etc/fedora-release && ! test -f /etc/arch-release && ! test -f /etc/debian_version && ! test -f /etc/NIXOS && ! test -f /etc/SuSE-release && ! test -f /etc/SUSE-brand && ! test -f /etc/gentoo-release && ! test -f /etc/alpine-release && ! test -f /etc/manjaro-release && ! test -f /etc/void-release"
```

Sintoma corroborante — `command_timeout = 2200` na linha 5, contra o padrão de 500:

```toml
command_timeout = 2200
```

Esse valor elevado indica que a lentidão dos forks já foi sentida e contornada.

### Causa raiz

Cada `[custom.*]` roda `when` em subprocesso. São ~13-23 forks por prompt renderizado.
O Starship tem o módulo **`os` nativo**, em Rust, sem fork.

### Patch

```toml
[os]
disabled = false
format = "[$symbol]($style)"
style = "bold blue"

[os.symbols]
Fedora = " "
Arch = " "
Debian = " "
Ubuntu = " "
NixOS = " "
Macos = " "
SUSE = " "
Gentoo = " "
Alpine = " "
Manjaro = " "
Void = " "
Linux = " "
```

E no `format` principal, substituir a cadeia:

```toml
# antes: ${custom.os_fedora}${custom.os_arch}...${custom.os_linux}
# depois:
$os $shell$character
```

**Exceção:** CachyOS não tem símbolo nativo no Starship. Mantenha só esse como `custom`,
já que sua detecção (`grep -qi cachyos /etc/os-release`) é específica.

Com 13 blocos reduzidos a ~14 linhas, avalie baixar `command_timeout` de volta para
o padrão e medir com `starship timings`.

### Validação

```bash
starship timings          # mostra o custo de cada módulo
starship explain
```

---

## 18. fzf: `--preview` no `FZF_DEFAULT_OPTS` vaza para todos os pickers

### Evidência

`terminal/fzf/options.zsh:66-67` coloca o preview no `FZF_DEFAULT_OPTS`:

```zsh
export FZF_DEFAULT_OPTS="
...
--preview '${_fzf_preview_cmd}'
--preview-window=right:60%:wrap,border-rounded
```

E depois, corretamente, também no `FZF_CTRL_T_OPTS` (linha 79).

### Causa raiz

`FZF_DEFAULT_OPTS` é herdado por **toda** invocação de fzf. Pickers que não listam arquivos
tentam rodar `bat`/`eza` no texto selecionado:

| Picker | Item passado ao preview |
|---|---|
| `gnewb` (`shell/zsh/functions/git.zsh:79`) | `feat: ✨ Nova funcionalidade` |
| `bind s` — sessões tmux | `main` |
| `pkg_search` | nome de pacote |
| `bind u` — URLs | `https://...` |

Resultado: erro silencioso ou painel de preview inútil.

### Patch

Remover `--preview` e `--preview-window` do `FZF_DEFAULT_OPTS`, mantendo apenas nos
específicos (`FZF_CTRL_T_OPTS` já está correto). Adicionar para o Alt+C:

```zsh
export FZF_ALT_C_OPTS="--preview 'eza --icons --tree -L 2 --color=always {} 2>/dev/null || ls -la {}'"
```

**Bônus:** `terminal/fzf/options.zsh:74` tem `--bind='alt-s:execute(code {})+abort'` —
VS Code não está instalado nesta máquina. Guardar com `command -v` ou remover.

---

## 19. `install.sh` com 44 KB / ~1400 linhas

### Evidência

```bash
$ wc -c install.sh
44416 install.sh
```

Enquanto `bootstrap/` já está bem modularizado (7 módulos, 141-244 linhas — tamanho saudável):

```
141  bootstrap/detect.sh
176  bootstrap/packages.sh
180  bootstrap/components.sh
189  bootstrap/cli.sh
222  bootstrap/ui.sh
230  bootstrap/profiles.sh
244  bootstrap/plan.sh
```

### Causa raiz

Funções que pertencem aos módulos ficaram no monolito:

| Função | Linha | Destino sugerido |
|---|---|---|
| `apply_dotfiles` / `should_link_source` | ~1015-1090 | `bootstrap/links.sh` |
| `install_alacritty` | 1188 | `bootstrap/links.sh` |
| `verify_bootstrap` | 1328 | `bootstrap/verify.sh` |

### Patch

Extrair para `bootstrap/links.sh` e `bootstrap/verify.sh`, seguindo a arquitetura já
estabelecida. `tests/test-bootstrap-audit.sh` (204 checks) valida a estrutura — ajustar
as asserções de contagem de módulos junto.

---

## Ordem de execução recomendada

| # | Item | Impacto | Esforço | Arquivos |
|---|---|---|---|---|
| 1 | `gitconfig.base` morto → `[include]` | 🔴 Alto | Baixo | `git/gitconfig.base`, `bootstrap/components.sh` |
| 3 | `KEYTIMEOUT=20` | 🔴 Alto | Trivial | `shell/zsh/config/options.zsh` |
| 2 | Restaurar `^A`/`^E`/`^?` no viins | 🔴 Alto | Trivial | `shell/zsh/config/options.zsh` |
| 8 | `allow-passthrough on` | 🔴 Alto | Trivial | `terminal/tmux/tmux.conf` |
| 6 | Restaurar `k`/`j` pós-atuin | 🟡 Médio | Trivial | `shell/zsh/zshrc.zsh` |
| 13 | Remover `LS_COLORS` do zshenv | 🟡 Médio | Trivial | `shell/zsh/zshenv.zsh` |
| 12 | PATH duplicado (mimocode) | 🟡 Médio | Trivial | `shell/zsh/zshenv.zsh` |
| 9 | `default-shell "$SHELL"` | 🟡 Médio | Trivial | `terminal/tmux/tmux.conf` |
| 5 | Comentário `SHARE_HISTORY` + `INC_APPEND_HISTORY_TIME` | 🟡 Médio | Trivial | `shell/zsh/config/options.zsh` |
| 4 | Ghostty config consolidado | 🟡 Médio | Baixo | `terminal/ghostty/*`, `tests/test-ghostty-audit.sh` |
| 17 | Starship módulo `os` nativo | 🟡 Médio | Baixo | `terminal/starship/starship.toml` |
| 18 | fzf preview fora do DEFAULT_OPTS | 🟡 Médio | Baixo | `terminal/fzf/options.zsh` |
| 7 | `bindkey -v` para o topo | 🟡 Médio | Baixo | `shell/zsh/zshrc.zsh`, `config/options.zsh` |
| 11 | `local` fora de função | 🟢 Baixo | Baixo | `zshenv.zsh`, `fzf/setup.zsh` |
| 14 | Binários fora do git | 🟢 Baixo | Baixo | `.gitignore`, `docs/cheatsheet/` |
| 15 | Mover `omerxx-dotfiles/` | 🟢 Baixo | Baixo | — |
| 16 | Neovim lazy-loading | 🟢 Baixo | Médio | `editors/nvim/lua/plugins/*` |
| 10 | Deduplicar tmux.conf | 🟢 Baixo | Médio | `terminal/tmux/*`, `manifests/links.conf` |
| 19 | Modularizar `install.sh` | 🟢 Baixo | Alto | `install.sh`, `bootstrap/` |

### Agrupamento sugerido em commits

```
fix(git): aplicar gitconfig.base via [include]           → item 1
fix(zsh): corrigir vi-mode (KEYTIMEOUT, ^A/^E/backspace) → itens 2, 3
fix(tmux): allow-passthrough e default-shell portável    → itens 8, 9
fix(zsh): restaurar navegação vi após atuin              → item 6
refactor(zsh): remover LS_COLORS legado e PATH duplicado → itens 12, 13
refactor(zsh): comentários de histórico + INC_APPEND_TIME → item 5
refactor(ghostty): consolidar config canônico            → item 4
perf(starship): usar módulo os nativo em vez de customs  → item 17
fix(fzf): restringir preview aos pickers de arquivo      → item 18
refactor(zsh): definir keymap antes dos plugins          → item 7
chore: remover binários e refs do working tree           → itens 14, 15
perf(nvim): lazy-loading dos plugins pesados             → item 16
refactor(tmux): extrair base comum                       → item 10
refactor(bootstrap): extrair links.sh e verify.sh        → item 19
```

---

## Pontos fortes observados

Para contexto — o que já está bem resolvido e **não** deve ser mexido:

- **Startup de 0.16s** com Zinit, plugins síncronos e `.zwc` compilado. Excelente.
- **Ordem de carregamento documentada** no `zshrc.zsh`, com justificativa por bloco
  (fast-syntax-highlighting por último, fzf antes das funções).
- **Suíte de 50 testes** sem framework, incluindo auditoria de 204 checks e testes de
  segurança (`test-no-tracked-secrets`, `test-destructive-confirmations`).
- **`DOTFILES_ROOT` resolvido por marcador `VERSION`** — funciona de qualquer clone path.
- **LS_COLORS com upstream fixado por SHA-256** em `shell/ls-colors/UPSTREAM`.
- **Fallbacks multi-distro consistentes** (`fd`/`fdfind`, `bat`/`batcat`, `eza`/`exa`).
- **Instalador idempotente** com root guard e backup antes de sobrescrever.
- **Precedente correto de "restaurar binding após init de plugin"** já aplicado ao
  Television (`zshrc.zsh:103-104`) — o padrão que os itens 6 e 7 estendem.
