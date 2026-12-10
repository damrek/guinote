/* ==========================================================================
   tests/ai-levels.js · Seeded head-to-head between AI levels
   Usage: node tests/ai-levels.js [pairs]
   Each pair plays the SAME hands twice, switching each team's level,
   so the deal never favors a side.
   ========================================================================== */
"use strict";
import type {} from "http";

const { loadEngine } = require("../tools/load-engine") as typeof import("../tools/load-engine");

const G = loadEngine();
const PAIRS = Number(process.argv[2]) || 12;
/* A seeded sample must not hide a regression: the expert level has measured
   95.8 % over these pairs, so 85 % is a floor, not a target. */
const MIN_WIN_RATE = 85;

function playMatch(seed: number, levels: Guinote.AiLevel[]): Guinote.Game {
  const game = new G.Game({ seed });
  game.newMatch({ seed });
  game.players.forEach((player, index) => {
    player.aiLevel = levels[index];
  });
  game.ai.rng = G.mulberry32((seed * 2654435761) >>> 0);

  let steps = 0;
  while (!game.matchOver && steps++ < 8000) {
    if (game.phase === "playing") {
      const player = game.currentPlayer;
      const legal = G.Rules.legalCards(game, player);
      const chosen = game.ai.choose(player);
      if (!legal.some((card) => card.id === chosen.id)) {
        throw new Error("Jugada ilegal de " + player.name + ": " + chosen.id);
      }
      game.playCard(player.id, chosen.id);
    } else if (game.phase === "trickEnd") {
      game.completeTrick();
    } else if (game.phase === "handEnd") {
      game.nextHand();
    } else {
      break;
    }
  }
  if (!game.matchOver) throw new Error("La partida no termina (semilla " + seed + ")");
  return game;
}

const EXPERT: Guinote.AiLevel[] = ["experto", "normal", "experto", "normal"];
const NORMAL: Guinote.AiLevel[] = ["normal", "experto", "normal", "experto"];

let expertStones = 0;
let normalStones = 0;
let expertWins = 0;
let normalWins = 0;
const started = Date.now();

for (let seed = 1; seed <= PAIRS; seed++) {
  const a = playMatch(seed, EXPERT);
  const b = playMatch(seed, NORMAL);

  expertStones += a.stones[0] + b.stones[1];
  normalStones += a.stones[1] + b.stones[0];
  if (a.stones[0] > a.stones[1]) expertWins += 1;
  else normalWins += 1;
  if (b.stones[1] > b.stones[0]) expertWins += 1;
  else normalWins += 1;
}

const matches = PAIRS * 2;
const seconds = ((Date.now() - started) / 1000).toFixed(1);
const winRate = ((expertWins / matches) * 100).toFixed(1);

console.log(
  "experto vs normal · " +
    matches +
    " partidas (" +
    PAIRS +
    " pares) en " +
    seconds +
    " s\n" +
    "  victorias: experto " +
    expertWins +
    " – normal " +
    normalWins +
    " (" +
    winRate +
    "%, mínimo " +
    MIN_WIN_RATE +
    "%)\n" +
    "  piedras:   experto " +
    expertStones +
    " – normal " +
    normalStones,
);

const failures: string[] = [];
if (Number(winRate) < MIN_WIN_RATE) failures.push("victorias por debajo del mínimo");
if (expertStones <= normalStones) failures.push("piedras insuficientes");
if (failures.length > 0) {
  console.error("FALLO: el nivel experto ha perdido fuerza (" + failures.join(", ") + ").");
  process.exitCode = 1;
}
