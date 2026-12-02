# MEMORY.md

Durable, verified project memory for AI agents. Record lasting decisions and
recurring fixes here, not task state. Update it when the code contradicts it.

## Product decisions

- One human (id 0, bottom) plus three AI players, in 2v2 teams: 0 = human + Nuria,
  1 = Bruno + Carla. Each hand win is one stone; the match target is configurable
  (default 5, minimum 3, maximum 20) through `Game.matchTargetOf`, the local
  Options pane and the online room config. The UI applies it only when a new
  match starts.
- The rules variant is chosen so a hand is exactly 120 card points + 10 for the
  last trick: As 11, Tres 10, Rey 4, Caballo 3, Sota 2; strength
  As > Tres > Rey > Caballo > Sota > 7 > 6 > 5 > 4 > 2.
- No cantes and no seven-of-trumps exchange. A 65–65 tie is decided by the team
  that won the last trick. `docs/manual.md`, `README.md` and the in-game Reglas
  panel are canonical (the manual carries the full text).
- Two variants live on `Game.variant`: `mesa` (default, 130 points, no cantes)
  and `clasico` (adds 40/20 cantes and the automatic seven-of-trumps exchange).
  A classic hand totals 130 + `cantePoints`. The UI applies the variant only
  when a new match starts. Cantes are manual for the human (seat 0): chips
  `Cantar 40`/`Cantar 20` while he holds the pair; playing one of the two cards
  without singing loses the cante. Seats 1-3 still auto-sing on the first card.

## Engine internals

- `newMatch()` starts the dealer at id 3 so the human leads the first hand; the
  dealer rotates each hand and the player to their right (`dealer + 1`) leads.
- A deal gives 6 cards per player plus 15 hidden stock cards and 1 visible trump.
  The visible trump is drawn last; `stockRemaining` counts it until drawn.
  `startHand()` resets all per-hand state and every player's hand.
- `accountedCards()` = hands + hidden stock + undrawn visible trump + `played`.
  It must equal 40 throughout a hand; the validation suite enforces this.
- The fourth card sets `trickEnd` and computes `trickWinner`. `completeTrick()`
  scores, draws starting with the winner, clears the trick, makes the winner the
  next leader, then restores `playing` or finishes the hand.
- The last trick is detected as `tricksPlayed === 9` and adds the 10 bonus points.
  A hand ends only after drawing, when every player's hand is empty.
- `nextHand()` is a no-op when `matchOver`. `dealNewHand()` abandons a hand and
  subtracts its `handPoints` from `totalPoints` so it cannot contaminate the score.
- Card IDs are `suit-rank` (`oros-1`, `oros-10`); `Deck.cardById` rebuilds a card
  through `RANK_BY_NUMBER`. `FULL_DECK` is the immutable reference deck;
  `Deck.shuffle` returns a shuffled copy.
- Seeds: the UI path (`new Game()` without options) always has a numeric `seed`;
  each hand deals through `dealRng(handNumber)` = `mulberry32(mixSeed(seed,
  handNumber))`, so the same seed and hand number reproduce the layout.
  `new Game({ rng })` (tests) keeps dealing from that rng instead, and in that
  mode `seed` stays `null`. `newMatch({ seed })` pins a seed, `{ seed: null }`
  draws a new one, and omitting the key keeps the constructor seed.
- `replayHand()` re-deals the current hand from the seed and reverts its
  `handPoints` from `totalPoints`; it only works while `playing` or `trickEnd`
  and when a seed exists.
- Classic variant: `startHand()` calls `exchangeSeven()` before sorting. The
  human sings with `singCante(0, points)`, validated through
  `availableCantes(0)` (pair intact, not played, not sung, live hand);
  `playCard()` calls `autoSingCante()` only for seats 1-3 before removing the
  card. `sungCantes` (per team) blocks a second cante, resets per hand and
  travels in `toState()` (old saves derive it from `cantePoints`); `cloneGame()`
  must copy `variant`, `cantePoints` and `sungCantes`.

