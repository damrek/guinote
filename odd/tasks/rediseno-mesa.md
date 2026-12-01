# Rediseño de la mesa

Objective: turn the felt into the full-screen canvas, move the reference data into a drawer, enlarge cards and the trick, and fix the mobile information loss.
Branch: `feat/rediseno-mesa` · Delivery: `ask-on-risk` · Test runner: `node tests/validation.js`

## Specs

**S1 — La mesa ocupa la pantalla.** «Reorganizar la mesa (recomendado)». The felt grows to the full width and to the available viewport height (`100dvh` minus the top bar) instead of a fixed 560–830 px cap with a 338 px sidebar column. The column disappears; `main.layout` holds only the table, and the top bar is the only chrome above the felt. (The idle call to action was dropped: `boot()` deals a match immediately, so `idle` never shows; the top bar keeps «Nueva partida» as a normal button.)

**S2 — Panel de la partida en cajón.** «Mesa a pantalla completa, mano fija y paneles en cajón». All reference data moves into a right drawer (`#sidebar`) opened from a top-bar button (`#btnPanel`), closed by its own button, the scrim and `Escape`. Opening moves focus to the close button; closing returns focus to the toggle. The drawer keeps every id `renderer.js` writes (`sidebarTrump`, `trumpName`, `phaseText`, `phaseChip`, `tableMeta`, `tanteo`, `history`, `log`, `seedValue`, `handNoChip`, `trickCountChip`). Visible duplication goes away: one panel «Partida» (trump, phase, meta, tanteo, seed, replay) and one «Bazas y registro» (history + log). The drawer is hidden from assistive tech and from the tab order while closed, and it is not a modal: turns keep running behind it.

**S3 — Escala.** «Manos más grandes con las acciones contextuales dentro del bloque del jugador». Hand cards grow to `clamp(76px, 7.6vw, 118px)` and trick cards to `clamp(64px, 6.6vw, 96px)`, both scaled by `--card-scale`. The trick area grows with them (`clamp(260px, 27vw, 380px)` wide). Sizes elsewhere stay driven by `--text-scale`; card art fonts stay fixed (as documented).

**S4 — Jerarquía y controles.** «Nueva partida» stops being the only gold primary button: it becomes a normal top-bar button. «Nueva mano» and «Reiniciar» move into the drawer actions. The hand tools (triunfo side, cantes) sit inside a `.hand-head` row next to the player pod instead of floating right of a centred hand, and keep their ids and `data-action` delegation. The turn state is not repeated: the banner keeps the table state, the player bar keeps the instruction.

**S5 — Móvil.** «Mesa a `100dvh`, mano anclada abajo, marcador en tira fina y paneles en cajón». At ≤700 px the top bar collapses to brand + score strip + actions, the felt fills the rest, the hand stays anchored, cards keep their aspect ratio and never overflow, the drawer becomes a full-width sheet, and the coach panel docks above the hand. Chips and buttons get ≥36 px touch targets.

**S6 — Accesibilidad.** «Las piedras ganadas son solo color». Stone dots expose their count: the containers get `role="img"` and an `aria-label` (`N de M piedras`) refreshed on every score render. Focus, `aria-expanded`/`aria-controls`, `aria-live` regions, the animation toggle and `body.no-anim` keep working.

**S7 — Sin cambios en el motor.** The classic script order in `index.html` and the dependency order in `tests/validation.js` stay untouched. `npm test` must keep ending with `OK`. `README.md` and `MEMORY.md` are updated where the layout facts changed (drawer, sizes, coach panel location, a11y score).

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2 | inline | done | `5433175` |
| T2 | S3, S4, S5 | inline | done | `5433175` |
| T3 | S6 | inline | done | `5433175` |
| T4 | S7 | inline | done | — |

## Log

**L1.** «puedes explorar el diseño actual y proponer mejoras o nuevos diseños? Hazme todas las preguntas necesarias antes de modificar o crear algo»

**L2.** «implementa los cambios»

**Decision — scope.** L2 accepts the recommended option of the proposal: reorganize the table (level 2), keep the felt/wood/gold palette and the PNG deck, and take the mobile to a full-screen table with the panels in a drawer. No new visual identity.

**Decision — no idle call to action.** `boot()` always deals a match, so `phase === "idle"` is never visible; a start card on the felt would be dead UI. It was dropped and the top bar keeps «Nueva partida» as a normal button.

**Evidence — implementation.** `node tests/validation.js` → `OK · 252581 comprobaciones` (engine untouched). Real renders with headless Chrome at 1440, 1280, 900, 768, 700, 390 and 360 px: no horizontal overflow (`scrollWidth === innerWidth`); hand cards 118px at 1440 and 6 cards fit at 360 with flex shrink. Drawer probe (open → Escape → reopen → close button → action button): `aria-hidden`/`aria-expanded` flip correctly, focus lands on `#panelClose` and returns to `#btnPanel`, the scrim follows, and «Nueva mano» closes the panel. A full auto-played hand ended in `handEnd` with 10 tricks, 10 history entries, 55 log entries and the result modal open, with no console errors.

**Decision — coach placement.** The coach left the sidebar, so it floats: top-left above 1100px; between 701 and 1100px it rises from the hand (centred, clear of the two side pods); at 700px or less it is a full-width strip above the hand. On short phones it can cover the player's own last card, never the opponents' cards or the banner.

**Evidence — verification.** Independent verifier over `59c4d48..HEAD`: S1, S3, S4 PASS; engine diff empty; script order identical; `node tests/validation.js` OK; no missing or duplicated ids; drawer geometry and aria correct. Two blockers, both fixed in `0815b1e`:
- B1 focus: a drawer action opened a confirm whose `lastFocus` was the drawer button, then the drawer hid; cancelling dropped focus to `<body>`. The drawer now closes first (capture listener), so the modal stores `#btnPanel`.
- B2 touch targets at ≤700px: `.hand-chip` 34px and `.tiny-link` 17px. Both 38px now; measured at 390: chip 38, replay 38, clear 38, close 38, actions 42.

Re-verified after the fix: confirm opened from the drawer → cancel / confirm / Escape all land focus on `#btnPanel`; drawer open/close/Escape/aria unchanged; a full auto-played hand still ends in `handEnd` with the result modal; `npm test` OK · 252581.
