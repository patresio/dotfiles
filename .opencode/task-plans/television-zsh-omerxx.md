# television-zsh-omerxx

- Task ID: television-zsh-omerxx
- Classification: implementation
- Status: in_progress
- Approval evidence: user said "Bora lá entao só pare quando tiver tudo pronto."
- Scope: add optional Television component, port approved Omerxx zsh aliases/functions, update docs/cheatsheet, validate.
- Exclusions: no starship/tmux visual changes, no OpenCode agent config changes.

## Checklist

- [x] Explore
- [x] Proposal
- [x] Planning
- [x] Approval Gate
- [x] Build
- [x] Review
- [x] Archive
- [x] Commit
- [ ] Push
- [ ] Pull Request

## Plan

1. Add `television` component to manifests and installer steps.
2. Add Television config/cable files from Omerxx, adjusted for portable Linux use.
3. Add zsh aliases: `oc`, `http`, `......`.
4. Harden existing Omerxx-style functions `cx`, `fcd`, `fv` for missing args/cancel/fzf.
5. Update CHEATSHEET and docs.
6. Run syntax, tests, and installer dry-run.
7. Review diff.

## TDD/validation strategy

Declarative config + shell aliases/functions. Use syntax checks and existing test suite. No behavioral production code beyond shell helper functions.

## Current state

Build in progress. Implemented manifests, installer step, Television config/cables, aliases/functions, CHEATSHEET. Next: validation.

## Evidence

- Added `television` component to manifests.
- Added `install_television` installer step.
- Added portable Television config under `terminal/television/`.
- Added zsh aliases and hardened `cx`, `fcd`, `fv`.
- Updated CHEATSHEET Television section.
- Validation: `zsh -n shell/zsh/aliases/common.zsh shell/zsh/functions/common.zsh` passed.
- Validation: `bash -n install.sh bootstrap/packages.sh bootstrap/components.sh tests/test-bootstrap-audit.sh` passed.
- Validation: `./install.sh --profile desktop --dry-run --yes` passed.
- Validation: `bash tests/run-tests.sh` passed except 2 pre-existing gct safety failures unrelated to this patch.
- Local install: `cargo install television --locked` succeeded; `tv --version` reports `television 0.15.9`.
