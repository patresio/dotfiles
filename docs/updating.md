# Updating

## Standard Update Flow

```bash
cd minhas_configs_zsh
git pull
./install.sh --profile <your-profile> --dry-run
./install.sh --profile <your-profile>
exec zsh
```

## What Happens During Update

1. **Git pull** fetches latest changes
2. **Dry-run** previews what would change
3. **Installer** applies changes:
   - Updates symlinks (creates new, backs up old)
   - Reinstalls packages (uses `--needed`, skips already installed)
   - Reinstalls zinit plugins
   - Reinstalls TPM plugins
   - Recompiles .zwc files
4. **exec zsh** reloads the shell with new configuration

## When to Use Each Reload

| What Changed | Command | Why |
|--------------|---------|-----|
| Aliases (`.zsh_aliases`) | `zshreload` | Reloads aliases in current session |
| Functions (`.zsh_functions*`) | `zshreload` | Reloads functions in current session |
| Zsh options (`.zsh_config.zsh`) | `zshreload` | Reloads options in current session |
| Starship (`starship.toml`) | `zshreload` | Starship reads TOML on each prompt |
| Tmux (`.tmux.conf`) | `Prefix + r` | Reloads tmux config |
| Environment variables (`~/.zshenv`) | `exec zsh` | Variables inherited, need new shell |
| PATH changes | `exec zsh` | PATH only takes effect in new shell |
| Zinit plugins (`~/.zshrc`) | `exec zsh` | Already loaded plugins don't reload |
| Secrets (`~/.zshenv.local`) | `exec zsh` | Variables only work from start |

## Link Updates

The installer checks each symlink:
- If symlink exists and points to correct target: skipped
- If symlink exists but points elsewhere: backed up, replaced
- If file exists (not symlink): backed up, replaced with symlink
- If nothing exists: created

## Plugin Updates

### Zinit Plugins

```bash
# Manual update
zinit update

# Or via sysupdate
sysupdate
```

### Tmux Plugins

```bash
# Manual update via TPM
Prefix + U

# Or via sysupdate
sysupdate
```

### Neovim Plugins

```bash
# Open Neovim and run
:Lazy sync
```

## Idempotency

Running the installer multiple times is safe:
- Already-correct symlinks are not touched
- Packages use `--needed` flag
- No duplicate PATH entries (uses `typeset -U path`)
- Backups only created when files need overwriting

## Local Changes

If you have local changes to tracked files:
1. The installer will back up your file before overwriting
2. Your backup is in `~/.dotfiles_backup_<timestamp>/`
3. After installation, merge your changes back manually

## After Update

Always run `exec zsh` after updating to ensure all changes take effect. `zshreload` is sufficient only for alias/function changes.
