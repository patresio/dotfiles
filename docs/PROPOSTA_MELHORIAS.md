# Proposta: Organizacao Final + Improvments dos Dotfiles

> **Data**: 2026-06-23
> **Status**: Em revisao
> **Baseado em**: Analise dos 13 arquivos samuel-docs + documentacao existente

---

## Contexto

Reorganizamos toda a documentacao (CHEATSHEET, README, commands.md, COMPATIBILIDADE_DISTROS) e modernizamos o visual do cheatsheet interativo (dark/light, filtros, animacoes). O proximo passo e implementar as melhorias identificadas nos samuel-docs e atualizar configs que estao desatualizadas.

---

## Fase 1: Ghostty Config (prioridade ALTA)

### Estado Atual

**Arquivos**: `terminal/ghostty/config.ghostty` + `terminal/ghostty/local.ghostty`
**Symlink**: `config.ghostty` -> `~/.config/ghostty/config.ghostty`
**Componente**: Declarado em `manifests/components.conf` como `ghostty|Terminal Ghostty de alta performance|terminal|true`
**Tema**: Synthwave | **Fonte**: JetBrainsMono Nerd Font

**Ja tem**:
- `background-opacity = 0.85`
- `background-blur = true`
- Splits com `ctrl+shift+*`
- Quick terminal (quake-style) com `ctrl+backquote`
- Command palette
- Scrollback 64MB

**Falta / Precisa mudar**:
- `copy-on-select = clipboard` -> `false` (conflito com tmux copy-mode)
- Keybindings para integrar com tmux (prefix Ctrl+a)
- `font-thicken = true` (texto mais nitido)
- `adjust-cell-height = 1` (espacamento entre linhas)

### 1.1 Atualizar `terminal/ghostty/local.ghostty`

**Mudancas propostas**:
```diff
 # Mouse e clipboard
-copy-on-select = clipboard
+copy-on-select = false
 right-click-action = copy-or-paste
 mouse-hide-while-typing = true

 # Aparência
 background-opacity = 0.85
 background-blur = true
 unfocused-split-opacity = 0.88
+font-thicken = true
+font-thicken-strength = 1
+adjust-cell-height = 1

 # ... ( manter resto intacto ) ...

 # Tmux integration (prefix = Ctrl+a)
+keybind = ctrl+a>ctrl+s=text:\x01\x73    # tmux save buffer
+keybind = ctrl+a>ctrl+z=text:\x01\x7a    # tmux toggle zoom
```

**Por que `copy-on-select = false`**: O tmux tem seu proprio copy-mode. Se o Ghostty copia ao selecionar, ele intercepta a selecao do tmux e o usuario acaba com dois clipsboards inconsistentes.

---

## Fase 2: Neovim Config (prioridade ALTA)

### Estado Atual

**Versao**: NVIM v0.12.2 (treesitter nativo disponivel!)
**Options**: `editors/nvim/lua/config/options.lua` esta VAZIO (so comentarios)
**Extras**: 30 extras configurados no `lazyvim.json` (bom coverage)

**Ja tem**:
- `editor.fzf` + `editor.telescope` (ambos habilitados)
- `ai.claudecode` + `ai.supermaven` (AI no editor)
- `lang.python`, `lang.typescript`, `lang.go`, etc.
- `formatting.prettier`

**Falta**:
- `vim.o.winborder` (bordas nos popups LSP)
- OSC 52 clipboard (yank remoto via SSH/tmux)
- Verificar se treesitter precisa de ajuste para 0.12

### 2.1 Adicionar LSP Hover Borders

**Arquivo**: `editors/nvim/lua/config/options.lua`
**Motivo**: Popups LSP sem bordas ficam "perdidos" no fundo

**Adicionar** (depois dos comentarios):
```lua
vim.o.winborder = 'rounded'
```

### 2.2 Adicionar OSC 52 Clipboard

**Arquivo**: `editors/nvim/lua/config/options.lua`
**Motivo**: Clipboard funcional via SSH e tmux (yank remoto -> paste local)

**Adicionar**:
```lua
vim.g.clipboard = {
    name = 'OSC 52',
    copy = {
        ['+'] = require('vim.ui.clipboard.osc52').copy('+'),
        ['*'] = require('vim.ui.clipboard.osc52').copy('*'),
    },
    paste = {
        ['+'] = require('vim.ui.clipboard.osc52').paste('+'),
        ['*'] = require('vim.ui.clipboard.osc52').paste('*'),
    },
}
```

