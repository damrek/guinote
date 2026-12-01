/* ==========================================================================
   tests/validation.js · Comprobaciones automáticas del motor de guiñote
   Uso: node tests/validation.js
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
const { Card, Deck, Rules, Scoring, Game } = G;

let assertions = 0;
function assert(condition, message) {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const card = (suit, rank) => G.FULL_DECK.find((c) => c.suit === suit && c.rank === rank);

/* --------------------------------------------------------------------------
   1. Baraja, valores y orden
   -------------------------------------------------------------------------- */
const deck = Deck.create();
assert(deck.length === 40, "la baraja debe tener 40 cartas");
assert(new Set(deck.map((c) => c.id)).size === 40, "las 40 cartas deben ser únicas");
assert(Scoring.totalCardPoints() === 120, "las cartas deben sumar 120 puntos");

const rebuilt = Deck.cardById("oros-10");
assert(rebuilt && rebuilt.rank === 10 && rebuilt.fullName === "Sota de oros",
  "cardById reconstruye una carta a partir de su id");
assert(Deck.cardById("oros-8") === null, "cardById rechaza un rango inexistente");

const unsorted = Deck.create();
const unsortedIds = unsorted.map((c) => c.id).join(",");
const shuffled = Deck.shuffle(unsorted, mulberry32(5));
assert(unsorted.map((c) => c.id).join(",") === unsortedIds,
  "shuffle no modifica la baraja original");
assert(shuffled.length === 40 && shuffled.map((c) => c.id).join(",") !== unsortedIds,
  "shuffle devuelve una baraja mezclada");

const values = {};
const powers = {};
for (const c of deck) {
  values[c.rank] = c.value;
  powers[c.rank] = c.power;
}
assert(values[1] === 11, "As = 11");
assert(values[3] === 10, "Tres = 10");
assert(values[12] === 4, "Rey = 4");
assert(values[11] === 3, "Caballo = 3");
assert(values[10] === 2, "Sota = 2");
assert(values[7] === 0 && values[2] === 0, "las blancas valen 0");
assert(powers[1] > powers[3] && powers[3] > powers[12] && powers[12] > powers[11] &&
  powers[11] > powers[10] && powers[10] > powers[7], "orden de fuerza correcto");

/* --------------------------------------------------------------------------
   2. Reglas de comparación
   -------------------------------------------------------------------------- */
assert(Rules.beats(card("espadas", 2), card("oros", 1), "oros", "espadas") === true,
  "cualquier triunfo supera a un palo normal");
assert(Rules.beats(card("oros", 1), card("espadas", 2), "oros", "espadas") === false,
  "un palo normal no supera a un triunfo");
assert(Rules.beats(card("espadas", 1), card("espadas", 3), "espadas", "oros") === true,
  "el As supera al Tres del mismo palo");
assert(Rules.beats(card("copas", 2), card("oros", 1), "oros", "espadas") === false,
  "un descarte no supera al palo de salida");

assert(Scoring.handPoints([
  { cards: [card("oros", 1), card("copas", 3), card("espadas", 12), card("bastos", 10)], winnerTeam: 0, last: false },
  { cards: [card("oros", 3), card("copas", 1), card("espadas", 3), card("bastos", 1)], winnerTeam: 1, last: true }
])[0] === 27, "puntos de baza y última correctos");

const tie = Scoring.handWinner([65, 65], 1);
assert(tie.team === 1 && tie.tie === true, "empate a 65: gana quien hizo la última baza");
assert(Scoring.handWinner([70, 60], 0).team === 0, "gana quien más puntos tiene");

/* --------------------------------------------------------------------------
   3. Legalidad en casos concretos
   -------------------------------------------------------------------------- */
function arrastreGame() {
  const game = new Game({ rng: mulberry32(1) });
  game.newMatch();
  game.handNumber = 1;
  game.stock = [];
  game.trumpCard = card("oros", 1);
  game.trumpCardDrawn = true;
  game.trumpSuit = "oros";
  game.phase = "playing";
  game.trick = [];
  game.turn = 0;
  game.players[0].hand = [];
  game.players[1].hand = [];
  game.players[2].hand = [];
  game.players[3].hand = [];
  return game;
}

{
  const game = arrastreGame();
  game.players[0].hand = [card("copas", 1), card("copas", 2), card("espadas", 3)];
  game.trick = [{ playerId: 3, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[0]);
  assert(info.mode === "montar", "con el palo de salida y pudiendo superar, debe montar");
  assert(info.cards.length === 1 && info.cards[0].id === "copas-1", "solo el As de copas monta");
}
{
  const game = arrastreGame();
  game.players[2].hand = [card("copas", 4), card("copas", 5), card("oros", 2)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[2]);
  assert(info.mode === "assist-partner", "si gana la pareja, solo hay que asistir");
  assert(info.cards.every((c) => c.suit === "copas"), "asistencia con el palo de salida");
}
{
  const game = arrastreGame();
  game.players[1].hand = [card("oros", 5), card("oros", 2), card("bastos", 4)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "fallar", "vacío y sin ganar la baza: debe fallar si puede");
  assert(info.cards.every((c) => c.suit === "oros"), "solo puede fallar con triunfos");
}
{
  const game = arrastreGame();
  game.players[1].hand = [card("bastos", 4), card("espadas", 5)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "free-void", "sin palo y sin triunfo puede descartar cualquiera");
}
{
  const game = arrastreGame();
  game.players[1].hand = [card("oros", 3), card("oros", 2), card("bastos", 4)];
  game.trick = [
    { playerId: 3, card: card("copas", 4) },
    { playerId: 0, card: card("oros", 5) }
  ];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "fallar", "pisar: hay que superar el triunfo que va ganando");
  assert(info.cards.length === 1 && info.cards[0].id === "oros-3",
    "pisar: solo el triunfo de mayor fuerza es legal");
}
{
  const game = arrastreGame();
  game.players[2].hand = [card("bastos", 4), card("espadas", 5)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[2]);
  assert(info.mode === "free-partner", "vacío y con la pareja ganando: descarte libre");
}
{
  const game = new Game({ rng: mulberry32(2) });
  game.newMatch();
  game.trick = [{ playerId: 3, card: card("copas", 3) }];
  game.turn = 0;
  const info = Rules.legalInfo(game, game.players[0]);
  assert(info.cards.length === game.players[0].hand.length, "fase libre: todas las cartas son legales");
}

