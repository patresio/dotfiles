-- oil.nvim — edita diretórios como buffer (renomear/mover/apagar com :w)
return {
  "stevearc/oil.nvim",
  lazy = false, -- precisa carregar cedo para assumir `nvim <dir>`
  dependencies = { "nvim-tree/nvim-web-devicons" },
  opts = {
    default_file_explorer = true,
    delete_to_trash = true,
    skip_confirm_for_simple_edits = true,
    view_options = { show_hidden = true },
    keymaps = { ["<C-h>"] = false, ["<C-l>"] = false }, -- mantém C-hjkl do smart-splits
  },
  keys = { { "-", "<cmd>Oil<cr>", desc = "Abrir diretório pai (Oil)" } },
}
