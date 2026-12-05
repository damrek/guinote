# Feature: one match runner instead of three state machines

Objective: extract the duplicated phase state machine from the browser loop, the server pump
and the Monte Carlo rollout into `src/engine/match-runner.js`, preserving behavior exactly.
Branch `feat/match-runner`. Delivery: local work-unit commits, no push or PR.
Tests: `npm test`, `npm run test:server`, `npm run lint`, `npm run test:ui`, `npm run bench`.

## Specs

- **S1 Module and registration.** New `src/engine/match-runner.js` exporting
  `G.MatchRunner = { nextStep, applyStep }` as a stateless, DOM-free engine module, the same
  shape as `Rules`/`Scoring`/`Deck`. Registered in `index.html` (engine group, after
  `game.js`) and in `tools/load-engine.js` (`ENGINE_FILES`, after `game.js`). Names in English.
- **S2 `nextStep(game, { activeSeats })` query.** Returns one of:
  `{ kind: "wait" | "auto", action, seat }`, `{ kind: "end", summary }`, `{ kind: "idle" }`.
  `action ∈ play | exchange | declare | closeTrick`. `activeSeats` is an array or Set of seat
  ids; when omitted it defaults to every `player.isHuman` seat. Decisions per phase:
  - `playing`: `wait play` at `game.turn` when that seat is active, else `auto play`.
  - `trickEnd`: `wait exchange` on the lowest active seat of the winning team with
    `canExchangeSeven`; else `auto exchange` if a non-active seat of that team qualifies;
    else `auto closeTrick`.
  - `canteEnd`: if `lastTrickTeam == null` or `canteTaken`, `auto closeTrick`; else
    `wait declare` on the lowest active seat of that team with `availableDeclarations`;
    else `auto declare` if a non-active seat has a pair; else `auto closeTrick`.
  - `handEnd` / `matchEnd`: `end` with `summary = game.lastHand` (`matchOver` inside).
  - anything else: `idle`.
  - Ties resolve to the lowest seat id, matching the server's current `find` order.
  - `auto exchange` / `auto declare` are only named when a seat can actually perform them;
    otherwise the step goes straight to `closeTrick` (no infinite loop).
- **S3 `applyStep(game, step, { decider })` command.** Re-runs `nextStep` with the same
  options and refuses a stale step with `{ ok: false, changed: true }`; never throws; a
  rejected engine action returns `{ ok: false, error }`. Success returns
  `{ ok: true, action, seat, result }`, where `result` is the underlying engine return
  (`playCard` result, `completeTrick` info, `closeTrick` info, `autoExchangeSeven` /
  `autoDeclareTeam` return). `decider` defaults to `(game, player) => game.ai.choose(player)`;
  the rollout passes `fastPolicy` directly (same signature). `activeSeats` is forwarded to
  `autoExchangeSeven` / `autoDeclareTeam` as `skipSeats`.
- **S4 Callers.** `src/ui/ui-turns.js#advance` keeps overlays, pacing, sound, flash and
  persistence; it asks `nextStep` with `activeSeats: [0]`, sleeps per action, then
  `applyStep`. `server/rooms.js#pumpUnsafe` keeps timers, `schedule`, `awaitHuman` and AFK;
  it passes `connected && !afk` seats and maps action `declare` to the existing `awaitHuman`
  kind `cante`. `src/engine/ai.js#rolloutHand` passes `activeSeats: []` and
  `decider: fastPolicy`, keeping `MC_ROLLOUT_LIMIT` and the `handPoints` return.
- **S5 Boundary.** The runner stops at `handEnd`/`matchEnd`. `nextHand()` and `newMatch()`
  remain caller commands, as do hand-result presentation (5 s countdown locally, 8 s timer
  online) and all persistence/broadcast effects.
- **S6 Pure refactor.** Behavior byte-for-byte preserved. The active-seat policy reproduces
  local `{0}` and the server's connected-and-not-AFK set. `autoExchangeSeven` and
  `autoDeclareTeam` keep their `isHuman` fallback untouched; the runner always passes explicit
  `skipSeats`. No rule or scoring change.
- **S7 Proof.** New `tests/runner.js`, loaded through `tools/load-engine.js` and added to
  `npm test` after `validation.js`. It covers the step table, the active-seat matrix, the
  decider adapter, the stale-step guard, the end/idle kinds and a seeded full-hand sweep for
  `mesa` and `clasico` asserting the 40-card invariant, 10 tricks and hand points. Existing
  suites stay untouched. A scratch seeded differential compares `toState()` after every step
  between the base commit and the change, for both variants.
- **S8 Docs.** `docs/agents/engine-contracts.md` gains a "Match runner" section;
  `docs/agents/architecture.md` script order includes `match-runner`; `MEMORY.md` gets the
  one-line contract merged into the existing phases bullet (it is at 198/200 lines).

## Tasks

- T1 Match runner module and focused tests — S1, S2, S3, S7 — inline — done — `82c9df9`
- T2 Rewire the three callers — S4, S5, S6 — inline — done — `753d00b`
- T3 Docs and memory — S8 — inline — done — this commit

## Log

- **L1 (request, verbatim):** `$improve-codebase-architecture` → “One match runner instead of
  two state machines” → three rounds answered “yes” → “Shall I implement it?” → “yes”.
- **L2 (evidence):** `src/ui/ui-turns.js:14` `advance()` (113 lines) and
  `server/rooms.js:527` `pumpUnsafe()` (83 lines) carry the same `playing/trickEnd/canteEnd/
  handEnd/matchEnd` switch; `src/engine/ai.js:81` `rolloutHand()` is a third copy with
  `fastPolicy` and `includeHuman: true`. Local checks seat 0 only; the server checks connected
  non-AFK humans and passes `skipSeats`. `MEMORY.md` is at 198/200 lines.
- **L3 (decisions):** S2/S3 step contract as accepted in the grilling rounds; the runner is
  stateless in `src/engine`; it stops at hand end; `activeSeats` is the only policy input; the
  decider is injectable because the rollout needs `fastPolicy`; stale steps are refused by
  revalidation; tests are a focused file in `npm test`; docs land with the first commit so the
  repo never documents a module that does not exist.
- **L4 (T1, RED → GREEN):** `tests/runner.js` failed with `MatchRunner.nextStep is not a
  function` against the registered stub, then passed with 714 assertions once the module was
  implemented. `npm test` green: 32 layout + 247774 engine.
- **L5 (T2, equivalence):** the scratch differential (`/tmp/opencode/differential.js`, not
  committed) compares the state at every human decision point and hand end between the base
  snapshot and the change: 24 cases (mesa/clasico × local `{0}`, team `{0,2}`, team `{1}`,
  rollout `{}` × seeds 11/22/33) hash identically. The first server run exposed a timing
  regression: the old cante close was synchronous; `runsNow` restores the exact scheduling
  policy (exchange/declare/close-from-cante in the same tick, plays and trick closes on
  timers). Final suites: 32 layout, 247774 engine, 714 runner, 298 server, 22 UI; lint clean;
  bench 95.8% expert against a 85% floor.
- **L6 (T3):** `docs/agents/engine-contracts.md` gains the contract, `architecture.md` the
  script order, `README.md` the file map line and `MEMORY.md` the one-line driver (196 lines,
  under the 200-line budget).
