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

- T1 Layout move + loader paths — S2 — done — commit `refactor: split the codebase into engine, ui, net and shared layers`
- T2 Shared helpers, single loader, `Game` clone — S3 — pending
- T3 English identifiers across engine, server, DOM and rule modes — S1 — pending
- T4 Split renderer and ui modules — S4 — pending
- T5 CSS split — S5 — pending
- T6 Docs + full verification — S6, S7 — pending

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
