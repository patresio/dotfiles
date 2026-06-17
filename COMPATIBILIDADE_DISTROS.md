# Compatibilidade por Distro (aliases, funcoes e arquivos)

Este documento separa o que e **universal**, o que e **especifico por distro**, e o que depende de ferramentas opcionais.

## 1) Arquitetura atual

- `zsh_functions_platform.zsh`: detecta distro/gerenciador, define helpers e carrega wrappers `pkg_*` por perfil.
- `zsh_aliases.zsh`: loader (`common + distro + wsl`).
- `zsh_functions.zsh`: loader (`common + distro`).
- Wrappers de pacote separados por arquivo:
  - `zsh_functions_pkg_arch.zsh`
  - `zsh_functions_pkg_debian.zsh`
  - `zsh_functions_pkg_fedora.zsh`
  - `zsh_functions_pkg_suse.zsh`
  - `zsh_functions_pkg_common.zsh` (fallback)

## 2) Perfil por distro

### Arch / Manjaro / Endeavour

- Perfil: `DOTFILES_DISTRO_PROFILE=arch`
- Pacotes: `yay` (preferencial) ou `pacman`
- Arquivos chave:
  - `zsh_aliases_arch.zsh`
  - `zsh_functions_pkg_arch.zsh`

### Ubuntu / Debian

- Perfil: `DOTFILES_DISTRO_PROFILE=debian`
- Pacotes: `apt-get` / `apt-cache`
- Arquivos chave:
  - `zsh_aliases_debian.zsh`
  - `zsh_functions_pkg_debian.zsh`

### Fedora / RHEL-like

- Perfil: `DOTFILES_DISTRO_PROFILE=fedora`
- Pacotes: `dnf`
- Arquivos chave:
  - `zsh_aliases_fedora.zsh`
  - `zsh_functions_pkg_fedora.zsh`

### openSUSE / SLE

- Perfil: `DOTFILES_DISTRO_PROFILE=suse`
- Pacotes: `zypper`
- Arquivos chave:
  - `zsh_aliases_suse.zsh`
  - `zsh_functions_pkg_suse.zsh`

### WSL (camada adicional)

- Alias `explorer` e `pbcopy=clip.exe` sao carregados apenas no WSL.
- Arquivo chave:
  - `zsh_aliases_wsl.zsh`

## 3) Arquivos universais

- `zsh_aliases_common.zsh`
- `zsh_functions_common.zsh`
- `zsh_config.zsh`
- `zsh_functions_git.zsh`
- `zsh_functions_docker.zsh`
- `zsh_functions_extra.zsh`
- `zsh_functions_ai.zsh`
- `fzf_options.zsh`
- `starship.toml`
- `.tmux.conf`

## 4) Dependencias opcionais (nao quebram o shell)

- `docker` / `docker compose`
- `ollama`
- `code`
- `antigravity`, `lazygit`
- `jq`, `fzf`, `zoxide`, `eza`/`exa`, `bat`/`batcat`, `fd`/`fdfind`

## 5) Ajustes de portabilidade ja aplicados

- `zshrc.zsh`: caminho `opencode` sem hardcode de usuario (`$HOME`).
- `zsh_functions_common.zsh`: `ports()` usa `df_sudo`.
- `zsh_functions_common.zsh`: `servehere()` tem fallback `python3 -> python`.
- `README.md` e `CHEATSHEET.md`: linguagem multi-distro.

## 6) Pendencias de baixo risco

- `gitconfig.sh` ainda tem comentario de install do `git-delta` via `pacman` (somente comentario).
- `alacritty.toml` depende de Nerd Font instalada para visual ideal.
