-- opencode.nvim — carrega só ao usar um dos atalhos (antes: no startup,
-- porque `defaults.lazy = false` e o spec não tinha gatilho).
local function oc(method, ...)
  local args = { ... }
  return function()
    require("opencode")[method](unpack(args))
  end
end

return {
  "NickvanDyke/opencode.nvim",
  dependencies = {
    { "folke/snacks.nvim", opts = { input = { enabled = true } } },
  },
  lazy = true,
  init = function()
    vim.opt.autoread = true
  end,
  keys = {
    { "<leader>ot", oc("toggle"), desc = "Toggle embedded" },
    { "<leader>oa", oc("ask", "@cursor: "), desc = "Ask about this" },
    { "<leader>oa", oc("ask", "@selection: "), mode = "v", desc = "Ask about selection" },
    { "<leader>o+", oc("prompt", "@buffer", { append = true }), desc = "Add buffer to prompt" },
    { "<leader>o+", oc("prompt", "@selection", { append = true }), mode = "v", desc = "Add selection to prompt" },
    { "<leader>oe", oc("prompt", "Explain @cursor and its context"), desc = "Explain this code" },
    { "<leader>on", oc("command", "session_new"), desc = "New session" },
    { "<S-C-u>", oc("command", "messages_half_page_up"), desc = "Messages half page up" },
    { "<S-C-d>", oc("command", "messages_half_page_down"), desc = "Messages half page down" },
    { "<leader>os", oc("select"), mode = { "n", "v" }, desc = "Select prompt" },
  },
}
