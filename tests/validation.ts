/* ==========================================================================
   tests/validation.js · Automatic checks for the guiñote engine
   Usage: node tests/validation.js
   ========================================================================== */
"use strict";
import type {} from "http";

const { loadEngine } = require("../tools/load-engine") as typeof import("../tools/load-engine");

const G = loadEngine();
const { Deck, Rules, Scoring, Game } = G;
const Coach = G.Coach;

let assertions = 0;
function assert(condition: unknown, message: string): asserts condition {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const card = (suit: Guinote.Suit, rank: number): Guinote.Card =>
  G.FULL_DECK.find((c) => c.suit === suit && c.rank === rank) as Guinote.Card;

/* Internal AI methods used by the focused probes below. */
interface AIProbe {
  makeContext(player: Guinote.Player): unknown;
  threatAgainst(bestPlay: Guinote.Play | null, ctx: unknown, includeAll?: boolean): number;
  countBeatersFor(
    opp: Guinote.Player,
    bestCard: Guinote.Card,
    ledSuit: Guinote.Suit,
    trumpSuit: Guinote.Suit | null,
    ctx: unknown,
  ): number;
  sampleWorld(player: Guinote.Player): Guinote.Game | null;
}

/** Classic game parked in the cante window with a controlled hand for seat 0. */
function canteGame(trump: Guinote.Suit, hand: string[], team?: number | null): Guinote.Game {
  const game = new Game({ seed: 1, variant: "clasico" });
  game.phase = "canteEnd";
  game.lastTrickTeam = team == null ? 0 : team;
  game.trumpSuit = trump;
  game.players[0].hand = hand.map((id) => Deck.cardById(id)) as Guinote.Card[];
  return game;
}

/* --------------------------------------------------------------------------
   1. Deck, values and order
   -------------------------------------------------------------------------- */
const deck = Deck.create();
assert(deck.length === 40, "la baraja debe tener 40 cartas");
assert(new Set(deck.map((c) => c.id)).size === 40, "las 40 cartas deben ser únicas");
assert(Scoring.totalCardPoints() === 120, "las cartas deben sumar 120 puntos");

const rebuilt = Deck.cardById("oros-10");
assert(
  rebuilt && rebuilt.rank === 10 && rebuilt.fullName === "Sota de oros",
  "cardById reconstruye una carta a partir de su id",
);
assert(Deck.cardById("oros-8") === null, "cardById rechaza un rango inexistente");

const unsorted = Deck.create();
const unsortedIds = unsorted.map((c) => c.id).join(",");
const shuffled = Deck.shuffle(unsorted, mulberry32(5));
assert(
  unsorted.map((c) => c.id).join(",") === unsortedIds,
  "shuffle no modifica la baraja original",
);
assert(
  shuffled.length === 40 && shuffled.map((c) => c.id).join(",") !== unsortedIds,
  "shuffle devuelve una baraja mezclada",
);

const values: Record<number, number> = {};
const powers: Record<number, number> = {};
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
assert(
  powers[1] > powers[3] &&
    powers[3] > powers[12] &&
    powers[12] > powers[11] &&
    powers[11] > powers[10] &&
    powers[10] > powers[7],
  "orden de fuerza correcto",
);

/* --------------------------------------------------------------------------
   2. Comparison rules
   -------------------------------------------------------------------------- */
assert(
  Rules.beats(card("espadas", 2), card("oros", 1), "oros", "espadas") === true,
  "cualquier triunfo supera a un palo normal",
);
assert(
  Rules.beats(card("oros", 1), card("espadas", 2), "oros", "espadas") === false,
  "un palo normal no supera a un triunfo",
);
assert(
  Rules.beats(card("espadas", 1), card("espadas", 3), "espadas", "oros") === true,
  "el As supera al Tres del mismo palo",
);
assert(
  Rules.beats(card("copas", 2), card("oros", 1), "oros", "espadas") === false,
  "un descarte no supera al palo de salida",
);

assert(
  Scoring.handPoints([
    {
      cards: [card("oros", 1), card("copas", 3), card("espadas", 12), card("bastos", 10)],
      winnerTeam: 0,
      last: false,
    },
    {
      cards: [card("oros", 3), card("copas", 1), card("espadas", 3), card("bastos", 1)],
      winnerTeam: 1,
      last: true,
    },
  ])[0] === 27,
  "puntos de baza y última correctos",
);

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
  assert(
    info.cards.every((c) => c.suit === "copas"),
    "asistencia con el palo de salida",
  );
}
{
  const game = endgameGame();
  game.players[1].hand = [card("oros", 5), card("oros", 2), card("bastos", 4)];
  game.trick = [{ playerId: 0, card: card("copas", 3) }];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "trump", "vacío y sin ganar la baza: debe fallar si puede");
  assert(
    info.cards.every((c) => c.suit === "oros"),
    "solo puede fallar con triunfos",
  );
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
    { playerId: 0, card: card("oros", 5) },
  ];
  const info = Rules.legalInfo(game, game.players[1]);
  assert(info.mode === "trump", "pisar: hay que superar el triunfo que va ganando");
  assert(
    info.cards.length === 1 && info.cards[0].id === "oros-3",
    "pisar: solo el triunfo de mayor fuerza es legal",
  );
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
  assert(
    info.cards.length === game.players[0].hand.length,
    "fase libre: todas las cartas son legales",
  );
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
  assert(
    game.totalPoints[0] === 0 && game.totalPoints[1] === 0,
    "la mano abandonada no contamina el acumulado",
  );
  assert(game.accountedCards() === 40, "tras abandonar se reparten 40 cartas");
  assert(
    game.players.every((p) => p.hand.length === 6),
    "tras abandonar hay 6 por jugador",
  );
  assert(
    game.handPoints[0] === 0 && game.handPoints[1] === 0,
    "la nueva mano empieza con 0 puntos",
  );
}

/* --------------------------------------------------------------------------
   4b. Legality and public-information invariants
   -------------------------------------------------------------------------- */

