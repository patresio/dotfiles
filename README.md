# patrese dotfiles

> **Status: v0.9.0 release candidate** — awaiting validation on Fedora/CachyOS.

Multiplatform dotfiles for terminal development. Declarative profiles, automated installation.

## Install

```bash
git clone git@github.com:patresio/dotfiles.git
cd dotfiles
./install.sh --profile desktop --dry-run  # preview
./install.sh --profile desktop             # install
```

Profiles: `desktop` (13 components), `server` (8), `wsl` (12), `minimal` (2).

## Configuration

After install, create your local secrets file:

```bash
cp zshenv.local.example ~/.zshenv.local
# edit ~/.zshenv.local with your API keys
exec zsh
```

Key configs:

| File | Purpose |
|------|---------|
| `~/.zshenv.local` | API keys, tokens (never versioned) |
| `manifests/profiles.conf` | Which components to install |
| `manifests/packages.conf` | Per-platform packages |

## Use

### AI

```zsh
ask "list files modified today"     # natural language → command
explain "docker ps -a"              # explain a command
review                              # review unstaged git diff
```

### Git

```zsh
gct                                 # semantic commit (AI message)
gnewb feature/new-thing             # guided branch creation
gdone                               # finish branch (push, merge, delete)
gs                                  # compact git status
```

### Docker

```zsh
dstartch                            # start containers via FZF
dexin container                     # exec into container
dcleanall                           # nuclear cleanup (typed confirmation)
```

### System

```zsh
sysupdate                           # update packages + plugins
zshreload                           # reload shell config
cleanup                             # full system cleanup
```

Open `docs/cheatsheet/index.html` for the interactive cheatsheet (106 commands).

## Documentation

| Doc | Description |
|-----|-------------|
| [Installation](docs/installation.md) | Full install guide |
| [Profiles](docs/profiles.md) | Profile definitions |
| [Platforms](docs/platforms.md) | Per-platform compatibility |
| [Commands](docs/commands.md) | Complete command reference |
| [Secrets](docs/secrets.md) | Secrets management |
| [Troubleshooting](docs/troubleshooting.md) | Common issues |

## Reload

| Changed | Command |
|---------|---------|
| Aliases, functions | `zshreload` |
| PATH, env vars | `exec zsh` |
| Secrets | `exec zsh` |
| Tmux | `Prefix + r` |

## Platforms

Arch/CachyOS (validated), Fedora, Debian, openSUSE (simulated), WSL.

## Structure

```
shell/zsh/         Zsh (aliases, functions, loaders)
terminal/          Tmux, FZF, Starship
editors/nvim/      Neovim (LazyVim)
manifests/         Components, profiles, packages, symlinks
bootstrap/         Installer modules
tests/             45 suites, 314+ tests
install.sh         Main installer
```
