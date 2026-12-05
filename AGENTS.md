# AGENTS.md

Guiñote aragonés: a dependency-free vanilla JS card game for the browser, with an
optional authoritative online server. The local table opens `index.html` directly; the
online mode needs `ws`. Spanish UI and domain terms, no framework, no build step.
Durable decisions and traps live in `MEMORY.md`; rules in `docs/manual.md`; quick start
and file map in `README.md`.

Package manager: **npm** (no wrapper). `ws` is the runtime dependency of the online
server only; ESLint is dev-only.

## Commands

| Task | Command |
|---|---|
| Play locally | open `index.html` directly (`file://`) |
| Run online | `npm install` once, then `npm start` (`PORT` / `HOST`) |
| Engine + layout | `npm test` |
| Online server | `npm run test:server` |
| UI smoke (Chrome) | `npm run test:ui` |
| AI bench | `npm run bench [pares]` |
| Lint | `npm run lint` |

Coverage, environment requirements and Docker: [docs/agents/commands.md](docs/agents/commands.md).

## Where to look

Read the file for the area you touch before changing it:

- [Architecture](docs/agents/architecture.md) — script order, IIFE/CommonJS layers, engine registration.
- [Engine contracts](docs/agents/engine-contracts.md) — phases, turns, invariants, seeds, product rules, AI limits, server authority.
- [Conventions](docs/agents/conventions.md) — commits, branches, code style, frozen Spanish literals, rule-mode strings.
- [UI and CSP](docs/agents/ui-and-csp.md) — renderer, delegated listeners, strict CSP, CSS cascade, animations.
- [Online server](docs/agents/online-server.md) — protocol, AFK, reconnect, security headers, deploy.
- [Project memory](docs/agents/project-memory.md) — when and how to update `MEMORY.md`.
