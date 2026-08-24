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
        enabled = true,
        sources = {
          explorer = {
            layout = { preset = "sidebar", layout = { position = "right" } },
          },
          files = {
            layout = { preset = "ivy" },
          },
          grep = {
            layout = { preset = "ivy" },
          },
        },
        win = {
          input = {
            keys = {
              ["<a-o>"] = { "toggle_all", mode = "i" },
            },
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
      -- Snacks Picker keymaps
      {
        "<leader><space>",
        function()
          Snacks.picker.smart()
        end,
        desc = "Smart Find Files",
      },
      {
        "<leader>sf",
        function()
          Snacks.picker.files()
        end,
        desc = "Find Files",
      },
      {
        "<leader>sg",
        function()
          Snacks.picker.grep()
        end,
        desc = "Grep",
      },
      {
        "<leader>sb",
        function()
          Snacks.picker.buffers()
        end,
        desc = "Buffers",
      },
      {
        "<leader>sh",
        function()
          Snacks.picker.help()
        end,
        desc = "Help Pages",
      },
      {
        "<leader>sk",
        function()
          Snacks.picker.keymaps()
        end,
        desc = "Keymaps",
      },
      {
        "<leader>sr",
        function()
          Snacks.picker.resume()
        end,
        desc = "Resume",
      },
    },
  },
}
