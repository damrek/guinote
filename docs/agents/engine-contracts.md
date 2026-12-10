# Engine contracts

## Phases and the trick

- Phases: `idle → playing → trickEnd → canteEnd → playing`, then `handEnd` or
  `matchEnd`. Mesa skips `canteEnd`. After `handEnd`, call `nextHand()`.
- The fourth card sets `trickEnd`: the classic seven exchange happens there, before
  drawing. `completeTrick()` scores and draws; in classic it opens `canteEnd`, and
  `closeTrick()` resumes only after the cante window. Drive both through the match
  runner below; never duplicate the phase switch in a caller.

## Match runner

- `G.MatchRunner.nextStep(game, { activeSeats })` answers what the match needs now:
  `{kind:"wait"|"auto", action, seat}` with `action` in `play`/`exchange`/`declare`/
  `closeTrick`, `{kind:"end", summary}` or `{kind:"idle"}`. `activeSeats` defaults to the
  `isHuman` seats; the lowest seat id wins a tie; automatic exchange/cante steps are only
  named when a seat can perform them (so a caller never loops on an empty step).
- `G.MatchRunner.applyStep(game, step, { decider })` re-asks the match and refuses a stale
  step with `{ok:false, changed:true}`; it never throws. `decider` defaults to
  `game.ai.choose`; the Monte Carlo rollout passes `fastPolicy`.
- The runner stops at `handEnd`/`matchEnd`: `nextHand()`, `newMatch()`, pacing, persistence
  and broadcast stay in the callers. `tests/runner.ts` pins the step table.

## Players and turns

- Turns are `(id + 1) % 4`. Team 0 = human + Nuria (0, 2); team 1 = Bruno + Carla
  (1, 3); `partnerId` is `(id + 2) % 4`.
- The next hand is dealt by the last trick winner and the player to his right leads; the
  first hand keeps dealer 3 so the human leads.

## Invariants

- 40 cards accounted for, 6 per player after a deal, 10 tricks per hand, 130 points per
  hand in mesa and 130 + cantes in classic.

## Seeds and tests

- Seed games with `new Game({ rng: mulberry32(seed) })`; don't rely on global randomness.
- Add focused rule cases as assertions in `tests/validation.ts` (no test filter); card
  IDs look like `"oros-1"`.

## Product rules

- 120 card points + 10 for the last trick, 65–65 decided by the last trick, first to the
  configured stones (default 5, minimum 3).
- The classic variant adds Rey+Sota cantes (40 trump, 20 each other suit, one per won
  trick, after the draw) and an optional value-card seven exchange; mesa has neither (see
  `docs/manual.md`).

## AI constraints

- The AI may use only its own hand plus public info: played cards, visible trump,
  hand/stock counts, and revealed voids. Never read opponents' hands or hidden stock.

## Server authority

- The online server is the only authority: it deals, validates and decides.
- `server/view.ts` rotates ids and teams to the viewer's seat (viewer = 0 and team 0) and
  drops every foreign hand, hidden draw and token.
- `Game.fromView` rebuilds a real `Game` from that partial view (foreign hands and the
  stock become `null` placeholders) and shares `Game.hydrate` with the save path.
- Never put names inside the `v: 1` save or send hidden cards to a client.
