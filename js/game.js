/* ==========================================================================
   game.js · Estado general de la partida y desarrollo de la mano
   ========================================================================== */
(function (G) {
  "use strict";

  const Rules = G.Rules;
  const Scoring = G.Scoring;

  const HAND_SIZE = 6;
  const TRICKS_PER_HAND = 10;
  const LOG_LIMIT = 320;
  const LAST_TRICK_BONUS = Scoring.LAST_TRICK_BONUS;

  /* Semilla aleatoria para una partida nueva. */
  function randomSeed() {
    return Math.floor(Math.random() * 0xFFFFFFFF) >>> 0;
  }

  const PLAYER_SEATS = [
    { id: 0, name: "Tú",     seat: "bottom", team: 0, isHuman: true,  initial: "T" },
    { id: 1, name: "Bruno",  seat: "left",   team: 1, isHuman: false, initial: "B" },
    { id: 2, name: "Nuria",  seat: "top",    team: 0, isHuman: false, initial: "N" },
    { id: 3, name: "Carla",  seat: "right",  team: 1, isHuman: false, initial: "C" }
  ];
  const PLAYER_COUNT = PLAYER_SEATS.length;

  class Game {
    constructor(options = {}) {
      this.rng = options.rng || Math.random;
      // Con un rng externo (tests) se reparte desde él; si no, mandan las semillas.
      this.seedMode = options.rng ? "rng" : "seed";
      this.seedFixed = options.seed != null;
      this.seed = options.seed != null
        ? options.seed >>> 0
        : (this.seedMode === "seed" ? randomSeed() : null);
      this.matchTarget = options.matchTarget || 5;

      this.players = PLAYER_SEATS.map((config) => new G.Player(config));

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

    get isLastTrick() {
      return this.tricksPlayed === TRICKS_PER_HAND - 1;
    }

    get currentTrickNumber() {
      return Math.min(this.tricksPlayed + 1, TRICKS_PER_HAND);
    }

    get totalTricks() {
      return TRICKS_PER_HAND;
    }

    playerById(id) {
      return this.players.find((p) => p.id === id) || null;
    }

    /** Generador del reparto: la semilla y el número de mano lo determinan. */
    dealRng(handNumber) {
      if (this.seedMode === "rng" || this.seed == null) return this.rng;
      return G.mulberry32(G.mixSeed(this.seed, handNumber));
    }

    /* ------------------------------ partida -------------------------------- */

    /**
     * Empieza una partida. `seed` numérica la fija; `seed: null` sortea una
     * nueva; sin la clave se conserva la semilla fijada al construir.
     */
    newMatch(options = {}) {
      if ("seed" in options) {
        this.seed = options.seed == null ? randomSeed() : options.seed >>> 0;
        this.seedFixed = options.seed != null;
      } else if (this.seedMode === "seed" && !this.seedFixed) {
        this.seed = randomSeed();
      }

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
      this.dealer = (this.dealer + 1) % PLAYER_COUNT;
      this.startHand();
      return true;
    }

    /** Abandona la mano actual y reparte otra sin puntuarla. */
    dealNewHand() {
      // La mano abandonada no debe dejar puntos parciales en el acumulado.
      this.totalPoints[0] -= this.handPoints[0];
      this.totalPoints[1] -= this.handPoints[1];
      this.addLog("Mano abandonada: se reparte de nuevo.", "sys");
      this.dealer = (this.dealer + 1) % PLAYER_COUNT;
      this.startHand();
      return this;
    }

    /** Vuelve a repartir la mano actual con la misma semilla, sin tocar el tanteo. */
    replayHand() {
      if (this.seed == null) return false;
      if (this.phase !== "playing" && this.phase !== "trickEnd") return false;

      this.totalPoints[0] -= this.handPoints[0];
      this.totalPoints[1] -= this.handPoints[1];

      const hand = this.handNumber;
      this.handNumber = hand - 1;
      this.addLog("Mano " + hand + " repetida con la misma semilla.", "sys");
      this.startHand();
      return true;
    }

    startHand() {
      this.handNumber += 1;
      this.resetHandState();

      const deck = G.Deck.shuffle(G.Deck.create(), this.dealRng(this.handNumber));
      const first = (this.dealer + 1) % PLAYER_COUNT;

      // Reparto de una en una, empezando por el jugador a la derecha del repartidor.
      for (let round = 0; round < HAND_SIZE; round++) {
        for (let i = 0; i < PLAYER_COUNT; i++) {
          this.players[(first + i) % PLAYER_COUNT].hand.push(deck.pop());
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

    /** Deja la partida y los jugadores limpios para empezar una mano. */
    resetHandState() {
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
        player.voids = new Set();
      }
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

      const player = this.playerById(playerId);
      if (!player) {
        return { ok: false, error: "Jugador desconocido." };
      }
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

      if (this.trick.length === PLAYER_COUNT) {
        this.trickWinner = Rules.trickWinner(this.trick, this.trumpSuit);
        this.phase = "trickEnd";
        return { ok: true, complete: true };
      }

      this.turn = (playerId + 1) % PLAYER_COUNT;
      return { ok: true, complete: false };
    }

    /**
     * Cierra la baza: suma puntos, roba cartas, limpia la mesa y decide
     * si se termina la mano.
     */
    completeTrick() {
      if (this.phase !== "trickEnd" || !this.trickWinner) return null;

      const win = this.trickWinner;
      const winningPlayer = this.players[win.playerId];
      const last = this.isLastTrick;
      const cardPoints = Scoring.trickPoints(this.trick);
      const points = cardPoints + (last ? LAST_TRICK_BONUS : 0);

      const entry = this.recordTrick(winningPlayer, { cardPoints, points, last });
      this.drawAfterTrick(winningPlayer, entry);

      this.trick = [];
      this.trickWinner = null;
      this.lastPlay = null;
      this.announceArrastre();

      const handOver = this.players.every((player) => player.hand.length === 0);
      const result = {
        winner: { playerId: winningPlayer.id, player: winningPlayer },
        points,
        entry,
        handOver,
        arrastre: this.arrastre,
        stockRemaining: this.stockRemaining
      };

      if (handOver) {
        result.summary = this.finishHand();
        return result;
      }

      this.phase = "playing";
      this.turn = winningPlayer.id;
      return result;
    }

    /** Suma los puntos de la baza al ganador y deja constancia en el historial. */
    recordTrick(winningPlayer, { cardPoints, points, last }) {
      const team = winningPlayer.team;

      this.handPoints[team] += points;
      this.totalPoints[team] += points;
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

      return entry;
    }

    /** Robo: empieza el ganador y sigue el sentido horario. */
    drawAfterTrick(winningPlayer, entry) {
      if (this.stockRemaining <= 0) return;

      for (let i = 0; i < PLAYER_COUNT; i++) {
        const playerId = (winningPlayer.id + i) % PLAYER_COUNT;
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

    announceArrastre() {
      if (this.stockRemaining > 0 || this.arrastreAnnounced) return;
      this.arrastreAnnounced = true;
      this.addLog("El mazo está agotado: comienza el arrastre.", "sys");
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
        trick: this.currentTrickNumber,
        text,
        tone
      });
      if (this.log.length > LOG_LIMIT) {
        this.log.splice(0, this.log.length - LOG_LIMIT);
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
