return {
  {
    "supermaven-inc/supermaven-nvim",
    opts = {
      keymaps = {
        accept_suggestion = "<M-l>",
        clear_suggestion = "<C-]>",
        accept_word = "<M-j>",
      },

      ignore_filetypes = {
        env = true,
        gitcommit = true,
        markdown = false,
      },
      color = {
        cterm = 244,
      },
      log_level = "off",
      disable_inline_completion = false,
      disable_keymaps = false,
    },
  },
}