/* Properties derived from the rules, not from the implementation. */
function assertLegalProperties(
  game: Guinote.Game,
  player: Guinote.Player,
  info: Guinote.LegalInfo,
): void {
  const handIds = new Set(player.hand.map((c) => c.id));
  assert(
    info.cards.every((c) => handIds.has(c.id)),
    "las cartas legales salen de la mano",
  );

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
  const beats = (c: Guinote.Card) => Rules.beats(c, best!.card, ledSuit, game.trumpSuit);

  if (best!.playerId === player.partnerId) {
    if (suitCards.length > 0) {
      assert(
        info.cards.every((c) => c.suit === ledSuit),
        "pareja ganando: solo se asiste",
      );
    } else {
      assert(info.cards.length === player.hand.length, "pareja ganando sin palo: descarte libre");
    }
    return;
  }

  if (suitCards.length > 0) {
    if (suitCards.some(beats)) {
      assert(info.cards.every(beats), "montar: toda carta legal supera la baza");
    } else {
      assert(
        info.cards.every((c) => c.suit === ledSuit),
        "asistir: toda carta legal es del palo",
      );
    }
    return;
  }

  const beatingTrumps = player.hand.filter((c) => c.suit === game.trumpSuit && beats(c));
  if (beatingTrumps.length > 0) {
    assert(
      info.cards.every((c) => c.suit === game.trumpSuit && beats(c)),
      "fallar: toda carta legal es un triunfo que supera",
    );
  } else {
    assert(info.cards.length === player.hand.length, "sin obligación: descarte libre");
  }

  const illegal = player.hand.filter((c) => !info.cards.some((l) => l.id === c.id));
  if (illegal.length > 0) {
    assert(
      typeof info.must === "string" && info.must.length > 0,
      "toda carta ilegal trae su motivo",
    );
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
function assertPublicInfoOnly(game: Guinote.Game, player: Guinote.Player): void {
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
  assert(
    second === first,
    "la IA depende de una mano oculta (mano " +
      game.handNumber +
      ", baza " +
      game.currentTrickNumber +
      ", jugador " +
      player.name +
      ")",
  );
}

/* --------------------------------------------------------------------------
   4c. Seed and hand replay
   -------------------------------------------------------------------------- */
{
  const layout = (g: Guinote.Game) =>
    g.players.map((p) => p.hand.map((c) => c.id).join("+")).join("|") +
    "#" +
    g.stock.map((c) => c.id).join("+") +
    "#" +
    g.trumpCard!.id;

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
  assert(
    a.totalPoints[0] === 0 && a.totalPoints[1] === 0,
    "repetir mano no contamina el acumulado",
  );
  assert(a.accountedCards() === 40, "repetir mano deja 40 cartas");
  assert(
    a.players.every((p) => p.hand.length === 6),
    "repetir mano reparte 6 por jugador",
  );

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
        assert(
          info.cards.some((c) => c.id === chosen.id),
          "el nivel experto elige una carta legal",
        );
        game.playCard(player.id, chosen.id);
      } else if (game.phase === "trickEnd") {
        game.completeTrick();
      }
    }
    assert(
      game.phase === "handEnd" || game.phase === "matchEnd",
      "la mano del nivel experto termina",
    );
    assert(
      game.handPoints[0] + game.handPoints[1] === 130,
      "la mano del nivel experto suma 130 puntos",
    );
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
  assert(
    restored.turn === game.turn && restored.phase === game.phase,
    "se recupera el turno y la fase",
  );
  assert(
    restored.handPoints[0] === game.handPoints[0] && restored.handPoints[1] === game.handPoints[1],
    "se recuperan los puntos de la mano",
  );
  assert(
    restored.players[0].hand.map((c) => c.id).join(",") ===
      game.players[0].hand.map((c) => c.id).join(","),
    "se recupera la mano del jugador",
  );
  assert(
    restored.players[1].voids && typeof restored.players[1].voids.has === "function",
    "se recuperan los palos vacíos",
  );
  assert(restored.history.length === game.history.length, "se recupera el historial");
  assert(restored.history[0].cards[0].suit, "el historial recupera cartas de verdad");
  assert(restored.matchTarget === game.matchTarget, "se recuperan las piedras de la partida");

  const player = restored.currentPlayer;
  const result = restored.playCard(player.id, restored.ai.choose(player).id);
  assert(result.ok, "la partida recuperada sigue jugando");

  assert(Game.fromState(null) === null, "un estado nulo se descarta");
  assert(
    Game.fromState({ v: 2 } as unknown as Guinote.MatchState) === null,
    "una versión desconocida se descarta",
  );
  assert(Game.fromState({ ...state, players: [] }) === null, "sin jugadores se descarta");
  assert(
    Game.fromState({ ...state, stock: state.stock.concat("oros-1") }) === null,
    "un estado con cartas duplicadas se descarta",
  );
  assert(
    Game.fromState({ ...state, phase: "inventada" }) === null,
    "una fase desconocida se descarta",
  );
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
  assert(
    game.players[0].voids.size === 1 && game.stones[0] === 0,
    "mutar el clon no toca la partida original",
  );
}

