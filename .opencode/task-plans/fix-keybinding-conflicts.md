# Task Plan: Fix Keybinding Conflicts + Runbook

## Status
**Current State:** All 6 increments complete, validated, diff reviewed
**Next Action:** Awaiting delivery instructions (commit/PR)

## Classification
bugfix + documentation

## Approval Evidence
Approved via Propose phase — see conversation with user.

## Scope
### In Scope
1. **C1/C2**: Rebind Ctrl+R e Ctrl+T para fzf (ganhar do television/atuin)
2. **C3/C4**: Configurar FZF_TMUX=1 para usar fzf-tmux dentro do tmux
3. **C9**: Definir `@fzf-url-bind` explícito OU remover bind duplicado
4. **Documentação**: troubleshooting.md, keybinding-decisions.md, keybinds-summary.md

### Out of Scope
C5 (space/thumbs intencional), C10/C14 (herdr nested, allow_nested=false),
C6 (arrow up options.zsh já ganha), C7/C8/C11/C13 (isolados neovim)

## Branch
fix/keybinding-conflicts (base: main)

## Affected Files
- shell/zsh/zshrc.zsh (C1/C2 — rebind pós-television)
- terminal/fzf/options.zsh (C3/C4 — FZF_TMUX condicional)
- terminal/tmux/tmux.conf (C9 — @fzf-url-bind)
- docs/troubleshooting.md (seção keybinding conflicts)
- docs/references/keybinding-decisions.md (novo runbook)
- docs/references/keybinds-summary.md (atualizar estado)

## TDD Strategy
- Behavioral change: rebinding keys. Test via `bindkey ^R` output
- fzf-tmux config: test via `echo $FZF_TMUX` e `tmux show -gv`
- No behavioral production code requiring RED-GREEN (config changes, not algorithm changes)

## Validation
```bash
bash tests/run-tests.sh
zsh -n shell/zsh/zshrc.zsh shell/zsh/config/options.zsh terminal/fzf/options.zsh
```

## Microincrements

### Increment 1: Rebind Ctrl+R e Ctrl+T para fzf (C1, C2)
File: `shell/zsh/zshrc.zsh`
Add after television init (line 98): rebind ^R and ^T to fzf widgets
Validation: `bindkey '^R'`, `bindkey '^T'` must return fzf widgets

### Increment 2: Configurar fzf-tmux dentro do tmux (C3, C4)
File: `terminal/fzf/options.zsh`
Add FZF_TMUX=1 when $TMUX_PANE set
Validation: `echo $FZF_TMUX` inside tmux returns 1

### Increment 3: Limpar conflito prefix+u (C9)
File: `terminal/tmux/tmux.conf`
Define @fzf-url-bind explicitly
Validation: `tmux show -gqv @fzf-url-bind`

### Increment 4: Criar runbook keybinding-decisions.md
File: `docs/references/keybinding-decisions.md`
Content: matriz de conflitos, decisões, diagrama de camadas

### Increment 5: Atualizar troubleshooting.md
File: `docs/troubleshooting.md`
Add section: Keybinding Conflicts

### Increment 6: Atualizar keybinds-summary.md
File: `docs/references/keybinds-summary.md`
Reflect post-fix state

## Review Evidence
- [x] `bash tests/run-tests.sh` pass (40/47 — 7 pre-existing only)
- [x] `zsh -n` nos arquivos alterados pass
- [x] bindings verificados: `^R` → fzf-history-widget, `^T` → fzf-file-widget
- [x] Diff scoped to approved files (6 files, 81 insertions, 6 deletions)

## Delivery
- Branch: fix/keybinding-conflicts
- Commit message prefix: `fix: ` (keybinding conflicts) + `docs: ` (runbook)
