# Keybinding Decisions — Conflict Matrix & Resolution

## Layer Model

```
┌─────────────────────────────────────────────┐
│ Term Emulator (Ghostty/Alacritty)            │
│  Ctrl+Shift+{H,J,K,L} → split navigation    │
│  Ctrl+Shift+Enter     → new split            │
│  Ctrl+` (backquote)  → quake terminal        │
├─────────────────────────────────────────────┤
│ Tmux Local (prefix Ctrl+A)                   │
│  vim-tmux-navigator: Ctrl+h/j/k/l (no prefix)│
│  Prefix + h/j/k/l    → select-pane           │
│  Prefix + {H,J,K,L}  → resize-pane           │
│  Prefix + u          → extrair URLs (manual) │
│  Prefix + U          → tmux-fzf-url (plugin) │
│  Prefix + C-f/l/o/p  → fzf/popups            │
├─────────────────────────────────────────────┤
│ Shell (Zsh)                                  │
│  fzf:   Ctrl+R → history  (GANHA sobre TV)   │
│  fzf:   Ctrl+T → files    (GANHA sobre TV)   │
│  fzf:   Alt+C  → directories                 │
│  autosuggest: Ctrl+F/G/X → accept/toggle/exec│
│  vi-mode: jj/jk → escape, ^A/^E/^? → nav     │
│  atuin: ↑       → history search             │
├─────────────────────────────────────────────┤
│ Television (tv)                              │
│  Comando `tv` directo ou binds no config.toml│
│  NÃO sobrescreve Ctrl+R/Ctrl+T no shell      │
│  Shell binds: Ctrl+Alt+T/R → autocomplete/history │
├─────────────────────────────────────────────┤
│ Neovim (LazyVim)                             │
│  <leader> = Space prefix                     │
│  smart-splits: Ctrl+h/j/k/l (buffer nav)     │
│  smart-splits: Alt+h/j/k/l (resize)          │
│  aerial: <leader>a / <leader>fs              │
│  trouble: <leader>xx / <leader>xX / <leader>cs │
├─────────────────────────────────────────────┤
│ Terminal (Ghostty)                           │
│  Ctrl+Shift+Enter → new split                │
│  Ctrl+Shift+H/J/K/L → goto split             │
│  Ctrl+Shift+Z → toggle zoom                  │
│  Ctrl+` → quake terminal                     │
│  Ctrl+G > v/s/z/e/r → chord commands         │
├─────────────────────────────────────────────┤
│ Hedr (prefix Ctrl+B)                         │
│  Tabs, splits, workspaces, sidebar           │
│  allow_nested = false                        │
└─────────────────────────────────────────────┘
```

### Tmux Server (SSH) — prefix `Ctrl+\`
- Isolado do tmux local (prefix C-a) e Hedr (prefix C-B)
- `allow_nested = false` no Hedr evita conflitos

## Conflict Matrix