/* --------------------------------------------------------------------------
   4e. The saved shape keeps its frozen keys
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 321, variant: "clasico" });
  game.newMatch({ seed: 321 });
  let steps = 0;
  while (game.phase !== "handEnd" && game.phase !== "matchEnd" && steps++ < 400) {
    if (game.phase === "playing") {
      const player = game.currentPlayer;
      game.playCard(player.id, game.ai.choose(player).id);
    } else if (game.phase === "trickEnd") {
      game.autoExchangeSeven(0, { includeHuman: true });
      game.autoExchangeSeven(1, { includeHuman: true });
      game.completeTrick();
    } else if (game.phase === "canteEnd") {
      game.autoDeclareTeam(0, { includeHuman: true });
      game.autoDeclareTeam(1, { includeHuman: true });
      game.closeTrick();
    } else {
      break;
    }
  }

  assert(game.lastHand, "la mano termina con un resumen");
  const state = JSON.parse(JSON.stringify(game.toState()));
  assert(
    "cantePoints" in state.lastHand && !("declarationPoints" in state.lastHand),
    "el guardado conserva la clave congelada del resumen",
  );

  const restored = Game.fromState(state)!;
  assert(
    restored.lastHand!.declarationPoints[0] === game.lastHand.declarationPoints[0],
    "el resumen recuperado usa el nombre de dominio",
  );
  assert(
    !("cantePoints" in restored.lastHand!),
    "el resumen recuperado no deja la clave congelada",
  );

  assert(
    Object.keys(state).join(",") ===
      [
        "v",
        "seed",
        "seedFixed",
        "matchTarget",
        "variant",
        "dealer",
        "handNumber",
        "stones",
        "handsWon",
        "totalPoints",
        "matchOver",
        "phase",
        "stock",
        "trumpCard",
        "trumpSuit",
        "trumpCardDrawn",
        "trumpCardDrawnBy",
        "arrastreAnnounced",
        "trick",
        "trickWinner",
        "turn",
        "tricksPlayed",
        "handPoints",
        "cantePoints",
        "canteTaken",
        "exchangeDone",
        "sungCantes",
        "sungCanteSuits",
        "lastTrickWinner",
        "lastTrickTeam",
        "played",
        "lastPlay",
        "playSeq",
        "log",
        "logSeq",
        "lastHand",
        "players",
        "history",
      ].join(","),
    "las claves del guardado están congeladas",
  );
  assert(
    Object.keys(state.players[0]).join(",") === "id,hand,voids,aiLevel",
    "las claves del jugador están congeladas",
  );
  assert(
    Game.VARIANTS.standard === "mesa" && Game.VARIANTS.classic === "clasico",
    "los valores de variante están congelados",
  );
  assert(state.variant === Game.VARIANTS.classic, "el guardado escribe la variante congelada");
}

/* --------------------------------------------------------------------------
   4e-bis. Stones to win: configurable, never below three
   -------------------------------------------------------------------------- */
{
  assert(Game.MIN_STONES === 3, "el mínimo de piedras es 3");
  assert(new Game().matchTarget === 5, "por defecto se juega a 5 piedras");
  assert(new Game({ matchTarget: 3 }).matchTarget === 3, "se puede jugar a 3 piedras");
  assert(new Game({ matchTarget: 1 }).matchTarget === 3, "por debajo de 3 se sube a 3");
  assert(
    new Game({ matchTarget: 99 }).matchTarget === Game.MAX_STONES,
    "por encima del máximo se recorta",
  );

  const game = new Game({ seed: 7, matchTarget: 4 });
  game.newMatch({ seed: 7 });
  assert(game.matchTarget === 4, "una partida nueva conserva el objetivo de la mesa");
  game.newMatch({ seed: 7, matchTarget: 6 });
  assert((game.matchTarget as number) === 6, "una partida nueva puede cambiar el objetivo");

  const saved = Game.fromState(JSON.parse(JSON.stringify(game.toState())));
  assert(saved && saved.matchTarget === 6, "las piedras se guardan y se recuperan");
  assert(
    Game.matchTargetOf(0) === 3 && Game.matchTargetOf("x") === 5,
    "un objetivo inválido cae en un valor jugable",
  );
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

  /* Cante pairs: Rey+Sota, 40 in trump, 20 in each other suit. */
  {
    const forty = canteGame("oros", ["oros-12", "oros-10"]);
    const options = forty.availableDeclarations(0);
    assert(
      options.length === 1 && options[0].points === 40 && options[0].suit === "oros",
      "el 40 es el Rey y la Sota del triunfo",
    );
    const before = forty.handPoints[0];
    const totalBefore = forty.totalPoints[0];
    const result = forty.declarePair(0, 40, "oros");
    assert(result.ok, "el humano canta el 40");
    assert(forty.handPoints[0] === before + 40, "el 40 suma 40 a la mano");
    assert(forty.totalPoints[0] === totalBefore + 40, "el 40 suma al acumulado");
    assert(forty.canteTaken, "el cante cierra la ventana de la baza");
    assert(!forty.declarePair(0, 40, "oros").ok, "un cante solo puntúa una vez");
    assert(forty.availableDeclarations(0).length === 0, "el 40 cantado ya no se ofrece");
  }

  {
    const twenty = canteGame("espadas", ["oros-12", "oros-10", "copas-12", "copas-10"]);
    const options = twenty.availableDeclarations(0);
    assert(options.length === 2, "se ofrecen los dos 20 que tiene la mano");
    assert(
      options.every((option) => option.points === 20),
      "el triunfo no da un 20",
    );
    const before = twenty.handPoints[0];
    assert(twenty.declarePair(0, 20, "oros").ok, "el humano canta 20 en oros");
    assert(twenty.handPoints[0] === before + 20, "el 20 suma 20 a la mano");
    assert(twenty.availableDeclarations(0).length === 0, "solo se canta una vez por baza");
    twenty.canteTaken = false;
    twenty.lastTrickTeam = 0;
    assert(twenty.availableDeclarations(0).length === 1, "el otro 20 espera a otra baza");
    assert(twenty.declarePair(0, 20, "copas").ok, "el segundo 20 se canta en otra baza");
    assert(twenty.handPoints[0] === before + 40, "los dos 20 suman 40");
  }

  {
    const trumpPair = canteGame("oros", ["oros-12", "oros-10"]);
    assert(
      trumpPair.availableDeclarations(0)[0].points === 40,
      "la pareja del triunfo es 40, no 20",
    );
  }

  {
    const caballo = canteGame("espadas", ["oros-12", "oros-11"]);
    assert(caballo.availableDeclarations(0).length === 0, "Rey y Caballo ya no canta");
  }

  {
    const otherTeam = canteGame("espadas", ["oros-12", "oros-10"], 1);
    assert(
      otherTeam.availableDeclarations(0).length === 0,
      "solo canta la pareja que ganó la baza",
    );
  }

  {
    const closed = canteGame("espadas", ["oros-12", "oros-10"]);
    closed.phase = "playing";
    assert(closed.availableDeclarations(0).length === 0, "fuera de la ventana no hay cantes");
    closed.phase = "canteEnd";
    assert(closed.availableDeclarations(0).length === 1, "la ventana abre el cante");
    closed.phase = "playing";
    assert(!closed.declarePair(0, 20, "oros").ok, "el cante se pierde al cerrar la ventana");
  }

  /* The AI sings for its own team, 40 first. */
  {
    const ai = new Game({ seed: 1, variant: "clasico" });
    ai.phase = "canteEnd";
    ai.lastTrickTeam = 1;
    ai.trumpSuit = "oros";
    ai.players[1].hand = ["oros-12", "oros-10", "copas-12", "copas-10"].map(
      G.Deck.cardById,
    ) as Guinote.Card[];
    const before = ai.handPoints[1];
    const declared = ai.autoDeclareTeam(1);
    assert(declared && declared.points === 40, "la IA canta el 40 antes que el 20");
    assert(ai.handPoints[1] === before + 40, "la IA suma el cante a su equipo");
    assert(ai.canteTaken, "la IA cierra la ventana de la baza");
  }

  {
    const ai = new Game({ seed: 1, variant: "clasico" });
    ai.phase = "canteEnd";
    ai.lastTrickTeam = 1;
    ai.trumpSuit = "espadas";
    ai.players[1].hand = ["oros-12", "oros-10"].map(G.Deck.cardById) as Guinote.Card[];
    const before = ai.handPoints[1];
    const declared = ai.autoDeclareTeam(1);
    assert(
      declared && declared.points === 20 && declared.suit === "oros",
      "la IA canta el 20 de otro palo",
    );
    assert(ai.handPoints[1] === before + 20, "el 20 de la IA suma a su equipo");
  }

  /* The human is manual: the partner AI only sings when told to include him. */
  {
    const team = new Game({ seed: 1, variant: "clasico" });
    team.phase = "canteEnd";
    team.lastTrickTeam = 0;
    team.trumpSuit = "espadas";
    team.players[0].hand = ["oros-12", "oros-10"].map(G.Deck.cardById) as Guinote.Card[];
    assert(team.autoDeclareTeam(0) === null, "la IA no canta por el humano");
    assert(team.availableDeclarations(0).length === 1, "el humano conserva su cante");
    assert(team.passCante(0).ok, "el humano puede pasar");
    assert(team.availableDeclarations(0).length === 0, "pasar cierra la ventana");
  }

  /* A sung cante travels in the save and is not repeated on reload. */
  {
    let fresh: Guinote.Game | null = null;
    let suit: Guinote.Suit | null = null;
    for (let seed = 1; seed <= 1200 && !fresh; seed++) {
      const game = new Game({ seed, variant: "clasico" });
      game.newMatch({ seed });
      const ids = game.players[0].hand.map((c) => c.id);
      const found = G.SUIT_ORDER.find((s) => ids.includes(s + "-12") && ids.includes(s + "-10"));
      if (found) {
        fresh = game;
        suit = found;
      }
    }
    assert(fresh, "se encuentra un reparto con Rey y Sota");
    if (fresh) {
      fresh.phase = "canteEnd";
      fresh.lastTrickTeam = 0;
      const points = suit === fresh.trumpSuit ? 40 : 20;
      assert(
        fresh.declarePair(0, points, suit as Guinote.Suit).ok,
        "el cante se declara antes de guardar",
      );
      const state = JSON.parse(JSON.stringify(fresh.toState()));
      assert(
        Array.isArray(state.sungCanteSuits[0]) && state.sungCanteSuits[0][0] === suit,
        "el guardado lleva el palo del cante",
      );
      const saved = Game.fromState(state);
      assert(saved, "la partida clásica se guarda");
      assert(saved.declarationPoints[0] === points, "el cante suma en el guardado");
      assert(saved.declaredCalls[0][0].suit === suit, "el recargado conserva el palo");
      assert(
        !saved.declarePair(0, points, suit as Guinote.Suit).ok,
        "al recargar no se repite el cante",
      );
      assert(
        saved.availableDeclarations(0).length === 0,
        "el cante cantado no se ofrece al recargar",
      );
      assert(saved.accountedCards() === 40, "el guardado conserva las 40 cartas");

      const legacy = JSON.parse(JSON.stringify(state));
      delete legacy.sungCanteSuits;
      const old = Game.fromState(legacy);
      assert(
        old && old.declaredCalls[0][0].points === points,
        "un guardado sin palos deduce el cante",
      );
      assert(old.declaredCalls[0][0].suit === null, "el cante antiguo no tiene palo");
      assert(
        old.availableDeclarations(0).length === 0,
        "el cante antiguo bloquea los cantes de esa mano",
      );

      const derived = JSON.parse(JSON.stringify(state));
      delete derived.sungCantes;
      delete derived.sungCanteSuits;
      const older = Game.fromState(derived);
      assert(
        older && older.declaredCalls[0].length === 1,
        "un guardado antiguo deriva el cante de los puntos",
      );
    }
  }

  /* The usual table never sings. */
  {
    const mesa = canteGame("espadas", ["oros-12", "oros-10"]);
    mesa.variant = "mesa";
    assert(mesa.availableDeclarations(0).length === 0, "la mesa 130 no ofrece cantes");
    assert(!mesa.declarePair(0, 20, "oros").ok, "la mesa 130 no canta 20");
    assert(!mesa.canExchangeSeven(0), "la mesa 130 no cambia el siete");
  }

  /* The seven is not exchanged at the deal. */
  let dealt: { game: Guinote.Game; holder: Guinote.Player } | null = null;
  for (let seed = 1; seed <= 1200 && !dealt; seed++) {
    const game = new Game({ seed, variant: "clasico" });
    game.newMatch({ seed });
    const sevenId = game.trumpSuit + "-7";
    const holder = game.players.find((p) => p.hand.some((c) => c.id === sevenId));
    if (holder) dealt = { game, holder };
  }
  assert(dealt, "se encuentra un reparto con el siete de triunfo");
  if (dealt) {
    assert(
      dealt.holder.hand.some((c) => c.id === dealt.game.trumpSuit + "-7"),
      "el siete sigue en la mano al repartir",
    );
    assert(
      dealt.game.trumpCard!.id !== dealt.game.trumpSuit + "-7",
      "el siete no se cambia automáticamente",
    );
  }

  /* The exchange is optional, after winning a trick and before drawing. */
  {
    const game = new Game({ seed: 1, variant: "clasico" });
    game.phase = "trickEnd";
    game.trumpSuit = "espadas";
    game.trumpCard = G.Deck.cardById("espadas-12");
    game.players[0].hand = ["espadas-7", "oros-2"].map(G.Deck.cardById) as Guinote.Card[];
    game.trickWinner = { playerId: 0 } as Guinote.Play;
    assert(game.canExchangeSeven(0), "el siete se puede cambiar tras ganar la baza");
    const result = game.exchangeSeven(0);
    assert(result.ok, "el cambio del siete se ejecuta");
    assert(
      game.players[0].hand.some((c) => c.id === "espadas-12"),
      "recibe la carta descubierta",
    );
    assert(game.trumpCard!.id === "espadas-7", "el siete pasa a descubierta");
    assert(!game.canExchangeSeven(0), "el cambio solo se hace una vez");
  }

  {
    const game = new Game({ seed: 1, variant: "clasico" });
    game.phase = "trickEnd";
    game.trumpSuit = "espadas";
    game.trumpCard = G.Deck.cardById("espadas-2");
    game.players[0].hand = ["espadas-7"].map(G.Deck.cardById) as Guinote.Card[];
    game.trickWinner = { playerId: 0 } as Guinote.Play;
    assert(!game.canExchangeSeven(0), "no se cambia el siete por una carta sin valor");
  }

  {
    const game = new Game({ seed: 1, variant: "clasico" });
    game.phase = "trickEnd";
    game.trumpSuit = "espadas";
    game.trumpCard = G.Deck.cardById("espadas-12");
    game.players[0].hand = ["espadas-7"].map(G.Deck.cardById) as Guinote.Card[];
    game.trickWinner = { playerId: 1 } as Guinote.Play;
    assert(!game.canExchangeSeven(0), "solo cambia el siete la pareja que gana la baza");
  }

  {
    const ai = new Game({ seed: 1, variant: "clasico" });
    ai.phase = "trickEnd";
    ai.trumpSuit = "espadas";
    ai.trumpCard = G.Deck.cardById("espadas-12");
    ai.players[1].hand = ["espadas-7"].map(G.Deck.cardById) as Guinote.Card[];
    ai.trickWinner = { playerId: 1 } as Guinote.Play;
    assert(ai.autoExchangeSeven(1) !== null, "la IA cambia el siete cuando le conviene");
    assert(ai.trumpCard!.id === "espadas-7", "la IA deja el siete descubierto");
  }
}

