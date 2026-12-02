/* ==========================================================================
   tests/validation.js · Automatic checks for the guiñote engine
   Usage: node tests/validation.js
   ========================================================================== */
"use strict";

const { loadEngine } = require("../tools/load-engine");

const G = loadEngine();
const { Deck, Rules, Scoring, Game } = G;
const Coach = G.Coach;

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
   1. Deck, values and order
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
   2. Comparison rules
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
   3. Legality in concrete cases
   -------------------------------------------------------------------------- */
function endgameGame() {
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
  const game = endgameGame();
  game.players[0].hand = [card("copas", 1), card("copas", 2), card("espadas", 3)];
  game.trick = [{ playerId: 3, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[0]);
  assert(info.mode === "overtake", "con el palo de salida y pudiendo superar, debe montar");
  assert(info.cards.length === 1 && info.cards[0].id === "copas-1", "solo el As de copas monta");
}
{
  const game = endgameGame();
  game.players[2].hand = [card("copas", 4), card("copas", 5), card("oros", 2)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[2]);
  assert(info.mode === "assist-partner", "si gana la pareja, solo hay que asistir");
  assert(info.cards.every((c) => c.suit === "copas"), "asistencia con el palo de salida");
}
{
  const game = endgameGame();
  game.players[1].hand = [card("oros", 5), card("oros", 2), card("bastos", 4)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "trump", "vacío y sin ganar la baza: debe fallar si puede");
  assert(info.cards.every((c) => c.suit === "oros"), "solo puede fallar con triunfos");
}
{
  const game = endgameGame();
  game.players[1].hand = [card("bastos", 4), card("espadas", 5)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "free-void", "sin palo y sin triunfo puede descartar cualquiera");
}
{
  const game = endgameGame();
  game.players[1].hand = [card("oros", 3), card("oros", 2), card("bastos", 4)];
  game.trick = [
    { playerId: 3, card: card("copas", 4) },
    { playerId: 0, card: card("oros", 5) }
  ];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "trump", "pisar: hay que superar el triunfo que va ganando");
  assert(info.cards.length === 1 && info.cards[0].id === "oros-3",
    "pisar: solo el triunfo de mayor fuerza es legal");
}
{
  const game = endgameGame();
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
   4. Abandoning a hand leaves no partial points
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
   4b. Legality and public-information invariants
   -------------------------------------------------------------------------- */

/* Properties derived from the rules, not from the implementation. */
function assertLegalProperties(game, player, info) {
  const handIds = new Set(player.hand.map((c) => c.id));
  assert(info.cards.every((c) => handIds.has(c.id)), "las cartas legales salen de la mano");

  if (game.trick.length === 0) {
    assert(info.cards.length === player.hand.length, "salir de mano: cualquier carta es legal");
    return;
  }
  if (!game.stockExhausted) {
    assert(info.cards.length === player.hand.length, "fase libre: cualquier carta es legal");
    return;
  }

  const ledSuit = game.trick[0].card.suit;
  const best = Rules.bestPlay(game.trick, game.trumpSuit);
  const suitCards = player.hand.filter((c) => c.suit === ledSuit);
  const beats = (c) => Rules.beats(c, best.card, ledSuit, game.trumpSuit);

  if (best.playerId === player.partnerId) {
    if (suitCards.length > 0) {
      assert(info.cards.every((c) => c.suit === ledSuit), "pareja ganando: solo se asiste");
    } else {
      assert(info.cards.length === player.hand.length, "pareja ganando sin palo: descarte libre");
    }
    return;
  }

  if (suitCards.length > 0) {
    if (suitCards.some(beats)) {
      assert(info.cards.every(beats), "montar: toda carta legal supera la baza");
    } else {
      assert(info.cards.every((c) => c.suit === ledSuit), "asistir: toda carta legal es del palo");
    }
    return;
  }

  const beatingTrumps = player.hand.filter((c) => c.suit === game.trumpSuit && beats(c));
  if (beatingTrumps.length > 0) {
    assert(info.cards.every((c) => c.suit === game.trumpSuit && beats(c)),
      "fallar: toda carta legal es un triunfo que supera");
  } else {
    assert(info.cards.length === player.hand.length, "sin obligación: descarte libre");
  }

  const illegal = player.hand.filter((c) => !info.cards.some((l) => l.id === c.id));
  if (illegal.length > 0) {
    assert(typeof info.must === "string" && info.must.length > 0,
      "toda carta ilegal trae su motivo");
  }
}

let probes = 0;

/*
 * The AI may only decide with public information. If we swap one card
 * between two foreign hands, the public projection does not change (same union
 * of unseen cards, same sizes, same voids), so the chosen play
 * must still be the same. It is a canary test: it catches a real leak,
 * it does not prove the absence of all of them.
 */
function assertPublicInfoOnly(game, player) {
  if (Rules.legalCards(game, player).length < 2) return;
  const others = game.players.filter((p) => p.id !== player.id && p.hand.length > 0);
  if (others.length < 2) return;

  const a = others[0];
  const b = others[1];
  const cardA = a.hand[0];
  const cardB = b.hand[0];
  const originalRng = game.ai.rng;

  game.ai.rng = mulberry32(4242);
  const first = game.ai.choose(player).id;

  a.hand[0] = cardB;
  b.hand[0] = cardA;
  game.ai.rng = mulberry32(4242);
  const second = game.ai.choose(player).id;

  a.hand[0] = cardA;
  b.hand[0] = cardB;
  game.ai.rng = originalRng;

  probes += 1;
  assert(second === first,
    "la IA depende de una mano oculta (mano " + game.handNumber + ", baza " +
    game.currentTrickNumber + ", jugador " + player.name + ")");
}

/* --------------------------------------------------------------------------
   4c. Seed and hand replay
   -------------------------------------------------------------------------- */
{
  const layout = (g) =>
    g.players.map((p) => p.hand.map((c) => c.id).join("+")).join("|") +
    "#" + g.stock.map((c) => c.id).join("+") + "#" + g.trumpCard.id;

  const a = new Game({ seed: 2024 });
  a.newMatch();
  const firstLayout = layout(a);

  const b = new Game({ seed: 2024 });
  b.newMatch();
  assert(layout(b) === firstLayout, "la misma semilla reparte la misma mano");

  const c = new Game({ seed: 2025 });
  c.newMatch();
  assert(layout(c) !== firstLayout, "otra semilla reparte otra mano");

  assert(typeof a.seed === "number", "la partida expone su semilla");

  while (a.phase !== "trickEnd") {
    const player = a.currentPlayer;
    a.playCard(player.id, a.ai.choose(player).id);
  }
  a.completeTrick();
  assert(a.totalPoints[0] + a.totalPoints[1] > 0, "la baza jugada acumula puntos");

  const dealer = a.dealer;
  assert(a.replayHand() === true, "repetir mano se acepta a mitad de mano");
  assert(layout(a) === firstLayout, "repetir mano reparte las mismas cartas");
  assert(a.handNumber === 1, "repetir la mano 1 sigue siendo la mano 1");
  assert(a.dealer === dealer, "repetir mano no cambia el repartidor");
  assert(a.totalPoints[0] === 0 && a.totalPoints[1] === 0,
    "repetir mano no contamina el acumulado");
  assert(a.accountedCards() === 40, "repetir mano deja 40 cartas");
  assert(a.players.every((p) => p.hand.length === 6), "repetir mano reparte 6 por jugador");

  const d = new Game({ seed: 9 });
  d.newMatch();
  assert(d.replayHand() === true, "repetir mano también se acepta al salir de mano");
  assert(d.handNumber === 1, "repetir al salir de mano conserva el número de mano");
}

/* --------------------------------------------------------------------------
   4d. Expert level: legality, public information and a full hand
   -------------------------------------------------------------------------- */
{
  for (const seed of [3, 4]) {
    const game = new Game({ seed });
    game.newMatch({ seed });
    for (const player of game.players) player.aiLevel = "experto";
    game.ai.rng = G.mulberry32(seed);

    let steps = 0;
    while (game.phase !== "handEnd" && game.phase !== "matchEnd" && steps++ < 400) {
      if (game.phase === "playing") {
        const player = game.currentPlayer;
        const info = Rules.legalInfo(game, player);
        assert(info.cards.length > 0, "el nivel experto siempre tiene jugada legal");
        assertLegalProperties(game, player, info);
        assertPublicInfoOnly(game, player);
        const chosen = game.ai.choose(player);
        assert(info.cards.some((c) => c.id === chosen.id),
          "el nivel experto elige una carta legal");
        game.playCard(player.id, chosen.id);
      } else if (game.phase === "trickEnd") {
        game.completeTrick();
      }
    }
    assert(game.phase === "handEnd" || game.phase === "matchEnd",
      "la mano del nivel experto termina");
    assert(game.handPoints[0] + game.handPoints[1] === 130,
      "la mano del nivel experto suma 130 puntos");
  }
}

/* --------------------------------------------------------------------------
   4e. Saving and restoring the match
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 4242 });
  game.newMatch({ seed: 4242 });
  game.ai.rng = G.mulberry32(4242);
  while (game.phase !== "trickEnd") {
    const player = game.currentPlayer;
    game.playCard(player.id, game.ai.choose(player).id);
  }
  game.completeTrick();

  const state = JSON.parse(JSON.stringify(game.toState()));
  const restored = Game.fromState(state);

  assert(restored, "el estado guardado se recupera");
  assert(restored.accountedCards() === 40, "el estado recuperado contabiliza 40 cartas");
  assert(restored.seed === game.seed, "se recupera la semilla");
  assert(restored.turn === game.turn && restored.phase === game.phase,
    "se recupera el turno y la fase");
  assert(restored.handPoints[0] === game.handPoints[0] &&
    restored.handPoints[1] === game.handPoints[1], "se recuperan los puntos de la mano");
  assert(restored.players[0].hand.map((c) => c.id).join(",") ===
    game.players[0].hand.map((c) => c.id).join(","), "se recupera la mano del jugador");
  assert(restored.players[1].voids && typeof restored.players[1].voids.has === "function",
    "se recuperan los palos vacíos");
  assert(restored.history.length === game.history.length, "se recupera el historial");
  assert(restored.history[0].cards[0].suit, "el historial recupera cartas de verdad");
  assert(restored.matchTarget === game.matchTarget, "se recuperan las piedras de la partida");

  const player = restored.currentPlayer;
  const result = restored.playCard(player.id, restored.ai.choose(player).id);
  assert(result.ok, "la partida recuperada sigue jugando");

  assert(Game.fromState(null) === null, "un estado nulo se descarta");
  assert(Game.fromState({ v: 2 }) === null, "una versión desconocida se descarta");
  assert(Game.fromState({ ...state, players: [] }) === null, "sin jugadores se descarta");
  assert(Game.fromState({ ...state, stock: state.stock.concat("oros-1") }) === null,
    "un estado con cartas duplicadas se descarta");
  assert(Game.fromState({ ...state, phase: "inventada" }) === null,
    "una fase desconocida se descarta");
}

/* --------------------------------------------------------------------------
   4d. clone(): a simulation copy must be complete and independent
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 77 });
  game.newMatch({ seed: 77 });
  game.players[0].voids.add("oros");
  const copy = game.clone();

  for (const key of Object.keys(game)) {
    assert(Object.prototype.hasOwnProperty.call(copy, key), "clone copia el campo " + key);
  }
  assert(copy.players.length === game.players.length, "clone copia todos los asientos");
  assert(copy.players[0] !== game.players[0], "clone crea asientos nuevos");
  assert(copy.players[0].hand !== game.players[0].hand, "clone no comparte la mano");
  assert(copy.players[0].voids !== game.players[0].voids, "clone no comparte los palos vacíos");
  assert(copy.declaredCalls[0] !== game.declaredCalls[0], "clone no comparte los cantes");

  copy.players[0].voids.add("copas");
  copy.stones[0] = 99;
  assert(game.players[0].voids.size === 1 && game.stones[0] === 0,
    "mutar el clon no toca la partida original");
}

/* --------------------------------------------------------------------------
   4e. The saved shape keeps its frozen keys
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 321, variant: "clasico" });
  game.newMatch({ seed: 321 });
  while (game.phase === "playing" || game.phase === "trickEnd") {
    if (game.phase === "trickEnd") {
      game.completeTrick();
    } else {
      const player = game.currentPlayer;
      game.playCard(player.id, game.ai.choose(player).id);
    }
  }

  assert(game.lastHand, "la mano termina con un resumen");
  const state = JSON.parse(JSON.stringify(game.toState()));
  assert("cantePoints" in state.lastHand && !("declarationPoints" in state.lastHand),
    "el guardado conserva la clave congelada del resumen");

  const restored = Game.fromState(state);
  assert(restored.lastHand.declarationPoints[0] === game.lastHand.declarationPoints[0],
    "el resumen recuperado usa el nombre de dominio");
  assert(!("cantePoints" in restored.lastHand), "el resumen recuperado no deja la clave congelada");

  assert(Object.keys(state).join(",") === [
    "v", "seed", "seedFixed", "matchTarget", "variant", "dealer", "handNumber",
    "stones", "handsWon", "totalPoints", "matchOver", "phase", "stock", "trumpCard",
    "trumpSuit", "trumpCardDrawn", "trumpCardDrawnBy", "arrastreAnnounced", "trick",
    "trickWinner", "turn", "tricksPlayed", "handPoints", "cantePoints", "sungCantes",
    "lastTrickWinner", "lastTrickTeam", "played", "lastPlay", "playSeq", "log",
    "logSeq", "lastHand", "players", "history"
  ].join(","), "las claves del guardado están congeladas");
  assert(Object.keys(state.players[0]).join(",") === "id,hand,voids,aiLevel",
    "las claves del jugador están congeladas");
  assert(Game.VARIANTS.standard === "mesa" && Game.VARIANTS.classic === "clasico",
    "los valores de variante están congelados");
  assert(state.variant === Game.VARIANTS.classic,
    "el guardado escribe la variante congelada");
}

/* --------------------------------------------------------------------------
   4e-bis. Stones to win: configurable, never below three
   -------------------------------------------------------------------------- */
{
  assert(Game.MIN_STONES === 3, "el mínimo de piedras es 3");
  assert(new Game().matchTarget === 5, "por defecto se juega a 5 piedras");
  assert(new Game({ matchTarget: 3 }).matchTarget === 3, "se puede jugar a 3 piedras");
  assert(new Game({ matchTarget: 1 }).matchTarget === 3, "por debajo de 3 se sube a 3");
  assert(new Game({ matchTarget: 99 }).matchTarget === Game.MAX_STONES,
    "por encima del máximo se recorta");

  const game = new Game({ seed: 7, matchTarget: 4 });
  game.newMatch({ seed: 7 });
  assert(game.matchTarget === 4, "una partida nueva conserva el objetivo de la mesa");
  game.newMatch({ seed: 7, matchTarget: 6 });
  assert(game.matchTarget === 6, "una partida nueva puede cambiar el objetivo");

  const saved = Game.fromState(JSON.parse(JSON.stringify(game.toState())));
  assert(saved && saved.matchTarget === 6, "las piedras se guardan y se recuperan");
  assert(Game.matchTargetOf(0) === 3 && Game.matchTargetOf("x") === 5,
    "un objetivo inválido cae en un valor jugable");
}

/* --------------------------------------------------------------------------
   4f. Classic variant: cantes and the trump seven
   -------------------------------------------------------------------------- */
{
  const standardGame = new Game({ seed: 11 });
  standardGame.newMatch({ seed: 11 });
  assert(standardGame.variant === "mesa", "la variante por defecto es la mesa de 130");

  const classic = new Game({ seed: 11, variant: "clasico" });
  classic.newMatch({ seed: 11 });
  assert(classic.variant === "clasico", "la variante clásica se conserva");

  /* Looks for a classic deal where player 0 holds the 40 of trump. */
  let declarationGame = null;
  let canteSeed = 0;
  for (let seed = 1; seed <= 1200 && !declarationGame; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const trump = game.trumpSuit;
    const ids = game.players[0].hand.map((c) => c.id);
    if (ids.includes(trump + "-1") && ids.includes(trump + "-3")) {
      declarationGame = game;
      canteSeed = seed;
    }
  }
  assert(declarationGame, "se encuentra un reparto con As y Tres de triunfo");

  if (declarationGame) {
    const trump = declarationGame.trumpSuit;
    const ace = declarationGame.players[0].hand.find((c) => c.id === trump + "-1");
    const before = declarationGame.handPoints[0];
    const totalBefore = declarationGame.totalPoints[0];

    assert(declarationGame.availableDeclarations(0).includes(40), "el 40 se ofrece con la pareja entera");
    assert(!declarationGame.availableDeclarations(1).includes(40), "el cante es de quien tiene la pareja");

    const result = declarationGame.declarePair(0, 40);
    assert(result.ok, "el humano canta el 40 a mano");
    assert(declarationGame.handPoints[0] === before + 40, "el cante de 40 suma 40 a la mano");
    assert(declarationGame.totalPoints[0] === totalBefore + 40, "el cante de 40 suma al acumulado");
    assert(!declarationGame.declarePair(0, 40).ok, "un cante solo puntúa una vez");
    assert(!declarationGame.availableDeclarations(0).includes(40), "el 40 cantado ya no se ofrece");

    declarationGame.turn = 0;
    declarationGame.trick = [];
    declarationGame.phase = "playing";
    const afterCante = declarationGame.handPoints[0];
    declarationGame.playCard(0, ace.id);
    assert(declarationGame.handPoints[0] === afterCante, "jugar la pareja no vuelve a cantar");
  }

  /* If the human plays the pair without singing, the cante is lost. */
  {
    const lost = new Game({ seed: canteSeed, variant: "clasico" });
    lost.newMatch({ seed: canteSeed });
    const before = lost.handPoints[0];
    assert(lost.availableDeclarations(0).includes(40), "el 40 sigue disponible antes de jugar");
    lost.turn = 0;
    lost.trick = [];
    lost.phase = "playing";
    lost.playCard(0, lost.trumpSuit + "-1");
    assert(lost.handPoints[0] === before, "jugar sin cantar no suma el cante");
    assert(!lost.availableDeclarations(0).includes(40), "sin la pareja el cante se pierde");
  }

  /* The 20 with King and Knight, also by hand. */
  let veinte = null;
  for (let seed = 1; seed <= 1200 && !veinte; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const trump = game.trumpSuit;
    const ids = game.players[0].hand.map((c) => c.id);
    if (ids.includes(trump + "-12") && ids.includes(trump + "-11")) veinte = game;
  }
  assert(veinte, "se encuentra un reparto con Rey y Caballo de triunfo");
  if (veinte) {
    const before = veinte.handPoints[0];
    assert(veinte.availableDeclarations(0).includes(20), "el 20 se ofrece con la pareja entera");
    veinte.declarePair(0, 20);
    assert(veinte.handPoints[0] === before + 20, "el cante de 20 suma 20 a la mano");
  }

  /* The 20 also counts outside the trump suit: King and Knight of any suit. */
  let veinteOther = null;
  for (let seed = 1; seed <= 1200 && !veinteOther; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const ids = game.players[0].hand.map((c) => c.id);
    const suit = G.SUIT_ORDER.find((s) => s !== game.trumpSuit &&
      ids.includes(s + "-12") && ids.includes(s + "-11"));
    if (suit) veinteOther = { game, suit };
  }
  assert(veinteOther, "se encuentra un reparto con Rey y Caballo fuera del triunfo");
  if (veinteOther) {
    const before = veinteOther.game.handPoints[0];
    assert(veinteOther.game.availableDeclarations(0).includes(20),
      "el 20 se ofrece con la pareja de cualquier palo");
    const result = veinteOther.game.declarePair(0, 20);
    assert(result.ok, "el humano canta el 20 de otro palo");
    assert(veinteOther.game.handPoints[0] === before + 20,
      "el 20 de otro palo suma 20 a la mano");
  }

  /* The automatic players still sing on their own when playing the first card. */
  let aiCante = null;
  for (let seed = 1; seed <= 1200 && !aiCante; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const trump = game.trumpSuit;
    const holder = game.players.find((p) => p.id !== 0 &&
      p.hand.some((c) => c.id === trump + "-1") &&
      p.hand.some((c) => c.id === trump + "-3"));
    if (holder) aiCante = { game, holder };
  }
  assert(aiCante, "se encuentra la pareja de triunfo en una IA");
  if (aiCante) {
    const before = aiCante.game.handPoints[aiCante.holder.team];
    aiCante.game.turn = aiCante.holder.id;
    aiCante.game.trick = [];
    aiCante.game.phase = "playing";
    aiCante.game.playCard(aiCante.holder.id, aiCante.game.trumpSuit + "-1");
    assert(aiCante.game.handPoints[aiCante.holder.team] === before + 40,
      "la IA canta sola al jugar la pareja");
  }

  /* The automatic players also sing the 20 of a non-trump suit. */
  let aiVeinteOther = null;
  for (let seed = 1; seed <= 1200 && !aiVeinteOther; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const suit = G.SUIT_ORDER.find((s) => s !== game.trumpSuit &&
      game.players.some((p) => p.id !== 0 &&
        p.hand.some((c) => c.id === s + "-12") &&
        p.hand.some((c) => c.id === s + "-11")));
    if (suit) {
      const holder = game.players.find((p) => p.id !== 0 &&
        p.hand.some((c) => c.id === suit + "-12") &&
        p.hand.some((c) => c.id === suit + "-11"));
      aiVeinteOther = { game, holder, suit };
    }
  }
  assert(aiVeinteOther, "se encuentra Rey y Caballo fuera del triunfo en una IA");
  if (aiVeinteOther) {
    const { game, holder, suit } = aiVeinteOther;
    const before = game.handPoints[holder.team];
    game.turn = holder.id;
    game.trick = [];
    game.phase = "playing";
    game.playCard(holder.id, suit + "-12");
    assert(game.handPoints[holder.team] === before + 20,
      "la IA canta sola el 20 de otro palo");
  }

  /* A sung cante travels in the save and is not repeated on reload. */
  {
    const fresh = new Game({ seed: canteSeed, variant: "clasico" });
    fresh.newMatch({ seed: canteSeed });
    fresh.declarePair(0, 40);
    const saved = Game.fromState(fresh.toState());
    assert(saved, "la partida clásica se guarda");
    assert(saved.declarationPoints[0] === 40, "el cante suma en el guardado");
    assert(!saved.declarePair(0, 40).ok, "al recargar no se repite el cante");
    assert(!saved.availableDeclarations(0).includes(40), "el 40 cantado sigue cantado al recargar");
    assert(saved.accountedCards() === 40, "el guardado conserva las 40 cartas");

    const legacy = fresh.toState();
    delete legacy.sungCantes;
    const old = Game.fromState(legacy);
    assert(old && old.declaredCalls[0].includes(40), "un guardado antiguo deduce el cante cantado");
    assert(!old.declarePair(0, 40).ok, "un guardado antiguo no permite doble cante");
  }

  /* The usual table never sings: same deal, no extra points. */
  for (let seed = 1; seed <= 1200; seed++) {
    const game = new Game({ seed });
    game.newMatch({ seed });
    const trump = game.trumpSuit;
    const ids = game.players[0].hand.map((c) => c.id);
    if (!ids.includes(trump + "-1") || !ids.includes(trump + "-3")) continue;
    assert(game.availableDeclarations(0).length === 0, "la mesa 130 no ofrece cantes");
    assert(!game.declarePair(0, 40).ok, "la mesa 130 no canta 40");
    game.turn = 0;
    game.trick = [];
    const before = game.handPoints[0];
    game.playCard(0, trump + "-1");
    assert(game.handPoints[0] === before, "la variante mesa no canta 40");
    break;
  }

  /* The trump seven changes hands in the classic variant. */
  let exchanged = false;
  for (let seed = 1; seed <= 1200 && !exchanged; seed++) {
    const mesaGame = new Game({ seed });
    mesaGame.newMatch({ seed });
    const sevenId = mesaGame.trumpSuit + "-7";
    const holder = mesaGame.players.find((p) => p.hand.some((c) => c.id === sevenId));
    if (!holder) continue;

    const classicGame = new Game({ seed, variant: "clasico" });
    classicGame.newMatch({ seed });
    assert(classicGame.trumpSuit === mesaGame.trumpSuit,
      "el cambio del siete no altera el palo de triunfo");
    assert(!classicGame.players.some((p) => p.hand.some((c) => c.id === sevenId)),
      "nadie conserva el siete de triunfo");
    assert(classicGame.trumpCard.id === sevenId, "el siete queda como carta descubierta");
    assert(classicGame.players[holder.id].hand.some((c) => c.id === mesaGame.trumpCard.id),
      "quien tenía el siete recibe la carta descubierta");
    assert(classicGame.accountedCards() === 40, "el cambio mantiene 40 cartas");
    exchanged = true;
  }
  assert(exchanged, "se encuentra una semilla con el siete de triunfo repartido");
}

/* --------------------------------------------------------------------------
   4h. Hand order: trumps on the left or on the right
   -------------------------------------------------------------------------- */
{
  const sample = [
    card("copas", 1), card("oros", 3), card("bastos", 5),
    card("oros", 12), card("espadas", 7), card("oros", 2)
  ];

  const left = sample.slice().sort(Game.compareCards("oros", "left"));
  assert(left[0].id === "oros-3" && left[1].id === "oros-12" && left[2].id === "oros-2",
    "con el triunfo a la izquierda manda la fuerza y después el número");
  assert(left.slice(3).map((c) => c.suit).join(",") === "copas,espadas,bastos",
    "los palos no triunfos siguen el orden visual de la baraja");

  const right = sample.slice().sort(Game.compareCards("oros", "right"));
  assert(right[3].id === "oros-3" && right[4].id === "oros-12" && right[5].id === "oros-2",
    "con el triunfo a la derecha el grupo conserva su orden interno");
  assert(right.slice(0, 3).map((c) => c.suit).join(",") === "copas,espadas,bastos",
    "cambiar de lado no altera el orden de los otros palos");
  assert(left.slice(0, 3).map((c) => c.id).join(",") === right.slice(3).map((c) => c.id).join(","),
    "el grupo de triunfo es el mismo en los dos lados");
}

/* --------------------------------------------------------------------------
   4i. Manual cantes: limits, closed hand and old save
   -------------------------------------------------------------------------- */
{
  const findSeed = (need) => {
    for (let seed = 1; seed <= 1200; seed++) {
      const game = new Game({ seed, variant: "clasico" });
      game.newMatch({ seed });
      if (need(game)) return game;
    }
    return null;
  };
  const asTres = (game) => {
    const trump = game.trumpSuit;
    const ids = game.players[0].hand.map((c) => c.id);
    return ids.includes(trump + "-1") && ids.includes(trump + "-3");
  };

  const tresFirst = findSeed(asTres);
  assert(tresFirst, "se encuentra un reparto con As y Tres de triunfo");
  if (tresFirst) {
    const before = tresFirst.handPoints[0];
    tresFirst.turn = 0;
    tresFirst.trick = [];
    tresFirst.phase = "playing";
    tresFirst.playCard(0, tresFirst.trumpSuit + "-3");
    assert(tresFirst.handPoints[0] === before, "jugar el Tres sin cantar no suma el cante");
    assert(!tresFirst.availableDeclarations(0).includes(40), "jugar una carta pierde el cante");
  }

  const bad = findSeed(asTres);
  if (bad) {
    for (const value of [30, 0, "40"]) {
      assert(!bad.declarePair(0, value).ok, "singCante rechaza " + value);
    }
    assert(bad.handPoints[0] === 0, "un cante inválido no suma puntos");
    bad.phase = "handEnd";
    assert(bad.availableDeclarations(0).length === 0, "la mano cerrada no ofrece cantes");
    assert(!bad.declarePair(0, 40).ok, "la mano cerrada no acepta cantes");
  }

  const resetGame = findSeed(asTres);
  if (resetGame) {
    resetGame.declarePair(0, 40);
    resetGame.resetHandState();
    assert(resetGame.declaredCalls[0].length === 0, "resetHandState limpia los cantes");
  }

  for (const [points, expected] of [[20, [20]], [60, [40, 20]]]) {
    const game = findSeed(asTres);
    if (!game) continue;
    const state = game.toState();
    delete state.sungCantes;
    state.cantePoints = [points, 0];
    const loaded = Game.fromState(state);
    assert(loaded && JSON.stringify(loaded.declaredCalls[0]) === JSON.stringify(expected),
      "un guardado antiguo con " + points + " puntos deduce sus cantes");
  }

  const seat3 = findSeed((game) => {
    const trump = game.trumpSuit;
    return game.players[3].hand.some((c) => c.id === trump + "-1") &&
      game.players[3].hand.some((c) => c.id === trump + "-3");
  });
  assert(seat3, "se encuentra la pareja de triunfo en la silla 3");
  if (seat3) {
    const before = seat3.handPoints[1];
    seat3.turn = 3;
    seat3.trick = [];
    seat3.phase = "playing";
    seat3.playCard(3, seat3.trumpSuit + "-1");
    assert(seat3.handPoints[1] === before + 40, "la silla 3 canta sola al jugar la pareja");
  }
}

/* --------------------------------------------------------------------------
   4g. The classic variant plays full matches without breaking the invariants
   -------------------------------------------------------------------------- */
{
  for (const seed of [1, 2, 3]) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    game.ai.rng = G.mulberry32(seed * 13 + 1);
    let steps = 0;
    let handsPlayed = 0;

    while (!game.matchOver && steps++ < 20000) {
      if (game.phase === "playing") {
        const player = game.currentPlayer;
        game.playCard(player.id, game.ai.choose(player).id);
      } else if (game.phase === "trickEnd") {
        game.completeTrick();
      } else if (game.phase === "handEnd") {
        const total = game.handPoints[0] + game.handPoints[1];
        assert(total === 130 + game.declarationPoints[0] + game.declarationPoints[1],
          "la mano clásica suma 130 más los cantes");
        assert(game.accountedCards() === 40,
          "la mano clásica contabiliza 40 cartas");
        handsPlayed += 1;
        game.nextHand();
      } else {
        break;
      }
    }
    assert(game.matchOver, "la partida clásica termina");
    assert(handsPlayed > 0, "la partida clásica juega manos");
  }
}

