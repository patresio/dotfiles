# Tmux Server Profile Configuration

## Context

When running tmux on remote servers via SSH from a local machine that also runs tmux, using the same prefix key can cause conflicts. This document defines the recommended configuration for server tmux instances.

**Local setup:**
- Local tmux prefix: `Ctrl+A`
- Hedr prefix: `Ctrl+B` (default)
- Server tmux prefix: `Ctrl+\` (recommended)

## Server Tmux Prefix

The recommended prefix for remote servers is `Ctrl+\` (written as `C-\` in tmux config).

**Why `Ctrl+\`?**
- Not used by local tmux (`Ctrl+A`) — no conflict when SSH-ing into remote
- Not used by Hedr (`Ctrl+B`) — no conflict if running Hedr on server
- Traditionally used as the "send to nested tmux" escape key
- Works reliably over SSH
- Easy to type on all keyboard layouts

## Server Tmux Configuration

Create or modify `~/.tmux.conf` on remote servers with this prefix:

```bash
# Server tmux: use Ctrl+\ as prefix to avoid conflict with local Ctrl+A
unbind C-b
set -g prefix C-\
bind C-\ send-prefix
```

Or, if you want a complete server config, use this:

```bash
# --- Prefix: Ctrl+\ (avoids conflict with local tmux Ctrl+A) ---
unbind C-b
set -g prefix C-\
bind C-\ send-prefix

# --- Performance ---
set -s escape-time 0
set -g focus-events on
set -g repeat-time 500
set -g history-limit 100000

# --- Shell padrão ---
set -g default-shell /usr/bin/zsh
set -g default-command "/usr/bin/zsh -l"

# --- True Color ---
set -g default-terminal "tmux-256color"
set -as terminal-features ",xterm-256color:RGB"
set -as terminal-features ",tmux-256color:RGB"
set -as terminal-overrides ",xterm-256color:RGB"

# --- Clipboard ---
set -g set-clipboard on

# --- Indexação base 1 ---
set -g base-index 1
set -g pane-base-index 1
set -g renumber-windows on

# --- Vi mode ---
setw -g mode-keys vi
set -g status-keys vi

# --- Mouse ---
set -g mouse on

# --- Status bar (minimal) ---
set-option -g status-position bottom
set-option -g status-interval 5
set -g status-style "bg=#1d1d20,fg=#ffffff"
set -g status-left "#[bg=#1d1d20,fg=#57e389,bold] 󰌽 #S #[default]"

# --- Splits inherit cwd ---
unbind '"'
unbind %
bind '"' split-window -v -c "#{pane_current_path}"
bind %  split-window -h -c "#{pane_current_path}"
bind |  split-window -h -c "#{pane_current_path}"
bind -  split-window -v -c "#{pane_current_path}"

# --- Vim-style navigation ---
bind -r h select-pane -L
bind -r j select-pane -D
bind -r k select-pane -U
bind -r l select-pane -R

# --- Copy mode ---
bind -T copy-mode-vi v send -X begin-selection
bind -T copy-mode-vi y send -X copy-selection-and-cancel
bind -T copy-mode-vi Escape send -X cancel

# --- Reload config ---
bind r source-file ~/.tmux.conf \; display-message "✔ TMUX reloaded"
```

## Setup Instructions

### Option 1: Minimal (just change prefix)

```bash
cat >> ~/.tmux.conf << 'EOF'
# Server tmux: use Ctrl+\ as prefix to avoid conflict with local Ctrl+A
unbind C-b
set -g prefix C-\
bind C-\ send-prefix
EOF
```

### Option 2: Full server config (recommended)

Copy the complete config above to `~/.tmux.conf` on the server.

### Option 3: Via dotfiles installation

When installing dotfiles on a server with the `server` profile:

```bash
./install.sh --profile server --yes
```

This installs `terminal/tmux/tmux.server.conf` as `~/.tmux.conf` with `Ctrl+\` as prefix.

## Testing

After setting the prefix to `Ctrl+\`:

```bash
# Create a new tmux session
tmux new -s test

# Inside tmux, try the prefix + ? to see keybindings
Ctrl+\ + ?

# Create a split (should be Ctrl+\ then ")
Ctrl+\ + "
```

## Nested Tmux Workflow

When SSH-ed into a remote server running tmux with `Ctrl+\` prefix:

1. **Local tmux** (Ctrl+A): manage local workspaces
2. **Remote tmux** (Ctrl+\): manage remote workspaces
3. **Switch between**: use local `Ctrl+A` for local, `Ctrl+\` for remote

Example:
```bash
# Local: create new window with Ctrl+A c
Ctrl+A c

# Inside remote tmux: create split with Ctrl+\ "
Ctrl+\ "
```

## Notes

- The `Ctrl+\` key may require explicit key binding in some SSH clients. If it doesn't work, verify your terminal emulator (Ghostty, iTerm2, etc.) isn't intercepting it.
- If SSH sends `Ctrl+\` as a signal (SIGQUIT), disable it with `stty -a` and `stty quit undef`.
- For persistent configuration, add the prefix change to your dotfiles on the server.

---

**See also:** `CHEATSHEET.md` for tmux keyboard shortcuts and workflow.
