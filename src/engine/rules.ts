/* ==========================================================================
   rules.ts · Guiñote rules: phases, following suit, overtaking and trumping
   ==========================================================================
   Implemented variant (also documented in the rules screen):

   · FREE PHASE (cards remain in the stock): any card is legal.
   · ARRASTRE (stock exhausted):
       - If you hold the led suit, you must follow suit.
       - If you can also beat the trick, you must overtake.
       - If you lack the led suit, you must trump when you can beat the trick.
       - If your partner is winning, you are only forced to follow suit; there is
         no obligation to overtake or to trump.
       - If you cannot meet any obligation, you may play any card.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  function legalResult(
    cards: Guinote.Card[],
    mode: Guinote.LegalMode,
    must: string | null,
  ): Guinote.LegalInfo {
    return { cards, mode, must };
  }

  class Rules {
    /** Does card `a` beat card `b` in the trick? */
    static beats(
      a: Guinote.Card,
      b: Guinote.Card | null,
      ledSuit: Guinote.Suit,
      trumpSuit: Guinote.Suit | null,
    ): boolean {
      if (!b) return true;

      const aTrump = a.suit === trumpSuit;
      const bTrump = b.suit === trumpSuit;

      if (aTrump && !bTrump) return true;
      if (!aTrump && bTrump) return false;
      if (aTrump && bTrump) return a.power > b.power;

      // Neither card is trump.
      if (a.suit === b.suit) return a.power > b.power;

      // If the winning card is not of the led suit (a discard),
      // any card of the led suit beats it.
      if (b.suit !== ledSuit) return a.suit === ledSuit;

      // `b` is of the led suit and `a` is of another suit: it does not beat it.
      return false;
    }

    /** Returns the play currently winning the trick (partial or complete). */
    static bestPlay(
      trick: Guinote.Play[] | null,
      trumpSuit: Guinote.Suit | null,
    ): Guinote.Play | null {
      if (!trick || trick.length === 0) return null;
      const ledSuit = trick[0].card.suit;
      let best = trick[0];
      for (let i = 1; i < trick.length; i++) {
        if (Rules.beats(trick[i].card, best.card, ledSuit, trumpSuit)) {
          best = trick[i];
        }
      }
      return best;
    }

    static trickWinner(
      trick: Guinote.Play[] | null,
      trumpSuit: Guinote.Suit | null,
    ): Guinote.Play | null {
      return Rules.bestPlay(trick, trumpSuit);
    }

    /**
     * Complete information about the legal cards for a player.
     */
    static legalInfo(game: Guinote.RulesGame, player: Guinote.RulesPlayer): Guinote.LegalInfo {
      const hand = player.hand;
      const trick = game.trick || [];

      if (trick.length === 0) {
        return legalResult(hand.slice(), "free", null);
      }

      // Free phase: there is no obligation at all.
      if (!game.stockExhausted) {
        return legalResult(hand.slice(), "free", "Fase libre: puedes jugar cualquier carta.");
      }

      const ledSuit = trick[0].card.suit;
      const best = Rules.bestPlay(trick, game.trumpSuit);
      const partnerWinning = best && best.playerId === player.partnerId;
      const suitCards = hand.filter((card) => card.suit === ledSuit);

      /* The partner is winning: following suit is required only when you have it. */
      if (partnerWinning) {
        return suitCards.length > 0
          ? legalResult(
              suitCards,
              "assist-partner",
              "Asiste al palo de salida; tu pareja va ganando.",
            )
          : legalResult(
              hand.slice(),
              "free-partner",
              "Tu pareja va ganando: puedes descartar cualquier carta.",
            );
      }

      /* The rival team is winning the trick. */
      if (suitCards.length > 0) {
        const beating = suitCards.filter((card) =>
          Rules.beats(card, best!.card, ledSuit, game.trumpSuit),
        );

        return beating.length > 0
          ? legalResult(beating, "overtake", "Debes montar: supera la carta que va ganando.")
          : legalResult(suitCards, "follow-suit", "Debes asistir al palo de salida.");
      }

      /* No card of the led suit: trumping is required when you can beat the trick. */
      const trumps = hand.filter((card) => card.suit === game.trumpSuit);
      const beatingTrumps = trumps.filter((card) =>
        Rules.beats(card, best!.card, ledSuit, game.trumpSuit),
      );

      if (beatingTrumps.length > 0) {
        return legalResult(
          beatingTrumps,
          "trump",
          "Debes fallar con un triunfo que supere la baza.",
        );
      }

      return legalResult(
        hand.slice(),
        "free-void",
        "No puedes superar la baza: descarta cualquier carta.",
      );
    }

    static legalCards(game: Guinote.RulesGame, player: Guinote.RulesPlayer): Guinote.Card[] {
      return Rules.legalInfo(game, player).cards;
    }

    static isLegal(
      game: Guinote.RulesGame,
      player: Guinote.RulesPlayer,
      card: Guinote.Card,
    ): boolean {
      return Rules.legalCards(game, player).some((c) => c.id === card.id);
    }

    static legalReason(
      game: Guinote.RulesGame,
      player: Guinote.RulesPlayer,
      card: Guinote.Card,
    ): string | null {
      const info = Rules.legalInfo(game, player);
      const isLegal = info.cards.some((c) => c.id === card.id);
      return isLegal ? null : info.must;
    }
  }

  G.Rules = Rules;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
