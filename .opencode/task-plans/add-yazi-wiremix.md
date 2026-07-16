# Task Plan: Add 7 TUI Tools to Dotfiles

## Metadata
- Task ID: tui-tools-001
- Classification: implementation
- Status: planning
- Approval: pending

## Objective
Add yazi, wiremix, lazyjournal, lazysql, wrkflw, ghgrab, and clin as independent components with install functions, configs, and symlinks.

## Scope
- Extract yazi from `tools` component into its own component
- Add wiremix, lazyjournal, lazysql, wrkflw, ghgrab, clin as new components
- Create install functions for all
- Create config files where applicable
- Add symlinks for configs
- Update profiles (desktop, server, wsl)
- Update tests

## Exclusions
- No changes to existing tool configs
- No changes to installer core logic
- No new profiles

## Tools Summary

| Tool | Language | Install Method | Config Needed |
|------|----------|----------------|---------------|
| yazi | Rust | native + cargo fallback | Yes (yazi.toml) |
| wiremix | Rust | native (Fedora) + cargo | Yes (config.toml) |
| lazyjournal | Go | binary download | No |
| lazysql | Go | go install + binary | No |
| wrkflw | Rust | cargo install | No |
| ghgrab | Rust | npm/cargo/pip | No |
| clin | Rust | cargo install | Yes (config.toml) |

## Affected Files

| File | Action |
|------|--------|
| `manifests/components.conf` | Add 7 new entries |
| `manifests/packages.conf` | Add package strategies for all 7 |
| `manifests/profiles.conf` | Add to desktop, server, wsl |
| `manifests/links.conf` | Add config symlinks for yazi, wiremix, clin |
| `install.sh` | Add install functions, should_link_source guards, verify_bootstrap |
| `bootstrap/components.sh` | Add COMPONENT_STEPS entries |
| `terminal/yazi/yazi.toml` | Create yazi config |
| `terminal/wiremix/config.toml` | Create wiremix config |
| `terminal/clin/config.toml` | Create clin config |
| `tests/test-bootstrap-audit.sh` | Update component steps validation |

## Microincrements

### Step 1: Add components to manifests
Add to `manifests/components.conf`:
```
yazi|File manager TUI|extra|false
wiremix|Audio mixer TUI|extra|false
lazyjournal|TUI para logs (journald, Docker, K8s)|extra|false
lazysql|TUI database client|extra|false
wrkflw|GitHub Actions local runner|extra|false
ghgrab|Download arquivos de repos sem clone|extra|false
clin|Notas TUI estilo Obsidian|extra|false
```

### Step 2: Add package strategies to packages.conf
```
# yazi (extract from tools)
all|yazi|native|yazi
all|yazi|cargo-install|yazi-fm

# wiremix
all|wiremix|native|wiremix
all|wiremix|cargo-install|wiremix

# lazyjournal (binary download)
all|lazyjournal|github-release|

# lazysql (go install)
all|lazysql|go-install|github.com/jorgerojas26/lazysql@latest

# wrkflw (cargo)
all|wrkflw|cargo-install|wrkflw

# ghgrab (npm/cargo)
all|ghgrab|npm|@ghgrab/ghgrab
all|ghgrab|cargo-install|ghgrab

# clin (cargo)
all|clin|cargo-install|clin-rs
```

Remove yazi from `tools` platform lines.

### Step 3: Update profiles
Add `yazi,wiremix,lazyjournal,lazysql,wrkflw,ghgrab,clin` to desktop, server, wsl profiles.

### Step 4: Create config files
- `terminal/yazi/yazi.toml` — yazi config
- `terminal/wiremix/config.toml` — wiremix config
- `terminal/clin/config.toml` — clin config

### Step 5: Add symlinks to links.conf
```
terminal/yazi/yazi.toml:$HOME/.config/yazi/yazi.toml
terminal/wiremix/config.toml:$HOME/.config/wiremix/config.toml
terminal/clin/config.toml:$HOME/.config/clin/config.toml
```

### Step 6: Add install functions to install.sh
- `install_yazi()` — native + cargo fallback
- `install_wiremix()` — native + cargo fallback
- `install_lazyjournal()` — GitHub release binary
- `install_lazysql()` — go install
- `install_wrkflw()` — cargo install
- `install_ghgrab()` — npm install
- `install_clin()` — cargo install
- Add `should_link_source` guards for yazi, wiremix, clin
- Add `verify_command_group` entries

### Step 7: Update COMPONENT_STEPS
```bash
[yazi]="install_yazi"
[wiremix]="install_wiremix"
[lazyjournal]="install_lazyjournal"
[lazysql]="install_lazysql"
[wrkflw]="install_wrkflw"
[ghgrab]="install_ghgrab"
[clin]="install_clin"
```

### Step 8: Update tests
Update test-bootstrap-audit.sh component steps map.

## Evidence
- [ ] components.conf updated
- [ ] packages.conf updated
- [ ] profiles.conf updated
- [ ] links.conf updated
- [ ] install.sh functions added
- [ ] bootstrap/components.sh updated
- [ ] Config files created
- [ ] Tests pass
- [ ] Dry-run validation passes

## Current state
Planning. Awaiting approval.

## Next action
Present plan for approval.
