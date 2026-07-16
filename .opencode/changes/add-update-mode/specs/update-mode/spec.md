# Specification: Update Mode

## Overview

When the `--update` flag is passed to `install.sh`, the installer enters update mode. In this mode, all installed tools are updated to their latest versions using their respective update mechanisms.

## Behavioral Rules

### Rule 1: Flag Behavior

**Given** the user runs `./install.sh --profile desktop`
**When** the installer executes
**Then** no updates are performed (install-only mode)

**Given** the user runs `./install.sh --profile desktop --update`
**When** the installer executes
**Then** all installed tools are updated to latest versions

### Rule 2: Cargo Tools Update

**Given** a tool installed via cargo (e.g., `dust`, `lazygit`)
**When** `--update` is passed
**Then** the installer runs `cargo install --locked --force '<crate>'`

**Given** a tool installed via cargo
**When** `--update` is passed and `--dry-run` is also passed
**Then** the installer logs "[dry-run] Would update: <tool> via cargo"

### Rule 3: Go Tools Update

**Given** a tool installed via go (e.g., `lazygit`, `lazysql`)
**When** `--update` is passed
**Then** the installer runs `go install '<package>@latest'`

**Note:** `go install` with `@latest` automatically overwrites the existing binary.

### Rule 4: NPM Tools Update

**Given** a tool installed via npm (e.g., `opencode`, `ghgrab`)
**When** `--update` is passed
**Then** the installer runs `npm install -g '<package>'`

**Note:** `npm install -g` automatically updates if a newer version exists.

### Rule 5: Git Clone Update

**Given** a tool installed via git clone (e.g., `zinit`, `TPM`)
**When** `--update` is passed
**Then** the installer runs `git -C '<dir>' pull --ff-only`

**Given** a git pull fails (diverged history)
**When** `--update` is passed
**Then** the installer logs a warning and continues

### Rule 6: Official Script Update

**Given** a tool installed via official script (e.g., `mise`, `uv`, `herdr`)
**When** `--update` is passed
**Then** the installer re-runs the official install script

**Note:** Official scripts are designed to be idempotent and will update on re-execution.

### Rule 7: Native Package Update

**Given** a tool installed via native package manager
**When** `--update` is passed
**Then** the installer runs `install_pkg` which already handles updates:
- pacman/yay: `--needed` skips if up-to-date
- apt/dnf/zypper: `install -y` upgrades if newer version in repo

### Rule 8: Dry Run Behavior

**Given** `--dry-run` is passed with `--update`
**When** the installer would update a tool
**Then** the installer logs "[dry-run] Would update: <tool> via <method>"
**And** no actual changes are made

### Rule 9: Error Handling

**Given** an update fails for a specific tool
**When** `--update` is passed
**Then** the installer logs a warning and continues with other tools
**And** the installer exits with code 0 (partial success)

### Rule 10: Skip Flags

**Given** `--skip-cargo` is passed with `--update`
**When** a tool would be updated via cargo
**Then** the tool is skipped

**Given** `--skip-packages` is passed with `--update`
**When** a tool would be updated via native package
**Then** the tool is skipped

## Acceptance Criteria

1. [ ] `--update` flag is recognized by CLI parser
2. [ ] Cargo tools are updated via `cargo install --locked --force`
3. [ ] Go tools are updated via `go install @latest`
4. [ ] NPM tools are updated via `npm install -g`
5. [ ] Git clones are updated via `git pull --ff-only`
6. [ ] Official scripts are re-run
7. [ ] Native packages are updated via existing mechanisms
8. [ ] `--dry-run --update` shows what would be updated
9. [ ] Errors in one tool don't stop other updates
10. [ ] Default behavior (no `--update`) is unchanged

## Edge Cases

1. **Tool not installed**: Skip with info log (nothing to update)
2. **No internet**: Fail gracefully with error log
3. **Cargo not installed**: Skip cargo tools with warning
4. **Go not installed**: Skip go tools with warning
5. **npm not installed**: Skip npm tools with warning
6. **Git pull fails**: Warn and continue (don't force push)
7. **Script changes format**: Fail with error log, suggest manual update
