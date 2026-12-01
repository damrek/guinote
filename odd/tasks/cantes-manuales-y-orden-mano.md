# Cantes manuales y orden de la mano

Objective: let the human declare the classic 20/40 cantes and choose on which side the trumps sit in his hand.
Branch: `feat/cantes-manuales-orden-mano` · Delivery: `ask-on-risk` · Test runner: `node tests/validation.js`

## Specs

**S1 — Chip de orden de triunfos.** «un chip junto a la mano». In the classic and mesa variants alike, a chip above the human hand shows the current side (`Triunfo a la izquierda` / `Triunfo a la derecha`) and flips it on click. The change applies immediately, without re-dealing, and is remembered in `guinote.options` as `handOrder: "left" | "right"` (default `left`, today's behaviour). Only the human hand is reordered; the engine keeps its own hand order, and the strength order inside every suit does not change.

**S2 — Cantes manuales del humano.** «Me gustaría que los cantes los tenga que hacer el usuario.» In the classic variant, only the human must declare a cante: chips `Cantar 40` / `Cantar 20` appear above the hand while he still holds both trump cards of the pair (As+Tres / Rey+Caballo), the pair has not been played, and that cante has not been sung yet. Clicking one adds the points to his team, logs the cante and disables it. If he plays one of the two cards without singing, the cante is lost. The three AI players keep declaring their cantes automatically when they play the first card of the pair. The mesa variant has no cantes and shows no chip.

**S3 — Cantes en la partida guardada.** The cantes already declared in the hand travel in `Game.toState()` / `Game.fromState()` (`sungCantes`), so a reload cannot sing the same cante twice. Old saves without the field load as if nothing had been sung. `resetHandState()` clears it for the next hand.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S2, S3 | inline | pending | — |
| T2 | S1 | inline | pending | — |
| T3 | S1, S2 | inline | pending | — |
| T4 | S1, S2 | inline | pending | — |

## Log

**L1.** «En el modo clásico entiendo que se puede cantar las 20 o las 40, como se hace?, no he visto en la interfaz como hacerlo cuando se da la casuística. Me gustaría también añadir una opción en la mano de poder ordenar las cartas triunfo a la izquierda o la derecha. Hazme las preguntas que consideres oportunas.»

**L2.** «1) un chip junto a la mano. Me gustaría que los cantes los tenga que hacer el usuario.»

**Decision — cante rule.** A cante is singable at any moment of a live hand (`playing` or `trickEnd`) while the player still holds both cards of the pair and it has not been declared. Playing one of the two cards without singing loses it; this is the classic rule and follows from the user having to declare it.

**Decision — AI.** Only seat 0 (the human) sings manually. Seats 1-3 keep the automatic cante on playing the first card, so the classic variant does not become asymmetric against the AI. Simulated hands (`AI` expert rollouts) keep the same seat rule.
