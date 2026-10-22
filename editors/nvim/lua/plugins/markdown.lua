-- Markdown legível: menos ruído do markdownlint. (O corretor em inglês que o
-- LazyVim ligava em markdown é desligado em config/autocmds.lua.)
--
-- Antes, abrir CHEATSHEET.md mostrava 258 avisos, 238 deles da MD060 (alinhar
-- os `|` das tabelas) — puro estilo. E o LazyVim liga `spell` (inglês) em
-- markdown, sublinhando cada palavra em português.
--
-- O markdownlint-cli2 deixa a config do PROJETO vencer a base passada com
-- --config (um .markdownlint.json com "default": true reativa tudo), então as
-- regras cosméticas são filtradas aqui, no nvim, em qualquer projeto.

-- Regras só de formatação visual: não indicam erro de conteúdo.
local cosmetic_rules = {
  MD013 = true, -- tamanho de linha
  MD060 = true, -- alinhamento dos `|` de tabela
}

local base_config = vim.fn.stdpath("config") .. "/nvim.markdownlint-cli2.jsonc"

return {
  {
    "mfussenegger/nvim-lint",
    optional = true,
    opts = {
      linters = {
        ["markdownlint-cli2"] = {
          -- Base para projetos sem config própria.
          prepend_args = { "--config", base_config },
          parser = function(output, bufnr, cwd)
            local parse = require("lint.parser").from_errorformat("stdin:%l:%c %m,stdin:%l %m", {
              source = "markdownlint",
              -- Sugestão de estilo, não erro: não pinta o texto de vermelho.
              severity = vim.diagnostic.severity.INFO,
            })
            return vim.tbl_filter(function(diagnostic)
              local rule = diagnostic.message:match("(MD%d+)")
              return not (rule and cosmetic_rules[rule])
            end, parse(output, bufnr, cwd))
          end,
        },
      },
    },
  },
}
