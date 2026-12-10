# TypeScript migration

Objective: migrate all 34 JS sources (~10,500 lines) to TypeScript (route: full `.ts`
+ `tsc` build into `dist/`), replacing ESLint with oxlint and adopting oxfmt, with zero
behavior change. Branch: `feat/typescript-migration`. Delivery strategy: ask-on-risk.
Test runner: `npm test` / `npm run test:server` / `npm run test:ui` / `npm run bench`,
all after `npm run build`; `tsc` (typescript@7, native) and oxlint gates included.

## Specs

S1. Verbatim request: "i'd like to migrate the project to typescript". Route chosen on
    the decision page: "Full TypeScript + build step", user note: "using oxlint and
    oxfmt".
S2. Browser loading keeps classic `<script>` tags in the same order (architecture.md:
    no ES modules, no reordering); compiled output preserves the IIFE `window.Guinote`
    pattern and behavior. Sources keep `"use strict"` IIFEs; shared types live in
    `src/types/*.d.ts` (declaration-only: no emit, no script tag, not in
    tools/load-engine.js).
S3. `dist/` mirrors the repo root (`tsc`, `rootDir: "."`, `outDir: "dist"`). Everything
    runs from dist after `npm run build`: index.html tags point at `dist/src/...`,
    compiled tests require compiled siblings, `npm start` runs `dist/server.js`, the
    engine vm loader reads `dist/src/engine/*.js`. Repo-root static consumers
    (load-engine `ROOT`, tests/layout.js `ROOT`) resolve the repo root two levels up
    from their dist location; server.js publishes `dist` instead of `src`.
S4. Zero behavior change: every work-unit commit keeps build + lint + `fmt:check` +
    `npm test` + `npm run test:server` green; `npm run test:ui` at milestones
    (foundation, after UI migration, at close); bench output identical to the baseline
    captured on main.
S5. oxlint replaces ESLint with per-folder env/globals parity (engine stays DOM-free by
    construction; guard proven by probe); oxfmt is the formatter (defaults already match
    the documented style: 2-space, double quotes, semicolons, printWidth 100).
    conventions.md and commands.md updated in the same units.
S6. Docs updated alongside behavior: AGENTS.md (identity + commands), README.md,
    docs/agents/{architecture,conventions,commands}.md, MEMORY.md entry within its
    200-line budget.

## Tasks

