# AGENTS.md

Dependency-free vanilla JS guiñote game (Spanish UI). `README.md` holds the quick
start and file map, `docs/manual.md` the rules; this file is the workflow. Durable
technical decisions and recurring gotchas live in `MEMORY.md`.

## Commands

- Run local: open `index.html` directly (`file://` support is intentional; no build and no
  server needed for the local table).
- Run online: `npm install` once (`ws` for the server, plus dev-only ESLint) and `npm start`
  (defaults to `http://localhost:8787`; `PORT=3000`, `HOST=127.0.0.1` to listen locally only).
- Check: `npm test`: `tests/layout.js` (cascade order and the two score blocks) and then
  `tests/validation.js` (80 seeded AI-vs-AI matches); both must end with `OK ...`.
- Server check: `npm run test:server` (or `node tests/server.js`): rooms, per-seat filtering,
  reconnect, kick, late join, AFK takeover, the heartbeat, the per-IP cap, rate limits, a full
  hand, one real WebSocket flow and the security headers.
- UI smoke: `npm run test:ui` (or `node tests/ui.js`): boots the real page in headless Chrome,
  checks the six card buttons, the options sheet, focus return, persistence, a clean console and
  the online flow (create, second human joins, both play, reload rejoins the seat);
  needs `npm install` and Chrome (`CHROME_PATH` when it is not in a known place).
- Container: `docker build -t guinote .` then `docker run -p 8787:8787 guinote`; the deploy notes
  (proxy with the `/ws` upgrade, TLS, `ALLOWED_ORIGINS`, limits) live in `docs/deploy.md`.
- Bench: `npm run bench [pares]` (or `node tests/ai-levels.js`): seeded experto-vs-normal
  head-to-head; each deal is played twice so the reparto never favours a side. It fails if the
  expert drops below 85 % or does not beat normal on stones.
- Lint: `npm run lint` (or `npx eslint .`), before finishing a change: `eslint.config.js` is the
  only config. It wires ESLint's recommended rules plus `eqeqeq`, `no-var`, `prefer-const` and a
  tightened `no-unused-vars`; **no formatting rules**, because the files keep hand-aligned literals
  and section banners. The globals per folder carry the architecture: `src/engine/` only gets ES plus
  `window`, so `no-undef` fails the moment the engine reaches for `document` or `localStorage`;
  `src/shared`, `src/net` and `src/ui` get the browser globals; `server.js`, `server/`, `tools/` and
  `tests/` get Node's. A rule that reports dead code is fixed in the code, not disabled inline.
- `package.json` keeps those scripts; `eslint`, `@eslint/js` and `globals` are dev-only and never
  reach the browser or the server (`ws` is still the only runtime dependency). No formatter and no
  build step; GitHub Actions runs lint, the engine, server and UI suites and the bench on Node 22
  and 24 for pushes to `main` and pull requests. Don't add more tooling unless asked.

## Architecture (easy to break)

- `index.html` loads classic scripts in order: engine (`cards → scoring → rules → ai → game → coach`),
  then `shared/dom → ui/card-art → ui/sheet → ui/options → ui/renderer → ui/renderer-table →
  ui/renderer-panels → ui/renderer-overlays → ui/sound`, then `net/net → net/lobby`, then
  `ui/ui → ui/ui-turns → ui/ui-online → ui/ui-boot`. Do not use ES modules or reorder; register any
  new script in `index.html`.
- Every browser file is an IIFE extending `window.Guinote`: `(function (G) { ... })(window.Guinote = window.Guinote || {})`.
  `server.js` and `server/*.js` are CommonJS for Node: `tools/load-engine.js` is the single list of
  engine files and evaluates them in a `vm` context, so the server and both test suites reuse the
  exact rules, deal and AI. Never duplicate that list.
- Layers: `src/engine/` must stay DOM-free; `src/ui/` needs the DOM; `src/net/` needs a browser but
  no DOM at load time; `src/shared/` holds browser helpers used by more than one interface module.
  `Renderer` keeps its class in `ui/renderer.js`; the table, panels and overlays add their methods
  from `ui/renderer-*.js` through `Object.assign`. `UI` follows the same split: `ui/ui.js` holds the
  class and boots nothing, `ui-turns.js` adds the match loop, `ui-online.js` the server bridge and
  `ui-boot.js` creates `Guinote.app` last.
- `tests/validation.js` loads the engine through `tools/load-engine.js`.
  `require("src/engine/game.js")` fails; copy lines 6–8 of the test for focused Node checks.

