# Online weight and HTTP caching

Objective: cut what the online mode downloads (validators, gzip, palette card art) without a
build step or a new dependency, and keep local `file://` play untouched.
Branch: `feat/online-weight-and-cache` · Delivery: `ask-on-risk` · Test runner: `node tests/server.js`

## Specs

**S1 — Static validators.** Every static response carries `ETag` (derived from size and mtime,
so it changes when content changes) and `Last-Modified`. A request whose `If-None-Match` matches
the current `ETag`, or whose `If-Modified-Since` is not older than the file's mtime, gets `304`
with the same validators, no body and no `Content-Length`; `index.html` and the card art both
behave this way, so a reload costs bytes only for what changed.

**S2 — gzip for text.** When `Accept-Encoding` includes gzip, `html`, `js`, `css`, `json` and
`svg` are sent with `Content-Encoding: gzip`, `Content-Length` of the compressed body and
`Vary: Accept-Encoding`. Without that header the body is the raw file (same `Content-Type`).
PNG, ICO and every other binary type are never gzipped. `zlib` is built in: no dependency.

**S3 — Cache policy.** HTML, JS and CSS keep `Cache-Control: no-cache` (revalidate every time,
now cheap); everything under `assets/` gets `public, max-age=31536000, immutable`, because card
art is frozen per filename (replace an image by changing its name). `X-Content-Type-Options:
nosniff`, the `PUBLIC_DIRS`/`PUBLIC_FILES` whitelist and the path-traversal check stay as they
are. The whitelist semantics do not change, but the resolved path must stay inside its own
folder: a decoded `%2f` can no longer smuggle `..` past the URL parser and publish `server/`,
`tests/` or any other repository file (found while writing S6, see L4).

**S4 — HEAD.** `HEAD` answers with the same status and headers as `GET`, including
`Content-Length`, and never sends a body.

**S5 — Card art weight.** `assets/cards/*.png` are recompressed to 256-colour palette PNGs with
their transparency preserved, roughly 1,225 KB → 325 KB (−73%), and pass a visual check at the
rendered card size (~100-118 px wide) and at native 208 px.

**S6 — HTTP tests.** `tests/server.js` proves S1-S4 over a real listener with `http.request`:
`200` + `ETag` + `Last-Modified`; matching `If-None-Match` → `304`; `If-Modified-Since` → `304`;
a bogus validator → `200`; gzip requested → `Content-Encoding: gzip` and the decoded body equals
the plain body; plain request → no `Content-Encoding`; PNG → no gzip and the immutable policy;
`HEAD` → headers with an empty body; whitelist 404s unchanged.

**S7 — Memory.** `MEMORY.md` records the static delivery contract (validators, gzip types, the
immutable assets rule, palette art) inside its 200-line budget.

**S8 — Escaped path closed.** `/assets/..%2fserver.js` and `/css/..%2f..%2fserver.js` answer
`404`: `resolvePublic` checks the resolved path against the whitelisted folder, not only against
the repository root, so `decodeURIComponent` cannot turn a `%2f` into a path escape.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S3, S4, S6, S8 | inline | done | `f41c8aa` (S8) + `4331781` (S1-S4, S6) |
| — | verification | verifier | done | PASS S1-S8, no blockers |
| T2 | S5 | inline | done | `9fd0532` |
| T3 | S7 | inline | done | `4331781` |
| T4 | S8, S6 | inline | done | `ff2a891` (NUL crash, found by the verifier) |

## Log

**L1.** «Lee @odd/handoff-2026-12-03.md y continua con el punto 4»

**L2.** Scope comes from the handoff's "Pending — point 4: online weight and caching": validators
+ 304, gzip text, `assets/` immutable, palette card PNGs, HTTP tests, `MEMORY.md` entry. Measured
baseline (headless Chrome, `127.0.0.1`, fresh profile): first load 33 requests / 605,358 bytes,
reload 605,045 bytes; text 306 KB raw → 78 KB gzip; cards 1,225 KB → ~325 KB at 256 colours.

**L3.** Evidence while exploring: card PNGs are `RGBA 208×319` with ~790-1,050 anti-aliased edge
pixels. Pillow `quantize(colors=256, method=FASTOCTREE)` keeps per-index alpha (PNG `tRNS` table),
so interactions stay soft; measured 1,254,729 → 332,874 bytes, worst PSNR 35.6 dB
(`espadas-11.png`, `copas-11.png`), visually indistinguishable at 118 px and at 208 px.
Node suppresses the body of a `HEAD` response by itself while keeping the headers set.

**L4.** The new HTTP tests exposed a real hole: `GET /assets/..%2fserver.js` returned `200` and
served `server.js` («el servidor nunca publica server/» was false for encoded slashes). The URL
parser normalizes a literal `../` but not `%2e%2e%2f`, so `decodeURIComponent` produced
`assets/../server.js` and `path.resolve` walked out of `assets/` while staying inside the
repository. `resolvePublic` now compares against `path.resolve(ROOT, top)`, and three encoded
paths are pinned in `tests/server.js` (`websocketFlow`). Scope note: the handoff said not to
touch the traversal check; a discovered security hole is a named high-risk item (2), so it is
fixed here with its tests and called out in the commit.

**L5.** Measured with headless Chrome 158, fresh profile, CDP `Network` events, first load vs
reload: **34 requests / 156,178 bytes → 33 requests / 7,744 bytes**. Text on the wire 90,144
bytes (HTML 9,782; CSS 19,341; JS ~61 KB); the eight card PNGs loaded by the page 66,034 bytes.
On reload every text resource answers `304` (24 of 24, ~300 bytes of headers each) and the
immutable card art comes from cache with 0 wire bytes. Baseline was 605,358 and 605,045.
`assets/cards` is 1,254,729 → 332,874 bytes (41 files); transparency survives as a 256-entry
`tRNS` table with ~2,500 anti-aliased edge pixels per card.

**L6.** Final local checks on `9fd0532`: `npm run lint` clean; `npm test` OK · 247774
comprobaciones · 80 partidas · 507 manos · 5870 bazas · 17634 sondas; `npm run test:server`
OK · 217 comprobaciones; `npm run test:ui` OK · 15 comprobaciones (the headless page loads the
palette art through gzip and the 304 path). No engine file and no file:// code were touched, and
there is still no new dependency or build step.

**L7.** Independent verifier (`gentle-ai-verify`, read-only, scratch copies of `e91df31` and the
candidate): **PASS on S1-S8, no candidate-caused blockers**. It mutation-tested the suite
(constant ETag, disabled 304, disabled gzip, reverted folder check, `no-cache` on assets → each
one fails a named assertion), tried 49 escape paths (all 404, every 200 `sha256` matches its own
disk file), and confirmed HEAD parity, gzip weights and the ETag derivation.

It found a pre-existing remote crash: `/assets/cards/oros-1.png%00` reached `fs.stat`, which
throws synchronously on a null byte and killed the process (the old handler crashed from
`fs.readFile` the same way). Fixed in `ff2a891` with a decoded-NUL check before the disk is
touched, and the suite grew to 232 assertions pinning that 400, the ETag derivation, the
`If-None-Match` list and `*`, gzip `q` weights, and HEAD of an asset and of a 404.

Advisories kept as documented behaviour: `If-None-Match: W/"tag"` is not matched with weak
comparison, so it costs a 200 instead of a 304, and `Accept-Encoding: *` is answered with
identity even though gzip would be permitted. Neither breaks a browser.
