# Platforms

## Overview

The installer detects the platform automatically via `/etc/os-release` and applies the correct package manager and package names.

## Platform Detection

Detection priority:
1. `ID` field from `/etc/os-release`
2. `ID_LIKE` field (fallback)
3. Available package managers (last resort)

## Arch Linux / CachyOS / Manjaro / EndeavourOS

- **Package manager**: `yay` (preferred) or `pacman`
- **Profile**: `arch`
- **Status**: Primary development platform, fully validated

### Package Names

| Common Name | Arch Name |
|-------------|-----------|
| fd-find | fd |
| ripgrep | ripgrep |
| neovim | neovim |
| eza | eza |
| starship | starship |
| zoxide | zoxide |
| lazygit | lazygit |
| bat | bat |
| direnv | direnv |
| docker | docker |
| docker-compose | docker-compose |

### Notes

- `yay` is installed automatically if only `pacman` is available
- AUR packages are handled by `yay`
- `limpa-yay` alias is Arch-only (clears yay/pacman cache)
- `limpa-cache` works on all platforms

## Fedora / RHEL / CentOS / Rocky / Alma

- **Package manager**: `dnf`
- **Profile**: `fedora`
- **Status**: Planned (not yet validated on real system)

### Package Names

| Common Name | Fedora Name |
|-------------|-------------|
| fd-find | fd-find |
| ripgrep | ripgrep |
| neovim | neovim |
| eza | eza |
| starship | starship (via COPR or cargo) |
| zoxide | zoxide |
| lazygit | lazygit |
| bat | bat |
| direnv | direnv |
| docker | docker |

### Notes

- Starship may require COPR: `dnf copr enable pgdev/starship`
- Some tools (eza, lazygit, git-delta) may need cargo fallback
- Ghostty requires COPR: `dnf copr enable pgdev/ghostty`

## Debian / Ubuntu / Pop!_OS / Linux Mint

- **Package manager**: `apt-get`
- **Profile**: `debian`
- **Status**: Planned (not yet validated on real system)

### Package Names

| Common Name | Debian Name |
|-------------|-------------|
| fd-find | fd-find |
| ripgrep | ripgrep |
| neovim | neovim |
| bat | batcat |
| eza | Not in default repos |
| starship | Not in default repos |
| zoxide | Not in default repos |
| lazygit | Not in default repos |
| direnv | direnv |

### Notes

- `bat` is named `batcat` on Debian/Ubuntu; symlink created to `bat`
- `fd` is named `fdfind` on Debian/Ubuntu; symlink created to `fd`
- eza, starship, zoxide, lazygit installed via cargo/go fallback
- `apt-get` uses `--no-install-recommends` to minimize packages

## openSUSE / SLE

- **Package manager**: `zypper`
- **Profile**: `suse`
- **Status**: Planned (not yet validated on real system)

### Package Names

| Common Name | openSUSE Name |
|-------------|---------------|
| fd | fd |
| ripgrep | ripgrep |
| neovim | neovim |
| eza | eza |
| starship | starship |
| zoxide | zoxide |
| lazygit | lazygit |
| bat | bat |
| direnv | direnv |

### Notes

- Ghostty is disabled on openSUSE (not in repos, no COPR equivalent)
- Some packages may require OBS repositories

## WSL (Windows Subsystem for Linux)

WSL is detected by checking `/proc/version` for "microsoft". WSL runs on top of the base Linux distribution (Arch, Ubuntu, etc.).

- **Profile**: wsl
- **Status**: Partially validated (sandbox tests)

### WSL-Specific

| Feature | Description |
|---------|-------------|
| `explorer` | Opens Windows Explorer from current directory |
| `pbcopy` | Copies to Windows clipboard via `clip.exe` |
| `BROWSER` | Set to `chrome.exe` |

### Notes

- WSL aliases only load when `df_is_wsl` returns true
- The base distribution's package manager is still used
- Docker Desktop on Windows requires different setup than native Docker

## Validation Status

| Platform | Tested | Method |
|----------|--------|--------|
| Arch (CachyOS) | Yes | Real system + WSL |
| Fedora | No | Simulated (sandbox + dry-run) |
| Debian/Ubuntu | No | Simulated (sandbox + dry-run) |
| openSUSE | No | Simulated (sandbox + dry-run) |
| WSL | Partial | Sandbox tests |

### What "Simulated" Means

- Dry-run tests verify the installer does not crash
- Package resolution is tested for correct names
- Symlink creation is validated in sandboxed HOME
- No real package installation has been performed on these platforms

### What Remains for Full Validation

- Real package installation on Fedora 44
- Real package installation on Ubuntu 24.04 / Debian 13
- Real package installation on openSUSE Tumbleweed
- Starship COPR on Fedora
- Cargo fallback chain on Debian