## AI behavior

- `AI.choose(player)` is the only entry point and only returns cards from
  `Rules.legalCards`.
- Its context is public-information only: own hand, `played`, visible trump,
  hand/stock sizes, and `player.voids`. Voids are recorded only during arrastre,
  when a player discards off-suit.
- `unseenCards()` = `FULL_DECK` minus own hand, all played cards, and the undrawn
  visible trump. Never replace it with a peek at opponents' hands or hidden stock.
- Levels live on `player.aiLevel` (`facil | normal | experto`, default `normal`).
  `experto` samples `MC_SAMPLES` worlds from `unseenCards()` (hand sizes and
  `voids` only), plays each candidate, and rolls the hand out with `fastPolicy`;
  it reuses `cloneGame()` so the real game is never mutated. The seeded
  `tests/ai-levels.js` bench plays each deal twice to compare levels fairly.
- `AI.rankCards(player)` returns the legal cards sorted by the heuristic score,
  without noise or rng. `js/coach.js` (`G.Coach.advise`) explains the human's
  play with it; it is DOM-free, must not mutate the game and must not consume
  rng (the suite asserts both). Only structural facts are explained: who wins
  the trick with each card, the points at stake and whether the partner was
  winning. Never phrase a claim the state cannot prove.

## UI and validation

- `renderer.js` caches DOM nodes by the IDs in `index.html` in `renderer.el`;
  new UI nodes need both markup and a cache entry. It builds HTML with string
  templates and delegates `data-card-id` / `data-action` clicks. Panels now live
  in the `#sidebar` drawer (fixed, off-canvas), but renderer still writes them
  by id: never delete one of those ids without updating `renderer.el`.
- Reglas, Opciones y Sala share the `.sheet` window (`index.html`): a
  `.sheet-bar` with the title and the only close button, a `.sheet-main` grid of
  `.sheet-rail` (`.sheet-nav` buttons + `.sheet-nav-foot`) and `.sheet-body`
  (`.sheet-pane` sections). `G.SheetUI` in `renderer.js` (`initSheet` /
  `selectSheetPane`) owns one-open-pane state and the `aria-current` /
  `aria-expanded` pair; `lobby.js` calls it through `showSection`. There is no
  footer button any more: the dialog closes with the ×, Escape or the scrim.
  Do not add `#rulesClose`/`#optionsClose`/`#lobbyClose` back unless
  `renderer.js`/`lobby.js` bind them again. Each nav button wraps an
  `svg.sheet-nav-ico` (`<use href="#ico-…">`) and its label in `.sheet-nav-main`;
  those symbols sit with the other `ico-*` in `index.html` and are drawn with
  `currentColor` so the active/expanded state only needs a color rule, never a
  second icon.
- Under 760px the sheet turns into an accordion with no markup duplication:
  `.sheet-main`, `.sheet-rail`, `.sheet-nav` and `.sheet-body` become
  `display:contents`, so nav buttons and panes are flattened into the `.sheet`
  flex column, and `:nth-child` orders interleave each header with its pane
  (header `2k-1`, pane `2k`, nav foot `999`). Because the browser can `display:none`
  an element but not its slot, keep nav items and panes in the same DOM order.
  Clicking the open section never collapses it: a sheet always shows one pane.
- The layout is a full-height flex chain (`body` → `main.layout` →
  `.table-column` → `.table-frame` → `.felt`), so the felt takes the space the
  top bar leaves instead of a fixed height. `.felt` keeps `min-height:520px`
  (460 on phones) and the page scrolls when the window is shorter.
- The drawer (`#sidebar`, `#btnPanel`, `#panelClose`, `#drawerScrim`) is opened
  from `ui.js` (`bindDrawer`/`setDrawer`): it toggles `.open`, `aria-hidden` on
  the panel, `aria-expanded` on the button, moves focus to the close button and
  returns it to `#btnPanel`; Escape closes it only when no overlay is open. It
  is not a modal: AI turns keep running behind it.
