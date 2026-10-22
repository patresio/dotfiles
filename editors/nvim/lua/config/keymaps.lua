-- Keymaps are automatically loaded on the VeryLazy event
-- Default keymaps: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/keymaps.lua
--
-- Atalhos do Aerial (<leader>a, <leader>fs) vivem em plugins/aerial.lua, como
-- `keys` do spec — assim o plugin carrega só quando usado.

-- Manter o cursor centralizado ao paginar e ao pular entre resultados de busca
vim.keymap.set("n", "<C-d>", "<C-d>zz", { desc = "Half page down (centered)" })
vim.keymap.set("n", "<C-u>", "<C-u>zz", { desc = "Half page up (centered)" })
vim.keymap.set("n", "n", "nzzzv", { desc = "Next match (centered)" })
vim.keymap.set("n", "N", "Nzzzv", { desc = "Prev match (centered)" })
-- Colar sobre seleção sem perder o registro
vim.keymap.set("x", "<leader>p", [["_dP]], { desc = "Paste without yank" })
