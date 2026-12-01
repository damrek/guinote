/* ==========================================================================
   tests/ai-levels.js · Enfrentamiento sembrado entre niveles de la IA
   Uso: node tests/ai-levels.js [pares]
   Cada par juega las MISMAS manos dos veces, cambiando el nivel de cada pareja,
   así el reparto no favorece a nadie.
   ========================================================================== */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);

for (const file of ["cards.js", "scoring.js", "rules.js", "ai.js", "game.js"]) {
  const full = path.join(__dirname, "..", "js", file);
  vm.runInContext(fs.readFileSync(full, "utf8"), ctx, { filename: file });
}

const G = ctx.Guinote;
const PAIRS = Number(process.argv[2]) || 12;

function playMatch(seed, levels) {
  const game = new G.Game({ seed });
  game.newMatch({ seed });
  game.players.forEach((player, index) => {
    player.aiLevel = levels[index];
  });
  game.ai.rng = G.mulberry32(seed * 2654435761 >>> 0);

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

const EXPERT = ["experto", "normal", "experto", "normal"];
const NORMAL = ["normal", "experto", "normal", "experto"];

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
  "experto vs normal · " + matches + " partidas (" + PAIRS + " pares) en " + seconds + " s\n" +
  "  victorias: experto " + expertWins + " – normal " + normalWins +
  " (" + winRate + "%)\n" +
  "  piedras:   experto " + expertStones + " – normal " + normalStones
);

if (expertWins <= normalWins) {
  console.error("AVISO: el nivel experto no supera al normal en esta muestra.");
  process.exitCode = 1;
}