/* --------------------------------------------------------------------------
   4h. Hand order: trumps on the left or on the right
   -------------------------------------------------------------------------- */
{
  const sample = [
    card("copas", 1),
    card("oros", 3),
    card("bastos", 5),
    card("oros", 12),
    card("espadas", 7),
    card("oros", 2),
  ];

  const left = sample.slice().sort(Game.compareCards("oros", "left"));
  assert(
    left[0].id === "oros-3" && left[1].id === "oros-12" && left[2].id === "oros-2",
    "con el triunfo a la izquierda manda la fuerza y después el número",
  );
  assert(
    left
      .slice(3)
      .map((c) => c.suit)
      .join(",") === "copas,espadas,bastos",
    "los palos no triunfos siguen el orden visual de la baraja",
  );

  const right = sample.slice().sort(Game.compareCards("oros", "right"));
  assert(
    right[3].id === "oros-3" && right[4].id === "oros-12" && right[5].id === "oros-2",
    "con el triunfo a la derecha el grupo conserva su orden interno",
  );
  assert(
    right
      .slice(0, 3)
      .map((c) => c.suit)
      .join(",") === "copas,espadas,bastos",
    "cambiar de lado no altera el orden de los otros palos",
  );
  assert(
    left
      .slice(0, 3)
      .map((c) => c.id)
      .join(",") ===
      right
        .slice(3)
        .map((c) => c.id)
        .join(","),
    "el grupo de triunfo es el mismo en los dos lados",
  );
}

