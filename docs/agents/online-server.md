# Online server

- Online code lives in CommonJS under `server/`; the browser side only adds
  `src/net/net.ts` and `src/net/lobby.ts`.
- Protocol messages are `{t: ...}` objects; `Room` talks to sockets through `send(msg)`
  and `server/session.ts` serializes them to JSON.
- `server.ts` owns the heartbeat, the per-IP cap and the limits.
- A connected human who does not act for `afkMs` (45 s) is marked AFK and the AI plays
  that seat until they act or reconnect (`Room.pump` / `awaitHuman`).
- The server is the only authority and the per-seat view (`server/view.ts`,
  `Game.fromView`) never receives foreign hands or hidden cards; see
  [engine-contracts.md](engine-contracts.md#server-authority).
- Deploy: `Dockerfile` and `docs/deploy.md` (proxy `/ws` upgrade, TLS, limits).
