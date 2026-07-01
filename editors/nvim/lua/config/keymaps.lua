vim.keymap.set("n", "<leader>a", "<cmd>AerialToggle!<CR>", { desc = "Aerial Toggle" })
vim.keymap.set("n", "<leader>fs", function()
  require("aerial").snacks_picker()
end, { desc = "Aerial Picker (Snacks)" })
