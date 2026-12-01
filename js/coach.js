/* ==========================================================================
   coach.js · Modo aprendiz: qué habría jugado el entrenador y por qué
   ==========================================================================
   No inventa nada: usa el ranking heurístico de la IA (sin ruido) y explica
   la diferencia con hechos comprobables de la mesa (quién gana la baza, qué
   puntos había, si la pareja iba ganando). No toca la partida.
   ========================================================================== */
(function (G) {
  "use strict";

  const Rules = G.Rules;
  const Scoring = G.Scoring;

  /* Cómo quedaría la baza si el jugador añadiera `card`, y cuánto valdría. */
  function projection(game, player, card) {
    const after = game.trick.concat([{ playerId: player.id, card }]);
    const winner = Rules.bestPlay(after, game.trumpSuit);
    const owner = game.players[winner.playerId];
    return {
      weWin: owner.team === player.team,
      mine: winner.playerId === player.id,
      points: Scoring.trickPoints(after) +
        (game.isLastTrick ? Scoring.LAST_TRICK_BONUS : 0)
    };
  }

  class Coach {
    /**
     * Devuelve { same, played, best, gap, headline, reasons } o null si no
     * hay jugadas legales. `gap` es cuánto puntuaba más la mejor carta.
     */
    static advise(game, player, played) {
      const ranked = game.ai.rankCards(player);
      if (ranked.length === 0) return null;

      const best = ranked[0].card;
      const same = best.id === played.id;
      const playedEntry = ranked.find((entry) => entry.card.id === played.id);
      const gap = playedEntry ? ranked[0].score - playedEntry.score : Infinity;

      const following = game.trick.length > 0;
      const current = following ? Rules.bestPlay(game.trick, game.trumpSuit) : null;
      const partnerWinning = !!(current && current.playerId === player.partnerId);

      const play = projection(game, player, played);
      const option = projection(game, player, best);
      const reasons = [];

      if (same) {
        if (partnerWinning) {
          reasons.push("Tu pareja ya iba ganando.");
        } else if (following && play.weWin) {
          reasons.push("Va ganando la baza" +
            (play.points > 0 ? " y vale " + play.points + " puntos." : "."));
        } else if (!following) {
          reasons.push("Es la salida que mejor puntúa ahora mismo.");
        }
      } else if (option.weWin && !play.weWin) {
        reasons.push("Tu carta dejaba la baza a los rivales; " +
          best.fullName + " la gana.");
        if (option.points > 0) {
          reasons.push("Había " + option.points + " puntos en juego.");
        }
      } else if (play.mine && partnerWinning) {
        reasons.push("Tu pareja iba ganando y la pisaste.");
      } else if (!play.weWin && played.value >= 10) {
        reasons.push("Soltaste " + played.value + " puntos en una baza perdida.");
      } else {
        reasons.push("El entrenador prefiere " + best.fullName + " en esta posición.");
      }

      if (reasons.length === 0) {
        reasons.push("Es la carta que mejor puntúa en esta posición.");
      }

      let headline;
      if (same) {
        headline = "El entrenador también habría jugado " + played.fullName + ".";
      } else if (gap <= 0.35) {
        headline = "Jugada razonable: " + best.fullName + " apenas puntuaba más.";
      } else {
        headline = "El entrenador habría jugado " + best.fullName + ".";
      }

      return { same, played, best, gap, headline, reasons: reasons.slice(0, 2) };
    }
  }

  G.Coach = Coach;
})(window.Guinote = window.Guinote || {});
