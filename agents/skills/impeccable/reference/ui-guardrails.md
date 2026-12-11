# UI guardrails and library picks (consolidated from design-taste-frontend and pick-ui-library)

Use with `craft`, `critique` and `audit`. These are hard checks, not style opinions.

## Layout discipline
- Hero fits the first viewport: headline ≤ 2 lines on desktop, subtext ≤ 20 words, CTAs visible without scroll. Max 4 text elements (eyebrow optional, headline, subtext, CTAs). No taglines, trust strips or pricing teasers inside the hero; logo walls go below it.
- Navigation renders on one line at 1024px and stays ≤ 80px tall.
- A grid has exactly as many cells as content. No empty cells; vary composition (no more than 2 image/text zigzag sections in a row; one layout family per section type).
- Eyebrows: at most 1 per 3 sections. No "big headline left + small paragraph right" section headers by default.
- Declare the `< 768px` fallback of every multi-column layout in the same component.

## Performance and accessibility
- Animate only `transform` and `opacity`; `will-change` sparingly. Anything beyond trivial motion honors `prefers-reduced-motion` (loops, parallax, scroll-hijack collapse to static).
- Design light and dark from the start with one token strategy; respect `prefers-color-scheme`; keep WCAG AA (AAA for body text).
- Targets: LCP < 2.5s (preload the hero image), INP < 200ms, CLS < 0.1 (reserve space for images, fonts, embeds). Check before calling a page done.
- Grain/noise only on fixed `pointer-events-none` layers, never on scrolling containers. Lazy-load what is not above the fold.
- z-index only for systemic layers (sticky nav, modal, overlay); keep the scale in one constants file.
- Never import a library that is not in `package.json`; state the install command first.

## Library picks (check what the project already uses first; do not present menus)
| Task | Pick |
|---|---|
| Accessible unstyled primitives (dialog, popover, menu, select) | base-ui |
| Command palette | cmdk |
| Toasts | Sonner |
| OTP / code input | input-otp |
| Springs, layout and exit animation, gestures | motion (plain CSS for simple hover/fade) |
| Animated numbers | NumberFlow |
| Charts: live streaming / everything else | Liveline / recharts |
| Drag and drop | dnd kit |
| Long lists and tables | Virtuoso |
| Shared client state | zustand |
| Conditional classes / typed variants | clsx / cva |
| Theme switching without flash | next-themes |
| Syntax highlighting / OG images | shiki / Satori |

Typical mismatches: hand-built toast or dropdown with manual focus handling, 1,000+ rows rendered directly, number animated by re-rendering text, `useState` prop webs for shared state.
