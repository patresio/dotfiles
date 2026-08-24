local function line_diagnostics()
  return vim.diagnostic.get(0, { lnum = vim.api.nvim_win_get_cursor(0)[1] - 1 })
end

local function open_line_diagnostics()
  if #line_diagnostics() == 0 then
    vim.notify("Nenhum diagnóstico nesta linha", vim.log.levels.INFO, { title = "Diagnostics" })
    return
  end

  vim.diagnostic.open_float(nil, {
    scope = "line",
    focusable = true,
    border = "rounded",
    source = "if_many",
  })
end

local function hover_or_diagnostics()
  if #line_diagnostics() > 0 then
    open_line_diagnostics()
  else
    vim.lsp.buf.hover()
  end
end

local function ai_fix_current_diagnostic()
  local diagnostics = line_diagnostics()
  if #diagnostics == 0 then
    vim.notify("Nenhum diagnóstico nesta linha para mandar para IA", vim.log.levels.INFO, { title = "AI Fix" })
    return
  end

  local file = vim.fn.expand("%:p")
  local row = vim.api.nvim_win_get_cursor(0)[1]
  local line = vim.api.nvim_get_current_line()
  local messages = vim.tbl_map(function(diagnostic)
    return string.format("- %s", diagnostic.message)
  end, diagnostics)

  local prompt = table.concat({
    "Analise e corrija este problema no Neovim:",
    "",
    "Arquivo: " .. file,
    "Linha: " .. row,
    "Codigo:",
    line,
    "",
    "Diagnosticos:",
    table.concat(messages, "\n"),
  }, "\n")

  vim.fn.setreg("+", prompt)

  -- Ordem oficial de agentes instalados neste ambiente. Codex foi removido:
  -- não está em manifests/packages.conf nem instalado na máquina; mantê-lo
  -- como fallback só preservava documentação e caminhos mortos.
  local ai_cli = vim.fn.executable("opencode") == 1 and "opencode"
    or vim.fn.executable("claude") == 1 and "claude"
    or nil

  if ai_cli then
    vim.cmd("botright 15split | terminal " .. ai_cli)
    vim.notify(
      "Prompt do diagnóstico copiado. Cole no terminal da IA com Ctrl-v.",
      vim.log.levels.INFO,
      { title = "AI Fix" }
    )
  else
    vim.notify(
      "Prompt do diagnóstico copiado. Abra sua IA e cole com Ctrl-v.",
      vim.log.levels.INFO,
      { title = "AI Fix" }
    )
  end
end

return {
  {
    "folke/trouble.nvim",
    init = function()
      vim.diagnostic.config({
        severity_sort = true,
        signs = {
          severity = { min = vim.diagnostic.severity.WARN },
        },
        underline = {
          severity = { min = vim.diagnostic.severity.WARN },
        },
        virtual_text = false,
        update_in_insert = false,
        float = {
          border = "rounded",
          focusable = false,
          source = "if_many",
          severity_sort = true,
        },
      })
    end,
    keys = {
      { "<leader>xx", "<cmd>Trouble diagnostics toggle<cr>", desc = "Diagnostics" },
      { "<leader>xX", "<cmd>Trouble diagnostics toggle filter.buf=0<cr>", desc = "Buffer Diagnostics" },
      { "<leader>cs", "<cmd>Trouble symbols toggle focus=false pinned=true<cr>", desc = "Symbols" },
      { "<leader>cS", "<cmd>Trouble lsp toggle focus=false<cr>", desc = "LSP" },
      { "K", hover_or_diagnostics, desc = "Hover or Line Diagnostics" },
      { "<leader>ca", vim.lsp.buf.code_action, desc = "Code Action" },
      { "<leader>cd", open_line_diagnostics, desc = "Line Diagnostics" },
      { "<leader>cI", ai_fix_current_diagnostic, desc = "AI Fix Diagnostic" },
      {
        "]d",
        function()
          vim.diagnostic.jump({ count = 1, float = true })
        end,
        desc = "Next Diagnostic",
      },
      {
        "[d",
        function()
          vim.diagnostic.jump({ count = -1, float = true })
        end,
        desc = "Prev Diagnostic",
      },
    },
  },
}