### 2.3 Revisar lazyvim.json Extras

**Arquivo**: `editors/nvim/lazyvim.json`

**Extras atuais (30)**:
| Categoria | Extras |
|-----------|--------|
| AI | claudecode, supermaven |
| Lang | angular, docker, go, json, markdown, prisma, python, sql, svelte, tailwind, terraform, toml, typescript, typescript.vtsls, yaml |
| Editor | aerial, fzf, telescope |
| Formatting | prettier |
| Linting | eslint |
| UI | dashboard-nvim |
| Util | dot, gh, mini-hipatterns, octo |
| Coding | neogen |

**Observacoes**:
- `fzf` e `telescope` estao ambos habilitados (conflito potencial?)
- `editor.mini-align` NAO esta na lista (mas temos `ga`/`gA` no keymap)
- **Recomendacao**: Manter como esta, esta bem completo

### 2.4 Migracao Neovim 0.12 (treesitter nativo)

**Status**: Neovim 0.12.2 instalado - MIGRACAO NECESSARIA
**Motivo**: nvim-treesitter archivado (abril 2026), 0.12 tem treesitter nativo

**O que verificar**:
```bash
# Verificar se nvim-treesitter ainda esta configurado
grep -r "nvim-treesitter" editors/nvim/
grep -r "ensure_installed" editors/nvim/
```

**Se encontrar configuracao antiga**:
```lua
-- REMOVER bloco como este:
require('nvim-treesitter.configs').setup({
  ensure_installed = { "lua", "typescript", ... },
  highlight = { enable = true },
  indent = { enable = true },
})

-- Neovim 0.12 ja faz highlight por padrao
-- Para linguagens nao bundeadas: :TSInstall <lang>
```

**Tambem verificar nvim-lspconfig**:
```bash
grep -r "lspconfig" editors/nvim/
```

**Se encontrar**:
```lua
-- REMOVER:
require('lspconfig').lua_ls.setup({...})

-- SUBSTITUIR por (0.12 nativo):
vim.lsp.config['lua_ls'] = {
  cmd = { 'lua-language-server' },
  filetypes = { 'lua' },
  root_markers = { '.luarc.json', '.git' },
  settings = { ... }
}
vim.lsp.enable('lua_ls')
```

---

## Fase 3: Documentacao (prioridade MEDIA)

### 3.1 Atualizar CHEATSHEET.md - Secao Ghostty

**Adicionar apos secao "Tmux"**:
```markdown
## Ghostty — Terminal Emulator

> Config em `terminal/ghostty/ghostty.conf`. GPU-accelerated, written in Zig.

### Keybindings (Tmux Integration)

| Atalho | Acao |
|--------|------|
| `Ctrl+a > Ctrl+s` | Salva buffer tmux |
| `Ctrl+a > Ctrl+z` | Toggle zoom pane |

### Visual

| Opcao | Valor | Efeito |
|-------|-------|--------|
| `background-opacity` | 0.90 | Translucido |
| `background-blur` | 12 | Blur no fundo |
| `font-thicken` | true | Texto mais nitido |
| `copy-on-select` | false | Nao copia ao selecionar (evita conflito com tmux) |

### Ghostty + Tmux

- Ghostty e a camada externa (janela, fonte, tema)
- Tmux e a camada interna (sessoes, persistencia, layouts)
- Fechar janela Ghostty = sessao tmux continua rodando
- Usar `tmux attach` para reconectar
```

### 3.2 Atualizar commands.md - Adicionar Ghostty Commands

**Adicionar secao**:
```markdown
## Ghostty Configuration

| Config | Value | Description |
|--------|-------|-------------|
| background-opacity | 0.90 | Window transparency |
| background-blur | 12 | Background blur intensity |
| copy-on-select | false | Disable auto-copy (tmux compat) |
| font-thicken | true | Thicker font rendering |
| scrollback-limit | 1000000 | Scrollback buffer size |
```

### 3.3 Atualizar README.md - Secao Ghostty

**Na secao "Profiles"**: Ja temos ghostty listado. Adicionar nota sobre configuracao.

---

## Fase 4: Plugins Neovim (prioridade MEDIA)

### 4.1 Considerar avante.nvim

**Arquivo**: `editors/nvim/lua/plugins/` (novo arquivo ou adicionar ao spec existente)

**Spec LazyVim**:
```lua
{
  "yetone/avante.nvim",
  event = "VeryLazy",
  dependencies = {
    "nvim-lua/plenary.nvim",
    "MunifTanjim/nui.nvim",
  },
  opts = {
    provider = "claude",
    claude = { model = "claude-sonnet-4-5" },
  },
}
```

