# Rollback

## Backup Location

When the installer overwrites a file, it creates a backup in:

```
~/.dotfiles_backup_<timestamp>/
```

Example: `~/.dotfiles_backup_20260618091530/`

## Manual Restoration

```bash
# Find your backup
ls -la ~/.dotfiles_backup_*/

# Restore a specific file
cp ~/.dotfiles_backup_20260618091530/.zshrc ~/.zshrc

# Restore multiple files
cp ~/.dotfiles_backup_20260618091530/.zsh* ~/
```

## Removing a Symlink

```bash
# Remove a symlink (does not affect the source file in the repo)
rm ~/.zshrc

# The source file in the repo remains intact
ls shell/zsh/zshrc.zsh
```

## Recovering from a Broken State

### If Zsh doesn't start

```bash
# Start bash
bash

# Restore from backup
cp ~/.dotfiles_backup_*/.zshenv ~/.zshenv
cp ~/.dotfiles_backup_*/.zshrc ~/.zshrc

# Or remove symlinks and start fresh
rm ~/.zshenv ~/.zshrc
exec bash
./install.sh --profile minimal
```

### If Tmux doesn't start

```bash
# Start without config
tmux -f /dev/null

# Or restore
cp ~/.dotfiles_backup_*/.tmux.conf ~/.tmux.conf
```

### If Neovim doesn't start

```bash
# Start without config
nvim --clean

# Or restore
rm -rf ~/.config/nvim
ln -s /path/to/repo/editors/nvim ~/.config/nvim
```

## Partial Failure

The installer does not roll back automatically. If installation fails midway:
1. Check which step failed (installer output shows the failing command)
2. Backups of overwritten files are in `~/.dotfiles_backup_*/`
3. Re-run the installer to retry from where it failed (idempotent)
4. Or fix the issue manually and re-run

## What the Installer Does NOT Undo

- Package installations (packages remain installed)
- zinit/TPM installations (directories remain)
- Cargo/rustup installations (remain in `~/.cargo/`)
- mise/asdf installations (remain in `~/.local/share/mise/`)
- Neovim plugin sync (plugins remain in `~/.local/share/nvim/`)
- Shell change via `chsh` (must be reverted manually)

To fully uninstall, you would need to:
1. Remove symlinks manually
2. Remove installed packages via your package manager
3. Remove `~/.cargo/`, `~/.local/share/mise/`, `~/.local/share/nvim/`
4. Change shell back: `chsh -s /bin/bash`