| ID | Key | Components | Conflict | Resolution |
|----|-----|-----------|----------|------------|
| C1 | `Ctrl+R` | television ↔ fzf | `tv init zsh` bind `^R` → `tv-shell-history`, sobrescrevendo `fzf-history-widget` | Rebind fzf **após** `tv init zsh` no `zshrc.zsh` (linha 105) |
| C2 | `Ctrl+T` | television ↔ fzf | `tv init zsh` bind `^T` → `tv-smart-autocomplete`, sobrescrevendo `fzf-file-widget` | Rebind fzf **após** `tv init zsh` no `zshrc.zsh` (linha 106) |
| C3 | `Ctrl+J/K` | tmux vim-navigator ↔ fzf | vim-tmux-navigator usa `C-j/k` (sem prefix), fzf pode capturar dentro de tmux | `FZF_TMUX=1` faz fzf usar popup overlay (nested tmux evitado) |
| C4 | `Ctrl+J/K` | tmux vim-navigator ↔ fzf-tmux | fzf-tmux popup pode interferir com navegação do tmux | `FZF_TMUX=1` resolve popup vs pane navigation |
| C5 | Space | neovim leader ↔ OS | Neovim usa `<Space>` como leader; sem conflito no terminal | Intencional — neovim captura no terminal |
| C6 | `↑` | atuin ↔ zsh history | Atuin init sobrescreve setas para busca no histórico | Atuin ganha (intencional); options.zsh registrado no runbook |
| C7 | `Ctrl+H` | neovim smart-splits ↔ tmux navigator | Ambos usam `C-h` para navegação | Neovim para splits no buffer; tmux para painéis. Funciona porque neovim captura antes do tmux |
| C8 | `Ctrl+S` | neovim ↔ terminal | Neovim usa como save; terminal XON/XOFF trava output | `stty -ixon` no zshenv para liberar `C-s` no terminal |
| C9 | `Prefix + u` | tmux-fzf-url plugin ↔ manual bind | Plugin `tmux-fzf-url` bind default `u`; manual bind também `Prefix+u` | Plugin movido para `Prefix+U` (`@fzf-url-bind 'U'`); manual bind `Prefix+u` mantém |
| C10 | `Ctrl+B` prefix | herdr ↔ tmux | Hedr usa `Ctrl+B` como prefix; tmux local usa `Ctrl+A`, server usa `Ctrl+\` | Sem conflito — cada app usa prefix diferente |
| C11 | `Alt+h/j/k/l` | neovim smart-splits ↔ OS | Neovim usa `A-h/j/k/l` para resize splits | Sem conflito — neovim captura no terminal GUI |
| C12 | `Prefix + h/j/k/l` | tmux ↔ tmux-fzf-url | Ambos usam bind `h/j/k/l` com prefix | Tmux `-r` (repeat) permite coexistir; sem conflito real |
| C13 | `Ctrl+F` | neovim ↔ tmux | Neovim usa como forward; tmux bind `C-f` popup fzf | Neovim captura no buffer; tmux quando fora do neovim |
| C14 | nested tmux | herdr ↔ tmux ↔ ssh | Herdr + tmux local + tmux server remote = 3 layers de prefix | `allow_nested=false` no herdr; tmux server usa `Ctrl+\` diferente |
| R1 | `Ctrl+A` | tmux prefix ↔ zsh beginning-of-line | Tmux captura primeiro (camada 3 > 2). No tmux, `C-A` não funciona como beginning-of-line | **Aceitar**: usar `Home`/`End` ou `C-E`+`C-A`. Workaround: `bindkey '^A' beginning-of-line` só fora do tmux |
| R2 | `Ctrl+F` | tmux `C-f` (fzf-tmux) ↔ zsh `autosuggest-accept` | Tmux com prefix captura; sem prefix, zsh vence | **Aceitar**: zsh `^F` só funciona fora do tmux ou sem prefix |
| R3 | `Ctrl+H/J/K/L` | vim-tmux-navigator (sem prefix) ↔ nvim smart-splits ↔ zsh `backward-char` | Prioridade: Nvim (buffer) > Tmux (pane) > Zsh | **Aceitar**: funciona por layer priority |
| R4 | `Ctrl+L` | tmux `Prefix+C-l` ↔ zsh `clear` | Tmux com prefix é explícito | **Aceitar**: sem conflito real |
| R5 | `Ctrl+O` | tmux `Prefix+C-o` (opencode) ↔ TV `toggle_preview` | Tmux com prefix | **Aceitar** |
| R6 | `Ctrl+\`` | Ghostty quake ↔ tmux server prefix | Camadas diferentes (terminal vs tmux remoto) | **Aceitar**: só conflita se Ghostty + SSH + tmux server simultâneo |
| R7 | `Ctrl+S` | terminal XON/XOFF ↔ nvim save | `stty -ixon` no zshenv resolve | **Fix aplicado**: `stty -ixon` no zshenv.zsh |
| R8 | `Ctrl+Z` | Ghostty toggle_split_zoom ↔ zsh suspend | Ghostty captura primeiro | **Aceitar**: `C-Z` no shell para suspender = `C-Z` `C-Z` (duplo) |

## Layer Priority

When the same key sequence exists at multiple layers, the **most inner** layer wins:

1. **Neovim** (captura no buffer) — highest priority in editor
2. **Zsh widgets** (fzf, atuin) — active at shell prompt
3. **Tmux** (prefix or no-prefix binds) — surrounds the shell
4. **Terminal emulator** (Ghostty/Alacritty) — outermost layer

## Implemented Fixes

### FIX C1/C2 — fzf ganha Ctrl+R/Ctrl+T sobre television

**File:** `shell/zsh/zshrc.zsh` (linhas 100-106)

```zsh
# Fzf retoma bindings do Ctrl+R e Ctrl+T (television bind sobre ^R e ^T)
bindkey '^R' fzf-history-widget
bindkey '^T' fzf-file-widget
```

### FIX C3/C4 — FZF_TMUX=1 para popup overlay

**File:** `terminal/fzf/options.zsh` (linha 12)

```zsh
[[ -n "${TMUX_PANE-}" ]] && export FZF_TMUX=1
```

### FIX C9 — @fzf-url-bind 'U' (plugin não conflita com manual)

**File:** `terminal/tmux/tmux.conf` (linha 240)

```tmux
set -g @fzf-url-bind 'U'
```

### FIX C8/R7 — stty -ixon para liberar Ctrl+S

**File:** `shell/zsh/zshenv.zsh` (após configurações de terminal)

```zsh
# Desabilita XON/XOFF flow control (Ctrl+S/Ctrl+Q) para liberar Ctrl+S
# no terminal. Necessário para: Neovim save (C-s), fzf bindings, etc.
# Deve vir antes de qualquer keybind que use C-s.
if [[ -t 0 ]]; then
  stty -ixon 2>/dev/null || true
fi
```

## How to Test

```bash
# C1/C2: bindings ativos
zsh -ic 'bindkey "^R"; bindkey "^T"'

# C3/C4: FZF_TMUX dentro do tmux
tmux new-session -d 'echo $FZF_TMUX; sleep 1'

# C9: tmux plugin bind
tmux start-server; tmux show -gqv @fzf-url-bind
```
