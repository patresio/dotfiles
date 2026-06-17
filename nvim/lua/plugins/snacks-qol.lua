return {
  {
    "folke/snacks.nvim",
    opts = {
      bigfile = { enabled = true },
      notifier = { enabled = true, timeout = 3000 },
      quickfile = { enabled = true },
      terminal = { enabled = true },
      lazygit = { enabled = true },
      rename = { enabled = true },
      explorer = { enabled = true },
      picker = {
        sources = {
          explorer = {
            layout = { preset = "sidebar", layout = { position = "right" } },
          },
        },
      },
    },
    keys = {
      {
        "<leader>e",
        function()
          Snacks.explorer()
        end,
        desc = "Explorer (Right)",
      },
      {
        "<leader>gg",
        function()
          Snacks.lazygit()
        end,
        desc = "Lazygit (Snacks)",
      },
      {
        "<leader>ft",
        function()
          Snacks.terminal.toggle()
        end,
        desc = "Terminal Toggle (Snacks)",
      },
      {
        "<leader>ur",
        function()
          Snacks.terminal.toggle({
            win = {
              position = "bottom",
              height = 0.3,
            },
          })
        end,
        desc = "Runner Terminal (Bottom)",
      },
    }
  },
}
