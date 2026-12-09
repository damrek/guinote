/* ==========================================================================
   scoring.js · Values, trick points and hand resolution
   ========================================================================== */
(function (G) {
  "use strict";

  /* The "last-trick ten": added to the winner of the tenth trick. */
  const LAST_TRICK_BONUS = 10;

  class Scoring {
    static cardPoints(cards) {
      return cards.reduce((sum, card) => sum + card.value, 0);
    }

    static trickPoints(trick) {
      return trick.reduce((sum, play) => sum + play.card.value, 0);
    }

    /**
     * Points for a whole hand: 120 from cards + 10 for the last trick.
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
     * Returns the winning team of the hand.
     * On a 65–65 tie it goes to the team that won the last trick.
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
})((window.Guinote = window.Guinote || {}));
