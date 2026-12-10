/* ==========================================================================
   server/view.ts · View of a match for a specific seat
   ==========================================================================
   The server is the only authority and holds the four hands. Each client
   receives the state rotated to its seat: its own becomes 0 (bottom),
   its partner 2 and its team 0, just like in local mode. This way the browser
   drawing does not need to know who is watching and foreign hands never leave
   the server (only their card count).
   ========================================================================== */
"use strict";

const SEATS = ["bottom", "left", "top", "right"];

/** Swaps "Nosotros" and "Rivales" in the log texts. */
function swapTeamsInText(text: string, swap: boolean) {
  if (!swap || typeof text !== "string") return text;
  return text.replace(/Nosotros|Rivales/g, (word) =>
    word === "Nosotros" ? "Rivales" : "Nosotros",
  );
}

/**
 * Builds the view of seat `viewerId` (0..3) from the real match.
 * Returns a plain object, ready for `Game.fromView` in the browser.
 */
function buildView(game: Guinote.Game, viewerId: number) {
  const map = (id: number | null): number | null => (id == null ? null : (id - viewerId + 4) % 4);
  const swap = viewerId % 2 === 1;
  const team = (value: number | null) => (value == null ? null : swap ? 1 - value : value);
  const pair = (values: number[]): number[] => {
    const left = Array.isArray(values) ? values.slice() : [0, 0];
    return swap ? [left[1] || 0, left[0] || 0] : left;
  };
  const card = (value: Guinote.Card | null): string | null => (value ? value.id : null);
  const tone = (value: string): string => {
    if (!swap) return value;
    if (value === "us") return "them";
    if (value === "them") return "us";
    return value;
  };

  const players = game.players
    .map((player) => {
      const id = map(player.id) as number;
      const isViewer = id === 0;
      return {
        id,
        name: player.name,
        initial: player.initial,
        seat: SEATS[id],
        team: team(player.team),
        isHuman: isViewer,
        partnerId: 2,
        aiLevel: player.aiLevel,
        voids: Array.from(player.voids),
        handCount: player.hand.length,
        hand: isViewer ? player.hand.map((entry) => entry.id) : [],
      };
    })
    .sort((a, b) => a.id - b.id);

  return {
    v: 1,
    seed: game.seed,
    seedFixed: game.seedFixed,
    matchTarget: game.matchTarget,
    variant: game.variant,
    dealer: map(game.dealer),
    handNumber: game.handNumber,
    stones: pair(game.stones),
    handsWon: pair(game.handsWon),
    totalPoints: pair(game.totalPoints),
    handPoints: pair(game.handPoints),
    cantePoints: pair(game.declarationPoints),
    canteTaken: game.canteTaken,
    exchangeDone: game.exchangeDone,
    sungCantes: swap
      ? [
          (game.declaredCalls[1] || []).map((call) => call.points),
          (game.declaredCalls[0] || []).map((call) => call.points),
        ]
      : game.declaredCalls.map((list) => list.map((call) => call.points)),
    sungCanteSuits: swap
      ? [
          (game.declaredCalls[1] || []).map((call) => call.suit),
          (game.declaredCalls[0] || []).map((call) => call.suit),
        ]
      : game.declaredCalls.map((list) => list.map((call) => call.suit)),
    matchOver: game.matchOver,
    phase: game.phase,
    stockCount: game.stock.length,
    trumpCard: card(game.trumpCard),
    trumpSuit: game.trumpSuit,
    trumpCardDrawn: game.trumpCardDrawn,
    trumpCardDrawnBy: map(game.trumpCardDrawnBy),
    arrastreAnnounced: game.stockExhaustedAnnounced,
    trick: game.trick.map((play) => ({ playerId: map(play.playerId), card: play.card.id })),
    trickWinner: game.trickWinner ? map(game.trickWinner.playerId) : null,
    turn: map(game.turn),
    tricksPlayed: game.tricksPlayed,
    played: game.played.map((entry) => entry.id),
    lastTrickWinner: map(game.lastTrickWinner),
    lastTrickTeam: team(game.lastTrickTeam),
    lastPlay: game.lastPlay
      ? {
          playerId: map(game.lastPlay.playerId),
          card: game.lastPlay.card.id,
          seq: game.lastPlay.seq,
        }
      : null,
    playSeq: game.playSeq,
    log: game.log.map((entry) => ({
      id: entry.id,
      hand: entry.hand,
      trick: entry.trick,
      text: swapTeamsInText(entry.text, swap),
      tone: tone(entry.tone),
    })),
    logSeq: game.logSeq,
    lastHand: game.lastHand
      ? {
          handNumber: game.lastHand.handNumber,
          points: pair(game.lastHand.points),
          cantePoints: pair(game.lastHand.declarationPoints),
          winnerTeam: team(game.lastHand.winnerTeam),
          tie: game.lastHand.tie,
          matchOver: game.lastHand.matchOver,
          stones: pair(game.lastHand.stones),
          handsWon: pair(game.lastHand.handsWon),
          totalPoints: pair(game.lastHand.totalPoints),
          target: game.lastHand.target,
        }
      : null,
    history: game.history.map((entry) => ({
      number: entry.number,
      plays: entry.plays.map((play) => ({ playerId: map(play.playerId), card: play.card.id })),
      winnerId: map(entry.winnerId),
      winnerTeam: team(entry.winnerTeam),
      points: entry.points,
      cardPoints: entry.cardPoints,
      last: entry.last,
      draws: entry.draws
        .filter((draw) => draw.public)
        .map((draw) => ({ playerId: map(draw.playerId), card: draw.card.id, public: true })),
    })),
    players,
  };
}

export = { buildView, swapTeamsInText, SEATS };
