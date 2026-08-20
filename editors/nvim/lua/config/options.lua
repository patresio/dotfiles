-- Options are automatically loaded before lazy.nvim startup
-- Default options that are always set: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/options.lua
-- Add any additional options here

-- LSP: bordas nos popups (hover, diagnostics, completion)
vim.o.winborder = 'rounded'

-- Clipboard: OSC 52 (funciona via SSH e tmux)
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

-- CursorHold: resposta mais rápida (diagnóstico line-level, aerial highlight)
vim.opt.updatetime = 200

-- Frosted glass: blending suave em janelas flutuantes (Telescope, LSP
-- hover, popups) contra o fundo transparente/blurado do terminal.
-- Valores 10-25 dão efeito "acrílico"; 0 = bordas duras.
vim.o.winblend = 15
-- Pmenu (completion menu) mantém bg opaco por padrão do colorscheme
-- para legibilidade; pumblend adiciona blending leve sem destruir contraste
vim.o.pumblend = 10
