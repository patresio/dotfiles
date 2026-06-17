return {
  {
    "saghen/blink.cmp",
    optional = true,
    opts = {
      completion = {
        documentation = {
          auto_show = true,
          auto_show_delay_ms = 180,
        },
        menu = {
          border = "rounded",
          draw = {
            treesitter = { "lsp" },
          },
        },
      },
      signature = { enabled = true },
    },
  },
  {
    "hrsh7th/nvim-cmp",
    optional = true,
    opts = function(_, opts)
      opts.window = opts.window or {}
      opts.window.completion = opts.window.completion or {}
      opts.window.documentation = opts.window.documentation or {}
      opts.window.completion.border = "rounded"
      opts.window.documentation.border = "rounded"
      opts.experimental = opts.experimental or {}
      opts.experimental.ghost_text = true
      return opts
    end,
  },
}