## Engine contracts

- Phases: `idle → playing → trickEnd → canteEnd → playing`, then `handEnd` or
  `matchEnd`. Mesa skips `canteEnd`. After `handEnd`, call `nextHand()`.
- The fourth card sets `trickEnd`: the classic seven exchange happens there, before
  drawing. `completeTrick()` scores and draws; in classic it opens `canteEnd`, and
  `closeTrick()` resumes only after the cante window. UI/AI loops must handle both.
- Turns are `(id + 1) % 4`. Team 0 = human + Nuria (0, 2); team 1 = Bruno + Carla (1, 3);
  `partnerId` is `(id + 2) % 4`. The next hand is dealt by the last trick winner and
  the player to his right leads; the first hand keeps dealer 3 so the human leads.
- Keep the invariants the suite enforces: 40 cards accounted for, 6 per player after
  a deal, 10 tricks per hand, 130 points per hand in mesa and 130 + cantes in classic.
- Seed games with `new Game({ rng: mulberry32(seed) })`; don't rely on global randomness.
- Add focused rule cases as assertions in `tests/validation.js` (no test filter);
  card IDs look like `"oros-1"`.
- Product rules: 120 card points + 10 for the last trick, 65–65 decided by the last
  trick, first to the configured stones (default 5, minimum 3). The classic variant
  adds Rey+Sota cantes (40 trump, 20 each other suit, one per won trick, after the
  draw) and an optional value-card seven exchange; mesa has neither (see `docs/manual.md`).
- The AI may use only its own hand plus public info: played cards, visible trump,
  hand/stock counts, and revealed voids. Never read opponents' hands or hidden stock.
- The online server is the only authority: it deals, validates and decides. `server/view.js`
  rotates ids and teams to the viewer's seat (viewer = 0 and team 0) and drops every foreign
  hand, hidden draw and token. `Game.fromView` rebuilds a real `Game` from that partial view
  (foreign hands and the stock become `null` placeholders) and shares `Game.hydrate` with the
  save path; never put names inside the `v: 1` save or send hidden cards to a client.

## Conventions

- Commits use Conventional Commits in English, with no AI attribution or
  `Co-Authored-By`; keep tests and docs in the same commit as the behavior.
- Branch names are English kebab-case with a Conventional prefix
  (`feat/online-weight-and-cache`), matching the commit type.
- 2-space indent, double quotes, semicolons, `"use strict"` in the IIFE; keep section banners.
- Keep Spanish domain terms/UI copy (`oros`, `arrastre`, `montar`, `fallar`, `baza`, `piedra`);
  the persisted strings are frozen too (option values, `v: 1` save keys, card ids and asset names),
  `sungCantes` keeps its number list and `sungCanteSuits` adds the optional suit list,
  so code identifiers are English while those literals stay as shipped.
- Rule-mode strings (`free`, `assist-partner`, `follow-suit`, `overtake`, `trump`, `free-void`) are
  consumed by UI and AI; change them in one commit with their consumers.
- Online code lives in CommonJS under `server/`; the browser side only adds `src/net/net.js` and
  `src/net/lobby.js`. Protocol messages are `{t: ...}` objects; `Room` talks to sockets through
  `send(msg)` and `server/session.js` serializes them to JSON. `server.js` owns the heartbeat, the
  per-IP cap and the limits; a connected human who does not act for `afkMs` (45 s) is marked AFK
  and the AI plays that seat until they act or reconnect (`Room.pump`/`awaitHuman`).
- Renderer builds HTML strings with delegated `data-card-id`/`data-action` listeners; follow it.
- The security headers carry a strict CSP without `unsafe-inline`: markup must have no `style`
  attributes. Animation variables go through `element.style` (CSSOM) or static CSS
  (`nth-child`), never through generated `style="..."`.
- CSS is split by area (`base`, `layout`, `table`, `panels`, `overlays`, `responsive`) and the links
  in `index.html` are the cascade order; `responsive.css` loads last. It uses `:root` variables and
  media queries; preserve the animation toggle and `prefers-reduced-motion` behavior.
- UI/CSS changes need `npm run test:ui` for the wiring plus a manual browser check at desktop and
  narrow widths.

## Project memory

- Read `MEMORY.md` before non-trivial changes, and update it only with verified,
  durable decisions or fixes for recurring problems. Task state belongs in the
  issue or plan, not there.
- Its "Recording rules" set a hard budget (200 lines): a new durable fact means
  merging or deleting an entry in the same edit, never growing past the cap.
