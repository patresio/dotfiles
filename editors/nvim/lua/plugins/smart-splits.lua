-- smart-splits.nvim — navegação e resize de splits integrados ao tmux
--
-- ESQUEMA DE TECLAS (decidido para eliminar ambiguidade entre camadas):
--
--   <C-h/j/k/l>    → NAVEGAR entre splits. Mesma tecla que o vim-tmux-navigator
--                    usa no tmux, de propósito: o smart-splits detecta a borda
--                    do split e delega para o tmux quando não há mais para onde
--                    ir. Uma tecla só, comportamento contínuo entre nvim e tmux.
--
--   <A-h/j/k/l>    → REDIMENSIONAR o split atual.
--
-- ANTES: <A-h/j/k/l> e <C-h/j/k/l> faziam AMBOS "mover cursor" (12 keymaps,
-- 8 deles duplicados), e o resize ficava no pouco ergonômico <A-S-h/j/k/l>.
-- Havia ainda sobreposição com o vim-tmux-navigator sem que ficasse claro
-- quem vencia. Agora cada modificador tem uma responsabilidade única.
--
-- `lazy = false` está ligado globalmente em config/lazy.lua, então declarar
-- `keys` aqui já basta para o plugin carregar sob demanda.

local function nav(dir)
  return function()
    require("smart-splits")["move_cursor_" .. dir]()
  end
end

-- Dentro do herdr (sem tmux) não há multiplexer que o smart-splits conheça;
-- na borda, entrega o foco ao pane vizinho do herdr. Par do plugin
-- vim-herdr-navigation configurado em terminal/herdr/config.toml.
local function at_edge(ctx)
  local pane = vim.env.HERDR_PANE_ID
  if pane and pane ~= "" and not vim.env.TMUX and vim.fn.executable("herdr") == 1 then
    vim.system({ "herdr", "pane", "focus", "--direction", ctx.direction, "--pane", pane })
  end
end

local function resize(dir)
  return function()
    require("smart-splits")["resize_" .. dir]()
  end
end

return {
  {
    "mrjones2014/smart-splits.nvim",
    lazy = true,
    keys = {
      -- Navegação — contínua entre splits do nvim e panes do tmux
      { "<C-h>", nav("left"), desc = "Ir para split à esquerda" },
      { "<C-j>", nav("down"), desc = "Ir para split abaixo" },
      { "<C-k>", nav("up"), desc = "Ir para split acima" },
      { "<C-l>", nav("right"), desc = "Ir para split à direita" },

      -- Resize — Alt + hjkl
      { "<A-h>", resize("left"), desc = "Diminuir largura do split" },
      { "<A-j>", resize("down"), desc = "Diminuir altura do split" },
      { "<A-k>", resize("up"), desc = "Aumentar altura do split" },
      { "<A-l>", resize("right"), desc = "Aumentar largura do split" },
    },
    opts = {
      -- Na borda: parar, em vez do default 'wrap'.
      -- Espelha `@vim_navigator_no_wrap '1'` do tmux.common.conf — sem isso, o
      -- nvim dá a volta e o tmux não, gerando comportamentos opostos na mesma
      -- tecla. Valores válidos ('split'|'wrap'|'stop') conferidos em
      -- lua/smart-splits/types.lua do plugin instalado.
      -- Função = "stop", exceto dentro do herdr (ver at_edge acima).
      at_edge = at_edge,
      -- A entrega para o pane do tmux acontece ANTES do at_edge, via
      -- multiplexer_integration (autodetectado). Não precisa configurar.
      default_amount = 3,
      -- Não navegar para outro pane quando o pane do tmux está em zoom
      disable_multiplexer_nav_when_zoomed = true,
    },
  },
}
