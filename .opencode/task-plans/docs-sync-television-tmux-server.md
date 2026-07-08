# docs-sync-television-tmux-server

- Task ID: docs-sync-television-tmux-server
- Classification: implementation
- Status: in_progress
- Approval evidence: user asked "vamos arrumar a nossa documentacao agora refletindo todas as alterações?"
- Scope: update README and docs to reflect Television, server tmux config, aliases/functions, profile counts, and current commands.
- Exclusions: no behavior changes beyond documentation.

## Checklist

- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [x] Build
- [x] Review
- [x] Archive
- [ ] Commit
- [ ] Push
- [ ] Pull Request

## Current state

Docs updated. Next: validation.

## Evidence

- Updated README status/features/profiles/tool matrix/tmux notes.
- Updated docs/components with Ghostty, Television, tools, Atuin, gh-dash, tmux server config.
- Updated docs/profiles with current matrix, components, step counts, and server tmux note.
- Updated docs/installation with current profile counts and server tmux symlink.
- Updated docs/commands with `oc`, `http`, `......`, `cx`, `fcd`, `fv`, Television, and tmux server prefix.
- Updated tests/test-docs-audit.sh to expect Ghostty implemented, not planned.
- Validation: `bash tests/test-docs-audit.sh` passed.
- Validation: `bash tests/test-bootstrap-audit.sh` passed.
- Validation: `git diff --check` passed.
