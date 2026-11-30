/* ==========================================================================
   scoring.js · Valores, puntos de baza y resolución de la mano
   ========================================================================== */
(function (G) {
  "use strict";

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
      let points = [0, 0];
      for (const trick of tricks) {
        points[trick.winnerTeam] += Scoring.cardPoints(trick.cards) + (trick.last ? 10 : 0);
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
})(window.Guinote = window.Guinote || {});