/* --------------------------------------------------------------------------
   4i. Manual cantes: limits, closed hand and old save
   -------------------------------------------------------------------------- */
{
  const findSeed = (need: (game: Guinote.Game) => boolean): Guinote.Game | null => {
    for (let seed = 1; seed <= 1200; seed++) {
      const game = new Game({ seed, variant: "clasico" });
      game.newMatch({ seed });
      if (need(game)) return game;
    }
    return null;
  };
  const reySota = (game: Guinote.Game): boolean => {
    const ids = game.players[0].hand.map((c) => c.id);
    return G.SUIT_ORDER.some((suit) => ids.includes(suit + "-12") && ids.includes(suit + "-10"));
  };

  const bad = canteGame("espadas", ["oros-12", "oros-10"]);
  for (const [points, suit] of [
    [30, "oros"],
    [0, "oros"],
    [20, "copas"],
    [20, null],
  ] as [number, Guinote.Suit | null][]) {
    assert(
      !bad.declarePair(0, points, suit as Guinote.Suit).ok,
      "declarePair rechaza " + points + "/" + suit,
    );
  }
  assert(bad.handPoints[0] === 0, "un cante inválido no suma puntos");
  bad.phase = "handEnd";
  assert(bad.availableDeclarations(0).length === 0, "la mano cerrada no ofrece cantes");
  assert(!bad.declarePair(0, 20, "oros").ok, "la mano cerrada no acepta cantes");

  const resetGame = canteGame("espadas", ["oros-12", "oros-10"]);
  assert(resetGame.declarePair(0, 20, "oros").ok, "el cante previo existe");
  resetGame.resetHandState();
  assert(resetGame.declaredCalls[0].length === 0, "resetHandState limpia los cantes");
  assert(resetGame.canteTaken === false, "resetHandState cierra la ventana");

  for (const [points, expected] of [
    [20, [20]],
    [60, [40, 20]],
  ] as [number, number[]][]) {
    const game = findSeed(reySota);
    if (!game) continue;
    const state = JSON.parse(JSON.stringify(game.toState()));
    delete state.sungCantes;
    delete state.sungCanteSuits;
    state.cantePoints = [points, 0];
    const loaded = Game.fromState(state);
    assert(
      loaded && loaded.declaredCalls[0].map((call) => call.points).join(",") === expected.join(","),
      "un guardado antiguo con " + points + " puntos deduce sus cantes",
    );
    assert(
      loaded.declaredCalls[0].every((call) => call.suit === null),
      "los cantes antiguos no tienen palo",
    );
  }

  /* The AI no longer sings by playing a card: it waits for the window. */
  const seat3 = findSeed((game) => {
    const ids = game.players[3].hand.map((c) => c.id);
    return G.SUIT_ORDER.some((suit) => ids.includes(suit + "-12") && ids.includes(suit + "-10"));
  });
  assert(seat3, "se encuentra Rey y Sota en la silla 3");
  if (seat3) {
    const pairSuit = G.SUIT_ORDER.find(
      (suit) =>
        seat3.players[3].hand.some((c) => c.id === suit + "-12") &&
        seat3.players[3].hand.some((c) => c.id === suit + "-10"),
    );
    const before = seat3.handPoints[1];
    seat3.turn = 3;
    seat3.trick = [];
    seat3.phase = "playing";
    seat3.playCard(3, pairSuit + "-12");
    assert(seat3.handPoints[1] === before, "la IA no canta al jugar la carta");
  }
}

