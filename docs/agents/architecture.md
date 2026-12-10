# Architecture (easy to break)

## Script loading

Sources compile with `tsc` (`npm run build`) into `dist/`, which mirrors the repo;
`index.html` loads the classic scripts from there, in order:

1. engine: `cards → scoring → rules → ai → game → match-runner → coach`
2. shared/UI: `shared/dom → ui/card-art → ui/sheet → ui/options → ui/renderer →
   ui/renderer-table → ui/renderer-panels → ui/renderer-overlays → ui/sound`
3. network: `net/net → net/lobby`
4. app: `ui/ui → ui/ui-turns → ui/ui-online → ui/ui-boot`

Do not use ES modules or reorder; register any new script in `index.html`. Sources
are `.ts` (the migration is complete: `tsc` typechecks all of them under `strict`,
and `src/types/*.d.ts` holds the shared ambient types); the compiled `.js` keeps
every path under `dist/` unchanged.

## Module shapes

Every browser file is an IIFE extending `window.Guinote`:

```js
(function (G) { ... })(window.Guinote = window.Guinote || {});
```

`server.ts` and `server/*.ts` are CommonJS for Node. `tools/load-engine.ts` is the single
list of engine files and evaluates them in a `vm` context, so the server and both test
suites reuse the exact rules, deal and AI. A new engine module is registered in
`tools/load-engine.ts` and `index.html` and nowhere else; never duplicate the list.
`tests/validation.ts` loads the engine through `tools/load-engine.ts`, so a plain
`require("src/engine/game")` fails: the sources are never evaluated. Focused Node checks
call `loadEngine()` from the compiled loader — `require("./dist/tools/load-engine.js")`
after `npm run build` (it reads `dist/src/engine/*.js`).

## Layers

- `src/engine/` must stay DOM-free. oxlint gives it only ES globals plus `window` and
  `console`, so `no-undef` fails the moment it reaches for `document` or `localStorage`.
- `src/ui/` needs the DOM.
- `src/net/` needs a browser but no DOM at load time.
- `src/shared/` holds browser helpers used by more than one interface module.

`Renderer` keeps its class in `ui/renderer.ts`; the table, panels and overlays add their
methods from `ui/renderer-*.ts` through `Object.assign`. `UI` follows the same split:
`ui/ui.ts` holds the class and boots nothing, `ui-turns.ts` adds the match loop,
`ui-online.ts` the server bridge and `ui-boot.ts` creates `Guinote.app` last.

The per-folder oxlint `env`/`globals` encode this: `src/engine/` gets builtin ES plus
`window` and `console`;
`src/shared`, `src/net` and `src/ui` get the browser globals; `server.ts`, `server/`,
`tools/` and `tests/` get Node's.

## Static delivery

`server.ts` publishes only `css/`, `assets/` and `dist/src/` (the compiled page). The
compiled server, tools and test suites under `dist/` are never served: keep the allowlist
in `resolvePublic` in step with that, because everything under a published tree is public.
