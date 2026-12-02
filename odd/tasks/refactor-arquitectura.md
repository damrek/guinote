# Refactor: architecture, folder layout and English identifiers

Objective: give the codebase explicit layer boundaries, remove duplicated helpers and
translate every code identifier to English without breaking saved games or UI copy.
Branch `refactor/architecture`. Delivery: local work-unit commits, no push or PR.
Tests: `npm test`, `npm run test:server`, `npm run bench`.

## Specs

- **S1 English identifiers.** Variables, functions, methods, classes, file names, module
  exports, DOM ids, `data-*` values, rule mode strings and internal fields are English.
  Persisted literals stay byte-identical: `localStorage` keys and option values
  (`pequena`, `grande`, `muy-grande`, `lenta`, `rapida`, `muy-rapida`, `facil`, `experto`,
  `mesa`, `clasico`), the `v: 1` save schema keys, card ids (`"oros-1"`), asset file names,
  Spanish UI copy, log messages and `docs/`.
- **S2 Layer layout.** `src/engine/` (DOM-free: cards, scoring, rules, ai, game, coach),
  `src/ui/` (renderer, sound, ui), `src/net/` (net, lobby), `src/shared/` (browser
  helpers). `index.html` loads them in dependency order; `js/` disappears; the server and
  both test loaders point at the new paths.
- **S3 Single source of truth.** One engine loader for server and tests, one HTML-escape
  helper, one `Game` clone. No duplicated field or file lists that can drift.
- **S4 Smaller modules.** `renderer.js` (1308 lines) and `ui.js` (1063) split by
  responsibility without changing behavior.
- **S5 CSS by area.** `css/styles.css` split into ordered files; several `<link>` tags,
  no `@import` (safe on `file://`), original rule order preserved.
- **S6 Behavior unchanged.** All suites pass; a manual browser check covers desktop and
  narrow widths.
- **S7 Docs follow.** `AGENTS.md`, `README.md` and `MEMORY.md` paths/names updated, in
  Spanish.

## Tasks

- T1 Layout move + loader paths — S2 — done — `bed34a3`
- T2 Shared helpers, single loader, `Game` clone — S3 — done — `65dc4f8`
- T3 English identifiers across engine, server, DOM and rule modes — S1 — done — `65dc4f8`
- T4 Split renderer and ui modules — S4 — done — `b3a02e5`
- T5 CSS split — S5 — done — `03ade29`
- T7 Independent verification fix: drawer score class — S5, S6 — done — this commit

## Log

- **L1 (request, verbatim):** «revisa el codebase, aplica mejoras en arquitectura y diseño
  de carpetas y ficheros. Aplica buenas prácticas de diseño clean code. He visto valores de
  variables en español, todo el código debería estar en inglés. Antes de realizar cambios
  hazme preguntas si lo ves necesario para preparar el plan de cambios.»
- **L2 (decisions):** scope = internal identifiers in English, persisted data untouched;
  layout = `src/` by layers; depth = structure + names + deduplication (split
  `renderer.js`/`ui.js`); CSS = split by area, docs stay Spanish.
- **L3 (evidence):** duplicated `vm` loader in `server/engine.js` and both tests (the
  bench one already omitted `coach.js`); `escapeHtml` duplicated in `renderer.js` and
  `lobby.js`; `Game` field list repeated in constructor, `cloneGame`, `toState` and
  `hydrate`; Spanish identifiers in DOM (`#tanteo`, `data-pane="animaciones"`,
  `opt-avisos`, `ico-mesa`, `lobby-entrar`), option values and engine fields
  (`arrastreAnnounced`, `cantePoints`, `sungCantes`); rule modes `montar`, `fallar`,
  `assist`, `assist-partner`, `free-partner`, `free-void`.
- **L4 (T1):** files moved with `git mv`; `index.html` groups its script tags by layer;
  `tools/load-engine.js` is the single loader; `server/engine.js` removed. `npm test`
  (OK, 80 matches) and `npm run test:server` (OK, 156 checks) pass.

- **L5 (T2+T3):** one `Game#clone()` with a drift test that walks every own field;
  `src/shared/dom.js` holds the only `escapeHtml`/`byId`; `tools/load-engine.js` is the only
  loader. Renames: `arrastre` → `stockExhausted`, `cantePoints` → `declarationPoints`,
  `sungCantes` → `declaredCalls`, `singCante`/`autoSingCante` → `declarePair`/`autoDeclarePair`,
  `availableCantes` → `availableDeclarations`, variants behind `Game.VARIANTS`, rule modes
  `overtake`/`trump`/`follow-suit`, DOM ids, `data-pane` values, scoreboard markup. Persisted
  strings untouched; `toState`/`hydrate` translate `lastHand` at the boundary (test asserts the
  frozen key survives a round trip). T2 and T3 share one commit because the rename touched every
  line the clone change touched.
- **L6 (T4):** `ui/card-art.js`, `ui/sheet.js`, `ui/options.js` (single `accepts()` validator);
  `Renderer` keeps its state and build, and `renderer-table/panels/overlays.js` add their methods
  with `Object.assign`. A headless Chrome check through the DevTools protocol clicks Rules,
  Options, the lobby sheet, the drawer, a size chip and waits for the AI: 21/21 green.
- **L7 (T5):** `css/` split in six files whose concatenation equals the old stylesheet byte for
  byte; the same headless check asserts the 520px/460px felt heights and the 62px/56px side pods,
  so `responsive.css` is proven to load last.
- **L8 (T6, regression):** the static whitelist in `server.js` still published only `js/`, so the
  online build 404'd every module. `PUBLIC_DIRS` is now `css/src/assets` and `tests/server.js`
  pins six cases: `/`, `/src/ui/ui.js`, `/css/base.css`, a card, and 404 for `server/` and
  `tests/`. Full check: 251472 engine assertions, 162 server checks, bench 75% expert, 21/21 UI.

- **L9 (verifier finding, fixed):** the `.tanteo` → `.scoreboard` rename collided with the
  top-bar `.scoreboard` that already existed, so the header lost its gap/padding and the drawer
  gained the header's border, gradient and min-width. The drawer family is now `hand-score-*`
  (`#scoreboard` id unchanged). `tests/layout.js` pins the stylesheet order, the absence of
  `@import` and that the two score blocks share no class; it runs first in `npm test`.
  `tests/validation.js` also pins the exact frozen key list of `toState()`.
  Re-verified: 19 layout checks, 251476 engine assertions, 162 server checks, 23/23 headless UI
  checks (including both score boxes at their baseline measurements).

- **L10 (delivery):** merged into `main` with a fast-forward (`git merge --ff-only
  refactor/architecture`), so the six work-unit commits stay as written. Suites re-run on
  `main`: 19 layout + 251476 engine + 162 server, all green. No remote is configured, so
  nothing was pushed.
