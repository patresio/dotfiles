# Dotfiles — Claude Code

@AGENTS.md

Use as regras, a estrutura e os comandos de validação de `AGENTS.md` como referência do projeto. Este arquivo contém somente orientações específicas do Claude; não mantém outra descrição da arquitetura.

- Código Zsh: `shell/zsh/`; configurações de terminal: `terminal/`; Neovim: `editors/nvim/`.
- Workspace assistido: siga `agents/workspace/docs/guia-operacional.md`. JEV e seus contratos ficam em `agents/workspace/jev/`.
- Em trabalho sem efeitos externos, execute testes locais e o dry-run. `nvim '+Lazy! sync'` instala/atualiza plugins e não faz parte desse baseline.
- Leia apenas a skill pertinente à demanda. Perfis, hooks e permissões do Claude não devem ser copiados para Pi ou Codex como se fossem equivalentes.
- O estado histórico está em `agents/workspace/docs/workspace-status.md`; a estabilização local WS-001 está em `agents/workspace/docs/ws-001.md`.