/* --------------------------------------------------------------------------
   4h. Coach: ranking without randomness and a coherent explanation
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 31 });
  game.newMatch({ seed: 31 });
  game.ai.rng = G.mulberry32(31);
  const player = game.players[0];

  const ranked = game.ai.rankCards(player);
  assert(ranked.length === player.hand.length,
    "el entrenador ordena todas las cartas legales");
  assert(ranked.every((entry, index) => index === 0 || ranked[index - 1].score >= entry.score),
    "el ranking viene de mayor a menor puntuación");

  const best = ranked[0].card;
  const same = Coach.advise(game, player, best);
  assert(same && same.same === true, "el entrenador aprueba su propia carta");
  assert(same.best.id === best.id, "la carta recomendada es la primera del ranking");
  assert(same.headline.includes(best.fullName), "el titular nombra la carta recomendada");
  assert(same.reasons.length >= 1, "una jugada aprobada explica por qué");

  const worst = ranked[ranked.length - 1].card;
  if (worst.id !== best.id) {
    const other = Coach.advise(game, player, worst);
    assert(other.same === false, "una carta distinta no se aprueba");
    assert(other.headline.includes(best.fullName), "el titular nombra la alternativa");
    assert(other.reasons.length >= 1, "una jugada distinta trae un motivo");
    assert(other.reasons.every((text) => typeof text === "string" && text.length > 0),
      "los motivos son textos no vacíos");
  }

  let rngCalls = 0;
  game.ai.rng = () => { rngCalls += 1; return 0.5; };
  const again = Coach.advise(game, player, best);
  assert(rngCalls === 0, "el entrenador no consume azar");
  assert(again.best.id === best.id, "el entrenador es determinista");
  assert(game.accountedCards() === 40 && game.trick.length === 0,
    "el entrenador no modifica la partida");
  assert(game.players[0].hand.length === 6, "el entrenador no toca la mano");
}

/* --------------------------------------------------------------------------
   5. Full AI-vs-AI matches
   -------------------------------------------------------------------------- */
