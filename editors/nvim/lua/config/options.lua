-- Options are automatically loaded before lazy.nvim startup
-- Default options that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/options.lua
-- Add any additional options here

-- LSP: bordas nos popups (hover, diagnostics, completion)
vim.o.winborder = "rounded"

-- Clipboard: OSC 52 apenas em sessões SSH.
-- Localmente o nvim detecta wl-copy/wl-paste sozinho. Forçar OSC 52 sempre
-- fazia cada `p` (clipboard=unnamedplus) pedir leitura ao terminal — o Ghostty
-- pede confirmação/espera timeout, e o paste ficava lento ou travava.
if vim.env.SSH_TTY then
  local osc52 = require("vim.ui.clipboard.osc52")
  vim.g.clipboard = {
    name = "OSC 52",
    copy = { ["+"] = osc52.copy("+"), ["*"] = osc52.copy("*") },
    paste = { ["+"] = osc52.paste("+"), ["*"] = osc52.paste("*") },
  }
end

-- CursorHold: resposta mais rápida (diagnóstico line-level, aerial highlight)
vim.opt.updatetime = 200

-- Frosted glass: blending suave em janelas flutuantes (Telescope, LSP
-- hover, popups) contra o fundo transparente/blurado do terminal.
-- Valores 10-25 dão efeito "acrílico"; 0 = bordas duras.
vim.o.winblend = 15
-- Pmenu (completion menu) mantém bg opaco por padrão do colorscheme
-- para legibilidade; pumblend adiciona blending leve sem destruir contraste
vim.o.pumblend = 10

-- Sem animações do Snacks (scroll/resize): resposta imediata ao <C-d>/<C-u>.
vim.g.snacks_animate = false

-- Contexto ao redor do cursor e undo persistente com histórico maior
vim.opt.scrolloff = 8
vim.opt.undolevels = 10000
-- Atualizações de tela mais baratas em arquivos com linhas longas
vim.opt.synmaxcol = 300
