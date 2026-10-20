# Ghostty + Herdr workflow and Homelab cleanup

## Objective

Make the Linux-local Ghostty + Herdr setup support a practical project-and-agent workflow, remove repository configuration/documentation specific to the user's Ubuntu Homelab, and keep keybindings understandable across Ghostty, Herdr, tmux, and Neovim. This work does not replace configs wholesale with examples found online.

## Scope

1. Inventory and remove only references that are specifically personal to Ubuntu Homelab from tracked configuration and documentation. Preserve generic Ubuntu/Debian support, generic homelab references, and unrelated project-library content unless it is demonstrably tied to the personal environment. Do not delete local Herdr sessions, worktrees, branches, or user data.
2. Reconcile Herdr configuration and documentation with the installed/runtime-supported Herdr version. Favor one default session organized by project workspaces, tabs, panes, and worktrees; do not add a sessionizer unless the existing workflow demonstrates a recurring need for named-session switching.
3. Review Ghostty's current Linux config and the video-derived alternatives. Adopt only changes with a demonstrated benefit and valid behavior on Linux. Keep macOS-specific settings out of the shared Linux config. Treat theme, font, opacity, blur, font features, and cell height as choices to validate, not assumed improvements.
4. Assign keybinding ownership across Ghostty, Herdr, tmux, and Neovim. Preserve an intentional fallback for pane/split navigation only where it is verified in the actual runtime.
5. Update directly affected keybinding/config documentation and tests so they match the resulting files.

## Non-goals

- No wholesale adoption of the three internet-sourced files.
- No removal of distro portability or generic Ubuntu/Debian support.
- No deletion of the local `Ubuntu-homelab` Herdr session or any local state.
- No broad dotfiles cleanup or unrelated application redesign in these phases.
- No speculative sessionizer, plugin, dependency, or abstraction.
- No commit unless separately requested.

## Expected deliverables

- Minimal, reviewed diffs to the relevant tracked Ghostty/Herdr configuration, directly affected Homelab-specific references, and their tests/docs.
- A compact key ownership map documented where current keybinding guidance lives.
- Runtime evidence from installed Ghostty and Herdr validators, targeted repository tests, and the repository's required validation commands applicable to changed files.
- A final report listing what was removed/changed, what was deliberately retained, validation results, and remaining risks.

## Safety and compatibility

- Existing user modifications in the working tree must be preserved; inspect diffs before editing and avoid overwriting unrelated changes.
- Distinguish tracked repository references from local runtime data. Local data is out of scope.
- Validate Herdr config with the installed CLI and Ghostty config with its installed config output/validation path. Verify key behavior interactively where config parsing alone cannot prove event routing.
- Keep destructive actions out of automation; removing a local session requires a separate explicit confirmation.

## Follow-up after these phases

After completing and validating this scoped work, perform a fresh repository/application exploration and present a separate evidence-based proposal for additional real improvements. Do not fold speculative improvements from that follow-up into these four phases without approval.