let matches = 0;
let hands = 0;
let tricks = 0;

for (let seed = 1; seed <= 80; seed++) {
  // Seed 1 plays a short match: the target is configurable down to 3 stones.
  const target = seed === 1 ? 3 : 5;
  const game = new Game({ rng: mulberry32(seed * 7919), matchTarget: target });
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
      const info = Rules.legalInfo(game, player);
      const legal = info.cards;
      assert(legal.length > 0, "siempre existe una jugada legal");
      assertLegalProperties(game, player, info);
      assertPublicInfoOnly(game, player);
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
  assert(game.matchTarget === target, "la partida respeta las piedras pedidas");
  matches += 1;
}

/* --------------------------------------------------------------------------
   6. Editable table names
   -------------------------------------------------------------------------- */
const Names = G.Names;

assert(Names.MAX > 0 && Names.MAX <= 20, "el nombre tiene un límite razonable");
assert(Names.clean("  Ana   María  ") === "Ana María", "clean junta espacios y recorta");
assert(Names.clean("a".repeat(40)).length === Names.MAX, "clean corta lo que sobra");
assert(Names.clean("<img onerror=x>") === "img onerror=x", "clean quita los picos de HTML");
assert(Names.clean(null) === "" && Names.clean(7) === "", "clean ignora lo que no es texto");
assert(Names.initial("Tú") === "T" && Names.initial("ñu") === "Ñ",
  "la inicial sale del nombre");