**Motivo**: Diferente do `ask`/`review` do terminal, avante.nvim mostra diffs inline no editor

### 4.2 Considerar fzf-lua

**Arquivo**: `editors/nvim/lua/plugins/fzf.lua` (novo)

**Spec**:
```lua
{
  "ibhagwan/fzf-lua",
  dependencies = { "nvim-tree/nvim-web-devicons" },
  opts = {},
}
```

**Motivo**: Mais rapido que telescope, suporta kitty graphics (imagens no preview)

---

## Fase 5: Validacao (prioridade ALTA)

### 5.1 Rodar Testes

```bash
# Syntax check
zsh -n shell/zsh/zshenv.zsh shell/zsh/zshrc.zsh

# Installer dry run
./install.sh --profile desktop --dry-run

# Full test suite
bash tests/run-tests.sh
```

### 5.2 Verificar Arquivos Modificados

| Arquivo | Acao | Comando |
|---------|------|---------|
| `terminal/ghostty/*` | Verificar se existe e esta symlinkado | `ls -la ~/.config/ghostty/` |
| `editors/nvim/lua/config/options.lua` | Verificar winborder | `grep winborder editors/nvim/lua/config/options.lua` |
| `editors/nvim/lazyvim.json` | Verificar extras | `cat editors/nvim/lazyvim.json` |

---

## Ordem de Execucao Recomendada

```
1. Verificar estado atual (ja feito! ver acima)
   ↓
2. Fase 2.4: Verificar/limpar treesitter antigo (Neovim 0.12)
   ↓
3. Fase 1.1: Atualizar Ghostty config (copy-on-select, tmux keys)
   ↓
4. Fase 2.1 + 2.2: Adicionar winborder + OSC52 ao Neovim
   ↓
5. Fase 3: Atualizar documentacao (CHEATSHEET, commands.md)
   ↓
6. Fase 5: Validacao (testes + dry-run)
   ↓
7. Fase 4: Plugins (avante.nvim, fzf-lua) — so apos validacao
```

> **Por que 2.4 primeiro?** O Neovim 0.12.2 ja esta instalado. Se treesitter
> antigo ainda esta configurado, pode causar warnings ou conflitos. Limpar
> antes de adicionar novas configs evita problemas.

---

## Arquivos Touchados (resumo)

| Arquivo | Fase | Operacao | Estado |
|---------|------|----------|--------|
| `terminal/ghostty/local.ghostty` | 1 | Editar (copy-on-select, tmux keys, font-thicken) | Existe, 80 linhas |
| `editors/nvim/lua/config/options.lua` | 2 | Editar (adicionar winborder + OSC52) | Existe, VAZIO (3 linhas comentarios) |
| `editors/nvim/lazyvim.json` | 2 | Verificar (30 extras, bem completo) | Existe, OK |
| `editors/nvim/lua/plugins/*.lua` | 4 | Criar (avante, fzf-lua) | Novos arquivos |
| `CHEATSHEET.md` | 3 | Editar (adicionar secao Ghostty) | 727 linhas |
| `docs/commands.md` | 3 | Editar (adicionar Ghostty configs) | 489 linhas |
| `README.md` | 3 | Editar (nota Ghostty) | 261 linhas |

---

## Riscos

| Risco | Impacto | Mitigacao |
|-------|---------|-----------|
| treesitter antigo conflita com 0.12 | Warnings ou erros | Verificar e limpar antes (Fase 2.4) |
| `copy-on-select = false` quebra workflow usuario | Copia nao funciona no Ghostty | Testar manualmente apos mudanca |
| OSC 52 nao funciona em terminais antigos | Clipboard quebra | Fallback: manter osc52 com verificacao |
| avante.nvim conflita com supermaven | Plugins AI disputam | Testar com `nvim --headless` |
| keybindings tmux conflitam com Ghostty | Sequencias erradas | Usar `ctrl+a>` prefix (ja e nosso tmux prefix) |

---

## Proximo Passo

**Recomendacao**: Comecar pela **Fase 2.4** (verificar/limpar treesitter antigo) pois e o que tem maior risco de quebrar algo. Depois seguir com Fase 1.1 (Ghostty) e Fase 2.1+2.2 (Neovim options) que sao mudancas seguras e isoladas.

**Pergunta**: Quer que eu execute a Fase 2.4 primeiro (verificar e limpar treesitter antigo do Neovim 0.12)?
