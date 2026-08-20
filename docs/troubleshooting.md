# Troubleshooting

## Obsolete .zwc Files

**Symptom**: Shell shows errors about old compiled files or loads slowly.

**Cause**: `.zwc` files are from an older version of the config.

**Diagnosis**:
```bash
ls -la ~/.zsh*/*.zwc
```

**Fix**:
```bash
zcompile_configs
exec zsh
```

## printf %F Error

**Symptom**: `printf: %F: invalid directive` in terminal.

**Cause**: Using `%F` in `printf` (only works in `print -P` for Zsh prompt expansion).

**Diagnosis**: Check which file uses `%F` in printf.

**Fix**: Use `print -P` for prompt expansion or `\033[32m` ANSI codes in printf.

## Alias Overwriting System Commands

**Symptom**: `tr`, `cp`, `rm`, `grep` behave unexpectedly.

**Cause**: Aliases in `common.zsh` override system commands for safety.

**Details**:
- `rm` → `rm -I` (prompt on 3+ files)
- `cp` → `cp -i` (confirm overwrite)
- `mv` → `mv -i` (confirm overwrite)
- `grep` → `grep --color=auto`
- `mkdir` → `mkdir -p`

**Fix**: Use `command rm`, `command cp`, etc. to bypass aliases. Or use `\rm` to disable the alias for one command.

## bat Theme Warning

**Symptom**: `bat` shows warning about unknown theme.

**Cause**: bat theme not found in bat's config directory.

**Diagnosis**:
```bash
bat --list-themes | head
```

**Fix**: The alias uses `--style=auto` which works without a specific theme. Warning is cosmetic.

## 9Router Timeout

**Symptom**: `ask`, `explain`, or `review` hangs or times out.

**Cause**: Network issue, API overload, or large diff.

**Diagnosis**:
```bash
ai-health
```

**Fix**: Check network connection. For large diffs, use `review --cached` on specific files. Timeout defaults: ask=60s, review=120s, gct=60s.

## JSON/SSE Hybrid Response

**Symptom**: AI response shows raw JSON or SSE artifacts.

**Cause**: 9Router API returned an unexpected format.

**Diagnosis**: Check `NINE_ROUTER_BASE_URL` and API endpoint.

**Fix**: The parser handles JSON, SSE, and hybrid formats. If persistent, check API status with `ai-health`.

## Shell Not Reloaded

**Symptom**: New aliases or functions not available.

**Cause**: Shell not reloaded after config changes.

**Diagnosis**:
```bash
which <command>
type <command>
```

**Fix**:
- Alias/function changes: `zshreload`
- PATH/env changes: `exec zsh`

## Divergent Symlink

**Symptom**: `ls -la ~/.zshrc` shows it points to wrong location.

**Cause**: Manual edit or different dotfiles repo overwrote the symlink.

**Diagnosis**:
```bash
readlink ~/.zshrc
ls -la ~/.zshrc
```

**Fix**:
```bash
rm ~/.zshrc
ln -s /path/to/repo/shell/zsh/zshrc.zsh ~/.zshrc
```

## FZF Without Preview

**Symptom**: `Ctrl+T` shows files but no preview panel.

**Cause**: `bat` or `eza` not installed, or `fzf-preview` not in PATH.

**Diagnosis**:
```bash
which bat batcat eza exa
ls ~/.local/bin/fzf-preview
```

**Fix**: Install `bat` and `eza`. The installer copies `fzf-preview` to `~/.local/bin/`.

## Tmux Plugin Not Loaded

**Symptom**: Tmux plugin features missing (yank, resurrect, etc).

**Cause**: TPM not initialized or plugins not installed.

**Diagnosis**:
```bash
ls ~/.tmux/plugins/
```

**Fix**:
```bash
# Install TPM if missing
git clone https://github.com/tmux-plugins/tpm ~/.tmux/plugins/tpm

# Install plugins
Prefix + I
```

## Neovim LSP Not Working

