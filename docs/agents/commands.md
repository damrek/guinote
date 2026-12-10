# Commands

Package manager: **npm** (no wrapper). `ws` is the runtime dependency of the online
server only; dev-only tooling never reaches the browser or the server. `oxfmt` formats
the JS/TS sources (`npm run fmt`; CI runs `npm run fmt:check`); `css/`, `*.html` and
`*.md` are hand-crafted and outside its scope. Don't add more tooling unless asked.

## Run

- Build first: `npm install` once, then `npm run build` (tsc compiles into `dist/`).
  `file://` support is intentional: open `index.html` directly, no server needed for
  the local table.
- Online: `npm start` (builds and runs `dist/server.js`; defaults to
  `http://localhost:8787`; `PORT=3000`, `HOST=127.0.0.1` to listen locally only).
- Container: `docker build -t guinote .` then `docker run -p 8787:8787 guinote`. Deploy
  notes (proxy with the `/ws` upgrade, TLS, `ALLOWED_ORIGINS`, limits) live in
  `docs/deploy.md`.

## Check

- `npm test`: builds, then the compiled `dist/tests/` suites — cascade order and the
  two score blocks, 80 seeded AI-vs-AI matches and the runner. They must end with
  `OK ...`.
- `npm run test:server`: rooms, per-seat filtering,
  reconnect, kick, late join, AFK takeover, the heartbeat, the per-IP cap, rate limits,
  a full hand, one real WebSocket flow and the security headers.
- `npm run test:ui`: boots the real page in headless Chrome;
  checks the six card buttons, the options sheet, focus return, persistence, a clean
  console and the online flow (create, second human joins, both play, reload rejoins the
  seat). Needs `npm install` and Chrome (`CHROME_PATH` when it is not in a known place).
- `npm run bench [pares]`: seeded experto-vs-normal
  head-to-head; each deal is played twice so the reparto never favours a side. Fails if
  the expert drops below 85 % or does not beat normal on stones.

## Lint

`npm run lint` (or `npx oxlint .`), before finishing a change. `.oxlintrc.json` is the
only config: oxlint's default `correctness` rules plus `eqeqeq`, `no-var`,
`prefer-const` and a tightened `no-unused-vars`. The per-folder `env`/`globals` carry
the architecture — see [architecture.md](architecture.md). A rule that reports dead
code is fixed in the code, not disabled inline.

## CI

GitHub Actions runs fmt:check, lint, the build, the engine, server and UI suites and
the bench on Node 22 and 24 for pushes to `main` and pull requests. A second job builds
the Docker image and smokes it: it starts the container and fails unless `GET /`
answers, so a broken `Dockerfile`, a missing entry point or an empty `dist/` cannot pass.