- `.hand .card` uses `flex:0 1 var(--card-w); min-width:0`: the hand must be able
  to shrink the cards (the img keeps 208/319) so it never overflows on narrow
  screens or with large card sizes. `--card-w` runs `clamp(76px,7.6vw,118px)`
  and `--trick-w` `clamp(64px,6.6vw,96px)`, both multiplied by `--card-scale`;
  the phones' block sets its own clamps. Panels have no padding of their own;
  inner rows add it (`0 13px` in `.table-meta` and `.table-tools`).
- Card faces are real deck crops in `assets/cards/<suit>-<rank>.png` (208×319)
  and the back is `assets/cards/back.png`; `renderer.cardFaceHTML` renders an
  `<img>`, not SVG. SVG suit symbols remain for chips, medallions and panels.
  Source: Basquetteur, Wikimedia Commons, CC BY-SA 3.0; keep attribution in the
  rules modal and README. `.card` uses `aspect-ratio:208 / 319`; hand height
  calcs use `--card-w * 1.534`, so update both if the deck art changes.
- `ui.js` boots on `DOMContentLoaded` and owns human turns, AI delays, modals,
  the 5-second auto-next countdown, and the animation toggle and speed. `Guinote.app` is
  the live instance.
- The hand tools row (`#handTools`) sits inside `.hand-head`, next to the human
  bar and above `#humanHand`, so the chips read as part of the hand instead of
  floating. It shows the chips rendered by `renderer.renderHandTools`: the trump
  side and the available cantes. The side lives in `guinote.options.handOrder`
  (default `left`). `Game.compareCards` is the shared comparator: `renderHand`
  sorts a copy for display, the engine keeps its own order. `ui.js` delegates
  clicks by `data-action` (`hand-order`, `cante`).
- The piedras are announced: `stonesHTML` only draws dots, so `renderer.setStones`
  writes `role="img"` and `aria-label="N de M piedras"` on every container it
  paints. A new stone container must go through `setStones`, never raw HTML.
  The side panel (`.tanteo-foot .target`, `#tanteoTarget`) and `#stonesTarget` are
  built once with the boot match, so `renderScore` refreshes both from
  `game.matchTarget` on every render; never leave the target readable only from
  the initial HTML, because a new match can change it.
- The README screenshots live in `assets/screenshots/`: `mesa.jpg` (hero), `reglas.jpg`,
  `panel.jpg` and `online.jpg`. They are real captures of the served app in headless
  Chrome with animations off, 1440×900 and JPEG q92 so the repository stays light. No
  capture tooling is committed; regenerate them by hand when the table's look changes.
- Under 700 px `.pod.side` is only 62 px wide (56 under 380), so `.pod-meta` must wrap
  there: it sets `flex-wrap:wrap`, `white-space:normal` and `.pod-status{max-width:100%}`.
  Without that the side seats clip "En espera" / "Gana la baza" mid-word.
- El entrenador se pliega: `#coachToggle` en su cabecera pone `.collapsed` en
  `#coachPanel` (oculta `.coach-body`) y arranca plegado por debajo de 1100 px
  (`coachStartsCollapsed`, sin persistirse). `renderer.syncCoachClasses()` mantiene
  `coach-on` / `coach-open` en `#felt`, y con el entrenador visible el bloque ≤700 px
  sube la baza a `top:38%` (33% desplegado) para que la barra no tape la carta inferior.
- Límite conocido: en ventanas de escritorio anchas y bajas (701-1100 px de ancho y menos
  de ~780 px de alto) el entrenador acoplado sigue solapando la baza, porque el felt mide
  520-565 px y no cabe todo. No lo introduce el plegado: es el dock original.
- Headless Chrome checks: launch with a throwaway `--user-data-dir` under
  `/tmp/opencode`, kill the real `/opt/google/chrome/chrome` process (killing the
  `google-chrome` wrapper leaves the browser alive) and delete the profile; never
  leave Chrome or `node server.js` running after a check.
