# Commands

Package manager: **npm** (no wrapper). `ws` is the runtime dependency of the online
server only; dev-only tooling never reaches the browser or the server. `oxfmt` formats
the JS/TS sources (`npm run fmt`; CI runs `npm run fmt:check`); `css/`, `*.html` and
`*.md` are hand-crafted and outside its scope. Don't add more tooling unless asked.

## Run

- Local: open `index.html` directly. `file://` support is intentional; no build and no
  server needed for the local table.
- Online: `npm install` once, then `npm start` (defaults to `http://localhost:8787`;
  `PORT=3000`, `HOST=127.0.0.1` to listen locally only).
- Container: `docker build -t guinote .` then `docker run -p 8787:8787 guinote`. Deploy
  notes (proxy with the `/ws` upgrade, TLS, `ALLOWED_ORIGINS`, limits) live in
  `docs/deploy.md`.

## Check

- `npm test` (`tests/layout.js` then `tests/validation.js`): cascade order and the two
  score blocks, then 80 seeded AI-vs-AI matches. Both must end with `OK ...`.
- `npm run test:server` (or `node tests/server.js`): rooms, per-seat filtering,
  reconnect, kick, late join, AFK takeover, the heartbeat, the per-IP cap, rate limits,
  a full hand, one real WebSocket flow and the security headers.
- `npm run test:ui` (or `node tests/ui.js`): boots the real page in headless Chrome;
  checks the six card buttons, the options sheet, focus return, persistence, a clean
  console and the online flow (create, second human joins, both play, reload rejoins the
  seat). Needs `npm install` and Chrome (`CHROME_PATH` when it is not in a known place).
- `npm run bench [pares]` (or `node tests/ai-levels.js`): seeded experto-vs-normal
  head-to-head; each deal is played twice so the reparto never favours a side. Fails if
  the expert drops below 85 % or does not beat normal on stones.

## Lint

`npm run lint` (or `npx eslint .`), before finishing a change. `eslint.config.js` is the
only config: ESLint's recommended rules plus `eqeqeq`, `no-var`, `prefer-const` and a
tightened `no-unused-vars`. No formatting rules, because the files keep hand-aligned
literals and section banners. The per-folder globals carry the architecture — see
[architecture.md](architecture.md). A rule that reports dead code is fixed in the code,
not disabled inline.

## CI

GitHub Actions runs lint, the engine, server and UI suites and the bench on Node 22 and 24
for pushes to `main` and pull requests.
