# Reglamento de guiñote: cantes, siete y reparto

Objective: align the classic variant with the documented guiñote rules: Rey+Sota cantes (40 trump, 20 non-trump), declaration only after winning a trick, optional seven exchange and the last-trick winner dealing next.
Branch: `feat/reglamento-guinote` · Delivery: `ask-on-risk` · Test runner: `node tests/validation.js`

## Specs

**S1 — Cante pair and value.** «grupo 1 con pareja de rey + sota». The classic cante uses **Rey + Sota** (ranks 12 and 10) of the same suit. The **40** is the pair of the trump suit. The **20** is each pair of a non-trump suit (up to three per team). The trump pair is never a 20. Rey+Caballo no longer sings. A team can score up to 100 cante points in a hand (40 + 3x20). `availableDeclarations` returns `{points, suit}` entries; `declarePair` takes points and suit. The saved `sungCantes` keeps its number list; a new optional `sungCanteSuits` key carries the suits, so old saves load and a legacy 20 without suit blocks further 20s in that hand. Mesa keeps no cantes.

**S2 — Declaration window.** Only the team that just won a trick may sing, after the trick is completed and the cards drawn, before the next card is played. One cante per won trick; `Pasar` closes the window for that trick. With several 20s the team sings one per won trick. The last trick also sings: the hand does not close until the window is resolved. The human decides for his team; the AI partner sings after the human passes; AI-only seats sing automatically (40 first). Playing a card without singing loses that cante for the trick. A new `canteEnd` phase sits between `trickEnd` and `playing`/`handEnd`.

**S3 — Seven of trump.** «grupo 2 al completo». The automatic deal-time exchange is removed. After the team wins a trick and **before drawing**, the team holding the seven of trump may exchange it for the face-up card when that card is a value card (As, Tres, Rey, Caballo or Sota). The seven becomes the face-up card. The human gets a `Cambiar el siete` chip; the AI exchanges when it holds the seven and the move is a value card. No exchange in mesa, after the face-up card is drawn, or with a valueless face-up card.

**S4 — Dealer.** «también el grupo 3». The next hand is dealt by the player who won the last trick; the player to his right leads. The first hand keeps the current dealer (id 3) so the human leads. Abandoned and replayed hands keep their current behaviour.

**S5 — UI, online and saves.** Chips: `Cantar 40`, `Cantar 20 en <suit>`, `Cambiar el siete`, `Pasar`. The local `advance()` loop pauses on the exchange and cante windows; the server `pump()` does the same online. The online lobby gains the variant selector (today every room is mesa), and the protocol gains `declare` with suit, `exchange`, `pass-exchange` and `pass-cante`. The view carries the window state. Game state stays `v: 1`; the new keys are optional. `docs/manual.md`, the in-game rules, `AGENTS.md`, `MEMORY.md` and the old cantes spec are updated.

**S6 — Verification.** `npm test`, `npm run test:server` and `npm run lint` stay green. New coverage: pair and values, no trump 20, several 20s, window and one-per-trick, last trick, pass, seven exchange, dealer, legacy save and mesa unchanged. Manual browser check at 390/768/1280 and, in phase 2, two online clients. Independent verifier for the persisted-save change.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2, S5 | inline | done | feature commit |
| T2 | S3, S4 | inline | done | feature commit |
| T3 | S5 | inline | done | feature commit |
| T4 | S5 | inline | done | feature commit |
| T5 | S5 | inline | done | feature commit |
| T6 | S6 | inline | done | feature commit |

## Log

**L1.** «revisa el reglamento: https://thejokerhouse.com/es/juegos-de-cartas/reglas-del-guinote y https://www.guiñote.org/reglamento/ . Revisa si hay que hacer más modificaciones, antes de hacerlas (si las hay) muestramelas.»

**L2.** «grupo 1 con pareja de rey + sota, aplica también el grupo 2 al completo y también el grupo 3, muestrame el plan»

**L3.** «apruebo»

**Decisions.** Cante pair = Rey+Sota (source: guiñote.org and the guiñote-specific sources; Joker House's main article says Caballo but its own two-player guide says Sota). 40 = trump pair, 20 = non-trump pairs. One cante per won trick. Seven exchange only with a value face-up card. Online phase included. Scoring stays stones (the 101/mangas system is a separate product decision).

**Evidence.** `npm test` → layout 19, validation 247775 checks, 80 matches, 507 hands; `npm run test:server` → 171 checks; `npm run lint` clean. Legacy saves keep loading (`sungCantes` numbers, optional `sungCanteSuits`). Real Chrome UI: with seed 196 and Clásica, winning a trick with the As of trump shows `Cantar 20 en oros` and `Pasar`; clicking adds 20. With seed 87 (seven of trump in hand, Caballo of trump visible), winning the trick shows `Cambiar el siete`; clicking swaps it and the seven stays face up.