assert(Names.initial("   ") === "?" && Names.initial(null) === "?",
  "sin letras, la inicial es ?");

const named = new Game({ seed: 11 });
assert(named.players.map((p) => p.name).join(",") === "Tú,Bruno,Nuria,Carla",
  "la mesa arranca con los nombres originales");
assert(named.players.map((p) => p.initial).join(",") === "T,B,N,C",
  "las iniciales arrancan con el nombre original");

Names.apply(named, { 0: "Ana", 2: "Marta" });
assert(named.players[0].name === "Ana" && named.players[2].name === "Marta",
  "apply renombra los asientos indicados");
assert(named.players[0].initial === "A" && named.players[2].initial === "M",
  "apply recalcula las iniciales");
assert(named.players[1].name === "Bruno", "los asientos sin nombre conservan el suyo");

const savedNames = Names.read(named);
assert(savedNames["0"] === "Ana" && Object.keys(savedNames).length === 4,
  "read devuelve el mapa de los cuatro asientos");
Names.apply(named, savedNames);
assert(named.players[0].name === "Ana", "el mapa guardado se puede volver a aplicar");

Names.apply(named, { 0: "   ", 2: "<>" });
assert(named.players[0].name === "Tú" && named.players[2].name === "Nuria",
  "un nombre vacío o inválido devuelve el original");

Names.apply(named, null);
assert(named.players.every((player, index) => player.name === Names.defaults()[index]),
  "sin mapa todos los asientos vuelven a su nombre original");

console.log(
  "OK · " + assertions + " comprobaciones · " +
  matches + " partidas · " + hands + " manos · " + tricks + " bazas · " +
  probes + " sondas de información pública"
);
