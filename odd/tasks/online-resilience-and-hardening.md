# Online resilience, hardening and quality gates

Branch: `feat/online-resilience-and-hardening`. Delivery: `ask-on-risk` (local work units; push/PR later).
Runners: `npm test`, `npm run test:server`, `npm run test:ui`, `npm run bench`, `npm run lint`.

## Specs

- **S1** The WebSocket server must detect half-open connections: a ping/pong heartbeat every
  30 s (configurable) and `terminate()` of a socket that misses it. `close()` must clear the interval.
- **S2** An exception thrown inside a room timer or `pump` must never kill the process. The room
  halts, logs `room.halted`, and tells its clients with `{t:"error"}`.
- **S3** AFK policy (user's words): "pausar la mesa y avisar, que espere 45 s y sino que la IA
  juegue por él hasta que se reconecte". Applies to `playing`, `trickEnd` and `canteEnd`. The 45 s
  must be configurable for tests. Any game action or reconnection clears AFK.
- **S4** A player who joins a match already in progress takes the free seat and plays: the engine
  player keeps their nick/initial and `isHuman = true`.
- **S5** Reloading the page during an online match returns to the same seat: the room code lives in
  the URL (`?sala=CODE`) and the token stays in `guinote.rooms`.
- **S6** Strict CSP with no `'unsafe-inline'` for scripts or styles. No inline `style` attribute may
  remain in markup produced by the client. Security headers on every static response (200, 304,
  400, 404): CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`.
- **S7** `hello` (joining) is rate-limited per IP; each IP has a connection cap; the rate-guard map
  is bounded.
- **S8** A browser E2E covers: create room, second human joins, the host starts, both play, the
  browser never receives the other hand, and a reload rejoins the same seat.
- **S9** `npm run bench` fails when the expert level's win rate drops below 85 % or it does not
  beat normal on stones. The bench stays deterministic.
- **S10** Split `src/ui/ui.js` (turn loop and online bridge) and extract the WebSocket session from
  `server.js` into `server/session.js`. No behavior change; all suites stay green.

## Tasks

- T1 [S1, S2, S3, S4] heartbeat, crash-safe timers, AFK takeover, late-join takeover — inline — done
- T2 [S3, S5] client AFK/reconnect UI and room code in the URL — inline — done
- T3 [S6, S7] security headers, strict CSP, inline-style refactor, join/connection limits — inline — done
- T4 [S8] browser E2E of the online flow — inline — done
- T5 [S9] bench quality gate — inline — done
- T6 [S10] split ui.js and extract the WS session — inline — done

## Log

### L1 (user, verbatim)

> Revisa el estado actual del proyecto, audita el codebase y propón hasta 5 mejoras de alto impacto. Hazme todas las preguntas que consideres oportunas.

### L2 (user, verbatim)

> 1) por el 1. 2) pausar la mesa y avisar, que espere 45 s y sino que la IA juegue por él hasta que se reconecte. 3) jugar. 4) CSP estricto y refactorizacion. 5) implementa todo en una rama nueva

### L3 — Audit evidence (parent)

Baseline `c6f35c0`, main clean. `npm test` 247 774 checks OK; lint clean; bench 95.8 %.
Findings: no WS heartbeat; `Room.schedule` has no `try/catch` (reproduced: an engine throw in a
timer exits the process); `pump` waits forever on `connected` humans; `join` mid-match leaves the
engine player with the AI's name and `isHuman: false`; no CSP/security headers; `hello` unlimited;
no browser E2E for the online flow; bench only fails when expert does not beat normal; two inline
`style="..."` builders block a strict CSP (`renderer-table.js:243`, `renderer-overlays.js:173`).

### L4 — T1/T2 implemented

`Room.awaitHuman`/`afkTimeout`/`touch`/`clearPending`/`halt`; `pump` split into a guarded wrapper
and `pumpUnsafe`; `viewFor` adds the rotated `afk[]` and `turnRemainingMs`. Heartbeat (30 s,
configurable) and per-IP cap in `server.js`. Late join syncs `name`/`initial`/`isHuman` through
`syncPlayer`. Client: `ui-online.js` tracks `onlineAfk`/`onlineOffline`, ticks the countdown, and
`lobby` writes `?sala=CODE` on join; `Net` emits `giveup` after the retries. The E2E exposed two
latent bugs: the lobby called a missing `this.escape` and the local turn loop kept `busy = true`
when switching to online; both fixed in this unit.

### L5 — T3 implemented

`securityHeaders()` on every static response with a strict CSP, `X-Frame-Options`, referrer and
permissions policy; `join` limit and bounded rate map; per-IP connection cap. The two inline
`style="..."` builders are gone: hand stagger via `:nth-child(1..6)` and confetti via CSSOM.

### L6 — T4/T5 implemented

`tests/ui.js` drives the real online flow: create a room, a Node WebSocket joins as the second
human, the host starts, both play, the browser never receives the foreign hand, and a reload
rejoins the same seat (`?sala=` + token). `tests/ai-levels.js` fails below 85 % or when the expert
does not beat normal on stones.

### L7 — T6 implemented

`server/session.js` owns the socket-to-room mapping and `sendJson`; `server.js` keeps HTTP,
heartbeat and limits. `ui/ui.js` keeps the class, `ui/ui-turns.js` the match loop, `ui/ui-online.js`
the server bridge and `ui/ui-boot.js` creates `Guinote.app`; `G.UI.TIMING` is the shared constant.

### L8 — Verification

`npm run lint` clean; `npm test` 32 layout + 247 774 engine checks; `npm run test:server` 291
checks; `npm run test:ui` 22 checks; `npm run bench` 95.8 % (gate 85 %). Docs updated:
`README.md`, `AGENTS.md`, `docs/manual.md`, `docs/deploy.md`, `MEMORY.md` (still ≤ 200 lines).
