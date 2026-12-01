# AGENTS.md

Dependency-free vanilla JS guiñote game (Spanish UI). `README.md` holds the rules
and file map; this file is the workflow. Durable technical decisions and recurring
gotchas live in `MEMORY.md`.

## Commands

- Run: open `index.html` directly (`file://` support is intentional; no build/server/deps).
- Check: `npm test` (or `node tests/validation.js`): 80 seeded AI-vs-AI matches; must end with `OK ...`.
- Bench: `npm run bench [pares]` (or `node tests/ai-levels.js`): seeded experto-vs-normal
  head-to-head; each deal is played twice so the reparto never favours a side.
- `package.json` holds only those two scripts and declares no dependencies. No linter,
  formatter or CI. Don't add tooling unless asked.

## Architecture (easy to break)

- `index.html` loads classic scripts in order: `cards → scoring → rules → ai → game → coach → renderer → sound → ui`.
  Do not use ES modules or reorder; register any new script in `index.html`.
- Every file is an IIFE extending `window.Guinote`: `(function (G) { ... })(window.Guinote = window.Guinote || {})`.
- `cards/scoring/rules/ai/game/coach` must stay DOM-free; `renderer/sound/ui` need the DOM and `ui.js` boots itself.
- `tests/validation.js` loads the six engine files into a Node `vm` fake-window context.
  `require("js/game.js")` fails; copy lines 6–22 of the test for focused Node checks.

## Engine contracts

- Phases: `idle → playing → trickEnd → playing`, then `handEnd` or `matchEnd`.
  After `handEnd`, call `nextHand()`.
- The fourth card sets `trickEnd`; call `completeTrick()` to score, draw, and reset
  (or finish the hand). UI/AI loops depend on this sequence.
- Turns are `(id + 1) % 4`. Team 0 = human + Nuria (0, 2); team 1 = Bruno + Carla (1, 3);
  `partnerId` is `(id + 2) % 4`.
- Keep the invariants the suite enforces: 40 cards accounted for, 6 per player after
  a deal, 10 tricks per hand, 130 points per hand.
- Seed games with `new Game({ rng: mulberry32(seed) })`; don't rely on global randomness.
- Add focused rule cases as assertions in `tests/validation.js` (no test filter);
  card IDs look like `"oros-1"`.
- Product rules: 120 card points + 10 for the last trick, 65–65 decided by the last
  trick, first to 5 stones. No cantes or seven-of-trumps exchange (see `README.md`).
- The AI may use only its own hand plus public info: played cards, visible trump,
  hand/stock counts, and revealed voids. Never read opponents' hands or hidden stock.

## Conventions

- 2-space indent, double quotes, semicolons, `"use strict"` in the IIFE; keep section banners.
- Keep Spanish domain terms/UI copy (`oros`, `arrastre`, `montar`, `fallar`, `baza`, `piedra`);
  rule-mode strings such as `assist-partner`/`free-void` are consumed by UI and AI.
- Renderer builds HTML strings with delegated `data-card-id`/`data-action` listeners; follow it.
- CSS uses `:root` variables and media queries; preserve the animation toggle and
  `prefers-reduced-motion` behavior.
- UI/CSS changes need a manual browser check at desktop and narrow widths.

## Project memory

- Read `MEMORY.md` before non-trivial changes, and update it only with verified,
  durable decisions or fixes for recurring problems. Task state belongs in the
  issue or plan, not there.
