/* ==========================================================================
   game.js · Estado general de la partida y desarrollo de la mano
   ========================================================================== */
(function (G) {
  "use strict";

  const Rules = G.Rules;
  const Scoring = G.Scoring;

  class Game {
    constructor(options = {}) {
      this.rng = options.rng || Math.random;
      this.matchTarget = options.matchTarget || 5;

      this.players = [
        new G.Player({ id: 0, name: "Tú",     seat: "bottom", team: 0, isHuman: true,  initial: "T" }),
        new G.Player({ id: 1, name: "Bruno",  seat: "left",   team: 1, isHuman: false, initial: "B" }),
        new G.Player({ id: 2, name: "Nuria",  seat: "top",    team: 0, isHuman: false, initial: "N" }),
        new G.Player({ id: 3, name: "Carla",  seat: "right",  team: 1, isHuman: false, initial: "C" })
      ];

      this.ai = new G.AI(this);
      this.dealer = 3;
      this.handNumber = 0;
      this.stones = [0, 0];
      this.handsWon = [0, 0];
      this.totalPoints = [0, 0];
      this.matchOver = false;
      this.phase = "idle";

      this.stock = [];
      this.trumpCard = null;
      this.trumpSuit = null;
      this.trumpCardDrawn = false;
      this.trumpCardDrawnBy = null;
      this.arrastreAnnounced = false;

      this.trick = [];
      this.trickWinner = null;
      this.turn = 0;
      this.tricksPlayed = 0;
      this.handPoints = [0, 0];
      this.lastTrickWinner = null;
      this.lastTrickTeam = null;

      this.history = [];
      this.played = [];
      this.lastPlay = null;
      this.playSeq = 0;

      this.log = [];
      this.logSeq = 0;
      this.lastHand = null;
    }

    /* ------------------------------ consultas ------------------------------ */

    get currentPlayer() {
      return this.players[this.turn];
    }

    get stockRemaining() {
      return this.stock.length + (this.trumpCard && !this.trumpCardDrawn ? 1 : 0);
    }

    get arrastre() {
      return this.handNumber > 0 && this.stockRemaining === 0;
    }

    get isHumanTurn() {
      return this.phase === "playing" && this.players[this.turn].isHuman;
    }

    playerById(id) {
      return this.players.find((p) => p.id === id) || null;
    }

    /* ------------------------------ partida -------------------------------- */

    newMatch() {
      this.handNumber = 0;
      this.dealer = 3;               // Así el jugador humano es mano en la primera mano.
      this.stones = [0, 0];
      this.handsWon = [0, 0];
      this.totalPoints = [0, 0];
      this.matchOver = false;
      this.history = [];
      this.log = [];
      this.logSeq = 0;
      this.lastHand = null;
      this.phase = "idle";

      this.addLog("Nueva partida a " + this.matchTarget + " piedras.", "sys");
      this.startHand();
      return this;
    }

    nextHand() {
      if (this.matchOver) return false;
      this.dealer = (this.dealer + 1) % 4;
      this.startHand();
      return true;
    }

    /** Abandona la mano actual y reparte otra sin puntuarla. */
    dealNewHand() {
      // La mano abandonada no debe dejar puntos parciales en el acumulado.
      this.totalPoints[0] -= this.handPoints[0];
      this.totalPoints[1] -= this.handPoints[1];
      this.addLog("Mano abandonada: se reparte de nuevo.", "sys");
      this.dealer = (this.dealer + 1) % 4;
      this.startHand();
      return this;
    }

    startHand() {
      this.handNumber += 1;
      this.phase = "playing";
      this.stock = [];
      this.trick = [];
      this.trickWinner = null;
      this.tricksPlayed = 0;
      this.handPoints = [0, 0];
      this.history = [];
      this.played = [];
      this.lastPlay = null;
      this.lastTrickWinner = null;
      this.lastTrickTeam = null;
      this.trumpCard = null;
      this.trumpSuit = null;
      this.trumpCardDrawn = false;
      this.trumpCardDrawnBy = null;
      this.arrastreAnnounced = false;

      for (const player of this.players) {
        player.hand = [];
        player.won = [];
        player.tricksWon = 0;
        player.pointsWon = 0;
        player.voids = new Set();
      }

      const deck = G.Deck.shuffle(G.Deck.create(), this.rng);
      const first = (this.dealer + 1) % 4;

      // Reparto de una en una, empezando por el jugador a la derecha del repartidor.
      for (let round = 0; round < 6; round++) {
        for (let i = 0; i < 4; i++) {
          this.players[(first + i) % 4].hand.push(deck.pop());
        }
      }

      // Quedan 16 cartas. La última se gira y será la última en robarse.
      this.stock = deck;                       // 15 cartas ocultas
      this.trumpCard = this.stock.pop();       // carta visible de triunfo
      this.trumpSuit = this.trumpCard.suit;

      this.turn = first;

      for (const player of this.players) this.sortHand(player);

      this.addLog(
        "Mano " + this.handNumber +
        " · reparte " + this.players[this.dealer].name +
        " · triunfo " + G.SUITS[this.trumpSuit].name +
        " · sale " + this.players[this.turn].name,
        "sys"
      );

      return { first, trumpSuit: this.trumpSuit };
    }

    /* ------------------------------ jugadas -------------------------------- */

    /**
     * Juega una carta. Devuelve {ok, error?, complete?}.
     * Toda la validación de legalidad pasa por Rules.
     */
    playCard(playerId, cardId) {
      if (this.phase !== "playing") {
        return { ok: false, error: "No es momento de jugar." };
      }
      if (this.turn !== playerId) {
        return { ok: false, error: "No es el turno de ese jugador." };
      }

      const player = this.players[playerId];
      const index = player.hand.findIndex((card) => card.id === cardId);
      if (index < 0) {
        return { ok: false, error: "Esa carta no está en la mano." };
      }

      const card = player.hand[index];
      if (!Rules.isLegal(this, player, card)) {
        return {
          ok: false,
          error: Rules.legalReason(this, player, card) || "Jugada no permitida."
        };
      }

      // En arrastre, jugar fuera del palo de salida demuestra que se está vacío.
      if (this.trick.length > 0 && this.arrastre) {
        const ledSuit = this.trick[0].card.suit;
        if (card.suit !== ledSuit) player.voids.add(ledSuit);
      }

      player.hand.splice(index, 1);
      this.trick.push({ playerId, card });
      this.played.push(card);
      this.lastPlay = { playerId, card, seq: ++this.playSeq };

      this.addLog(
        "<b>" + player.name + "</b> juega " + card.fullName,
        player.team === 0 ? "us" : "them"
      );

      if (this.trick.length === 4) {
        this.trickWinner = Rules.trickWinner(this.trick, this.trumpSuit);
        this.phase = "trickEnd";
        return { ok: true, complete: true };
      }

      this.turn = (playerId + 1) % 4;
      return { ok: true, complete: false };
    }

    /**
     * Cierra la baza: suma puntos, roba cartas, limpia la mesa y decide
     * si se termina la mano.
     */
    completeTrick() {
      if (this.phase !== "trickEnd" || !this.trickWinner) return null;

      const winner = this.trickWinner;
      const winningPlayer = this.players[winner.playerId];
      const team = winningPlayer.team;
      const last = this.tricksPlayed === 9;
      const cardPoints = Scoring.trickPoints(this.trick);
      const points = cardPoints + (last ? 10 : 0);

      this.handPoints[team] += points;
      this.totalPoints[team] += points;
      winningPlayer.tricksWon += 1;
      winningPlayer.pointsWon += points;
      this.lastTrickWinner = winningPlayer.id;
      this.lastTrickTeam = team;

      const entry = {
        number: this.tricksPlayed + 1,
        plays: this.trick.map((play) => ({ playerId: play.playerId, card: play.card })),
        cards: this.trick.map((play) => play.card),
        winnerId: winningPlayer.id,
        winnerTeam: team,
        points,
        cardPoints,
        last,
        draws: []
      };
      this.history.push(entry);
      this.tricksPlayed += 1;

      this.addLog(
        "Baza " + this.tricksPlayed + " para " + G.TEAM_NAMES[team] +
        " · +" + points + (last ? " (incluye las 10 de últimas)" : ""),
        team === 0 ? "us" : "them"
      );

      /* Robo: empieza el ganador y sigue el sentido horario. */
      if (this.stockRemaining > 0) {
        for (let i = 0; i < 4; i++) {
          const playerId = (winningPlayer.id + i) % 4;
          const player = this.players[playerId];
          let card = null;

          if (this.stock.length > 0) {
            card = this.stock.pop();
          } else if (!this.trumpCardDrawn) {
            card = this.trumpCard;
            this.trumpCardDrawn = true;
            this.trumpCardDrawnBy = playerId;
            this.addLog(
              "<b>" + player.name + "</b> roba la carta de triunfo: " +
              card.fullName + ".",
              "sys"
            );
          }

          if (!card) break;

          player.hand.push(card);
          this.sortHand(player);
          entry.draws.push({ playerId, card, public: card === this.trumpCard });
        }
      }

      this.trick = [];
      this.trickWinner = null;

      if (this.stockRemaining === 0 && !this.arrastreAnnounced) {
        this.arrastreAnnounced = true;
        this.addLog("El mazo está agotado: comienza el arrastre.", "sys");
      }

      const handOver = this.players.every((player) => player.hand.length === 0);

      if (handOver) {
        const summary = this.finishHand();
        return {
          winner: { playerId: winningPlayer.id, player: winningPlayer },
          points,
          entry,
          handOver: true,
          summary,
          arrastre: this.arrastre,
          stockRemaining: this.stockRemaining
        };
      }

      this.phase = "playing";
      this.turn = winningPlayer.id;

      return {
        winner: { playerId: winningPlayer.id, player: winningPlayer },
        points,
        entry,
        handOver: false,
        arrastre: this.arrastre,
        stockRemaining: this.stockRemaining
      };
    }

    finishHand() {
      const points = this.handPoints.slice();
      const result = Scoring.handWinner(points, this.lastTrickTeam);
      const winnerTeam = result.team;

      this.stones[winnerTeam] += 1;
      this.handsWon[winnerTeam] += 1;
      this.matchOver = this.stones[winnerTeam] >= this.matchTarget;

      const summary = {
        handNumber: this.handNumber,
        points,
        winnerTeam,
        tie: result.tie,
        matchOver: this.matchOver,
        stones: this.stones.slice(),
        handsWon: this.handsWon.slice(),
        totalPoints: this.totalPoints.slice(),
        target: this.matchTarget
      };
      this.lastHand = summary;
      this.phase = this.matchOver ? "matchEnd" : "handEnd";

      this.addLog(
        "Mano " + this.handNumber + " para " + G.TEAM_NAMES[winnerTeam] +
        " · " + points[0] + "–" + points[1] +
        (result.tie ? " (empate, decide la última baza)" : ""),
        winnerTeam === 0 ? "us" : "them"
      );

      if (this.matchOver) {
        this.addLog(
          "¡Partida para " + G.TEAM_NAMES[winnerTeam] + "! Tanteo final " +
          this.stones[0] + "–" + this.stones[1] + ".",
          "sys"
        );
      }

      return summary;
    }

    /* ------------------------------ utilidades ----------------------------- */

    sortHand(player) {
      const trump = this.trumpSuit;
      const suitRank = (suit) => {
        if (suit === trump) return 0;
        return 1 + G.SUIT_ORDER.indexOf(suit);
      };

      player.hand.sort((a, b) => {
        const sa = suitRank(a.suit);
        const sb = suitRank(b.suit);
        if (sa !== sb) return sa - sb;
        return b.power - a.power;
      });
    }

    addLog(text, tone = "dim") {
      this.log.push({
        id: ++this.logSeq,
        hand: this.handNumber,
        trick: Math.min(this.tricksPlayed + 1, 10),
        text,
        tone
      });
      if (this.log.length > 320) {
        this.log.splice(0, this.log.length - 320);
      }
    }

    /**
     * Número de cartas contabilizadas. Debe ser 40 durante toda la mano:
     * manos + mazo oculto + triunfo visible + cartas jugadas.
     */
    accountedCards() {
      const hands = this.players.reduce((sum, p) => sum + p.hand.length, 0);
      const trump = this.trumpCard && !this.trumpCardDrawn ? 1 : 0;
      return hands + this.stock.length + trump + this.played.length;
    }
  }

  G.Game = Game;
})(window.Guinote = window.Guinote || {});
