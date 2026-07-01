# Task Plan: Copiar ideias do luizomf/dotfiles mantendo arquitetura

**Task ID:** copiar-ideias-luizomf  
**Classification:** implementation  
**Status:** in_progress  
**Approved:** Sim — Proposta de 2026-07-01  
**Scope:** SSH UX, Tmux UX, FZF refinement, Ghostty polish, Zsh vi-mode  

---

## Aprovação
Escopo aprovado: copiar ideias (não estrutura) do repositório luizomf/dotfiles.
Manter arquitetura modular, multi-distro, testável.
Não quebrar testes existentes.

---

## Microincrements

- [ ] **1. SSH UX** — criar `shell/zsh/functions/ssh.zsh`
  - Implementar `sshc()`, `backup_ssh()`, `ssh-hosts-fzf`
  - Adicionar loader em `shell/zsh/loaders/functions.zsh`
  - Testar syntax

- [ ] **2. Tmux scripts** — criar scripts executáveis
  - `terminal/tmux/tmux-popup-toggle.sh`
  - `terminal/tmux/tmux-project-sessions.sh`
  - Registrar em `manifests/links.conf`

- [ ] **3. Tmux config** — adicionar bindings e SSH status
  - Novo binding `C-p` para popup toggle
  - Novo binding `C-S` para project sessions
  - Status bar indicador SSH (`SSH_ACTIVE`)

- [ ] **4. FZF refinement** — visual e flows
  - Unificar tema com Ghostty/Starship
  - Preservar fallback multi-distro

- [ ] **5. Ghostty polish**
  - Desativar ligatures
  - Cursor blink
  - Mouse hide while typing
  - Avaliar scrollback

- [ ] **6. Zsh vi-mode**
  - Adicionar cursor shape switching
  - Block em NORMAL, beam em INSERT

- [ ] **7. Auto-start tmux** (opt-in via env var)
  - Bloco seguro em zshrc com guardas

- [ ] **8. Validation** — rodar testes
  - `zsh -n` todos os `.zsh`
  - `bash tests/run-tests.sh`
  - `./install.sh --dry --yes`
  - Testar syntax de scripts

---

## Files Changed

### New
- `shell/zsh/functions/ssh.zsh` — SSH wrapper, backup, FZF
- `terminal/tmux/tmux-popup-toggle.sh` — popup persistente
- `terminal/tmux/tmux-project-sessions.sh` — sessions por projeto

### Modified
- `shell/zsh/loaders/functions.zsh` — adicionar ssh.zsh
- `terminal/tmux/tmux.conf` — bindings + SSH status
- `terminal/ghostty/local.ghostty` — ligatures, blink, mouse
- `shell/zsh/config/options.zsh` — ou novo arquivo vi-mode.zsh
- `shell/zsh/zshrc.zsh` — auto-start opt-in (opcional)
- `manifests/links.conf` — novos scripts

### Not Modified (mantém fallback)
- `terminal/fzf/options.zsh` — só visual
- `terminal/fzf/setup.zsh` — preserva

---

## Evidence & Validation

### RED-GREEN checklist
- [ ] SSH syntax check (zsh -n)
- [ ] Tmux scripts syntax check (bash -n)
- [ ] Tmux config reload sem erro
- [ ] `test-zsh-syntax.sh` passa
- [ ] `test-tmux-audit.sh` passa
- [ ] `test-ghostty-audit.sh` passa
- [ ] `./install.sh --dry --yes` sucesso

---

## Notes

- Barsa alerta: não setar `TERM` global em startup (Linux Works)
- Auto-start tmux é opt-in para não quebrar SSH/CI
- Scripts em `terminal/tmux/` seguem padrão: `#!/usr/bin/env bash`, `set -euo pipefail`
- Usar funções logging existentes: `loginfo()`, `logok()`, `logerr()`
- Nenhum `eval`, nenhum hardcoded path, nenhum `#!` shell-específico

---

## Próximas ações
1. Criar `ssh.zsh`
2. Criar tmux scripts
3. Editar tmux.conf
4. Polish Ghostty
5. Vi-mode em options.zsh
6. Testar tudo

