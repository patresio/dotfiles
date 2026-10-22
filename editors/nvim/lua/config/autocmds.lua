-- Autocmds are automatically loaded on the VeryLazy event
-- Default autocmds: https://github.com/LazyVim/LazyVim/blob/main/lua/lazyvim/config/autocmds.lua
--
-- Highlight no yank e restaurar a posição do cursor já vêm do LazyVim
-- (grupos lazyvim_highlight_yank e lazyvim_last_loc); duplicá-los aqui
-- registrava dois handlers por evento.

-- O LazyVim liga `spell` (dicionário inglês) em markdown/text: cada palavra em
-- português virava erro sublinhado e atrapalhava a leitura. Mantém o wrap;
-- corretor só em gitcommit (mensagens em inglês). `<leader>us` liga na hora.
pcall(vim.api.nvim_del_augroup_by_name, "lazyvim_wrap_spell")
vim.api.nvim_create_autocmd("FileType", {
  group = vim.api.nvim_create_augroup("df_wrap_spell", { clear = true }),
  pattern = { "text", "plaintex", "typst", "gitcommit", "markdown" },
  callback = function(event)
    vim.opt_local.wrap = true
    vim.opt_local.spell = vim.bo[event.buf].filetype == "gitcommit"
  end,
})
