# Sonido con volumen y mesa más clara

Objective: the approved Phase 1 + 2 of the interactive sound/UX proposal — a louder
synthesized soundscape with a persisted volume preference, and four table-UX fixes.
Branch: `feat/sound-volume-and-table-ux`. Delivery: two work-unit commits (Phase 1,
Phase 2), docs and tests beside the behavior. Runner: `npm run lint`, `npm test`,
`npm run test:ui` (headless Chrome; no audio gesture, so loudness is by ear).

## Specs

- **S1 — New sounds, louder.** The synthesized cue set grows from 7 to 12: keep
  `card`, `invalid`, `declaration`, `trickUs`, `trickThem`, `win`, `lose` (redesigned,
  louder); add `deal` (each deal), `turn` (it becomes the human's play), `arrastre`
  (stock empties), `stone` (a hand is won, non-final), `chat` (online, other seats).
  All through a master `GainNode` followed by a `DynamicsCompressor` limiter. No
  files, no dependencies, every cue wrapped so audio can never break the table, the
  `AudioContext` still appears on the first gesture, and `options.sound` stays off by
  default (deliberate product decision, `odd/tasks/mejoras-mesa.md` L4b).
- **S2 — Volume in preferences.** New numeric option `soundVolume` (0–100, default
  70) in `guinote.options`, validated on read like `matchTarget`; a new key, so every
  existing save keeps working. The Sonido pane gains a Volumen slider (live label,
  dimmed while sound is off) and a Probar button that auditions a card, a won trick
  and a cante. `:has()`-free wiring: plain listeners, CSP-safe static markup.
- **S3 — Phase 2 table UX.** A topbar sound button opens a popover with the same
  slider and a one-click mute (shares `soundVolume`/`sound`); your-turn feedback: the
  status banner leans in and the hand gets a gold under-glow (pure `:has()`
  enhancement, honored by `body.no-anim`); the stone cue is joined by the existing
  stone-dot animation; on wide-but-short viewports (≤780px tall) the coach docks
  above the hand, starts folded, and the trick lifts when the coach is open.
- **S4 — Verification.** Phase 1 tests RED→GREEN (pane slider round-trips into
  `guinote.options` and survives reload; Probar exists), Phase 2 tests RED→GREEN
  (popover opens, its slider syncs the pane, mute persists `sound: false`). Plus
  `npm run lint`, `npm test`, `npm run test:ui`, and a manual desktop+narrow look.

## Tasks

- **T1 · Phase 1 (S1+S2, inline).** RED in `tests/ui.js` → `src/ui/sound.js` (master
  gain + limiter + 12 cues + `playTest`), `src/ui/options.js` (`soundVolume`),
  `index.html` (Sonido pane rows), `src/ui/ui.js` (bind/sync/setSoundVolume,
  deal+arrastre hooks, stock tracker), `src/ui/ui-turns.js` (turn/stone/arrastre
  hooks), `src/net/lobby.js` (chat cue, other seats), `css/overlays.css` (slider row).
  Commit `feat(ui): …`. — **done**: RED `FALLO: las opciones tienen un control de
  volumen` → GREEN `OK · 28 comprobaciones de interfaz`; `npm run lint` OK; `npm test`
  OK (80 partidas, 714 assertions). Commit `feat(ui): 12 cues + master volume + Sonido pane`.
- **T2 · Phase 2 (S3, inline).** RED popover tests → `index.html` (topbar button +
  popover), `src/ui/ui.js` (popover open/close/mute, `coachStartsCollapsed` +
  height), `css/base.css` (button, popover, `.vol-slider`), `css/table.css`
  (turn emphasis), `css/responsive.css` (short-viewport coach + trick lift).
  Commit `feat(ui): …`. — **done**: RED `FALLO: la barra superior tiene botón de
  sonido` → GREEN `OK · 37 comprobaciones de interfaz`. One test expectation was
  corrected during GREEN: sound is off by default (frozen decision), so the popover
  toggle starts as «Activar» and the test now pins activate → mute → activate.
  Turn emphasis is pure `:has()` enhancement; the stone pulse is the existing
  `.stone` transition plus the cue. Commit `feat(ui): quick volume + turn feedback + coach docking`.
- **T3 · Close (S4).** Full suite, `MEMORY.md` bullet merges (sound, coach) within
  the 200-line budget, `docs/agents/ui-and-csp.md` sound note, feature doc log. —
  **done**: all four suites green (`lint`, `npm test` 714 assertions,
  `test:server` 298, `test:ui` 37); `MEMORY.md` at exactly its 200-line budget
  (sound and coach bullets merged in place, no net growth past the cap).

## Log

- **L1 (user, verbatim).** «I would like to add new sounds, increase the sound volume
  (maybe add an option into preferences) and improve the UI / UX DESIGN so before any
  code modification show me the new design proposal.»
- **L2 (user, verbatim).** «Phase 1 + 2» — approves the interactive proposal exactly
  as rendered in-thread (cue palette, master volume 0–100 default 70, Sonido pane,
  topbar popover, turn feedback, coach fix).
- **L3 (evidence).** Proposal mockup: `/tmp/opencode/guinote-design-proposal.html`
  (outside the repo; playable A/B cues run the proposed synthesis parameters). Repo
  was untouched before approval (`git status` clean).
- **L4 (decision).** Route: inline, no writer delegation — the units share
  `ui.js`/`index.html` surfaces and interlock (sound.js API ← ui.js wiring ← pane
  markup), so they are not independent parallel units.
- **L5 (evidence, T1).** Phase 1 verified inline: RED observed
  (`FALLO: las opciones tienen un control de volumen`) before any product code;
  after implementation `npm run lint` OK, `npm test` OK (80 partidas, 714
  assertions), `npm run test:ui` GREEN with `OK · 28 comprobaciones de interfaz`
  (volume default 70, label follows, round-trips into `guinote.options`, survives
  reload, Probar present). Loudness itself needs an ear: headless Chrome has no
  audio gesture, so the cue levels match the approved mockup parameters.
- **L6 (evidence, T2).** Phase 2 verified inline: RED `FALLO: la barra superior
  tiene botón de sonido` before any markup; after implementation `npm run lint`
  OK, `npm test` OK, `npm run test:ui` GREEN `OK · 37 comprobaciones de interfaz`
  (popover opens, its slider syncs the pane and persists, activate → mute →
  activate round-trips `guinote.options.sound`, closes again).
- **L7 (process note).** Receipt-driven development is **off by the user's global
  switch**, so no native review ran; one `gentle-ai review assess` attempt returned
  `unassessable` (pre-existing untracked `.agents/`, `skills-lock.json`) and was not
  pursued per the disabled switch. Verification tier: the change's own suites
  (lint, engine/layout, headless UI) — no high-risk item named: additive option key,
  no frozen literal changed, engine untouched.
- **L8 (close, T3).** Commits: `bbc7481` (Phase 1, 9 files, +358/−23) and
  `6b313d3` (Phase 2, 7 files, +212/−3) on `feat/sound-volume-and-table-ux`; ≈570
  authored lines, matching the ~580 forecast. Final suite, all green at once:
  `eslint` clean · `npm test` OK (80 partidas, 714 assertions) · `test:server`
  OK (298) · `test:ui` OK (37). Manual desktop+narrow visual pass and the
  ear-loudness check remain with the user; delivery (push/PR) is the user's call.
- **L9 (combined-branch review, 2026-12-09).** The cue count was corrected: S1's named
  list (7 kept + 5 added) has always been **12** cues, not the 13 the S1/T1 lines said.
  Also `syncCoachClasses()` and its `.coach-on`/`.coach-open` toggles were dropped (no
  CSS or test consumed them after drift-a removed the trick lifts), so S3's «the trick
  lifts when the coach is open» clause is permanently unmet — the drift-a trade-off of
  accepting the graze on a very short felt stands.