/* --------------------------------------------------------------------------
   4. Abandonar una mano no deja puntos parciales
   -------------------------------------------------------------------------- */
{
  const game = new Game({ rng: mulberry32(77) });
  game.newMatch();
  while (game.phase !== "trickEnd") {
    const player = game.currentPlayer;
    game.playCard(player.id, game.ai.choose(player).id);
  }
  game.completeTrick();
  assert(game.lastPlay === null, "cerrar la baza limpia lastPlay");
  assert(game.handPoints[0] + game.handPoints[1] > 0, "la baza jugada suma puntos");
  game.dealNewHand();
  assert(game.totalPoints[0] === 0 && game.totalPoints[1] === 0,
    "la mano abandonada no contamina el acumulado");
  assert(game.accountedCards() === 40, "tras abandonar se reparten 40 cartas");
  assert(game.players.every((p) => p.hand.length === 6), "tras abandonar hay 6 por jugador");
  assert(game.handPoints[0] === 0 && game.handPoints[1] === 0,
    "la nueva mano empieza con 0 puntos");
}

/* --------------------------------------------------------------------------
   5. Partidas completas IA contra IA
   -------------------------------------------------------------------------- */
let matches = 0;
let hands = 0;
let tricks = 0;

for (let seed = 1; seed <= 80; seed++) {
  const game = new Game({ rng: mulberry32(seed * 7919) });
  game.newMatch();

  assert(game.players.every((p) => p.hand.length === 6), "reparto de 6 cartas");
  assert(game.stock.length === 15 && game.trumpCard, "15 ocultas + triunfo visible");
  assert(game.accountedCards() === 40, "40 cartas contabilizadas al repartir");

  let steps = 0;
  let handPlayed = new Set();

  while (!game.matchOver && steps++ < 20000) {
    if (game.phase === "playing") {
      assert(game.accountedCards() === 40, "40 cartas contabilizadas durante la mano");
      const player = game.currentPlayer;
      const legal = Rules.legalCards(game, player);
      assert(legal.length > 0, "siempre existe una jugada legal");
      const chosen = game.ai.choose(player);
      assert(legal.some((c) => c.id === chosen.id), "la IA elige una carta legal");
      assert(player.hand.some((c) => c.id === chosen.id), "la IA juega de su propia mano");
      assert(!handPlayed.has(chosen.id), "ninguna carta se juega dos veces");
      const result = game.playCard(player.id, chosen.id);
      assert(result.ok, "la jugada de la IA es aceptada");
      handPlayed.add(chosen.id);
    } else if (game.phase === "trickEnd") {
      const before = game.history.length;
      const info = game.completeTrick();
      assert(info, "completeTrick devuelve información");
      assert(game.history.length === before + 1, "se añade una baza al historial");
      assert(game.handPoints[0] + game.handPoints[1] <= 130, "puntos de mano dentro de 130");
      assert(game.accountedCards() === 40, "40 cartas contabilizadas tras robar");
      assert(game.players.every((p) => p.hand.length <= 6), "ninguna mano supera 6 cartas");
      assert(game.history[game.history.length - 1].winnerId === info.winner.playerId,
        "el ganador del historial coincide");
      tricks += 1;
    } else if (game.phase === "handEnd") {
      const total = game.handPoints[0] + game.handPoints[1];
      assert(total === 130, "cada mano suma 130 puntos (sumó " + total + ")");
      assert(handPlayed.size === 40, "se juegan las 40 cartas");
      assert(game.accountedCards() === 40, "40 cartas al cerrar la mano");
      assert(game.history.length === 10, "la mano tiene 10 bazas");
      const last = game.history[game.history.length - 1];
      assert(last.last === true, "la última baza está marcada");
      assert(last.points === last.cardPoints + 10, "la última baza suma 10 de últimas");
      const sum = game.history.reduce((s, h) => s + h.points, 0);
      assert(sum === 130, "el historial suma 130");
      assert(game.stones[0] + game.stones[1] === game.handsWon[0] + game.handsWon[1],
        "piedras y manos ganadas coinciden");
      hands += 1;
      game.nextHand();
      handPlayed = new Set();
      assert(game.players.every((p) => p.hand.length === 6), "la nueva mano reparte 6");
      assert(game.accountedCards() === 40, "la nueva mano contabiliza 40");
    } else {
      break;
    }
  }

  assert(game.matchOver, "la partida termina");
  assert(Math.max(...game.stones) === game.matchTarget, "una pareja alcanza el objetivo");
  matches += 1;
}

console.log(
  "OK · " + assertions + " comprobaciones · " +
  matches + " partidas · " + hands + " manos · " + tricks + " bazas"
);
