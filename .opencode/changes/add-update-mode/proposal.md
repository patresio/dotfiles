# Proposal: Add Update Mode to Installer

## Context

The dotfiles installer (`install.sh`) is currently **install-only**. When run again, it short-circuits all installation functions because the binaries already exist. Users want the ability to update all installed tools to their latest versions by running `./install.sh --update`.

## Problem

Running `./install.sh` again does nothing for already-installed tools. There's no way to update cargo tools, go tools, npm tools, git clones, or official scripts without manually running update commands for each.

## Expected Result

1. New `--update` flag in CLI
2. When `--update` is passed, all installed tools are updated to latest versions
3. Default behavior (no `--update`) remains unchanged
4. `--dry-run --update` shows what would be updated without making changes

## Scope

### IN Scope
- Add `--update` flag to CLI parsing
- Modify `_install_tool` to support cargo updates
- Modify `cargo_install_tool_if_missing` to support cargo updates
- Modify `go_install_tool_if_missing` to support go updates
- Modify npm install functions to support npm updates
- Modify git clone functions (zinit, TPM) to support git pull
- Modify official script functions (mise, uv, herdr) to re-run scripts
- Native packages already update via `--needed` (pacman) or `install -y` (apt/dnf/zypper)

### OUT of Scope
- Version comparison (check if update is available)
- State file (track installed versions)
- Rollback mechanism
- Parallel updates
- Selective tool updates
- Update notifications

## Stakeholders

- **Primary**: User who runs the installer
- **Secondary**: Developer maintaining the dotfiles

## Risks

1. **Cargo updates are slow**: 20+ tools × cargo install can take 10+ minutes
2. **Script format changes**: Official install scripts may change format
3. **Permission issues**: Some updates may require sudo
4. **Dependency conflicts**: Updating one tool may break another

## Alternatives Considered

1. **Separate `update.sh` script**: Rejected - adds complexity, duplicates logic
2. **Version comparison before update**: Rejected - adds complexity, not in scope
3. **Interactive per-tool update**: Rejected - too slow, not automatable

## Open Questions

1. Should there be a `--update-only` flag (update without install)?
2. Should there be a `--check` flag (check available updates only)?
3. How to handle tools that fail during update?

## References Consulted

- `install.sh` lines 779-787: `_install_tool` function
- `install.sh` lines 257-285: `install_pkg` function
- `bootstrap/cli.sh`: CLI argument parsing
- `manifests/packages.conf`: Package strategies per tool
