---
name: qa-engineering
description: Plan and execute software quality verification independent of the implementer — derive test cases from requirements and acceptance criteria, choose test levels, write unit/integration/e2e tests, run exploratory and negative testing, find regressions, and report reproducible defects with evidence. Use when acceptance criteria need to be verified, a feature or fix needs a test strategy, coverage of a risky area is thin, a regression or flaky test must be investigated, or a UI/API must be checked in a real browser or client.
---

# QA engineering

QA's product is trustworthy evidence that the requirements hold, and reproducible reports where they do not. Implementation tests are written test-first by the implementer (`tdd`); QA independently verifies, widens and attacks. Pair with `playwright-cli` for browser work, `break-ui` for hostile data, `security-engineering` for abuse cases.

## Procedure

1. **Build the test basis.** Requirements/acceptance criteria, the diff, the implementation report, the risk list. Make a table: criterion → test level → test (existing or new) → result. Every acceptance criterion must have at least one executable check; missing ones are gaps you report.
2. **Pick the lowest level that can prove it.** Unit for pure rules and edge arithmetic; integration/API for authorization, persistence, transactions and contracts (real database, no mocks of what you own); e2e only for critical user journeys and cross-layer wiring (login, create → see result, payment, admin action). Do not duplicate one behavior at three levels.
3. **Design cases with technique, not hunches.** Equivalence classes and boundaries (0, 1, max, max+1, empty, whitespace, unicode, very long), state transitions (every status → every action, including illegal ones), decision tables for rule combinations, permission matrix (role × action × own/other's object × tenant), idempotency/retry/concurrency, time (timezones, DST, month ends), failure injection (dependency down, timeout, partial write).
4. **Write the tests.** Deterministic, independent, order-free; arrange via factories/synthetic data; assert observable behavior and the failure reason, not implementation; one reason to fail per test; names describe the rule. No `sleep` — wait on conditions. No real credentials or customer data.
5. **Exploratory pass** (time-boxed, 20–30 minutes for a feature): run it like a hostile or confused user — back button, double click, refresh mid-submit, two tabs, slow network, keyboard only, small screen, pasted junk. Note anything surprising even if no requirement covers it.
6. **Regressions.** Run the affected suite and the neighbors found through `graph-investigation` (callers, shared components); then the full suite when the change is cross-cutting. Compare against the baseline on the base branch to separate new failures from existing ones.
7. **Flaky tests.** Reproduce with repetition (`--repeat-each`/loop), find the nondeterminism (time, order, shared state, network, animation), fix the cause; never mask with retries or longer waits.
8. **Defect reports** (to the responsible engineer through the orchestrator): title, requirement/criterion violated, exact steps, expected vs actual, evidence (command output, response, screenshot/trace path), environment/commit, severity (blocks acceptance or not). One defect per report; no speculation presented as fact — mark hypotheses.

## Browser verification (UI work)

Drive the running app with `playwright-cli`; capture screenshots at 390/768/1280 px for each key state, console errors, failed requests and Tab-order focus; check the acceptance criteria literally. For visual quality hand off to `unslop`/`review-animations`; for hostile data use `break-ui`; for layout stability `fix-layout-shift`.

## Verdict

Report: criteria verified (n/n) with the test or step that proves each, criteria not verifiable and why, defects found (blocking / non-blocking), commands run with real results, residual risk. Never report a pass you did not execute.
