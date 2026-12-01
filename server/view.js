/* ==========================================================================
   server/view.js · Vista de una partida para un asiento concreto
   ==========================================================================
   El servidor es la única autoridad y guarda las cuatro manos. A cada cliente
   se le manda el estado girado a su asiento: el suyo pasa a ser el 0 (abajo),
   su pareja el 2 y su equipo el 0, igual que en el modo local. Así el dibujo
   del navegador no necesita saber quién mira y las manos ajenas nunca salen
   del servidor (solo su número de cartas).
   ========================================================================== */
"use strict";

const SEATS = ["bottom", "left", "top", "right"];

/** Cambia "Nosotros" y "Rivales" de sitio en los textos del registro. */
function swapTeamsInText(text, swap) {
  if (!swap || typeof text !== "string") return text;
  return text.replace(/Nosotros|Rivales/g, (word) => (word === "Nosotros" ? "Rivales" : "Nosotros"));
}

/**
 * Construye la vista del asiento `viewerId` (0..3) a partir de la partida real.
 * Devuelve un objeto plano, listo para `Game.fromView` en el navegador.
 */
function buildView(game, viewerId) {
  const map = (id) => (id == null ? null : ((id - viewerId + 4) % 4));
  const swap = viewerId % 2 === 1;
  const team = (value) => (value == null ? null : (swap ? 1 - value : value));
  const pair = (values) => {
    const left = Array.isArray(values) ? values.slice() : [0, 0];
    return swap ? [left[1] || 0, left[0] || 0] : left;
  };
  const card = (value) => (value ? value.id : null);
  const tone = (value) => {
    if (!swap) return value;
    if (value === "us") return "them";
    if (value === "them") return "us";
    return value;
  };

  const players = game.players.map((player) => {
    const id = map(player.id);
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
      hand: isViewer ? player.hand.map((entry) => entry.id) : []
    };
  }).sort((a, b) => a.id - b.id);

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
    cantePoints: pair(game.cantePoints),
    sungCantes: swap
      ? [(game.sungCantes[1] || []).slice(), (game.sungCantes[0] || []).slice()]
      : game.sungCantes.map((list) => list.slice()),
    matchOver: game.matchOver,
    phase: game.phase,
    stockCount: game.stock.length,
    trumpCard: card(game.trumpCard),
    trumpSuit: game.trumpSuit,
    trumpCardDrawn: game.trumpCardDrawn,
    trumpCardDrawnBy: map(game.trumpCardDrawnBy),
    arrastreAnnounced: game.arrastreAnnounced,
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
        seq: game.lastPlay.seq
      }
      : null,
    playSeq: game.playSeq,
    log: game.log.map((entry) => ({
      id: entry.id,
      hand: entry.hand,
      trick: entry.trick,
      text: swapTeamsInText(entry.text, swap),
      tone: tone(entry.tone)
    })),
    logSeq: game.logSeq,
    lastHand: game.lastHand ? {
      handNumber: game.lastHand.handNumber,
      points: pair(game.lastHand.points),
      cantePoints: pair(game.lastHand.cantePoints),
      winnerTeam: team(game.lastHand.winnerTeam),
      tie: game.lastHand.tie,
      matchOver: game.lastHand.matchOver,
      stones: pair(game.lastHand.stones),
      handsWon: pair(game.lastHand.handsWon),
      totalPoints: pair(game.lastHand.totalPoints),
      target: game.lastHand.target
    } : null,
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
        .map((draw) => ({ playerId: map(draw.playerId), card: draw.card.id, public: true }))
    })),
    players
  };
}

module.exports = { buildView, swapTeamsInText, SEATS };
