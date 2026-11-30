/* ==========================================================================
   scoring.js · Valores, puntos de baza y resolución de la mano
   ========================================================================== */
(function (G) {
  "use strict";

  /* Las «diez de últimas»: se suman al ganador de la décima baza. */
  const LAST_TRICK_BONUS = 10;

  class Scoring {
    static cardPoints(cards) {
      return cards.reduce((sum, card) => sum + card.value, 0);
    }

    static trickPoints(trick) {
      return trick.reduce((sum, play) => sum + play.card.value, 0);
    }

    /**
     * Puntos de una mano completa: 120 de cartas + 10 de la última baza.
     * @param {Array<{cards:Card[], winnerTeam:number, last:boolean}>} tricks
     */
    static handPoints(tricks) {
      const points = [0, 0];
      for (const trick of tricks) {
        const bonus = trick.last ? LAST_TRICK_BONUS : 0;
        points[trick.winnerTeam] += Scoring.cardPoints(trick.cards) + bonus;
      }
      return points;
    }

    /**
     * Devuelve la pareja ganadora de la mano.
     * Empate a 65: se la lleva quien hizo la última baza.
     */
    static handWinner(points, lastTrickTeam) {
      if (points[0] === points[1]) {
        return { team: lastTrickTeam, tie: true };
      }
      return { team: points[0] > points[1] ? 0 : 1, tie: false };
    }

    static totalCardPoints() {
      return G.FULL_DECK.reduce((sum, card) => sum + card.value, 0);
    }
  }

  G.Scoring = Scoring;
  G.Scoring.LAST_TRICK_BONUS = LAST_TRICK_BONUS;
})(window.Guinote = window.Guinote || {});
