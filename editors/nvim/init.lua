-- bootstrap lazy.nvim, LazyVim and your plugins
require("config.lazy")

-- Mover linha(s) p/ cima/baixo (modo normal e visual)
-- <A-Up>/<A-Down> depende do terminal + tmux extended-keys p/ funcionar
vim.keymap.set("n", "<A-Up>",   ":m .-2<CR>==", { noremap = true, silent = true })
vim.keymap.set("n", "<A-Down>", ":m .+1<CR>==", { noremap = true, silent = true })
vim.keymap.set("v", "<A-Up>",   ":m '<-2<CR>gv=gv", { noremap = true, silent = true })
vim.keymap.set("v", "<A-Down>", ":m '>+1<CR>gv=gv", { noremap = true, silent = true })

-- Fallback: <M-Up>/<M-Down> (M = Meta = Alt, cobertura extra c/ alguns terminais)
vim.keymap.set("n", "<M-Up>",   ":m .-2<CR>==", { noremap = true, silent = true })
vim.keymap.set("n", "<M-Down>", ":m .+1<CR>==", { noremap = true, silent = true })
vim.keymap.set("v", "<M-Up>",   ":m '<-2<CR>gv=gv", { noremap = true, silent = true })
vim.keymap.set("v", "<M-Down>", ":m '>+1<CR>gv=gv", { noremap = true, silent = true })
