# Task Plan: Cheatsheet Documentation Redesign

## Task ID
cheatsheet-redesign

## Classification
Implementation

## Status
PLANNING - Awaiting Approval

## Objective
Rewrite `docs/cheatsheet/index.html` to professional documentation-style reference page with tool introductions, organized command sections, and detailed usage examples.

## Scope
- Rewrite `docs/cheatsheet/index.html` with new structure
- Keep existing `styles.css` (dark/light theme already works)
- Maintain all 18 tool sections (Zsh, Git, Tmux, etc.)
- Preserve search and navigation functionality

## Explicit Exclusions
- No changes to `data.json` or `manual.json`
- No changes to other files (only index.html)
- No new CSS frameworks or external dependencies
- No Library/Operational Map section (per user request)

## Structure Per Tool

```markdown
FERRAMENTA
├── Header (icon, name, badge, tagline)
├── Introduction (what it is, why use it, config location)
├── Quick Reference (essential commands table)
├── Keyboard Shortcuts (table by context)
├── Command Reference
│   ├── Básico (essential daily commands)
│   ├── Intermediário (common operations)
│   └── Avançado (advanced/less common)
├── Tips & Notes (tip boxes with context)
└── Example Workflows (multi-step examples)
```

## Command Card Structure

Each command will have:
- **Comando**: `gct --wip`
- **O que faz**: Commit rápido sem interação
- **Quando usar**: Durante desenvolvimento, para saves rápidos
- **Exemplo**: `gct --wip` → commit "chore: wip" automaticamente

## Implementation Microincrements

### Step 1: Create new TOOLS data structure
- Add `intro` field for each tool (2-3 sentence introduction)
- Add `configLocation` field (where config lives)
- Restructure `sections` to have `level` (basic/intermediate/advanced)
- Add `whenToUse` field for each command
- File: `docs/cheatsheet/index.html` (TOOLS array)

### Step 2: Rewrite CSS for new structure
- Add `.tool-intro` styles
- Add `.cmd-table` styles for keyboard shortcut tables
- Add `.cmd-level` section headers
- Add `.cmd-when` styles for "when to use" context
- Keep existing dark/light theme variables
- File: `docs/cheatsheet/index.html` (inline styles)

### Step 3: Update render function
- Render tool intro section
- Render keyboard shortcut tables
- Render commands grouped by level
- Render tip boxes per section
- Maintain search functionality
- File: `docs/cheatsheet/index.html` (JavaScript)

### Step 4: Test and refine
- Verify search still works
- Verify navigation works
- Test responsive layout
- Verify dark/light theme

## Evidence Required
- File modification: `docs/cheatsheet/index.html`
- Visual test: open in browser, verify layout
- Functional test: search, nav, expand/collapse

## TDD-First Gate
N/A - UI/documentation only, no executable behavior changes

## Risks
- Large file rewrite (~800+ lines of JS)
- May need iterative refinement based on visual testing

## Next Step
Awaiting user approval to begin implementation.
