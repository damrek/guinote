# MEMORY.md

Durable, verified project memory for AI agents: contracts, traps and rationale.
Never task state.

## Recording rules

- Hard budget: **200 lines / ~14 KB**. Reaching it means merging or removing an entry
  before adding one; this file is rewritten, never appended forever.
- Write only what the code cannot say: invariants, traps, rationale, contracts.
  Detail already explained by `docs/manual.md` or `README.md` becomes a pointer.
- One topic, one entry: merge into the existing bullet instead of adding a near
  duplicate, drop superseded facts, and never record history (git log has it).

## Product decisions

- One human (id 0, bottom) plus three AI: 0 = human + Nuria, 1 = Bruno + Carla. Each
  hand win is one stone; `Game.matchTargetOf` sets the target (default 5, min 3, max
  20) from Options or the room, and only a new match applies it.
- `mesa` (default) keeps the 130-point hand contract: 120 card points plus 10 for
  the last trick, no cantes, no seven-of-trumps exchange; a 65–65 tie goes to the
  last trick's winner. Values, strength and arrastre live in `docs/manual.md`.
- `clasico` (`Game.variant`) adds Rey+Sota cantes (40 trump, 20 each non-trump suit;
  one per won trick, after the draw) and the optional seven exchange; a hand is 130 +
  `cantePoints` (max 100). The human uses the chips, the AI sings 40 first and the
  partner sings if the human passes. Never move cantes or the exchange into `mesa`.

## Engine internals

- Phases `idle → playing → trickEnd → canteEnd → playing`, then `handEnd`/`matchEnd`
  (`nextHand()`); mesa skips `canteEnd`. `G.MatchRunner.nextStep/applyStep` drives every
  phase (ui-turns, rooms pump, ai rollout); active seats, decider and pacing stay in the caller.
- A deal gives 6 cards each, 15 hidden stock and 1 visible trump drawn last
  (`stockRemaining` counts it). `accountedCards()` = hands + hidden stock +
  undrawn trump + `played` must always be 40; the last trick (`tricksPlayed === 9`)
  adds 10 points, and a hand ends only after drawing, when every hand is empty.
  `nextHand()` is a no-op when `matchOver`, and `dealNewHand()` subtracts its
  `handPoints` so an abandoned hand cannot contaminate the score.
- Seeds: the UI path always has a numeric `seed` and each hand deals through
  `dealRng(handNumber)` = `mulberry32(mixSeed(seed, handNumber))`, so a seed plus hand
  number reproduces the layout (never deal from `this.rng`: «Repetir mano» breaks).
  `new Game({ rng })` (tests) deals from that rng and keeps `seed` null; `newMatch({ seed })`
  pins, `{ seed: null }` redraws, omitting the key keeps the constructor seed.
  `replayHand()` re-deals from the seed and reverts its points while `playing` or `trickEnd`.
- Classic: `declarePair(0, points, suit)` is validated by `availableDeclarations(0)`
  (`{points, suit}`, `canteEnd` only, winning team, one per trick); the seven is
  swapped in `trickEnd` before the draw. `declaredCalls` is per team, resets each
  hand and travels in `toState()` as `sungCantes` (points) + `sungCanteSuits`;
  `Game#clone()` copies it. Old saves derive it from `cantePoints`.

## AI behavior

- `AI.choose(player)` is the only entry point and only returns cards from
  `Rules.legalCards`; its context is public information only: own hand, `played`,
  visible trump, hand/stock sizes and `player.voids` (recorded only when a player
  discards off-suit during arrastre). `unseenCards()` = `FULL_DECK` minus own hand,
  played cards and undrawn trump; never peek at hands or hidden stock.
- `player.aiLevel` is `facil | normal | experto` (default `normal`). `experto`
  samples `MC_SAMPLES` worlds (hand sizes and `voids` only), plays each candidate
  and rolls out with `fastPolicy` on a `cloneGame()`, so the real game is never
  mutated; the seeded bench plays each deal twice so the reparto favours no side.
- `AI.rankCards(player)` sorts legal cards by heuristic score without noise or rng,
  and `src/engine/coach.js` (`G.Coach.advise`) explains the human's play with it. It is
  DOM-free, never mutates and never consumes rng (asserted), and states only
  provable facts: who wins with each card, points at stake, partner was winning.

