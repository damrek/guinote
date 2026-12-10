/* ==========================================================================
   coach.ts · Apprentice mode: what the coach would have played and why
   ==========================================================================
   It invents nothing: it uses the AI heuristic ranking (noise-free) and explains
   the difference with checkable facts from the table (who wins the trick, what
   points were at stake, whether the partner was winning). It never touches the game.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const Rules = G.Rules;
  const Scoring = G.Scoring;

  /* How the trick would look if the player added `card`, and what it would be worth. */
  function projection(game: Guinote.Game, player: Guinote.Player, card: Guinote.Card): Projection {
    const after = game.trick.concat([{ playerId: player.id, card }]);
    const winner = Rules.bestPlay(after, game.trumpSuit);
    const owner = game.players[winner!.playerId];
    return {
      weWin: owner.team === player.team,
      mine: winner!.playerId === player.id,
      points: Scoring.trickPoints(after) + (game.isLastTrick ? Scoring.LAST_TRICK_BONUS : 0),
    };
  }

  /* What the projected trick says: who takes it and what it is worth. */
  interface Projection {
    weWin: boolean;
    mine: boolean;
    points: number;
  }

  class Coach {
    /**
     * Returns { same, played, best, gap, headline, reasons } or null when there
     * are no legal plays. `gap` is how much more the best card scored.
     */
    static advise(
      game: Guinote.Game,
      player: Guinote.Player,
      played: Guinote.Card,
    ): Guinote.CoachAdvice | null {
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
          reasons.push(
            "Va ganando la baza" + (play.points > 0 ? " y vale " + play.points + " puntos." : "."),
          );
        } else if (!following) {
          reasons.push("Es la salida que mejor puntúa ahora mismo.");
        }
      } else if (option.weWin && !play.weWin) {
        reasons.push("Tu carta dejaba la baza a los rivales; " + best.fullName + " la gana.");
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
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
