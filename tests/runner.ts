/* ==========================================================================
   tests/runner.js · Focused checks for the match runner
   Usage: node tests/runner.js
   ==========================================================================
   The runner is the single phase driver shared by the browser loop, the
   server pump and the Monte Carlo rollout. These checks pin the step table,
   the active-seat policy, the decider adapter and the stale-step guard.
   ========================================================================== */
"use strict";
import type {} from "http";

const { loadEngine } = require("../tools/load-engine") as typeof import("../tools/load-engine");

const G = loadEngine();
const { Deck, Game, MatchRunner, Rules } = G;

let assertions = 0;
function assert(condition: unknown, message: string): asserts condition {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

const SEED = 4242;

function seeded(options: Guinote.GameOptions = {}): Guinote.Game {
  const game = new Game(Object.assign({ seed: SEED }, options));
  game.newMatch({});
  return game;
}

/** Deterministic decider: the first legal card, never a random choice. */
function firstLegal(game: Guinote.Game, player: Guinote.Player): Guinote.Card {
  return Rules.legalCards(game, player)[0];
}

function next(game: Guinote.Game, activeSeats: number[]): Guinote.RunnerStep {
  return MatchRunner.nextStep(game, { activeSeats });
}

function apply(
  game: Guinote.Game,
  step: Guinote.RunnerStep,
  options: Guinote.RunnerOptions = {},
): Guinote.RunnerApplyResult {
  return MatchRunner.applyStep(game, step, Object.assign({ decider: firstLegal }, options));
}

function emptyHands(game: Guinote.Game): void {
  for (const player of game.players) player.hand = [];
}

/* --------------------------------------------------------------------------
   1. The opening step: turn, wait and the default policy
   -------------------------------------------------------------------------- */
{
  const game = seeded();
  const waiting = next(game, [0]);
  assert(
    waiting.kind === "wait" && waiting.action === "play" && waiting.seat === 0,
    "un asiento activo espera su turno de juego",
  );

  const auto = next(game, []);
  assert(
    auto.kind === "auto" && auto.action === "play" && auto.seat === 0,
    "sin asientos activos el turno es automático",
  );

  const byDefault = MatchRunner.nextStep(game, {});
  assert(
    byDefault.kind === "wait" && byDefault.seat === 0,
    "por defecto espera a los asientos humanos",
  );
}

/* --------------------------------------------------------------------------
   2. Applying an automatic play and the injected decider
   -------------------------------------------------------------------------- */
{
  const game = seeded();
  const step = next(game, []);
  const before = game.played.length;
  const applied = apply(game, step, { activeSeats: [], decider: firstLegal });
  assert(
    applied.ok && applied.action === "play" && applied.seat === 0,
    "applyStep juega el paso automático",
  );
  assert(game.played.length === before + 1, "la carta entra en el juego");
  assert(
    applied.result && (applied.result as { ok: boolean }).ok,
    "el resultado del motor viaja en el paso",
  );
}

{
  const game = seeded();
  const legal = Rules.legalCards(game, game.players[0]);
  const chosen = legal[legal.length - 1];
  const applied = apply(game, next(game, []), {
    activeSeats: [],
    decider: () => chosen,
  });
  assert(applied.ok, "el decididor inyectado se acepta");
  assert(
    game.played[game.played.length - 1].id === chosen.id,
    "el decididor inyectado elige la carta",
  );
}

/* --------------------------------------------------------------------------
   3. A stale step is refused instead of applied twice
   -------------------------------------------------------------------------- */
{
  const game = seeded();
  const step = next(game, []);
  assert(apply(game, step, { activeSeats: [] }).ok, "el primer paso se aplica");
  const stale = apply(game, step, { activeSeats: [] });
  assert(
    stale.ok === false && stale.changed === true,
    "un paso caducado se rechaza como cambio de estado",
  );
}

/* --------------------------------------------------------------------------
   4. trickEnd: exchange wait, exchange auto, close trick
   -------------------------------------------------------------------------- */
function exchangeGame(sevenSeat: number = 0): Guinote.Game {
  const game = new Game({ seed: 7, variant: "clasico" });
  game.newMatch({});
  game.phase = "trickEnd";
  game.trickWinner = { playerId: 0 } as Guinote.Play;
  game.trumpSuit = "oros";
  game.trumpCard = Deck.cardById("oros-3");
  game.trumpCardDrawn = false;
  game.exchangeDone = false;
  emptyHands(game);
  game.players[sevenSeat].hand = [Deck.cardById("oros-7")!];
  return game;
}

{
  const game = exchangeGame();
  const waiting = next(game, [0]);
  assert(
    waiting.kind === "wait" && waiting.action === "exchange" && waiting.seat === 0,
    "el asiento activo con el siete puede cambiar",
  );

  const autoGame = exchangeGame();
  const auto = next(autoGame, []);
  assert(
    auto.kind === "auto" && auto.action === "exchange",
    "sin asientos activos el cambio es automático",
  );
  const applied = apply(autoGame, auto, { activeSeats: [] });
  assert(applied.ok && autoGame.exchangeDone, "el cambio automático se aplica");
  const after = next(autoGame, []);
  assert(
    after.kind === "auto" && after.action === "closeTrick",
    "tras el cambio la baza se cierra",
  );
}

{
  const partnerActive = exchangeGame();
  const auto = next(partnerActive, [2]);
  assert(
    auto.kind === "auto" && auto.action === "exchange" && auto.seat === 0,
    "un siete en un asiento no activo se cambia solo",
  );
}

{
  const game = exchangeGame();
  game.trumpCard = Deck.cardById("oros-5");
  const step = next(game, []);
  assert(
    step.kind === "auto" && step.action === "closeTrick",
    "sin cambio posible se cierra la baza",
  );
}

/* --------------------------------------------------------------------------
   5. canteEnd: declaration wait, declaration auto, close trick
   -------------------------------------------------------------------------- */
function canteGame(team: number = 0): Guinote.Game {
  const game = new Game({ seed: 7, variant: "clasico" });
  game.newMatch({});
  game.phase = "canteEnd";
  game.lastTrickTeam = team;
  game.lastTrickWinner = 0;
  game.trumpSuit = "oros";
  game.canteTaken = false;
  emptyHands(game);
  game.players[0].hand = [Deck.cardById("oros-12")!, Deck.cardById("oros-10")!];
  return game;
}

{
  const game = canteGame();
  const waiting = next(game, [0]);
  assert(
    waiting.kind === "wait" && waiting.action === "declare" && waiting.seat === 0,
    "el asiento activo con un cante espera su declaración",
  );

  const autoGame = canteGame();
  const auto = next(autoGame, []);
  assert(
    auto.kind === "auto" && auto.action === "declare",
    "sin asientos activos el cante es automático",
  );
  const applied = apply(autoGame, auto, { activeSeats: [] });
  assert(applied.ok && autoGame.canteTaken, "el cante automático se aplica");
  assert(
    applied.result && (applied.result as { points: number }).points === 40,
    "se canta el 40 de triunfo",
  );
  const after = next(autoGame, []);
  assert(after.kind === "auto" && after.action === "closeTrick", "tras el cante la baza se cierra");
}

{
  const partnerActive = canteGame();
  const auto = next(partnerActive, [2]);
  assert(
    auto.kind === "auto" && auto.action === "declare" && auto.seat === 0,
    "un cante en un asiento no activo se canta solo",
  );
}

{
  const otherTeam = canteGame(1);
  const step = next(otherTeam, [0]);
  assert(
    step.kind === "auto" && step.action === "closeTrick",
    "si el cante es del otro equipo se cierra la baza",
  );
}

{
  const taken = canteGame();
  taken.canteTaken = true;
  const step = next(taken, [0]);
  assert(
    step.kind === "auto" && step.action === "closeTrick",
    "con el cante ya resuelto se cierra la baza",
  );
}

/* --------------------------------------------------------------------------
   6. End of hand, end of match and idle
   -------------------------------------------------------------------------- */
{
  const game = seeded();
  game.phase = "handEnd";
  game.lastHand = { handNumber: 1, points: [65, 65], matchOver: false } as Guinote.HandSummary;
  const end = next(game, [0]);
  assert(end.kind === "end" && end.summary === game.lastHand, "el fin de mano devuelve el resumen");

  game.phase = "matchEnd";
  assert(next(game, [0]).kind === "end", "el fin de partida también termina");

  game.phase = "idle";
  assert(next(game, [0]).kind === "idle", "fuera de partida no hay paso");
}

/* --------------------------------------------------------------------------
   7. applyStep never throws and never applies a wait step
   -------------------------------------------------------------------------- */
{
  const game = seeded();
  const wait = next(game, [0]);
  assert(apply(game, wait, { activeSeats: [0] }).ok === false, "un paso de espera no se aplica");
  assert(
    MatchRunner.applyStep(game, {
      kind: "auto",
      action: "invented",
      seat: 0,
    } as unknown as Guinote.RunnerStep).ok === false,
    "un paso desconocido se rechaza",
  );
  assert(MatchRunner.applyStep(game, null).ok === false, "un paso nulo se rechaza sin lanzar");
}

/* --------------------------------------------------------------------------
   8. A seeded hand through the runner, for both variants
   -------------------------------------------------------------------------- */
function playHands(
  seed: number,
  variant: Guinote.Variant,
  handsToPlay: number,
): { game: Guinote.Game; hands: number } {
  const game = new Game({ seed, variant });
  game.newMatch({});
  const activeSeats = [0];
  let hands = 0;
  let steps = 0;

  while (steps++ < 3000) {
    const step = next(game, activeSeats);

    if (step.kind === "idle") break;

    if (step.kind === "end") {
      assert(game.accountedCards() === 40, variant + ": las 40 cartas cuadran al cerrar la mano");
      assert(game.history.length === 10, variant + ": la mano tiene diez bazas");
      assert(
        game.handPoints[0] + game.handPoints[1] ===
          130 + game.declarationPoints[0] + game.declarationPoints[1],
        variant + ": los puntos de la mano cuadran",
      );
      hands += 1;
      if (game.matchOver || hands >= handsToPlay) break;
      game.nextHand();
      continue;
    }

    if (step.kind === "wait") {
      if (step.action === "play") {
        const card = firstLegal(game, game.players[step.seat]);
        const result = game.playCard(step.seat, card.id);
        assert(result.ok, variant + ": la jugada simulada del humano es legal");
      } else if (step.action === "exchange") {
        assert(game.exchangeSeven(step.seat).ok, variant + ": el humano cambia el siete");
      } else if (step.action === "declare") {
        const option = game.availableDeclarations(step.seat)[0];
        assert(
          game.declarePair(step.seat, option.points, option.suit).ok,
          variant + ": el humano canta su pareja",
        );
      }
    } else {
      const applied = apply(game, step, { activeSeats });
      assert(applied.ok, variant + ": el paso automático se aplica (" + step.action + ")");
    }

    assert(game.accountedCards() === 40, variant + ": las 40 cartas cuadran en cada paso");
  }

  return { game, hands };
}

for (const variant of ["mesa", "clasico"] as Guinote.Variant[]) {
  const run = playHands(777, variant, 3);
  assert(run.hands >= 1, variant + ": se juega al menos una mano completa");
  assert(
    run.game.stones[0] + run.game.stones[1] === run.hands,
    variant + ": cada mano ganada suma una piedra",
  );
}

console.log("OK (" + assertions + " assertions)");
