# UI polish · Drift A ("Club")

Objective: apply the approved Drift A polish — legible type, match score in piedras, the trick as the focal point, an anchored trump, one turn cue and brass instead of neon — without changing the felt/wood/gold identity, the Spanish copy or the CSP.
Branch: `feat/ui-polish-drift-a` · Base: `cd16ea0` · Delivery: `ask-on-risk` · Test runner: `node tests/layout.js` + `node tests/validation.js` + `node tests/runner.js`

The visual reference is the approved drift board (three directions, Drift A recommended). It is directional, not pixel-final.

## Specs

**S1 — Legible type scale.** Labels 10 px, controls 11.5 px, body 13 px and section titles 17 px, all multiplied by `--text-scale`; numbers use tabular figures; control tracking drops from `.09em` to `.06em`. Decorative micro-labels (drawer kicker, stone aria, card tags) may stay smaller but never below 9 px. Existing `--text-scale` options keep working.

**S2 — One unit per number.** Each pair row keeps five stones and a quiet piedras count, but the hero number of the row is the live hand score (`#handUs`/`#handThem`, `pts mano`): it moves on every trick, while piedras only move at hand end. The foot keeps only `#stonesTarget`. "PTS" never labels both match and hand. Every surface uses the same words: `piedras` for the match, `pts mano` for the hand. `renderScore` updates every block from `game.stones`, `game.handPoints` and `game.matchTarget`.

**S3 — The trick is the focal point.** `--trick-w` grows to `clamp(72px, 7.4vw, 112px)` and the trick area to `clamp(280px, 29vw, 420px)`, keeping the four seat slots clear. The baza counter stays inside the felt and does not overlap cards; the winner keeps its gold ring for the whole `trickEnd`; losers keep the dim. Hand size stays `clamp(76px, 7.6vw, 118px)` and the hand never overflows.

**S4 — Trump anchored.** The stock/trump block in the felt's top-right corner is the persistent trump anchor: larger deck and trump card, stronger brass ring and label. It has three explicit states: mazo (no trump yet), triunfo (card or suit medallion once drawn), and arrastre (stock exhausted). The drawer keeps its own `sidebarTrump`/`trumpName` detail.

**S5 — One visual turn cue.** The active seat pod plus the hand glow carry "your turn". The status banner stays the `role="status"` live region and keeps its text, but loses the extra gold glow that duplicates the seat. Non-active seats are quieter than the active one; AI "Pensando" remains.

**S6 — Brass, not neon; usable targets.** Stacked glows are replaced by hairline borders and softer ambient shadows; `--warn` is amber and reserved for warnings, and the coach gets its own sage tone instead of the team jade. Icon buttons and chips reach 38–40 px on desktop and 42–44 px on touch. The top-bar CTA stays a normal button (prior decision: «Nueva partida» is not the only gold primary).

**S7 — Drawer hierarchy.** The drawer head stays visible while scrolling; the score rows make piedras the hero and keep «pts mano»; the running points keep their label without competing with the match. «Reiniciar» is visually destructive and separated from «Nueva mano». Every id `renderer.js` writes is preserved.

**S8 — Responsive.** At 1440, 1280, 900, 700 and 390 px there is no horizontal overflow, the hand fits, the new score strip does not collide with the brand or the actions, and touch targets stay ≥42 px at ≤700 px. `prefers-reduced-motion` and `body.no-anim` keep working.

**S9 — Checks and docs.** `npm test`, `npm run test:ui` and `npm run lint` pass. `MEMORY.md` is updated where layout facts changed (sizes, score units, turn cue); `README.md` only if a documented fact changes. No `style="…"` attribute anywhere. No Spanish copy changes except new labels quoting the existing units.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2 | inline | done | `9a8ae84` |
| T2 | S3, S4, S5, S6 | inline | done | `9a8ae84` |
| T3 | S7, S8 | inline | done | `9a8ae84` |
| T4 | S9 | inline | done | `9a8ae84` |
| T5 | S1, S3, S5, S8 | inline | done | headless review pass, see L4 |

## Log

**L1.** "build Drift A"

**L2 — design reference.** The accepted drift board: `/tmp/opencode/guinote-design-drifts.html`. Drift A keeps the current identity and fixes hierarchy, legibility and the unit collision; Drift B (dark editorial) and Drift C (printed paper) were not chosen.

**Decision — no idle welcome.** `boot()` deals a match immediately, so `phase === "idle"` never shows; the board's idle CTA is dropped as dead UI (same decision as `rediseno-mesa`).

**Decision — CTA stays neutral.** The board showed a gold «Nueva partida»; the prior accepted decision keeps it a normal top-bar button so gold stays reserved for match/turn/trump.

**Decision — score ids.** `ptsUs`/`ptsThem` are renamed to `matchUs`/`matchThem` (match stones) and new `handUs`/`handThem` carry hand points; both are internal and updated in `index.html`, `renderer.js` and `renderer-table.js`.

