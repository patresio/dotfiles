---
name: frontend-engineering
description: Build and review frontend features to professional standard — design-system consistency, accessibility, responsive layout, typography and color, forms and validation, data-heavy screens, loading/empty/error states, component composition, interaction and visual performance — validated in a real browser, not only by a successful build. Use when implementing or changing any UI (pages, components, forms, dashboards, admin screens), when a screen looks generic or inconsistent, or when a frontend change must be validated visually. It routes to impeccable, unslop, emil-design-eng, animate, mobile-native and playwright-cli.
---

# Frontend engineering

A green build proves the code compiles, not that the screen is right. Done = the rendered result meets the requirements, the project's design conventions, accessibility and the responsive range, shown in a real browser.

## Which skill when (load only what the task needs)

| Need | Skill |
|---|---|
| Direction, layout, hierarchy, new screen, design system, DESIGN.md | `impeccable` |
| UI already built and looks generic/AI-made; visual redline pass | `unslop` |
| Microinteraction, press/hover states, popovers, transitions | `emil-design-eng` |
| New animation / motion decisions | `animate` (+ `animation-performance`, `review-animations`) |
| Content that breaks with real data (long names, empty, huge) | `break-ui` |
| Content jumps while loading or updating | `fix-layout-shift` |
| Several visual options to choose from | `prototype` |
| Phone feel, notch, touch, PWA | `mobile-native` |
| Capture a design correction as a lasting rule | `learn-taste` |
| Drive/inspect the page, screenshots, console | `playwright-cli` |

`impeccable` and `unslop` are complementary, not duplicates: impeccable *makes* design decisions, unslop *removes* generic tells from what exists. Do not load all of them at once.

## Procedure

1. **Read the project's design truth first**: `DESIGN.md`/design tokens, the Tailwind/theme config, existing components and the UI library in use (shadcn/Radix/MUI/…), the UI spec in the requirements. Reuse components and tokens; never impose a global identity on a project that already has one. When the project has none and the work is a new product surface, establish a small one (tokens + type scale + spacing + color roles) and write it to `DESIGN.md`; reference it from the Second Brain when the project has one.
2. **Design the states before the pixels** for each screen: loading (skeleton shaped like the content), empty (says what to do next), error (recoverable, specific, retry), partial, success, disabled, long/short/non-Latin data, permission denied.
3. **Compose, don't copy**: small components with a clear props contract; server/data concerns out of presentational components; variants via props/tokens, not duplicated markup. Prefer the platform (semantic HTML, native `<dialog>`, `<details>`, form controls) before a library.
4. **Forms**: visible labels, correct `type`/`inputmode`/`autocomplete`, validation on blur and submit with messages tied to fields (`aria-describedby`), preserved input on error, disabled-while-submitting without layout shift, server errors mapped to fields, success feedback, keyboard submit. Money/date/phone formats follow the locale of the product (pt-BR default for Brazilian projects).
5. **Data-heavy UI**: aligned numeric columns (tabular figures), sticky headers, sort/filter/pagination state in the URL, row actions reachable by keyboard, truncation with tooltip, virtualization only past ~500 rows, never an unbounded fetch.
6. **Accessibility (WCAG 2.2 AA)**: one `h1`, landmarks, real buttons/links, visible focus ring, full keyboard operation, contrast ≥ 4.5:1 text / 3:1 UI, target size ≥ 24px (44px touch), alt text/labels, no color-only meaning, `prefers-reduced-motion` respected, live regions for async status, correct dialog focus trap/return.
7. **Responsive**: design mobile-first; check 360, 768, 1280 and 1920px; no horizontal scroll; touch targets; text never below 14px body; tables become cards or scroll containers deliberately.
8. **Typography/color/spacing**: one type scale, ≤ 2 families, 4/8px spacing grid, neutral ramp + one accent with semantic colors for status; dark mode only if the project supports it, then test both.
9. **Visual performance**: images sized and lazy (`width`/`height` set), fonts with `font-display` and preload for the critical one, no layout shift, animate only `transform`/`opacity`, avoid huge client bundles for static content.

## Validate in the browser (required for visual work)

1. Start the app (project's dev command) and drive it with `playwright-cli`.
2. Screenshot each changed screen at 390, 768 and 1280 px, in each key state (empty, loaded, error). Look at them: hierarchy, alignment, spacing, truncation, contrast, focus ring via Tab, console errors.
3. Compare against the requirement/UI spec and against neighboring screens for consistency. List defects, fix, re-capture. Keep screenshots out of the repository unless the project documents them.
4. Run the project's component/e2e tests and an accessibility pass (axe via Playwright when available) and report real results.

## Optional component source: React Bits

Only when the project uses React and a distinctive animated/visual component is justified: use the shadcn registry (`@react-bits`, free registry) through the shadcn CLI/MCP in *that project*, never globally. Check the project's `components.json`, Tailwind/React versions and license fit first; add one component at a time, adapt it to the project's tokens, and respect `prefers-reduced-motion`. Paid React Bits Pro needs explicit owner authorization.

## Do not

Call a task done on a successful build; add a UI library next to an existing one; hard-code colors/sizes outside tokens; ship emoji-as-icons, gradient text, glow, pulsing badges or other generic tells (`unslop`); hide errors behind spinners; remove focus outlines; leave default-lorem copy.