**Symptom**: No autocompletion, no diagnostics, no code actions.

**Cause**: LSP server not installed or not in PATH.

**Diagnosis**:
```bash
nvim --headless '+LspInfo' '+qa'
```

**Fix**:
```bash
# Open Neovim and run
:Mason
```

Install the required LSP server. Python LSP (pyright) is configured in the repo.

## Nerd Font Missing

**Symptom**: Icons show as boxes or question marks in terminal.

**Cause**: Terminal font does not include Nerd Font glyphs.

**Fix**: Install a Nerd Font (e.g., CaskaydiaCove Nerd Font) and configure your terminal to use it.

## Clipboard Unavailable on Server

**Symptom**: `copy_clipboard` or `pbcopy` fails.

**Cause**: No clipboard tool available (headless server).

**Diagnosis**:
```bash
which wl-copy xclip pbcopy clip.exe
```

**Fix**: Clipboard is optional. Install `xclip` or `xsel` if needed:
```bash
# Arch
sudo pacman -S xclip

# Debian/Ubuntu
sudo apt-get install xclip
```

## docker: Permission Denied

**Symptom**: `docker ps` fails with permission error.

**Cause**: User not in docker group.

**Fix**:
```bash
sudo usermod -aG docker $USER
# Logout/login or restart WSL
```

## Keybinding Conflicts

### Ctrl+R / Ctrl+T Still Opens Television

**Symptom**: After shell reload, `Ctrl+R` opens Television history instead of fzf history, or `Ctrl+T` opens Television autocomplete instead of fzf file picker.

**Cause**: `tv init zsh` binds `^R` and `^T`, overriding fzf's default widgets.

**Fix**: The fix is applied in `shell/zsh/zshrc.zsh` — fzf widgets are rebound **after** television init:
```zsh
bindkey '^R' fzf-history-widget
bindkey '^T' fzf-file-widget
```

**Diagnosis**:
```bash
zsh -ic 'bindkey "^R"; bindkey "^T"'
# Expected: fzf-history-widget, fzf-file-widget
# If tv-*: rebind not working
```

**Manual workaround** (if fix not yet applied):
```bash
bindkey '^R' fzf-history-widget
bindkey '^T' fzf-file-widget
```

### fzf Opens Inside Tmux (Nested Tmux)

**Symptom**: Running fzf inside tmux creates a nested tmux session with scroll bars instead of a clean popup overlay.

**Cause**: fzf renders inside the terminal, creating a nested tmux environment.

**Fix**: `FZF_TMUX=1` is set automatically when `TMUX_PANE` is detected (defined in `terminal/fzf/options.zsh`). This makes fzf use `fzf-tmux` as a popup overlay.

**Diagnosis**:
```bash
# Inside tmux
echo $FZF_TMUX
# Expected: 1
```

### Tmux Plugin Prefix+u Conflict

**Symptom**: `Prefix+u` shows unexpected behavior or opens a different tool than the manual URL extractor.

**Cause**: `tmux-fzf-url` plugin binds `Prefix+u` by default, which conflicts with the manual URL extraction binding.

**Fix**: The plugin is configured to use `Prefix+U` (uppercase) in `terminal/tmux/tmux.conf`:
```tmux
set -g @fzf-url-bind 'U'
```
The manual binding uses `Prefix+u` (lowercase). Both work without conflict.

**Diagnosis**:
```bash
tmux start-server
tmux show -gqv @fzf-url-bind
# Expected: U
```

## Remote URL After Repository Rename

**Symptom**: `git push` fails with "repository not found" or authentication errors after the repository was renamed from `minhas_configs_zsh` to `dotfiles`.

**Cause**: The local remote URL still points to the old repository name. Since this is a private repository, GitHub does not redirect old URLs.

**Fix**:
```bash
git remote set-url origin git@github.com:patresio/dotfiles.git
git fetch origin
git status
```

This only affects clones made before the rename. New clones use the correct URL automatically.