**Evidence — checks.** `npm test` → `OK · 247774 comprobaciones` (layout, engine, runner); `npm run test:ui` → `OK · 40 comprobaciones`, including three new score assertions (`#matchUs`/`#matchThem` are piedras, `#handUs`/`#handThem` are hand points, `#stonesTarget` follows the target); `npm run lint` clean. Headless Chrome at 1440×757, 1280×657, 900×700, 700×900, 390×844 and 360×800: `scrollWidth === innerWidth`, six-card hand, no console errors.

**Evidence — fixes found while verifying.** The first mid-game render showed the bottom trick card covering the hand at short desktop heights. The trick is now anchored between the banner and the player bar (`bottom: card-w*1.534 + 84px`), short windows scale the cards by `vh`, and the baza tag moved to the trick's top-right corner (the centered pill was clipped). The mobile action row stranded the gear on its own line, so it became a 3×2 grid; the sound popover opened off-screen from the left icon, so it now anchors left on phones.

**Evidence — a11y.** The visual match count is `aria-hidden` because the stones already announce «N de M piedras»; `#statusSr` carries «Tu turno» for assistive tech while the visible banner shows the table state; modal closes reach 42 px on touch.

**L3 — the hero froze mid-hand (2026-12-07).** User report: «el puntuaje de las parejas que está arriba no se está actualizando». Reproduced in headless Chrome: the mechanism was correct — `renderScore` painted `#matchUs`/`#matchThem` from `game.stones`, which only move at `finishHand`, so during two or three minutes of play the hero number sat at `0`. Accepted fix: S2 now makes the live hand points the hero of each pair row, keeps the quiet piedras count beside its stones and leaves only `#stonesTarget` in the foot. `tests/layout.js` pins the row order (`stonesUs` → `matchUs` → `handUs`) and that the hand points never move back to the foot. Evidence: layout 36/36, `npm test` 247774, `test:server` 298, `test:ui` 40, lint clean; headless captures at 1440/1280/900/700/390 with `scrollWidth === innerWidth` and the hero visible.

**L4 — headless review of the whole table (2026-12-07).** "En la rama actual se han hecho cambios, lanza un chrome headless y revisa toda la UI para arreglar los bugs / glitches y solapamientos que veas". A scripted Chrome pass (CDP over `--headless=new`) captured every surface at 1440×900, 1280×657, 900×700, 700×900, 390×844 and 360×800, in the three text scales, and audited the DOM for viewport overflow and box collisions. Found and fixed:

- Mobile trump/stock block (top-left) covered the partner pod and its avatar: it is now a compact chip in the free top-right corner (deck + count badge + 30 px trump card; the arrastre medallion stacks over its label). The pod gives up its team chip ≤460 px and its mini-fan ≤380 px, whose data already lives in the score strip and the pod meta.
- The baza tag sat in the trick's empty top-right corner, reading as a stray label at 1440 and covering the top card at 390: it now sits in the trick's dead centre (short windows keep the corner, where the compressed trick has no centre gap).
- Short desktop windows scrolled the page (felt `min-height:520px` over a 445–500 px body): the felt fills the real height below `max-height:700px`; `--trick-w` drops to `8.6vh` so the trick's two rows keep a gap instead of touching.
- `.status-banner` (`top:70px`, `64px` on short windows) cut the top pod's bottom edge: `top:74px` everywhere; the short-window `top:64px`/`trick top 106px` overrides are gone.
- The trick-end toast covered the player bar at ≤760 px height: it is bottom-anchored to the hand (`bottom: card-w*1.534 + 96px`) at every size.
- Every label below 9 px (S1's floor): pod chip 7–8 px, pod status 8.5, turn badge 7–7.5, stock label 8, history/log tags 7.5–8, rules credit 8.5, value-table headers 8, lobby tags 8, result labels 8, and `.score-hand small` (a `<small>` shrinking 9 px to 7.5). `tests/layout.js` now fails on any `font-size:calc()` below 9 px.
- The avatar presence dot sat inside the gold ring, over the initial: moved to the rim (`-4px`, 10 px).
- Under ~980 px the top bar wrapped its actions onto a right-aligned second row, leaving a dead band and pushing the felt out of a 700 px window: the restructured header starts at 980 px instead of 860.
- In the mobile sheets (rules, options, lobby) every pane repeated its title: the accordion header and `.pane-head` said the same words 24 px apart. `.pane-head` is now hidden inside the accordion; the header keeps the accessible name.

Known limitation, unchanged: a window under ~650 px tall cannot fit the mobile felt (fixed trick height + hand + bar), so it still scrolls. Evidence: `npm test` → layout 166 (130 new font checks) + 247774 + 714; `npm run test:ui` → 40; `npm run lint` clean; the audit reported `scrollWidth === innerWidth`, `scrollHeight === innerHeight` and no sub-9 px label at every captured size, and the remaining box intersections are the transparent trick corridor and the toast over the resolved trick.

Combined-branch review (2026-12-09, on `feat/ui-polish-combined`): the stale gold
`.status-banner[data-tone="warn"]` border rule in `css/table.css` was deleted, so the
amber `--warn` border S6 reserves for warnings now takes effect — the later gold rule
had been overriding it in the cascade.
