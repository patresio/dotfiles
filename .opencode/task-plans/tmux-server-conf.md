# tmux-server-conf

- Task ID: tmux-server-conf
- Classification: implementation
- Status: in_progress
- Approval evidence: user asked "bom vamos fazer agora o tmux.server.conf?"
- Scope: create real server tmux config and make `server` profile link it to `~/.tmux.conf`.
- Exclusions: no local tmux prefix changes, no Ghostty changes, no plugin changes beyond server config parity.

## Checklist

- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [x] Build
- [x] Review
- [ ] Archive
- [ ] Commit
- [ ] Push
- [ ] Pull Request

## Evidence

- Created `terminal/tmux/tmux.server.conf` with prefix `Ctrl+\` (`C-\\`).
- Updated `apply_dotfiles` to use server config when `PROFILE_NAME=server` and destination is `~/.tmux.conf`.
- Validation: `tmux -f terminal/tmux/tmux.server.conf start-server \; display-message test \; kill-server` passed.
- Validation: `bash -n install.sh` passed.
- Validation: `./install.sh --profile server --dry-run --yes` passed.
- Validation: temp HOME server install links `.tmux.conf` to `terminal/tmux/tmux.server.conf`.

## Current state

Ready for docs/archive and commit if requested.