## UI and validation

- `ui/renderer.js` caches every `index.html` id in `renderer.el` (a new node needs markup
  plus a cache entry; panels live in the `#sidebar` drawer but are still written by
  id), builds HTML strings and delegates `data-card-id` / `data-action` clicks; the
  table, panels and overlays are `Object.assign`ed parts in `ui/renderer-*.js`.
- Reglas, Opciones and Sala share `.sheet`: `.sheet-bar` (title + the only close
  button), `.sheet-main` = `.sheet-rail` (`.sheet-nav` + `.sheet-nav-foot`) +
  `.sheet-body` (`.sheet-pane`). `G.SheetUI` (`initSheet`/`selectSheetPane`, called by
  `lobby.js#showSection`) owns the one-open-pane state and the
  `aria-current`/`aria-expanded` pair; a sheet always shows exactly one pane and clicking
  the open section never collapses it. There is no footer button (×, Escape or the scrim
  close it), so do not add `#rulesClose`/`#optionsClose`/`#lobbyClose` back. Nav buttons
  wrap an `svg.sheet-nav-ico` (`<use href="#ico-…">`) plus `.sheet-nav-main`; the symbols
  use `currentColor`, so state needs a color rule, never a second icon.
- Under 760px the sheet becomes an accordion without markup duplication:
  `.sheet-main`/`.sheet-rail`/`.sheet-nav`/`.sheet-body` turn `display:contents` and
  `:nth-child` interleaves header `2k-1` with pane `2k` (nav foot `999`), so nav
  items and panes must keep the same DOM order.
- The layout is a full-height flex chain (`body` → `main.layout` → `.table-column` →
  `.table-frame` → `.felt`), so the felt takes what the top bar leaves; `.felt`
  keeps `min-height:520px` (460 on phones, 470 below `max-height:700px`) and the page
  scrolls only under ~650px of height. The top bar restructures at ≤980px (brand +
  actions, then a full-width scoreboard) because the fixed-width scoreboard plus the
  actions cannot share one row under that width and the natural wrap left a dead band.
- The drawer (`#sidebar`, `#btnPanel`, `#panelClose`, `#drawerScrim`) is driven by
  `ui.js` (`bindDrawer`/`setDrawer`): `.open`, `aria-hidden`, `aria-expanded`, focus to
  the close button and back, Escape only with no overlay open; it is not a modal, so AI
  turns keep running behind it.
- Headless Chrome checks live in `tests/ui.js` (`npm run test:ui`): throwaway profile, kill the
  real Chrome binary (the wrapper leaves it alive), delete the profile, leave no server running.
- Cards: `--card-w` `clamp(76px,7.6vw,118px)` and `--trick-w` `clamp(72px,7.4vw,112px)`,
  both ×`--card-scale`; ≤700px and short desktop (`max-height:860px`, `vh`) override both
  (`8.6vh` for `--trick-w`: two trick rows must fit the corridor, or the top and bottom
  cards touch). The trick spans banner→player bar (`bottom: card-w*1.534 + 84px`), so its
  bottom card never covers the hand. The baza tag (`#trickCenter`) sits in the trick's
  dead centre, where the four slots never reach it; short windows (`max-height:860px`)
  move it to the free top-right corner. The toast is bottom-anchored above the player bar
  (`bottom: card-w*1.534 + 96px`), never over the turn cue. `.hand .card` needs
  `flex:0 1 var(--card-w); min-width:0` (the img keeps 208/319) or the hand overflows.
  Faces are `assets/cards/<suit>-<rank>.png` (208×319, back `back.png`) via
  `renderer.cardFaceHTML`; SVG suit symbols serve chips, medallions and panels. `.card`
  uses `aspect-ratio:208/319` and hand height calcs `--card-w * 1.534`. Panels have no
  padding; rows add it.
- `#handTools` (in `.hand-head`) shows `renderHandTools`' chips: hand order, exchange,
  `Cantar 40`/`20`, `Pasar`; `Game.compareCards` is shared and clicks delegate by `data-action`.