- The coach panel floats over the felt (`position:absolute`), top-left on wide
  screens and docked above the hand below 1100 px; it must not cover the trick.
  Its `.coach-panel` rules live after `.panel` in the stylesheet so they win the
  cascade (equal specificity, later wins).
- The whole match is persisted in `localStorage` under `guinote.match` through
  `Game.toState()` / `Game.fromState()` (schema `v: 1`). `fromState` returns null
  unless the 40-card invariant, the phase and the seed hold; `boot()` restores a
  valid save silently and toasts «Partida recuperada». Every play, completed
  trick, deal, replay and new match rewrites the save.
- `js/sound.js` synthesizes every cue with WebAudio (`G.Sound`, no audio files).
  The `AudioContext` is created on the first user gesture (the sound toggle) and
  every cue is wrapped so audio can never break the table. `sound.js` must load
  before `ui.js`; the preference lives in `guinote.options.sound` and defaults off.
- Accessibility options live in the gear dialog (`overlayOptions` in  `index.html`, opened via `renderer.openOptions`). `ui.js` persists
  `{ fontSize, cardSize, animations, animationSpeed }` in `localStorage` under
  `guinote.options`, applying `data-font-size` / `data-card-size` / `data-anim-speed`
  on `<html>`. CSS sizes text with `calc(... * var(--text-scale))` and scales cards through
  `--card-scale` multiplying `--card-w` / `--trick-w`; card-face art fonts stay
  fixed. Keep the dialog in `renderer.overlayOpen()` so turns pause while open.
- Los nombres de los asientos se editan en la mesa: clic en el nombre, un
  `<input class="name-input">` dentro del mismo contenedor, Intro o `blur`
  confirman, Escape cancela. `G.Names` (`game.js`) es la única fuente de
  saneado: `clean` recorta a 14 caracteres, aplana espacios y quita `<>`;
  `initial` saca la inicial del avatar; `apply`/`read` mueven el mapa. Se
  guardan aparte, en `guinote.names` como `{ "0": "Ana", ... }`, nunca dentro de
  `guinote.match`, para no tocar el esquema `v: 1` del guardado; `boot()` y el
  constructor los reaplican tras `new Game()` y tras `fromState()`.
  `renderer.renderNames()` repinta nombres, iniciales y la pareja del asiento
  humano sin rehacer la mesa; todo nombre que llega a `innerHTML` pasa por
  `escapeHtml`. El cierre del editor usa una bandera `settled`: al quitar el
  input el `blur` reentra y, sin ella, un Escape se guardaba igualmente.
- El texto de «La mesa» en el panel de reglas cita a los jugadores con
  `[data-rule-seat]`; `ui.js#renderRuleNames()` los rellena desde
  `game.players` en el arranque, al renombrar, al restaurar nombres y en cada
  vista online. No vuelvas a escribir Nuria/Bruno/Carla a mano ahí.
- `.hand .card.enter` y `.trick-slot .card.enter-*` usan `animation-fill-mode:
  backwards`, no `both`: con `both` el último keyframe (`transform:none`) queda
  aplicado para siempre y anula el `--lift` del hover, la carta seleccionada y
  el realce de la baza ganadora.
- Animation speed has four levels (`lenta`, `normal`, `rapida`, `muy-rapida`).
  CSS durations multiply by `--anim-time` (`1.4`, `1`, `0.7`, `0.45`); `ui.js`
  uses the same factors for AI/trick pauses with floors of 300/480 ms, and
  `renderer.setAnimations(on, animTime)` scales the played-pod and wrong-card
  timeouts. The speed chips disable while animations are off, and the 5-second
  countdown (`autoShrink`) is deliberately not scaled.
- CSS is driven by `:root` custom properties, with responsive breakpoints around
  1340, 1220, 1100, 860, 700, and 380 px. Above 700 px the drawer is 400 px wide;
  at 700 px or less it is a full-width sheet and the top bar keeps brand and
  score on the first row and the actions on the second. Animations honor the UI
  toggle and `prefers-reduced-motion` (the toggle is switched off at boot when
  the media query matches).
