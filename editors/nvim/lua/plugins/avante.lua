return {
  {
    "yetone/avante.nvim",
    event = "VeryLazy",
    dependencies = {
      "nvim-lua/plenary.nvim",
      "MunifTanjim/nui.nvim",
    },
    opts = {
      provider = "claude",
      claude = {
        model = "claude-sonnet-4-5",
        max_tokens = 8192,
      },
      behaviour = {
        auto_suggestions = false,
        enable_suggestions_on_startup = false,
      },
      mappings = {
        ask = "<leader>aa",
        edit = "<leader>ae",
        refresh = "<leader>ar",
        toggle = {
          debug_prefix = "<leader>ad",
        },
      },
      ui = {
        border = "rounded",
        highlight_after_input = true,
        auto_map_hint = true,
      },
    },
    config = function(_, opts)
      require("avante").setup(opts)
    end,
  },
}