/* --------------------------------------------------------------------------
   4j. The last trick winner deals the next hand
   -------------------------------------------------------------------------- */
{
  const game = new Game({ seed: 12, variant: "clasico" });
  game.newMatch({ seed: 12 });
  assert(game.dealer === 3 && game.turn === 0, "la primera mano sale el humano");
  game.phase = "handEnd";
  game.matchOver = false;
  game.lastTrickWinner = 2;
  assert(game.nextHand(), "la mano siguiente se reparte");
  assert((game.dealer as number) === 2, "reparte quien ganó la última baza");
  assert((game.turn as number) === 3, "sale el jugador a su derecha");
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
        game.autoExchangeSeven(0, { includeHuman: true });
        game.autoExchangeSeven(1, { includeHuman: true });
        game.completeTrick();
      } else if (game.phase === "canteEnd") {
        game.autoDeclareTeam(0, { includeHuman: true });
        game.autoDeclareTeam(1, { includeHuman: true });
        game.closeTrick();
      } else if (game.phase === "handEnd") {
        const total = game.handPoints[0] + game.handPoints[1];
        assert(
          total === 130 + game.declarationPoints[0] + game.declarationPoints[1],
          "la mano clásica suma 130 más los cantes",
        );
        assert(game.accountedCards() === 40, "la mano clásica contabiliza 40 cartas");
        handsPlayed += 1;
        const lastWinner = game.lastTrickWinner;
        game.nextHand();
        assert(game.dealer === lastWinner, "la mano nueva reparte el ganador de la última baza");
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
  assert(ranked.length === player.hand.length, "el entrenador ordena todas las cartas legales");
  assert(
    ranked.every((entry, index) => index === 0 || ranked[index - 1].score >= entry.score),
    "el ranking viene de mayor a menor puntuación",
  );

  const best = ranked[0].card;
  const same = Coach.advise(game, player, best);
  assert(same && same.same === true, "el entrenador aprueba su propia carta");
  assert(same.best.id === best.id, "la carta recomendada es la primera del ranking");
  assert(same.headline.includes(best.fullName), "el titular nombra la carta recomendada");
  assert(same.reasons.length >= 1, "una jugada aprobada explica por qué");

  const worst = ranked[ranked.length - 1].card;
  if (worst.id !== best.id) {
    const other = Coach.advise(game, player, worst)!;
    assert(other.same === false, "una carta distinta no se aprueba");
    assert(other.headline.includes(best.fullName), "el titular nombra la alternativa");
    assert(other.reasons.length >= 1, "una jugada distinta trae un motivo");
    assert(
      other.reasons.every((text) => typeof text === "string" && text.length > 0),
      "los motivos son textos no vacíos",
    );
  }

  let rngCalls = 0;
  game.ai.rng = () => {
    rngCalls += 1;
    return 0.5;
  };
  const again = Coach.advise(game, player, best)!;
  assert(rngCalls === 0, "el entrenador no consume azar");
  assert(again.best.id === best.id, "el entrenador es determinista");
  assert(
    game.accountedCards() === 40 && game.trick.length === 0,
    "el entrenador no modifica la partida",
  );
  assert(game.players[0].hand.length === 6, "el entrenador no toca la mano");
}