- `node tests/validation.js` runs 80 seeded matches and prints the assertion,
  match, hand, and trick counts. Focused checks should reuse its `vm` harness
  and `mulberry32`; there is no test filter. `tests/ai-levels.js` loads the same
  engine and measures experto against normal.

## Online (servidor autoritativo)

- `server.js` sirve el juego por HTTP y atiende el WebSocket en `/ws`; `server/rooms.js`
  tiene las salas y `server/view.js` la vista de cada asiento. `server/engine.js` evalúa en
  un contexto `vm` los mismos seis módulos del navegador, así que reglas, reparto e IA son
  literalmente los mismos. `ws` es la única dependencia y solo la usa el servidor; el juego
  local sigue abriéndose en `file://`.
- `buildView(game, viewerId)` gira los asientos `(id - viewer + 4) % 4` y, si el que mira es
  impar, cambia los equipos y los pares indexados por equipo (`stones`, `handPoints`,
  `cantePoints`, `sungCantes`...). Los textos del registro se reescriben (Nosotros/Rivales)
  para que no mientan. Nunca viajan manos ajenas: solo `handCount`; el mazo solo como
  `stockCount`; del historial, únicamente los robos `public`.
- `Game.fromView` reconstruye un `Game` real desde esa vista: las manos ajenas y el mazo son
  arrays de `null` con la longitud correcta, así `hand.length`, `stockRemaining` y `arrastre`
  siguen diciendo la verdad y `Rules.legalInfo` / `availableCantes` funcionan sin duplicar
  lógica. Comparte `Game.hydrate` con `fromState` (el guardado) para no tener dos verdades.
  Los nombres viajan en la vista; el guardado local no los lleva (viven en `guinote.names`).
- `Room.pump()` juega los asientos sin humano conectado, cierra bazas y pasa de mano; si el
  turno es de un humano conectado, se planta y espera. `nextHand`/`newMatch` cancelan el
  temporizador. La reconexión usa un token por sala guardado en `guinote.rooms`; `leave()`
  solo suelta el asiento si el socket que se va sigue siendo el actual (una reconexión puede
  haber puesto otro antes).
- Trampa: `Room.send` pasa objetos y el `ws` de Node exige texto, así que el servidor envuelve
  el socket en un adaptador `{send: (m) => sendJson(ws, m), close}`. Sin él, `ws.send(object)`
  lanza y el `try/catch` de `Room.send` se lo come en silencio (la sala no actualizaba al
  anfitrión cuando entraba alguien).
- Trampa: el lobby confundía «aún no hay conexión» con «no hay servidor» y desactivaba los
  botones; usa `G.Net.canConnect()`, no `net.available()` de una instancia que aún no existe.
- `npm run test:server` (`tests/server.js`) cubre el filtrado por asiento, el giro de equipos,
  asientos/chat/expulsión, una mano completa de 130, la reconexión con token y un flujo real
  por WebSocket. El bucle de mano completa debe seguir también en fase `trickEnd`.

## Known traps

- Adding an engine file means registering it in both `index.html` and
  `tests/validation.js`, in dependency order.
- Any deal/draw/discard change must keep `accountedCards() === 40`; the suite
  catches drift but only if the invariant stays in the new code path.
- Never deal from `this.rng` directly in `startHand()`: the deal must go through
  `dealRng()` or seeded reproduction and «Repetir mano» break.
- A restored save must keep exactly 40 accounted cards; `fromState` discards the
  state otherwise, so never load `guinote.match` by hand.
- Do not add ES modules or imports: they break direct `file://` play.
- Los nombres son texto del usuario: nunca los pintes sin `escapeHtml` ni los
  metas en `guinote.match` (el guardado tiene su propio esquema `v: 1`).
- Do not add cantes or the seven-of-trumps exchange to the `mesa` variant; they
  change the 130-point hand contract. They exist only under
  `Game.variant === "clasico"`.
- Engine modules must not touch `document`/`window` beyond the `Guinote`
  namespace, or the Node `vm` tests fail.