- `renderer.setStones` writes `role="img"` and `aria-label="N de M piedras"`; a new stone
  container goes through it. `renderScore` keeps one unit per number: `#matchUs`/`#matchThem`
  are the quiet piedras count beside the stones, `#handUs`/`#handThem` are the hero hand
  points inside each pair row (they move every trick; the piedras only at hand end) and
  `#stonesTarget` is the foot; never paint hand points as match score.
- `.pod.side` is 62px under 700px (56 under 380), so `.pod-meta` wraps and
  `.pod-status` is 100% wide, or «En espera» / «Gana la baza» clip mid-word.
- Under 700px the stock/trump block is a compact chip in the felt's top-right corner
  (deck + count badge + 30px trump card; the arrastre medallion stacks over its label),
  so it clears the centred partner pod. The pod gives up its team chip ≤460px and its
  mini-fan ≤380px, its count lives in `.pod-meta`, before the stock may be overlapped.
- No label is drawn below 9px: `.pod-name small`, `.pod-status`, `.turn-badge`,
  `.stock-label`, `.trick-center`, the history/log `.tag`s, `.rules-credit`,
  `.result-score-label` and `.score-hand small` (a `<small>` would shrink to 7.5px)
  all keep that floor. `tests/layout.js` fails on any smaller `font-size`.
- The avatar presence dot (`.avatar::after`) sits on the rim, not over the initial:
  moving it to `-4px` keeps it outside the gold ring and inside the pod.
- The coach floats over the felt (top-left on wide screens, docked above the hand
  below 1100px, folded on short windows) and must not cover the trick; its
  `.coach-panel` rules come after `.panel`. `#coachToggle` toggles `.collapsed`, hides
  `.coach-body`, starts collapsed below 1100px (`coachStartsCollapsed`, not persisted),
  and `syncCoachClasses()` keeps `coach-on`/`coach-open` on `#felt`; expanded on a very
  short felt it may graze the trick's bottom card. The status banner is the live region:
  `renderStatus` shows table state and `#statusSr` carries «Tu turno»; the active pod and
  the hand glow are the visual turn cues.
- `src/ui/sound.js` synthesizes every cue with WebAudio (`G.Sound`, no files): the
  `AudioContext` appears on the first gesture and cues are wrapped so audio cannot break
  the table. 13 cues share a master gain + limiter scaled by the persisted `soundVolume`
  (0–100, default 70) from the Sonido pane slider and the topbar `#soundPop` popover;
  chat only sounds for other seats.
- Every response carries the strict CSP from `securityHeaders()` (no `unsafe-inline`): never emit
  `style="..."`. Variables on generated nodes go through `el.style` (CSSOM) and the hand stagger
  is `.hand .card:nth-child(1..6)`; `tests/layout.js` fails on an inline style attribute in
  `index.html` or `src/ui/`, and the UI suite boots the page under the real CSP.
- `localStorage`: `guinote.match` (`toState()`/`fromState()`, schema `v: 1`; the read
  returns null unless the 40-card invariant, phase and seed hold and `boot()` restores it
  silently), plus `guinote.options`/`names`/`rooms`. Identifiers are English but every
  persisted literal is frozen (option values, save keys, card ids, asset names);
  `toState`/`hydrate` translate at the boundary.
- The gear dialog persists `{fontSize, cardSize, animations, animationSpeed}` in
  `guinote.options` as `data-font-size`/`data-card-size`/`data-anim-speed` on `<html>`:
  `--text-scale`, `--card-scale` and `--anim-time` (`1.4`, `1`, `0.7`, `0.45`) carry them;
  `ui.js` applies the same animation factors to AI/trick pauses (300/480 ms floors), the
  5 s countdown is deliberately not scaled, and keeping the dialog open pauses turns.
- Seat names are edited inline (Enter/`blur` confirm, Escape cancels) and `G.Names` is the
  only sanitiser (`clean` 14 chars, no `<>`, `initial`, `apply`/`read` in `guinote.names`);
  `boot()` reapplies them after `new Game()`/`fromState()`, `renderNames()` repaints, and
  names reaching `innerHTML` go through `escapeHtml`.
- The «La mesa» text cites players through `[data-rule-seat]`, filled by
  `ui.js#renderRuleNames()` from `game.players` at boot, on rename, on restore and on
  every online view: never hardcode Nuria/Bruno/Carla there.