/* --------------------------------------------------------------------------
   4i. AI threat model and Monte Carlo sampling
   -------------------------------------------------------------------------- */
{
  const deck = Deck.create();
  const best = card("copas", 12); // Rey de copas (no triunfo)
  const trump = card("oros", 1); // As de oros (triunfo)
  const beaters = deck.filter(
    (c) => c.id !== best.id && (c.suit === "oros" || (c.suit === "copas" && c.power > best.power)),
  );

  const threatState = (trumpPlayed: boolean) => {
    const game = new Game({ seed: 1 });
    game.newMatch({ seed: 1 });
    game.phase = "playing";
    game.handNumber = 1;
    game.stock = [];
    game.trick = [];
    game.turn = 0;
    game.trumpSuit = "oros";
    game.trumpCard = trump;
    game.trumpCardDrawn = true;
    game.trumpCardDrawnBy = 1;
    game.played = trumpPlayed ? beaters.slice() : beaters.filter((c) => c.id !== trump.id);
    game.players[0].hand = [card("espadas", 2), card("espadas", 4)];
    game.players[1].hand = trumpPlayed
      ? [card("bastos", 2), card("bastos", 4)]
      : [trump, card("bastos", 4)];
    game.players[2].hand = [card("copas", 2), card("copas", 4)];
    game.players[3].hand = [card("espadas", 5), card("bastos", 2)];
    for (const player of game.players) player.voids = new Set();
    return game;
  };

  const unplayed = threatState(false);
  const unplayedCtx = (unplayed.ai as unknown as AIProbe).makeContext(unplayed.players[0]);
  assert(
    (unplayed.ai as unknown as AIProbe).threatAgainst(
      { playerId: 0, card: best },
      unplayedCtx,
      true,
    ) === 1,
    "el triunfo robado y aún en mano rival es una amenaza cierta",
  );

  const played = threatState(true);
  const playedCtx = (played.ai as unknown as AIProbe).makeContext(played.players[0]);
  assert(
    (played.ai as unknown as AIProbe).threatAgainst(
      { playerId: 0, card: best },
      playedCtx,
      true,
    ) === 0,
    "un triunfo robado ya jugado no sigue siendo una amenaza cierta",
  );
}

{
  const deck = Deck.create();
  const best = card("copas", 12); // Rey de copas (no triunfo)
  const bestTrump = card("oros", 2); // Dos de oros (triunfo bajo)
  const hiddenTrump = card("oros", 3); // Tres de oros: supera a ambos
  const game = new Game({ seed: 1 });
  game.newMatch({ seed: 1 });
  game.phase = "playing";
  game.handNumber = 1;
  game.stock = [];
  game.trick = [];
  game.turn = 0;
  game.trumpSuit = "oros";
  game.trumpCard = card("oros", 1);
  game.trumpCardDrawn = true;
  game.trumpCardDrawnBy = 1;

  const hands = [
    [card("espadas", 2)],
    [hiddenTrump, card("bastos", 2)],
    [card("espadas", 4)],
    [card("bastos", 4)],
  ];
  game.players.forEach((player, index) => {
    player.hand = hands[index];
    player.voids = new Set();
  });
  const handIds = new Set(hands.flat().map((c) => c.id));
  game.played = deck.filter((c) => !handIds.has(c.id));

  const probe = game.ai as unknown as AIProbe;
  const ctx = probe.makeContext(game.players[0]);
  const opp = game.players[1];
  assert(
    probe.countBeatersFor(opp, best, "copas", "oros", ctx) === 1,
    "un rival sin vacío probado puede fallar con triunfo una baza sin triunfo",
  );
  assert(
    probe.countBeatersFor(opp, bestTrump, "copas", "oros", ctx) === 1,
    "un rival sin vacío probado puede pisar un triunfo si falta al palo de salida",
  );
}

{
  const deck = Deck.create();
  const trump = card("oros", 1);
  const game = new Game({ seed: 1 });
  game.newMatch({ seed: 1 });
  game.phase = "playing";
  game.handNumber = 1;
  game.stock = [];
  game.trick = [];
  game.turn = 0;
  game.trumpSuit = "oros";
  game.trumpCard = trump;
  game.trumpCardDrawn = true;
  game.trumpCardDrawnBy = 1;

  const own = [card("espadas", 2), card("espadas", 4), card("espadas", 5)];
  const p1 = [trump, card("bastos", 2)];
  const p2 = [card("copas", 2), card("copas", 4)];
  const p3 = [card("bastos", 4), card("copas", 5)];
  game.players[0].hand = own;
  game.players[1].hand = p1;
  game.players[2].hand = p2;
  game.players[3].hand = p3;
  for (const player of game.players) player.voids = new Set();
  const handIds = new Set([...own, ...p1, ...p2, ...p3].map((c) => c.id));
  game.played = deck.filter((c) => !handIds.has(c.id));

  const probe = game.ai as unknown as AIProbe;
  game.ai.rng = G.mulberry32(17);
  for (let i = 0; i < 40; i++) {
    const world = probe.sampleWorld(game.players[0]);
    assert(world !== null, "la muestra con triunfo público se genera");
    if (!world) continue;
    assert(world.players[1].hand.length === 2, "el robador conserva el tamaño de su mano");
    assert(
      world.players[1].hand.some((c) => c.id === trump.id),
      "el triunfo robado se queda en la mano de quien lo robó",
    );
    assert(
      [0, 2, 3].every((id) => !world.players[id].hand.some((c) => c.id === trump.id)),
      "el triunfo robado no se reparte a otras manos",
    );
    assert(world.accountedCards() === 40, "la muestra con triunfo público contabiliza 40 cartas");
  }

  game.played = game.played.concat([trump]);
  game.players[1].hand = [card("bastos", 2)];
  game.ai.rng = G.mulberry32(17);
  for (let i = 0; i < 40; i++) {
    const world = probe.sampleWorld(game.players[0]);
    assert(world !== null, "la muestra con triunfo jugado se genera");
    if (!world) continue;
    assert(
      world.players.every((player) => !player.hand.some((c) => c.id === trump.id)),
      "un triunfo robado ya jugado no vuelve a ninguna mano muestreada",
    );
    assert(world.accountedCards() === 40, "la muestra con triunfo jugado contabiliza 40 cartas");
  }
}