T1 | S5,S6 | inline | oxfmt: .oxfmtrc.json + devDep + fmt scripts + pure reformat | done · 3336255 (fmt:check + lint + npm test green)
T2 | S5,S6 | inline | oxlint: .oxlintrc.json parity, remove ESLint, engine DOM-free probe | done · c4d80fa (probe-proven: document and process flagged in src/engine)
T3 | S3,S4,S6 | inline | build foundation: tsconfig + dist rewiring (index.html, load-engine/layout ROOT, PUBLIC_DIRS, package.json, CI, .gitignore, Dockerfile, docs) + full gates | done · 4920ea2 — build+test+test:server+test:ui+lint+fmt:check+bench all green from dist
T4 | S1,S2,S4 | inline | src/types/*.d.ts + engine to .ts: cards, scoring, rules | done · be7a4a5 — emit diff vs shipped dist: 3 header + superseded-JSDoc comment lines only; test 166/247774/714, server 298, bench 24·23–1·119–43 identical; DOM-free guard re-proven on .ts
T5 | S1,S2,S4 | delegated (context backstop) | engine to .ts: ai, game | done (hash lands in the next unit's doc update) — emit diff vs shipped dist: renamed headers only; bench 24·23–1 (95.8%) · 119–43 identical; test 247774+714, server 298, lint clean, fmt:check clean
T6 | S1,S2,S4 | delegated (backstop) | engine to .ts: match-runner, coach + bench diff vs baseline | done (hash lands in the next unit's doc update) — emit diff: renamed headers only; bench 24·23–1 (95.8%) · 119–43 identical; test 247774+714, server 298, lint + fmt:check clean; engine 7/7 .ts
T7 | S1,S2,S4 | delegated (backstop) | src/shared + src/ui to .ts | done (hash lands in the next unit's doc update) — 13 files, emit diffs comment-only; tests/layout.js source filter → .ts; test:ui milestone 40 green; bench identical; lint/fmt/test/server green; guinote.d.ts +~500 lines (interface-layer ambients + Lobby forward-declared for T8)
T8 | S1,S2,S4 | delegated (backstop) | src/net to .ts | done (hash lands in the next unit's doc update) — emit diff: renamed headers only; bench identical; Net ambient added (NetHandlers as METHOD declarations → bivariance), Lobby forward refined (LobbyRoom.you/hostSeat nullable, source-proven); test/server/lint/fmt green
T9 | S1,S2,S4 | delegated → inline (Go usage limit) | server.js + server/ + tools/ to .ts (@types/node, @types/ws) | done (hash lands in the next unit's doc update) — 5 files, emit diffs comment-only; oxlint server.ts glob added (DOM-free guard re-proven); test 166/247774/714, server 298, lint+fmt clean, bench identical
T10 | S1,S4 | delegated → inline (usage limits) | tests to .ts | done (hash lands in the next unit's doc update) — 6 suites; emit: marker line per file + one object trailing comma (runner) + 3 erased-cast paren pairs (server), all provably inert; the other 4 files token-identical; test 166/247774/714, server 298, ui 40, bench identical
T11 | S1,S4,S6 | inline | close-out: drop allowJs, final tsconfig, docs pass, all gates + test:ui + bench | done · HEAD of this branch — 34/34 sources .ts, zero .js outside dist; build+fmt:check+lint+test+test:server+test:ui (40)+bench (24·23–1·119–43) all green

## Log

L1. "i'd like to migrate the project to typescript" (verbatim).
L2. Decision (choice page): route "Full TypeScript + build step", note "using oxlint
    and oxfmt". The no-build identity (AGENTS.md, architecture.md, commands.md) is
    knowingly traded for real .ts sources; ESLint→oxlint and oxfmt adoption come from
    the user's note.
L3. Recon: 34 .js files / 10,503 lines; typescript@7.0.2 (native port: emit done, same
    tsconfig semantics), oxlint@1.97.0 (env/globals/overrides supported),
    oxfmt@0.82.0 (defaults match the house style; --check/--list-different for CI).
    CI matrix Node 22/24 + pinned Chrome for test:ui; bench is the engine's behavior
    canary (seeded, each deal played twice).
L4. Design: dist mirrors the repo so output paths stay stable while .js and .ts
    coexist (ratchet: allowJs true, checkJs off — every commit builds and tests green
    from dist; strict applies to each file as it becomes .ts). Route declared inline
    for T1-T3 (small understood changes); later units stay inline unless the context
    backstop fires.
L5. T1 evidence (commit 3336255): pure reformat of the sources (36 files, 3569+/2090-);
    fmt:check, ESLint, layout+validation+runner suites all green after the reformat.
L6. T2 evidence: devDeps swapped to oxlint (eslint/@eslint/js/globals removed),
    .oxlintrc.json mirrors the per-folder globals architecture. Probe showed oxlint's
    default category omits no-undef — enabled explicitly; engine DOM-free guard
    re-proven (document and process flagged inside src/engine, zero false positives
    elsewhere). Both unicorn/no-new-array findings in Game.fromView fixed as
    Array.from({ length: n }, () => null), preserving the null-filled contract;
    npm test (247774 + 714 assertions) and test:server (298) green.
L7. RDD switch read: off (decided by global, clone-local unset). No native review
    lifecycle; ordinary checks apply and delivery stays human-owned.
L8. T3 evidence: tsc@7 builds 33 files into dist/ (mirrors the repo). TRAP found live:
    `module: Node16` wraps every file as a CommonJS module and injects `__esModule`
    boilerplate, which explodes the IIFE engine inside the vm loader ("exports is not
    defined"); `module: CommonJS` keeps script files scripts (tsc7 removed node10
    resolution, so moduleResolution is left to its default). Gates from dist: test
    (166/247774/714), test:server (298), test:ui (40), lint, fmt:check all green.
    Bench baseline: 24 partidas · experto 23–1 (95.8%) · piedras 119–43.
L9. Miss caught in T3: the T2 commit left `"lint": "eslint ."` in package.json (its
    gates had run `npx oxlint` directly instead of `npm run lint`). Fixed with the
    scripts rewrite; gates now run through the npm scripts.
L10. T3 rewiring: index.html 22 tags → dist/src; load-engine and tests/layout.js ROOT
     resolve the repo root two levels up from dist; PUBLIC_DIRS src→dist;
     tests/server.js module-fetch asserts repointed (/dist/src/ui/ui.js,
     /dist/src/shared/dom.js); Dockerfile two-stage (bookworm-slim build for the native
     tsc binary, alpine runtime) — image build NOT run here (no Docker daemon);
     CI adds fmt:check and an explicit build step.
L11. T4 (types): `src/types/guinote.d.ts` declares the ambient `Guinote` namespace
     (domain types + registry members + `Window.Guinote: typeof Guinote`); each IIFE
     types its param `(function (G: typeof Guinote)` and bootstraps with the erased
     cast `{} as typeof Guinote` (a bare `{}` is not assignable to the full registry
     type). tsc7 traps, live: constructor `this.x =` never declares a property in .ts,
     so every ctor-assigned prop needs a `declare` field (a plain field would emit
     defineProperty boilerplate under the ES2022 default); ambient `const` members are
     read-only (TS2540), so the registry declares `let`; `declare static X: T` is valid
     and keeps `Scoring.LAST_TRICK_BONUS` (assigned right after registration) required
     and emit-free.
L12. T4 (emit discipline): tsc7 reprints everything in its own canonical style (4-space
     indent, hoisted file-level "use strict" prologue), so the zero-behavior comparison
     is `tsc(.ts)` vs the shipped `tsc(.js)` in dist/, never vs the source bytes. The
     T4 emit diff is exactly the renamed headers plus the @param/@returns JSDoc lines
     the real signatures superseded — zero executable deltas; bench confirms.
L13. T4 (oxlint): bare `Guinote` in `typeof Guinote` positions needs a root-level
     `globals: { "Guinote": "readonly" }` (oxlint resolves globals from config, not
     from .d.ts declarations). .oxlintrc.json touched → DOM-free guard re-proven on
     the renamed sources: document + process both flagged in src/engine, zero false
     positives elsewhere.
L14. T4 evidence: gates from dist all green — test 166/247774/714, test:server 298,
     bench 24 partidas · experto 23–1 (95.8%) · piedras 119–43, identical to the
     baseline; fmt:check + lint clean; README file map now names the .ts sources.
L15. TRAP (git, caught live at T5 review): `git mv` stages the rename with the OLD
     blob and every edit after it stays unstaged until an explicit `git add`. The
     first T4 commit shipped .js content at .ts paths (renames showed 100%
     similarity). Fix: add each renamed file, amend, and verify — but the first
     amend also swept the worker's staged ai/game renames in, so the four index
     paths went back to 4920ea2 (`git reset 4920ea2 -- <paths>`) before the second
     amend (be7a4a5). Rule for every ratchet commit: explicit `git add` per renamed
     file, then `git show --stat` must show <100% similarity plus a typed-line
     spot check at HEAD.
L16. T5 (delegated to one bounded worker — the advisory ~150k context backstop fired,
     per the L4 route note; parent kept git, doc and mirror). ai.ts + game.ts typed
     under strict; guinote.d.ts +436 additive lines: Game/AI/MatchRunner ambients
     (MatchRunner declared ahead for T6, verified against match-runner.js), the
     MatchState/HydrateState/ViewState save contracts, discriminated ok-result
     unions, PlayRecord/SavedTrickEntry. Worker findings worth keeping: oxlint DOES
     flag no-control-regex and DOES honor eslint-disable-next-line — the comment in
     Names.clean is an ACTIVE suppression, never remove it (restored after the
     handoff wrongly called it stale); TS7 does not propagate property-assignment
     narrowing into whole-object assignability, so lastHandToState/FromState return
     through erased `as` casts (provable by the preceding unconditional assignment);
     passExchange and `G.SUITS[this.trumpSuit]` needed no cast at all (assignment
     narrowing is stronger than predicted). Emit diff: the two renamed headers only;
     bench identical (24 · 23–1 · 119–43); all gates green.
L17. T6 (delegated, same backstop route): match-runner.ts + coach.ts typed; the engine is
     now fully TypeScript. CoachAdvice ambient added; MatchRunner ambient verified against
     the source, one source-proven refinement: applyStep's step param widens to
     `RunnerStep | null | undefined` (its own `!step` no-op guard). match-runner.ts keeps a
     local flat `ApplyStep` interface so the exported object stays assignable via
     contravariance; coach.ts keeps its projection local. Emit diff: renamed headers only;
     bench identical; test 247774+714, server 298, lint zero warnings, fmt byte-level no-op.
L18. T7 (delegated): shared/dom + the 12 ui modules typed; the S4 "after UI migration"
     milestone passed (test:ui 40, full gates, bench 24 · 23–1 (95.8%) · 119–43 identical).
     tests/layout.js reads the .ts sources it audits (extension-only filter fix, L17). Emit
     rules discovered live: tsc7 PRESERVES source wraps on member chains and if-conditions
     but COLLAPSES wrapped arrow bodies, call-argument lists and parameter lists — oxfmt's
     rewraps are emit-safe only on the collapsible shapes, so chains/conditions stay
     hand-wrapped (this drove receiver-casts like ui-turns' `as Applied`, which keeps the
     97-char closeTrick condition byte-identical). Timer fields type as NodeJS.Timeout
     under types:["node"]+DOM (bare setTimeout resolves to the Node overload). Lobby is
     forward-declared in guinote.d.ts from src/net/lobby.js source (grep-proven: only
     lobby.js touches G.Net; ui.js consumes G.Lobby) — T8 refines it like T6 did
     MatchRunner. guinote.d.ts first 639 lines byte-identical to HEAD (additive section
     only).
L19. T8 (delegated): net.ts + lobby.ts typed; the whole of src/ is now TypeScript.
     Load-bearing pattern: NetHandlers declares its handlers as METHOD declarations
     (`message?(payload: unknown): void`) so handler params stay bivariant under
     strictFunctionTypes and the lobby annotates its arrows cast-free — a property/
     index-signature shape would be contravariant and reject them. The T7 Lobby forward
     declaration was wrong on two counts (LobbyRoom.you and hostSeat() are number | null;
     status mutates) — refined against source. saveRoomToken's delete-path cast is
     behavior-provable, not value-provable (code can be null there; the erased cast keeps
     JS's null→"null" coercion byte-identical and delete-tokens["null"] is a no-op on a
     well-formed store). ServerMessage models only the six t's the lobby acts on; "pong"
     stays typed-out with the runtime default-break. @types/node + @types/ws already in
     devDependencies (T9 needs no install). Bench identical; all gates green.
L20. T9 (delegated worker hit an infrastructure limit — OpenCode Go 5-hour cap — after
     staging the five renames and typing them; the parent finished the unit INLINE from
     that state: build was already clean, scratch root copies removed, full gates run).
     Trap: the oxlint node override named `server.js` literally, so the renamed `server.ts`
     lost the node env and no-undef flagged `console` at two sites — added `"server.ts"`
     to that files array; touched .oxlintrc.json → DOM-free guard re-proven (document and
     process flagged in src/engine, zero false positives). No ambient refinements needed;
     zero `any`/`@ts-ignore` escapes in the five files. Emit diffs: renamed headers plus
     two renamed file-mention comments only; test 166/247774/714, server 298, bench 24 ·
     23–1 (95.8%) · 119–43 identical; lint zero warnings.
L21. T10 (worker hit the free usage limit mid-typing; parent finished tests/ui.ts
     inline): making the test scripts modules is mandatory for strict typing (top-level
     names collide across global scripts), and tsc7 CommonJS then emits exactly one
     `Object.defineProperty(exports, "__esModule", { value: true });` marker per test
     (probed: no zero-emit module form exists). AUTHORIZED: the marker line per file,
     because the emit rule is the proof instrument for zero behavior change, not the
     criterion; the marker is inert in standalone test entry points. Additional
     emit deltas, all token-classified against the pre-edit tsc(.js) baseline: 4 of 6
     files are token-identical apart from the marker; runner has one object-literal
     trailing comma and server three paren pairs around erased casts. Every delta is
     provably behavior-neutral, and the full suites (166 / 247774 / 298 / ui 40 /
     bench 24 · 23–1 · 119–43) pin the outcome.
L22. T11 close-out: `allowJs`/`checkJs` dropped from tsconfig (34/34 sources are .ts,
     zero .js outside dist/), include updated to server.ts; architecture.md and
     MEMORY.md stop describing the ratchet and state the migration is complete. Final
     gates: build, fmt:check, lint, test (166/247774/714), test:server (298), test:ui
     (40) and bench (24 partidas · experto 23–1 · 95.8% · piedras 119–43) all green.
     The feature is complete on feat/typescript-migration; delivery (push/PR/merge)
     remains the user's decision.
L23. Review of the branch found three build/deploy defects, fixed in three work units
     (716a4bd Docker image + CI smoke, 9b8af7e static allowlist narrowed to `dist/src`,
     02eb6fd browser timer types + layout guards), each independently verified. Gates
     after the fixes: 192/247774/714, server 309, ui 40, bench unchanged, image builds
     and serves. Delivery decision (user): one PR with `size:exception` — the diff is
     mechanical and the emitted JS was diffed against main — so PR #6 into `main` holds
     all 14 commits; no chained slices.
