---
name: refactor-safe
description: Refactor without changing behavior — lock behavior with tests first, change in small reversible steps, and check the public surface did not shrink. Use when asked to refactor, rename, extract, reorganize or simplify code.
---

# Refactor safe

1. **Lock behavior**: run the affected tests; if the area has none, write characterization tests first (skill `tdd`). Record the green run with `jev-decide evidence`.
2. **Small steps**: one mechanical change per step (rename, extract, move); run tests after each; commit steps separately when possible. No behavior change and no feature in the same step.
3. **Surface check**: `node scripts/api-surface.mjs --repo . --base HEAD` lists exports/functions removed or added. For every removed name, find callers (`graph-investigation` or grep) and update them, or state the intentional breaking change.
4. **Finish**: tests green again after the last edit, then the delivery gate (`jev-decide deliver`, also run automatically at the end of the session). If tests changed to accommodate the refactor, say why: that is a behavior change until proven otherwise.