{
  const deck = Deck.create();
  const own = deck.filter((c) => c.suit === "espadas").slice(0, 6);
  const copas = deck.filter((c) => c.suit === "copas").slice(0, 3);
  const oros = deck.filter((c) => c.suit === "oros" && c.rank !== 1).slice(0, 2);
  const pool = [...copas, ...oros];
  const game = new Game({ seed: 1 });
  game.newMatch({ seed: 1 });
  game.phase = "playing";
  game.handNumber = 1;
  game.stock = [];
  game.trick = [];
  game.turn = 0;
  game.trumpSuit = "oros";
  game.trumpCard = card("oros", 1);
  game.trumpCardDrawn = true;
  game.trumpCardDrawnBy = 1;

  game.players[0].hand = own;
  game.players[1].hand = pool.slice(0, 3);
  game.players[2].hand = pool.slice(0, 2);
  game.players[3].hand = [];
  game.players[0].voids = new Set();
  game.players[1].voids = new Set();
  game.players[2].voids = new Set(["oros"]);
  game.players[3].voids = new Set();
  const heldIds = new Set([...own, ...pool].map((c) => c.id));
  game.played = deck.filter((c) => !heldIds.has(c.id));

  const probe = game.ai as unknown as AIProbe;
  const poolIds = pool
    .map((c) => c.id)
    .sort()
    .join(",");
  game.ai.rng = G.mulberry32(7);
  for (let i = 0; i < 100; i++) {
    const world = probe.sampleWorld(game.players[0]);
    assert(world !== null, "la muestra con vacíos conocidos se genera");
    if (!world) continue;
    assert(
      world.players[1].hand.length === 3 &&
        world.players[2].hand.length === 2 &&
        world.players[3].hand.length === 0,
      "la muestra conserva los tamaños de las manos ajenas",
    );
    assert(
      world.players[2].hand.every((c) => c.suit !== "oros"),
      "la muestra respeta el vacío conocido en oros",
    );
    const dealt = [...world.players[1].hand, ...world.players[2].hand]
      .map((c) => c.id)
      .sort()
      .join(",");
    assert(dealt === poolIds, "la muestra reparte todas las cartas ocultas");
    assert(world.stock.length === 0, "la muestra deja vacío el mazo cuando no quedan ocultas");
  }
}

{
  const game = new Game({ seed: 41 });
  game.newMatch({ seed: 41 });
  const player = game.players[0];
  player.aiLevel = "experto";
  game.ai.rng = G.mulberry32(41);
  const originalApply = G.MatchRunner.applyStep;
  G.MatchRunner.applyStep = () => ({ ok: false, error: "fallo simulado" });
  try {
    const chosen = game.ai.choose(player);
    assert(
      Rules.isLegal(game, player, chosen),
      "si ningún rollout termina, el experto vuelve a una jugada legal",
    );
  } finally {
    G.MatchRunner.applyStep = originalApply;
  }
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

  assert(
    game.players.every((p) => p.hand.length === 6),
    "reparto de 6 cartas",
  );
  assert(game.stock.length === 15 && game.trumpCard, "15 ocultas + triunfo visible");
  assert(game.accountedCards() === 40, "40 cartas contabilizadas al repartir");

  let steps = 0;
  let handPlayed = new Set<string>();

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
      assert(
        legal.some((c) => c.id === chosen.id),
        "la IA elige una carta legal",
      );
      assert(
        player.hand.some((c) => c.id === chosen.id),
        "la IA juega de su propia mano",
      );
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
      assert(
        game.players.every((p) => p.hand.length <= 6),
        "ninguna mano supera 6 cartas",
      );
      assert(
        game.history[game.history.length - 1].winnerId === info.winner.playerId,
        "el ganador del historial coincide",
      );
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
      assert(
        game.stones[0] + game.stones[1] === game.handsWon[0] + game.handsWon[1],
        "piedras y manos ganadas coinciden",
      );
      hands += 1;
      game.nextHand();
      handPlayed = new Set();
      assert(
        game.players.every((p) => p.hand.length === 6),
        "la nueva mano reparte 6",
      );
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
assert(Names.initial("Tú") === "T" && Names.initial("ñu") === "Ñ", "la inicial sale del nombre");
assert(Names.initial("   ") === "?" && Names.initial(null) === "?", "sin letras, la inicial es ?");

const named = new Game({ seed: 11 });
assert(
  named.players.map((p) => p.name).join(",") === "Tú,Bruno,Nuria,Carla",
  "la mesa arranca con los nombres originales",
);
assert(
  named.players.map((p) => p.initial).join(",") === "T,B,N,C",
  "las iniciales arrancan con el nombre original",
);

Names.apply(named, { 0: "Ana", 2: "Marta" });
assert(
  named.players[0].name === "Ana" && named.players[2].name === "Marta",
  "apply renombra los asientos indicados",
);
assert(
  named.players[0].initial === "A" && named.players[2].initial === "M",
  "apply recalcula las iniciales",
);
assert(named.players[1].name === "Bruno", "los asientos sin nombre conservan el suyo");

const savedNames = Names.read(named);
assert(
  savedNames["0"] === "Ana" && Object.keys(savedNames).length === 4,
  "read devuelve el mapa de los cuatro asientos",
);
Names.apply(named, savedNames);
assert(named.players[0].name === "Ana", "el mapa guardado se puede volver a aplicar");

Names.apply(named, { 0: "   ", 2: "<>" });
assert(
  (named.players[0].name as string) === "Tú" && (named.players[2].name as string) === "Nuria",
  "un nombre vacío o inválido devuelve el original",
);

Names.apply(named, null);
assert(
  named.players.every((player, index) => player.name === Names.defaults()[index]),
  "sin mapa todos los asientos vuelven a su nombre original",
);

console.log(
  "OK · " +
    assertions +
    " comprobaciones · " +
    matches +
    " partidas · " +
    hands +
    " manos · " +
    tricks +
    " bazas · " +
    probes +
    " sondas de información pública",
);
