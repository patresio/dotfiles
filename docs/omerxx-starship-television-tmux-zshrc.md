# Omerxx Dotfiles — Starship, Television, Tmux e Zshrc

## Escopo

Análise dos diretórios:

- `omerxx-dotfiles/starship/`
- `omerxx-dotfiles/television/`
- `omerxx-dotfiles/tmux/`
- `omerxx-dotfiles/zshrc/`

Objetivo: decidir o que vale reaproveitar no dotfiles PATRESE.

---

## Starship

Arquivo analisado: `omerxx-dotfiles/starship/starship.toml`

Omerxx usa prompt minimalista:

- `format = "$directory$character"`
- `right_format = "$all"`
- palette `catppuccin_mocha`
- `add_newline = false`
- AWS visível
- Kubernetes desabilitado por padrão
- Docker context desabilitado

### Benefícios

- Prompt bem limpo
- Informações secundárias ficam à direita
- Boa base visual Catppuccin

### Comparação com nosso setup

Nosso `terminal/starship/starship.toml` já cobre melhor o uso atual:

- palette `ayu_mirage`
- SSH origin explícito
- Docker project indicator
- Kubernetes ativo com detecção por `Chart.yaml`, `helmfile.yaml`, `k8s/`, `helm/`
- símbolos de OS e shell
- visual já alinhado com tmux/Ghostty atual

### Decisão

Não integrar agora.

Manter nosso Starship. O config do omerxx é mais minimalista, mas perde contexto útil para SSH, Docker e Kubernetes.

---

## Television

Arquivos analisados:

- `omerxx-dotfiles/television/config.toml`
- `omerxx-dotfiles/television/cable/*.toml`

Television (`tv`) é um picker TUI multi-channel. Ele funciona como FZF turbinado com canais declarativos.

### Config relevante

- tema `catppuccin`
- `default_channel = "files"`
- `Ctrl+T` para autocomplete inteligente
- `Ctrl+R` para history
- 61 canais em `cable/`

Canais úteis encontrados:

- `alias`
- `dirs`
- `files`
- `git-branch`
- `git-diff`
- `git-log`
- `git-repos`
- `git-stash`
- `git-worktrees`
- `docker-containers`
- `docker-images`
- `docker-volumes`
- `k8s-contexts`
- `k8s-pods`
- `k8s-services`
- `tmux-sessions`
- `zoxide`
- `ssh-hosts`
- `npm-scripts`
- `make-targets`

Exemplo útil: `git-branch.toml` permite selecionar branch com preview e ações:

- `enter` checkout
- `ctrl-d` delete
- `ctrl-m` merge
- `ctrl-r` rebase

### Benefícios

- Picker unificado para Git, Docker, K8s, tmux, zoxide e aliases
- Melhor para workflows interativos que FZF puro
- Canais customizáveis em TOML
- Autocomplete inteligente por comando

### Riscos / custo

- Nova ferramenta para instalar e manter
- Sobreposição parcial com FZF
- Precisa mapear canais úteis para nosso fluxo e remover canais macOS/Homebrew se necessário

### Decisão

Integrar depois como componente opcional `television`.

Prioridade alta se o objetivo for navegação visual para Git/Docker/K8s. Não substituir FZF; usar como complemento.

---

## Tmux

Arquivo analisado: `omerxx-dotfiles/tmux/tmux.conf`

Omerxx usa:

- prefix `Ctrl+A`
- `history-limit 1000000`
- status no topo
- plugins TPM:
  - `tmux-sensible`
  - `tmux-yank`
  - `tmux-resurrect`
  - `tmux-continuum`
  - `tmux-thumbs`
  - `tmux-fzf`
  - `tmux-fzf-url`
  - `catppuccin-tmux`
  - `tmux-sessionx`
  - `tmux-floax`

### O que já aproveitamos

Nosso `terminal/tmux/tmux.conf` já integrou os principais gems:

- `tmux-thumbs`
- `tmux-fzf-url`
- `tmux-sessionx`
- `tmux-floax`
- `tmux-yank`
- `tmux-resurrect`
- `tmux-continuum`
- prefix `Ctrl+A`

### Benefícios restantes do omerxx

- `tmux-sensible`: defaults bons, mas nosso config já define maioria manualmente
- `tmux-fzf`: picker genérico; temos scripts próprios + fzf popup
- `catppuccin-tmux`: visual pronto, mas nosso tema tmux já está customizado e alinhado ao Ghostty
- `@continuum-restore 'on'`: restaura sessão automaticamente, mas pode ser invasivo

### Decisão

Não integrar mais nada agora.

Já pegamos o que valia: sessionx, floax, thumbs e fzf-url. Manter nosso visual e binds.

---

## Zshrc

Arquivo analisado: `omerxx-dotfiles/zshrc/.zshrc`

Config é macOS/Homebrew/Nix-centric, então não pode ser copiado direto.

### Não portar

- `source $(brew --prefix)`
- caminhos `/Users/omerxx/...`
- `pbcopy`
- aliases de security com caminhos pessoais
- `osascript`
- Nix/macOS-specific PATH

### Aliases úteis para reaproveitar

```zsh
alias ..="cd .."
alias ...="cd ../.."
alias ....="cd ../../.."
alias .....="cd ../../../.."
alias ......="cd ../../../../.."
```

Nosso shell já tem muitos aliases Git/Docker. Estes ainda valem por ergonomia de navegação.

```zsh
alias oc="opencode"
```

Origem: `omerxx-dotfiles/nushell/config.nu` linha 909 (`alias oc = opencode`). Vale muito: comando curto para abrir OpenCode.

```zsh
alias http="xh"
```

Nós já instalamos `xh`; alias é útil se quiser compatibilidade mental com HTTPie.

```zsh
alias l="eza -l --icons --git -a"
alias lt="eza --tree --level=2 --long --icons --git"
alias ltree="eza --tree --level=2 --icons --git"
```

Nosso setup já tem `ll`, `lt`, `tree`; só `l` poderia ser avaliado.

### Funções úteis para reaproveitar

```zsh
cx() { cd "$@" && l; }
fcd() { cd "$(find . -type d -not -path '*/.*' | fzf)" && l; }
fv() { nvim "$(find . -type f -not -path '*/.*' | fzf)"; }
```

Benefícios:

- `cx`: cd e lista diretório direto
- `fcd`: navega diretórios via FZF
- `fv`: abre arquivo escolhido via FZF no Neovim

A função `f()` do omerxx usa `pbcopy`, então precisa adaptação Linux/WSL com helper de clipboard.

### Decisão

Portar depois, em patch pequeno:

- `oc="opencode"`
- `...`, `....`, `.....`, `......`
- `http="xh"`
- `cx`, `fcd`, `fv`

Evitar copiar zshrc inteiro.

---

## Recomendações finais

| Item | Decisão | Motivo |
|------|---------|--------|
| Starship | Não integrar | Nosso prompt tem mais contexto útil para SSH/Docker/K8s |
| Television | Integrar depois | Picker forte para Git/Docker/K8s/tmux/zoxide |
| Tmux | Sem novas mudanças | Gems principais já integrados |
| Zsh aliases | Integrar depois | `oc`, navegação por `...`, funções FZF pequenas |
| OpenCode alias | Integrar depois | `oc` é simples e útil |

## Próximo patch sugerido

1. Adicionar componente opcional `television` no installer.
2. Adicionar aliases pequenos em `shell/zsh/aliases/common.zsh`.
3. Adicionar funções `cx`, `fcd`, `fv` em `shell/zsh/functions/common.zsh`.
4. Atualizar CHEATSHEET com seção Television e aliases novos.