- `.hand .card.enter` and `.trick-slot .card.enter-*` need
  `animation-fill-mode: backwards`, not `both`: `both` keeps `transform:none` forever
  and kills the hover `--lift`, the selected card and the winning-trick highlight.
- CSS is split by area in `css/` (the `index.html` links are the cascade order) and uses
  `:root` properties with breakpoints at 1340, 1220, 1100, 860, 700 and 380px, plus the
  `--fs-label/control/body/title` scale (all ×`--text-scale`): above 700px the drawer is
  400px wide, below it a full-width sheet with the actions on a second bar row. Animations
  honour the toggle and `prefers-reduced-motion`, and `ui.js` boots on `DOMContentLoaded`
  (`Guinote.app` is the live instance).
- `node tests/validation.js` runs 80 seeded matches and has no test filter; focused
  checks reuse `tools/load-engine.js` and its `mulberry32`.

## Online (servidor autoritativo)

- `server.js` serves HTTP and `/ws` (heartbeat, per-IP cap, rate limits), `server/session.js`
  maps a socket to join/actions, `server/rooms.js` holds the rooms and `server/view.js` the
  per-seat view; `tools/load-engine.js` evaluates the same six `src/engine` modules in a `vm`
  context, so rules, deal and AI are literally the same. `ws` is the only dependency.
- Static delivery: `ETag`/`Last-Modified` answer `If-None-Match`/`If-Modified-Since` with
  `304`; html/js/css/json/svg ≥1 KB gzip with `Vary: Accept-Encoding`; text is `no-cache`,
  `/assets/` is `immutable` (new art needs a new filename), and the whitelist rejects a
  decoded `%2f` escape and a `%00` before `fs.stat`. Every response carries
  `securityHeaders()`: strict CSP (no `unsafe-inline`), `X-Frame-Options: DENY`,
  `no-referrer`, closed `Permissions-Policy`; deploy via `Dockerfile` + `docs/deploy.md`.
- `buildView` rotates seats `(id - viewer + 4) % 4` and, for an odd viewer, swaps teams and
  team-indexed pairs (`stones`, `handPoints`, `cantePoints`, sung cantes...), rewriting log text
  (Nosotros/Rivales) so it cannot lie. Foreign hands never travel (only `handCount`), the deck
  only as `stockCount`, and only `public` draws. `Room.viewFor` adds the rotated `afk[]` and
  `turnRemainingMs` (the AFK wait).
- `Game.fromView` rebuilds a real `Game`: foreign hands and the stock become `null`-filled
  arrays of the right length, so sizes stay truthful and `Rules.legalInfo` /
  `availableDeclarations` work. It shares `Game.hydrate` with `fromState`; names travel in the
  view, not in the save.
- `Room.pump()` plays seats without an active human and closes tricks/cantes. A connected human
  waits at most `afkMs` (45 s): `awaitHuman` marks `seat.afk`, the AI covers that seat until the
  human acts or rejoins, and any action/`join` clears it. `schedule`/`pump` are guarded: a throw
  calls `halt()` (log `room.halted`, `{t:"error"}`) instead of killing the process. Late joiners
  take the free seat with nick/initial/`isHuman` synced (`syncPlayer`).
- Reconnection uses a per-room token in `guinote.rooms` and the URL carries `?sala=CODE`, so a
  reload rejoins the same seat; `leave()` only releases the seat if the socket is still current.
- Trap: `Room.send` passes objects and Node's `ws` demands text, so `server/session.js` wraps the
  socket in `{send: (m) => sendJson(ws, m), close}`. Without it `ws.send(object)` throws
  and `Room.send`'s `try/catch` swallows it in silence.
- Trap: the lobby confused "no connection yet" with "no server"; use `G.Net.canConnect()`,
  not `available()` on an instance that does not exist yet.
- `npm run test:server` covers per-seat filtering, team rotation, seats/chat/kick, late join,
  AFK/heartbeat/caps, a full 130-point hand, the classic cante/exchange/pass, token reconnect
  and a real WebSocket flow; the full-hand loop must also run in `trickEnd` and `canteEnd`.

## Known traps

- Adding an engine file means registering it in `tools/load-engine.js` and `index.html`,
  in dependency order (the loader is the single list; `tests/validation.js` only calls it).
