# Cantes manuales y orden de la mano

> Superseded by `odd/tasks/reglamento-guinote.md`: the classic cantes are now Rey+Sota (40 trump,
> 20 each other suit), declared only after winning a trick, and the seven exchange is optional.

Objective: let the human declare the classic 20/40 cantes and choose on which side the trumps sit in his hand.
Branch: `feat/cantes-manuales-orden-mano` · Delivery: `ask-on-risk` · Test runner: `node tests/validation.js`

## Specs

**S1 — Chip de orden de triunfos.** «un chip junto a la mano». In the classic and mesa variants alike, a chip above the human hand shows the current side (`Triunfo a la izquierda` / `Triunfo a la derecha`) and flips it on click. The change applies immediately, without re-dealing, and is remembered in `guinote.options` as `handOrder: "left" | "right"` (default `left`, today's behaviour). Only the human hand is reordered; the engine keeps its own hand order, and the strength order inside every suit does not change.

**S2 — Cantes manuales del humano.** «Me gustaría que los cantes los tenga que hacer el usuario.» In the classic variant, only the human must declare a cante: chips `Cantar 40` / `Cantar 20` appear above the hand while he still holds both cards of the pair (As+Tres de triunfo / Rey+Caballo de cualquier palo), the pair has not been played, and that cante has not been sung yet. Clicking one adds the points to his team, logs the cante and disables it. If he plays one of the two cards without singing, the cante is lost. The three AI players keep declaring their cantes automatically when they play the first card of the pair. The mesa variant has no cantes and shows no chip.

**S3 — Cantes en la partida guardada.** The cantes already declared in the hand travel in `Game.toState()` / `Game.fromState()` (`sungCantes`), so a reload cannot sing the same cante twice. Old saves without the field load as if nothing had been sung. `resetHandState()` clears it for the next hand.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S2, S3 | inline | done | `0e9b797` |
| T2 | S1 | inline | done | `0e9b797` |
| T3 | S1, S2 | inline | done | `0e9b797` |
| T4 | S1, S2 | inline | done | `dbc952f` |

## Log

**L1.** «En el modo clásico entiendo que se puede cantar las 20 o las 40, como se hace?, no he visto en la interfaz como hacerlo cuando se da la casuística. Me gustaría también añadir una opción en la mano de poder ordenar las cartas triunfo a la izquierda o la derecha. Hazme las preguntas que consideres oportunas.»

**L2.** «1) un chip junto a la mano. Me gustaría que los cantes los tenga que hacer el usuario.»

**L3.** «tengo un rey y un caballo de oros pero no me aparece para cantar las 20» — «era local con variante clásica» — «aplica todas las correcciones». Decision: the 20 is King and Knight of any suit; the 40 stays Ace and Three of trump. `docs/manual.md` and the in-game Reglas now say «20 con Rey y Caballo de cualquier palo».

**Decision — cante rule.** A cante is singable at any moment of a live hand (`playing` or `trickEnd`) while the player still holds both cards of the pair and it has not been declared. Playing one of the two cards without singing loses it; this is the classic rule and follows from the user having to declare it.

**Decision — AI.** Only seat 0 (the human) sings manually. Seats 1-3 keep the automatic cante on playing the first card, so the classic variant does not become asymmetric against the AI. Simulated hands (`AI` expert rollouts) keep the same seat rule.

**Evidence — implementation.** `node tests/validation.js` → `OK · 252567 comprobaciones`. Real UI in headless Chrome (seed 210, clásica, triunfo copas): «Triunfo a la izquierda» and «Cantar 40» render above the hand; the cante adds 40, logs it and removes the chip; the order chip moves the trumps to the right and stores `handOrder: "right"`; 390 px width has no horizontal overflow. On the base engine the new tests are red: `availableCantes`/`compareCards` are undefined and the human auto-sings 40.

**Evidence — verification.** Independent verifier: S1 PASS, S2 PASS, S3 PASS, no blockers. 635 engine probes and 27 real-UI checks at 390/768/1280 passed; the mesa variant stays byte-identical to the baseline (130 points, same stones); the classic hand is 130 + sung cantes with no double count. Its durable probes are now block 4i of `tests/validation.js` (`OK · 252581`).
