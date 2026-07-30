-- onedark.nvim colorscheme
-- https://github.com/navarasu/onedark.nvim
return {
  "navarasu/onedark.nvim",
  lazy = false,
  priority = 1000,
  opts = {
    style = "dark",
    transparent = true, -- herda opacidade do terminal (Ghostty bg-opacity=0.85)
  },
  config = function(_, opts)
    require("onedark").setup(opts)
    vim.cmd.colorscheme("onedark")
    -- Garantir transparência em todos os elementos de UI
    vim.api.nvim_set_hl(0, "Normal", { bg = "none" })
    vim.api.nvim_set_hl(0, "NormalFloat", { bg = "none" })
    vim.api.nvim_set_hl(0, "SignColumn", { bg = "none" })
    vim.api.nvim_set_hl(0, "LineNr", { bg = "none" })
    vim.api.nvim_set_hl(0, "FoldColumn", { bg = "none" })
    -- Popups de completação: onedark.nvim mantém o bg padrão (só Normal/NormalFloat
    -- ficam transparentes com transparent=true). Não precisa override.
    -- Ajustar aqui se popups ficarem ilegíveis no futuro.
  end,
}
