# Mejoras de la mesa

Objective: raise playability and variety of the guiñote table while hardening the engine's documented invariants.
Branch: `feat/mejoras-mesa` · Delivery: `ask-on-risk` · Test runner: `node tests/validation.js`

## Specs

**S1 — State bugs (#8).** `lastPlay` is cleared when a trick closes, so no seat shows the stale «Ha jugado» during the next trick. `tricksWon`/`pointsWon` are removed as dead state. The stone track and the «Primero a N piedras» label read `game.matchTarget` instead of a hardcoded 5.

**S2 — Keyboard and accessibility (#7).** Keyboard focus survives playing a card and a hand re-render: if the focused card disappears, focus moves to the first legal card. Open modals trap Tab inside the dialog. Illegal cards no longer carry `aria-disabled` (they stay clickable to explain the rule); their accessible name carries the reason instead.

**S3 — Invariant tests (#6).** The suite proves, for many positions, that an AI decision does not change when hidden cards are permuted between the other three players (public-information only), and checks the legality properties derived from the rules: legal cards are a subset of the hand; the free phase allows the whole hand; a partner who is winning only requires assisting; with the led suit and a beat available every legal card beats; void and able to beat requires trumps that beat; any illegal card comes with a stated reason.

**S4 — Seed and repeat hand (#5).** A match has a seed. Each hand derives its deal from that seed and its number, so re-dealing hand N with the same seed reproduces the same 40-card layout. The seed is visible in the table panel and can be copied; «Repetir mano» re-deals the current hand without touching the score.

**S5 — AI difficulty (#2).** Three levels (`facil`, `normal`, `experto`). `normal` is today's evaluator. `experto` adds determinized Monte Carlo rollouts that sample hidden cards only from the unseen pool, respecting voids and hand sizes. A seeded head-to-head harness measures the stronger level against `normal`.

**S6 — Persistence (#1).** The match is saved to `localStorage` under a versioned key and offered for resume on boot. Saving cannot corrupt the 40-card invariant: a loaded state is validated before use and discarded otherwise.

**S7 — Classic variant (#3).** A separate mode adds cantes de 20/40 and the seven-of-trumps exchange. The default table keeps the 130-point contract; the classic mode documents its own scoring total.

**S10 — Coach mode (#9).** With the aprendiz switch on, the «Entrenador» panel says, after every human card, which card the heuristic AI would have played and why. It reuses `AI.rankCards` (noise-free) and explains only provable state facts: who wins the trick with each card, the points at stake, and whether the partner was winning. It is DOM-free, never mutates the game and never consumes rng.

**S9 — Narrow-width hand (follow-up).** The hand never overflows its own container: at narrow widths or with larger card sizes the cards shrink instead of leaning on the felt's `overflow:hidden`, keeping at least a 10 px side gutter and ~13 px below. Panel rows keep their own horizontal padding.

**S8 — Sound (#10).** Synthesized UI and table sounds through WebAudio, no audio assets, behind an independent toggle that is off by default. Sound is not tied to the animation preference (it is not motion); every cue is wrapped so audio can never break the table.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1 | inline | done | `54ded11` |
| T2 | S2 | inline | done | `54ded11` |
| T3 | S3 | inline | done | `a00a230` |
| T4 | S4 | inline | done | `91dcba3` |
| T5 | S5 | inline | done | `773d72d` |
| T6 | S6 | inline | done | `9d3ad62` |
| T7 | S7 | inline | done | `ec1b2af` |
| T8 | S8 | inline | done | `00415e2` |
| T9 | S9 | inline | done | `73baf97` |
| T10 | S10 | inline | done | `8b1c958` |

## Log

**L1 (user, verbatim).** «revisa el proyecto y codebase, proponme hasta 10 cosas a mejorar o implementar. Hazme todas las preguntas que veas necesarias.»

**L2 (user, verbatim, form answer).** «¿Qué encaro primero? Puedes elegir varias.: 8. Bugs de estado, 7. Teclado y accesibilidad, 6. Tests de invariantes, 5. Semilla y repetir mano, 2. IA Monte Carlo + dificultad, 1. Guardar y reanudar partida, 3. Modo clásico (cantes), 10. Sonido — ¿Qué restricción manda en este proyecto? Acepto un package.json con test runner ligero — ¿Entran los cantes de 20/40 y el siete de triunfo? Sí, como modo clásico separado — ¿Qué pesa más en la decisión? Jugabilidad y variedad.»

**L3 (decision).** Order of execution follows dependency value: defects first, then the tests that protect the contract, then features. Items 4 (two humans) and 9 (coach mode) were left out of the requested scope and stay out until asked.

**L4 (evidence).** Baseline suite: `OK · 185327 comprobaciones · 80 partidas · 519 manos · 5990 bazas`, 0.24 s.

**L4b (decision, T8 scope).** The original S8 sketch coupled sound to the animation switch and `prefers-reduced-motion`. It was dropped: sound is not motion, so the switch is independent and defaults off. The spec was corrected instead of faking compliance.

**L5 (evidence, T1+T2).** RED observed for `lastPlay` before the fix, then `OK · 185328`. Chrome headless smoke test plus CDP interaction check: 6 cards rendered; playing `copas-3` moved focus to `#humanHand`; `Tab` from the last modal control wrapped to the first and `Shift+Tab` wrapped back, with `escaped === false`; out-of-turn cards expose `aria-disabled="true"` and «Espera tu turno.» in the accessible name. Desktop and 390×844 screenshots taken; the bottom row of the hand is clipped at 390 px in the base commit too, so it is a pre-existing narrow-width defect, not a regression.

**L6 (evidence, T4+T5).** Seeded replay verified in Chrome via CDP: the seed was shown as `460603104`; playing one card left 5 cards; «Repetir mano» reopened the confirm dialog and restored the exact 6-card hand with `handNumber 1`, `totalPoints 0,0` and `accountedCards() === 40`. Difficulty selector: choosing «Experto» set all three bots to `experto`, persisted it and played a full trick. `npm run bench 12` → experto 18–6 normal (75 %), 105–74 stones.

**L7 (evidence, T7+T8).** Classic variant verified in Chrome: choosing «Clásica» persisted, a new match started with `variant: "clasico"`, `accountedCards() === 40`, no seven of trumps in any hand, and the Reglas panel mentions the classic variant. Sound: the toggle created a running `AudioContext`, persisted `sound: true`, and a full trick played with no page errors. Test suite made deterministic again by seeding `game.ai.rng` in the 4e and 4g sections (three identical runs: `OK · 252528`).

**L9 (user, verbatim).** «ok continua con el recorte»

**L10 (evidence, T9).** Measured 30 width/card-size combinations before the change (320–1440 px): no hard clipping, but the hand overflowed its container and the worst gutter was 2 px at 320 with very large cards, 8 px below. After `flex:0 1 var(--card-w)` + `min-width:0` on `.hand .card` and `bottom:12px` on the seat: worst gutter 10 px sides, 13 px below, aspect ratio 1.534 preserved, desktop unchanged. Also fixed the seed row touching the panel border (panels have no padding; `.table-tools` now uses `0 13px`). Verified with CDP rects at 320/390/1440 and screenshots at 390 normal and 390 very-large.

**L11 (correction).** The earlier note about a "pre-existing clipping at 390 px" was a misreading of a downscaled screenshot. Rect measurements show the cards were never cut by the felt; the real defect was a 2 px gutter and a hand wider than its container. T9 fixes the cause, not the symptom.

**L12 (evidence, T10).** `npm test` → `OK · 252542` (14 new assertions: full ranking, approval of the coach's own card, deterministic and rng-free advice, no mutation of the game). Chrome/CDP: coach off by default; enabling shows the panel, persists `coach: true` and survives reload; playing `oros-3` produced «El entrenador habría jugado Dos de espadas.» with its reason. Screenshot of the panel checked at desktop.
