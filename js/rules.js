/* ==========================================================================
   rules.js · Reglas del guiñote: fases, asistencia, montar y fallar
   ==========================================================================
   Variante implementada (documentada también en la pantalla de reglas):

   · FASE LIBRE (quedan cartas en el mazo): cualquier carta es legal.
   · ARRASTRE (mazo agotado):
       - Si tienes el palo de salida, debes asistir.
       - Si además puedes superar la baza, debes montar.
       - Si no tienes el palo, debes fallar con triunfo si superas la baza.
       - Si tu pareja va ganando, solo estás obligado a asistir; no hay
         obligación de montar ni de fallar.
       - Si no puedes cumplir ninguna obligación, puedes jugar cualquier carta.
   ========================================================================== */
(function (G) {
  "use strict";

  class Rules {
    /**
     * ¿La carta `a` supera a la carta `b` en la baza?
     * @param {Card} a
     * @param {Card} b
     * @param {string} ledSuit palo de salida
     * @param {string} trumpSuit palo de triunfo
     */
    static beats(a, b, ledSuit, trumpSuit) {
      if (!b) return true;

      const aTrump = a.suit === trumpSuit;
      const bTrump = b.suit === trumpSuit;

      if (aTrump && !bTrump) return true;
      if (!aTrump && bTrump) return false;
      if (aTrump && bTrump) return a.power > b.power;

      // Ninguna es triunfo.
      if (a.suit === b.suit) return a.power > b.power;

      // Si la carta que va ganando no es del palo de salida (descarte),
      // cualquier carta del palo de salida la supera.
      if (b.suit !== ledSuit) return a.suit === ledSuit;

      // `b` es del palo de salida y `a` de otro palo: no la supera.
      return false;
    }

    /** Devuelve la jugada que va ganando la baza (parcial o completa). */
    static bestPlay(trick, trumpSuit) {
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

    static trickWinner(trick, trumpSuit) {
      return Rules.bestPlay(trick, trumpSuit);
    }

    /**
     * Información completa de las cartas legales para un jugador.
     * @returns {{cards:Card[], mode:string, must:string|null}}
     */
    static legalInfo(game, player) {
      const hand = player.hand;
      const all = { cards: hand.slice(), mode: "free", must: null };

      if (!game.trick || game.trick.length === 0) {
        return all;
      }

      // Fase libre: no hay obligación alguna.
      if (!game.arrastre) {
        all.must = "Fase libre: puedes jugar cualquier carta.";
        return all;
      }

      const ledSuit = game.trick[0].card.suit;
      const best = Rules.bestPlay(game.trick, game.trumpSuit);
      const partnerWinning = best && best.playerId === player.partnerId;
      const suitCards = hand.filter((card) => card.suit === ledSuit);
      const trumps = hand.filter((card) => card.suit === game.trumpSuit);

      /* La pareja va ganando: solo se exige asistir si se tiene el palo. */
      if (partnerWinning) {
        if (suitCards.length > 0) {
          return {
            cards: suitCards,
            mode: "assist-partner",
            must: "Asiste al palo de salida; tu pareja va ganando."
          };
        }
        return {
          cards: hand.slice(),
          mode: "free-partner",
          must: "Tu pareja va ganando: puedes descartar cualquier carta."
        };
      }

      /* La baza va ganando la pareja rival. */
      if (suitCards.length > 0) {
        const beating = suitCards.filter((card) =>
          Rules.beats(card, best.card, ledSuit, game.trumpSuit)
        );

        if (beating.length > 0) {
          return {
            cards: beating,
            mode: "montar",
            must: "Debes montar: supera la carta que va ganando."
          };
        }

        return {
          cards: suitCards,
          mode: "assist",
          must: "Debes asistir al palo de salida."
        };
      }

      /* No hay palo de salida: obligación de fallar si se puede superar. */
      const beatingTrumps = trumps.filter((card) =>
        Rules.beats(card, best.card, ledSuit, game.trumpSuit)
      );

      if (beatingTrumps.length > 0) {
        return {
          cards: beatingTrumps,
          mode: "fallar",
          must: "Debes fallar con un triunfo que supere la baza."
        };
      }

      return {
        cards: hand.slice(),
        mode: "free-void",
        must: "No puedes superar la baza: descarta cualquier carta."
      };
    }

    static legalCards(game, player) {
      return Rules.legalInfo(game, player).cards;
    }

    static isLegal(game, player, card) {
      return Rules.legalCards(game, player).some((c) => c.id === card.id);
    }

    static legalReason(game, player, card) {
      if (Rules.isLegal(game, player, card)) return null;
      return Rules.legalInfo(game, player).must;
    }
  }

  G.Rules = Rules;
})(window.Guinote = window.Guinote || {});
