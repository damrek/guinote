# Online mode ready to publish

Objective: make the online server safe and boring to expose — bounded failures, origin checks,
rate limits, structured logs, a container image and a deployment guide — without new runtime
dependencies.
Branch: `feat/online-deploy` · Delivery: `ask-on-risk` · Test runner: `node tests/server.js`

## Specs

**S1 — Structured logs.** Every server event writes one JSON line (`at`, `level`, `event`, plus
fields such as `code`, `seat`, `origin`) to stdout, or stderr for `warn`/`error`. `LOG_LEVEL`
(`debug|info|warn|error`, default `info`) filters them. Room create/join, rejected origins, rate
limits, uncaught message failures and the listen line use it; no handshakes, tokens or hidden
cards are ever logged.

**S2 — A bad message never kills the process.** The whole message handler runs inside one
`try/catch`: a throw is logged (`message.failed` with type, room and seat) and answered with
`{t:"error"}`, and the socket stays open for the next message. Parsing errors keep today's
message.

**S3 — Origin check.** The WebSocket upgrade accepts a request when it has no `Origin` (CLI,
tests, native clients), when the origin's host equals the request `Host` (same-origin), or when
it is listed in `ALLOWED_ORIGINS` (comma-separated, also injectable as `createServer({
allowedOrigins })`). Any other origin is rejected (401) and logged as `ws.origin_rejected`; the
`/ws` path is the only one upgraded.

**S4 — Basic rate limits.** Chat is limited per socket to 10 messages in 10 seconds; room
creation is limited per client address to 5 in a minute. Over the limit the client gets a clear
`{t:"error"}` and the event is logged; the limits are `createServer({ limits })` overrides so the
tests do not wait. Reconnections keep a fresh chat budget; the room cap (200) still bounds memory.

**S5 — Container image.** `Dockerfile` on `node:22-alpine`: `npm ci --omit=dev`, only the files
the server serves or needs, `USER node`, `PORT=8787`, a `HEALTHCHECK` that requests `/`, and
`CMD ["node", "server.js"]`. `.dockerignore` keeps `node_modules`, `.git`, tests, docs and the
task notes out of the build context. The image builds and answers `GET /` (200, gzip) and a
rejected WebSocket origin (401).

**S6 — Deployment guide.** `docs/deploy.md` (Spanish, like the rest of the docs) covers: build
and run the image, environment (`PORT`, `HOST`, `ALLOWED_ORIGINS`, `LOG_LEVEL`), a reverse proxy
with the `/ws` upgrade for nginx and Caddy, TLS, why limits key on the proxy address, and the
health endpoint. `README.md` links it from "Jugar online".

**S7 — Tests.** `tests/server.js` proves S1-S4 over the real listener: a throwing room method is
answered and logged without dropping the socket, `Origin` same-origin/absent/allowed connect and
a foreign origin gets 401, the 11th chat message and the 6th room are rejected, and the normal
flows still pass.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S7 | inline | pending | — |
| T2 | S3, S7 | inline | pending | — |
| T3 | S4, S7 | inline | pending | — |
| T4 | S5, S6 | inline | pending | — |
| T5 | verification | verifier | pending | — |

## Log

**L1.** «recuerdame de que iba el punto 5 que no lo recuerdo» → «implementalo».

**L2.** Scope from the handoff backlog («Point 5 — server ready to publish»): Dockerfile,
reverse-proxy guide with WebSocket upgrade, per-message try/catch with structured logs, `Origin`
check and basic chat/create rate limits. The handoff also says not to publish the online mode
without points 4 and 5; point 4 is already on the base branch.

**L3.** Baseline facts: `server.js` parses JSON in a `try/catch` but calls `Room` methods with no
guard, so a throw inside the message handler is uncaught; there is no `Origin` validation and no
rate limit. `ws` is the only runtime dependency; `tools/load-engine.js` is needed at runtime
because the server reuses `src/engine` in a `vm`; `docker` is available locally, so the image can
be built and smoked.
