# Compatibilidade por Distro

> Guia completo de aliases, funcoes e arquivos por plataforma.

## Arquitetura

```
shell/zsh/
  loaders/
    platform.zsh       Detecta distro/gerenciador, define helpers
    aliases.zsh        Carrega common + distro + wsl
    functions.zsh      Carrega common + distro
  aliases/
    common.zsh         Aliases universais (git, docker, navegacao, etc)
    platform/
      arch.zsh         Aliases especificos Arch
      debian.zsh       Aliases especificos Debian/Ubuntu
      fedora.zsh       Aliases especificos Fedora
      suse.zsh         Aliases especificos openSUSE
      wsl.zsh          Aliases WSL (explorer, pbcopy)
  functions/
    common.zsh         Funcoes universais (mkcd, extract, cleanup, etc)
    git.zsh            Funcoes Git (gnewb, gct, gdone, gcob, etc)
    docker.zsh         Funcoes Docker (dstartch, dexin, dcleanall, etc)
    ai.zsh             Funcoes IA (ask, explain, review)
    ai-9router.zsh     Integracao 9Router API
    extra.zsh          Funcoes extras (sysupdate)
    packages/
      arch.zsh         Wrappers pacman/yay
      debian.zsh       Wrappers apt
      fedora.zsh       Wrappers dnf
      suse.zsh         Wrappers zypper
      common.zsh       Fallback generico
```

## Perfil por Distro

### Arch / Manjaro / EndeavourOS / CachyOS

| Item | Valor |
|------|-------|
| Profile | `DOTFILES_DISTRO_PROFILE=arch` |
| Gerenciador | `yay` (preferencial) ou `pacman` |
| Status | **Validado** - plataforma principal |
| Arquivos | `aliases/platform/arch.zsh`, `functions/packages/arch.zsh` |

**Aliases exclusivos:**
| Alias | Comando |
|-------|---------|
| `limpa-yay` | `yay -Sc` (limpa cache) |

### Ubuntu / Debian / Pop!_OS / Linux Mint

| Item | Valor |
|------|-------|
| Profile | `DOTFILES_DISTRO_PROFILE=debian` |
| Gerenciador | `apt-get` / `apt-cache` |
| Status | Simulado (sandbox + dry-run) |
| Arquivos | `aliases/platform/debian.zsh`, `functions/packages/debian.zsh` |

**Notas:**
- `bat` se chama `batcat` (symlink criado)
- `fd` se chama `fdfind` (symlink criado)
- eza, starship, zoxide, lazygit instalados via cargo/go fallback

### Fedora / RHEL / CentOS / Rocky / Alma

| Item | Valor |
|------|-------|
| Profile | `DOTFILES_DISTRO_PROFILE=fedora` |
| Gerenciador | `dnf` |
| Status | Simulado (sandbox + dry-run) |
| Arquivos | `aliases/platform/fedora.zsh`, `functions/packages/fedora.zsh` |

**Notas:**
- Starship pode precisar de COPR: `dnf copr enable pgdev/starship`
- Ghostty precisa de COPR: `dnf copr enable pgdev/ghostty`

### openSUSE / SLE

| Item | Valor |
|------|-------|
| Profile | `DOTFILES_DISTRO_PROFILE=suse` |
| Gerenciador | `zypper` |
| Status | Simulado (sandbox + dry-run) |
| Arquivos | `aliases/platform/suse.zsh`, `functions/packages/suse.zsh` |

**Notas:**
- Ghostty desabilitado (sem repositorio equivalente)
- Alguns pacotes podem precisar de repositorios OBS

### WSL (camada adicional)

| Item | Valor |
|------|-------|
| Deteccao | `/proc/version` contem "microsoft" |
| Status | Parcialmente validado |
| Arquivo | `aliases/platform/wsl.zsh` |

**Aliases exclusivos:**
| Alias | Comando |
|-------|---------|
| `explorer` | Abre Windows Explorer no diretorio atual |
| `pbcopy` | Copia para clipboard do Windows via `clip.exe` |
| `BROWSER` | Definido como `chrome.exe` |

## Wrappers de Pacote

Todos os wrappers seguem a mesma interface:

| Wrapper | Acao |
|---------|------|
| `pkg_update` | Atualiza sistema |
| `pkg_install <pkg>` | Instala pacote |
| `pkg_remove <pkg>` | Remove pacote |
| `pkg_search <term>` | Busca pacote |
| `pkg_info <pkg>` | Info do pacote |
| `pkg_cache_clean` | Limpa cache |

**Alias publica (todas as distros):**

| Alias | Comando |
|-------|---------|
| `atualiza` | `pkg_update` |
| `instala` | `pkg_install` |
| `remove` | `pkg_remove` |
| `busca` | `pkg_search` |
| `info` | `pkg_info` |
| `limpa-cache` | `pkg_cache_clean` |

## Arquivos Universais

Carregados em **todas** as distros:

| Arquivo | Conteudo |
|---------|----------|
| `aliases/common.zsh` | 60+ aliases (git, docker, navegacao, SSH, Python, etc) |
| `functions/common.zsh` | mkcd, extract, mkbak, fkill, cleanup, servehere, etc |
| `functions/git.zsh` | gnewb, gct, gdone, gcob, greset, gclni, etc |
| `functions/docker.zsh` | dstartch, dexin, dcleanall, dcbuild, etc |
| `functions/ai.zsh` | ask, explain, review |
| `functions/ai-9router.zsh` | Integracao 9Router + gct AI |
| `functions/extra.zsh` | sysupdate |
| `config/options.zsh` | Opcoes zsh (historico, completions) |

## Dependencias Opcionais

Nao quebram o shell se ausentes:

| Ferramenta | Uso | Onde usada |
|------------|-----|------------|
| `docker` / `docker compose` | Containers | Funcoes Docker |
| `code` | VS Code | Alias `co.` |
| `antigravity` | Editor AI | Alias `agy.` |
| `lazygit` | TUI git | Alias `lg`, tmux popup |
| `fzf` | Fuzzy finder | Ctrl+T, Ctrl+R, Alt+C, funcoes interativas |
| `eza` / `exa` | ls moderno | Aliases ls, ll, lla, tree |
| `bat` / `batcat` | cat moderno | Alias cat, preview FZF |
| `fd` / `fdfind` | find moderno | Busca FZF |
| `zoxide` | cd inteligente | `z <pattern>` |
| `jq` | JSON processor | meuip-all, dinspect |
| `starship` | Prompt | Prompt customizado |
| `mise` / `asdf` | Version manager | Gerenciamento de versoes |

## Helpers de Portabilidade

| Funcao/Alias | Descricao |
|--------------|-----------|
| `df_has <cmd>` | Verifica se comando existe |
| `df_is_wsl` | Detecta ambiente WSL |
| `df_sudo` | Executa com sudo se necessario |
| `df_cmd_fd` | Resolve `fd` ou `fdfind` |
| `df_cmd_bat` | Resolve `bat` ou `batcat` |

## Status de Validacao

| Plataforma | Testada | Metodo |
|------------|---------|--------|
| Arch (CachyOS) | Sim | Sistema real + WSL |
| Fedora | Nao | Simulado (sandbox + dry-run) |
| Debian/Ubuntu | Nao | Simulado (sandbox + dry-run) |
| openSUSE | Nao | Simulado (sandbox + dry-run) |
| WSL | Parcial | Testes sandbox |
