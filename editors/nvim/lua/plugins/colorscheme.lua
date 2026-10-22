-- Catppuccin — Mocha (escuro) / Latte (claro), fundo acrílico
-- https://github.com/catppuccin/nvim (já vem com o LazyVim)
--
-- Claro/escuro segue ~/.local/state/theme/mode, escrito pelo theme-toggle
-- (`prefix + T` no tmux). O script manda SIGUSR1 para todo nvim aberto, que
-- relê o arquivo e reaplica o tema na hora, junto com Ghostty e tmux.
--
-- Acrílico: fundo transparente no editor e nas janelas flutuantes deixa a
-- opacidade + blur do Ghostty aparecer em tudo; as bordas separam os popups.

local state_file = vim.fn.expand("~/.local/state/theme/mode")

local function read_mode()
  local f = io.open(state_file, "r")
  if not f then
    return "dark"
  end
  local mode = f:read("*l")
  f:close()
  return mode == "light" and "light" or "dark"
end

local catppuccin_opts = {
  flavour = "auto",
  background = { light = "latte", dark = "mocha" },
  transparent_background = true,
  float = { transparent = true, solid = false },
  -- Ênfases em itálico como no VS Code: comentários e palavras-chave.
  styles = {
    comments = { "italic" },
    keywords = { "italic" },
    conditionals = { "italic" },
    loops = { "italic" },
  },
  -- Popups (hover, diagnósticos, pickers) também acrílicos; a borda separa.
  custom_highlights = function()
    return {
      NormalFloat = { bg = "NONE" },
      FloatBorder = { bg = "NONE" },
      FloatTitle = { bg = "NONE" },
    }
  end,
}

local configured = false

local function apply()
  -- O LazyVim aplica o colorscheme ANTES do `config` deste plugin rodar; sem
  -- este setup aqui, a 1ª aplicação saía opaca e sem itálico.
  if not configured then
    require("catppuccin").setup(catppuccin_opts)
    configured = true
  end
  -- flavour "auto" escolhe pelo background: dark = mocha, light = latte.
  vim.o.background = read_mode()
  vim.cmd.colorscheme("catppuccin")
end

return {
  { "navarasu/onedark.nvim", enabled = false },
  {
    "catppuccin/nvim",
    name = "catppuccin",
    lazy = false,
    priority = 1000,
    opts = catppuccin_opts,
    config = function(_, opts)
      if not configured then
        require("catppuccin").setup(opts)
        configured = true
      end
      vim.api.nvim_create_autocmd("Signal", {
        pattern = "SIGUSR1",
        desc = "theme-toggle: reaplica claro/escuro",
        callback = function()
          vim.schedule(apply)
        end,
      })
      -- Instâncias que não receberam o sinal (ex.: abertas via SSH) se
      -- acertam ao ganhar foco.
      vim.api.nvim_create_autocmd("FocusGained", {
        desc = "theme-toggle: sincroniza tema ao focar",
        callback = function()
          if vim.o.background ~= read_mode() then
            apply()
          end
        end,
      })
    end,
  },
  {
    "LazyVim/LazyVim",
    opts = { colorscheme = apply },
  },
}
