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

  /* Cantes clásicos: 40 con As y Tres de triunfo, 20 con Rey y Caballo. */
  const CANTES = [
    { points: 40, ranks: [1, 3] },
    { points: 20, ranks: [12, 11] }
  ];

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

  /* Nombres editables: cambian lo que se ve, nunca las reglas ni la IA. */
  const NAME_MAX = 14;
  const DEFAULT_NAMES = PLAYER_SEATS.map((seat) => seat.name);

  const Names = {
    MAX: NAME_MAX,

    defaults() {
      return DEFAULT_NAMES.slice();
    },

    /** Deja un nombre apto para pintar: plano, corto y sin marcas de HTML. */
    clean(raw) {
      if (typeof raw !== "string") return "";
      const flat = raw.replace(/[<>]/g, " ").replace(/[\u0000-\u001f\u007f]/g, " ");
      return flat.replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
    },

    /** Inicial del avatar; cae en "?" si el nombre no tiene letras ni cifras. */
    initial(name) {
      const text = String(name == null ? "" : name).replace(/[^\p{L}\p{N}]+/gu, "");
      if (!text) return "?";
      return text.charAt(0).toLocaleUpperCase("es");
    },

    /**
     * Aplica un mapa {id: nombre} a los asientos de la partida. Un valor vacío
     * o inválido devuelve ese asiento a su nombre original.
     */
    apply(game, map) {
      if (!game || !Array.isArray(game.players)) return;
      const source = map && typeof map === "object" ? map : {};
      game.players.forEach((player, index) => {
        const name = Names.clean(source[String(player.id)]) || DEFAULT_NAMES[index];
        player.name = name;
        player.initial = Names.initial(name);
      });
    },

    /** Mapa serializable de los nombres que hay ahora mismo en la mesa. */
    read(game) {
      const map = {};
      if (!game || !Array.isArray(game.players)) return map;
      game.players.forEach((player) => {
        map[String(player.id)] = player.name;
      });
      return map;
    }
  };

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
      // "mesa" = 130 puntos sin cantes; "clasico" añade cantes y cambio del siete.
      this.variant = options.variant === "clasico" ? "clasico" : "mesa";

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
      this.cantePoints = [0, 0];
      this.sungCantes = [[], []];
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

    /* ------------------------------ variante clásica ----------------------- */

    /**
     * El siete de triunfo se cambia por la carta descubierta. Es automático:
     * el siete pasa a la mesa y su dueño recibe la carta que estaba a la vista.
     */
    exchangeSeven() {
      if (this.variant !== "clasico" || !this.trumpCard) return;
      const sevenId = this.trumpSuit + "-7";
      const holder = this.players.find((player) =>
        player.hand.some((card) => card.id === sevenId)
      );
      if (!holder) return;

      const index = holder.hand.findIndex((card) => card.id === sevenId);
      const visible = this.trumpCard;
      holder.hand.splice(index, 1, visible);
      this.trumpCard = G.Deck.cardById(sevenId);
      this.addLog(
        "<b>" + holder.name + "</b> cambia el siete de triunfo por la carta descubierta.",
        "sys"
      );
    }

    /**
     * Pares de cante que el jugador puede cantar en este momento.
     * Solo existen en la variante clásica y con la mano viva.
     */
    availableCantes(playerId) {
      if (this.variant !== "clasico") return [];
      if (this.phase !== "playing" && this.phase !== "trickEnd") return [];
      const player = this.players[playerId];
      if (!player || !this.trumpSuit) return [];
      const trump = this.trumpSuit;
      const sung = this.sungCantes[player.team] || [];

      return CANTES.filter((cante) => {
        if (sung.includes(cante.points)) return false;
        return cante.ranks.every((rank) => {
          const id = trump + "-" + rank;
          return player.hand.some((card) => card.id === id) &&
            !this.played.some((card) => card.id === id);
        });
      }).map((cante) => cante.points);
    }

    /**
     * Cante manual: el humano declara 40 o 20 mientras tiene la pareja entera.
     * Devuelve {ok, error?, points?}.
     */
    singCante(playerId, points) {
      const player = this.players[playerId];
      if (!player || !this.availableCantes(playerId).includes(points)) {
        return { ok: false, error: "Ahora mismo no puedes cantar eso." };
      }

      const team = player.team;
      this.handPoints[team] += points;
      this.totalPoints[team] += points;
      this.cantePoints[team] += points;
      this.sungCantes[team].push(points);
      this.addLog(
        "<b>" + player.name + "</b> canta " + points + " con el triunfo.",
        team === 0 ? "us" : "them"
      );
      return { ok: true, points };
    }

    /**
     * Cantes de los jugadores automáticos: se declaran al jugar la primera de
     * las dos cartas. El humano los canta a mano con singCante().
     */
    autoSingCante(player, card) {
      if (this.variant !== "clasico" || !this.trumpSuit) return;
      if (card.suit !== this.trumpSuit) return;
      const trump = this.trumpSuit;
      const sung = this.sungCantes[player.team];

      for (const cante of CANTES) {
        const ids = cante.ranks.map((rank) => trump + "-" + rank);
        if (!ids.includes(card.id)) continue;
        if (sung.includes(cante.points)) continue;
        if (!ids.every((id) => player.hand.some((c) => c.id === id))) continue;
        if (this.played.some((c) => ids.includes(c.id))) continue;

        this.handPoints[player.team] += cante.points;
        this.totalPoints[player.team] += cante.points;
        this.cantePoints[player.team] += cante.points;
        this.sungCantes[player.team].push(cante.points);
        this.addLog(
          "<b>" + player.name + "</b> canta " + cante.points + " con el triunfo.",
          player.team === 0 ? "us" : "them"
        );
      }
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

      if (options.variant) {
        this.variant = options.variant === "clasico" ? "clasico" : "mesa";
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

      this.exchangeSeven();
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
      this.cantePoints = [0, 0];
      this.sungCantes = [[], []];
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

      if (this.variant === "clasico" && playerId !== 0) {
        this.autoSingCante(player, card);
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
        cantePoints: this.cantePoints.slice(),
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

    /* ------------------------------ guardado ------------------------------- */

    /** Estado serializable de la partida: solo datos planos. */
    toState() {
      const cardIds = (cards) => cards.map((card) => card.id);
      return {
        v: 1,
        seed: this.seed,
        seedFixed: this.seedFixed,
        matchTarget: this.matchTarget,
        variant: this.variant,
        dealer: this.dealer,
        handNumber: this.handNumber,
        stones: this.stones.slice(),
        handsWon: this.handsWon.slice(),
        totalPoints: this.totalPoints.slice(),
        matchOver: this.matchOver,
        phase: this.phase,
        stock: cardIds(this.stock),
        trumpCard: this.trumpCard ? this.trumpCard.id : null,
        trumpSuit: this.trumpSuit,
        trumpCardDrawn: this.trumpCardDrawn,
        trumpCardDrawnBy: this.trumpCardDrawnBy,
        arrastreAnnounced: this.arrastreAnnounced,
        trick: this.trick.map((play) => ({ playerId: play.playerId, card: play.card.id })),
        trickWinner: this.trickWinner ? this.trickWinner.playerId : null,
        turn: this.turn,
        tricksPlayed: this.tricksPlayed,
        handPoints: this.handPoints.slice(),
        cantePoints: this.cantePoints.slice(),
        sungCantes: this.sungCantes.map((list) => list.slice()),
        lastTrickWinner: this.lastTrickWinner,
        lastTrickTeam: this.lastTrickTeam,
        played: cardIds(this.played),
        lastPlay: this.lastPlay
          ? { playerId: this.lastPlay.playerId, card: this.lastPlay.card.id, seq: this.lastPlay.seq }
          : null,
        playSeq: this.playSeq,
        log: this.log.slice(),
        logSeq: this.logSeq,
        lastHand: this.lastHand,
        players: this.players.map((player) => ({
          id: player.id,
          hand: cardIds(player.hand),
          voids: Array.from(player.voids),
          aiLevel: player.aiLevel
        })),
        history: this.history.map((entry) => ({
          number: entry.number,
          plays: entry.plays.map((play) => ({ playerId: play.playerId, card: play.card.id })),
          winnerId: entry.winnerId,
          winnerTeam: entry.winnerTeam,
          points: entry.points,
          cardPoints: entry.cardPoints,
          last: entry.last,
          draws: entry.draws.map((draw) => ({
            playerId: draw.playerId,
            card: draw.card.id,
            public: draw.public
          }))
        }))
      };
    }

    /**
     * Reconstruye una partida guardada. Devuelve null si el estado está
     * incompleto o no cuadra con las 40 cartas: nunca se confía en él.
     */
    static fromState(state) {
      if (!state || state.v !== 1) return null;
      if (typeof state.seed !== "number") return null;
      if (!Array.isArray(state.players) || state.players.length !== PLAYER_COUNT) return null;
      if (!["idle", "playing", "trickEnd", "handEnd", "matchEnd"].includes(state.phase)) return null;
      if (!Array.isArray(state.stones) || state.stones.length !== 2) return null;

      const rebuild = (id) => (id == null ? null : G.Deck.cardById(id));
      const hands = state.players.map((player) => (player.hand || []).map(rebuild));
      const stock = (state.stock || []).map(rebuild);
      const played = (state.played || []).map(rebuild);
      const trump = rebuild(state.trumpCard);
      if (hands.some((hand) => hand.some((card) => !card))) return null;
      if (stock.some((card) => !card) || played.some((card) => !card)) return null;
      if (state.trumpCard != null && !trump) return null;

      const seen = new Set();
      for (const hand of hands) for (const card of hand) seen.add(card.id);
      for (const card of stock) seen.add(card.id);
      for (const card of played) seen.add(card.id);
      if (trump && !state.trumpCardDrawn) seen.add(trump.id);

      const hiddenTrump = trump && !state.trumpCardDrawn ? 1 : 0;
      const total = hands.reduce((sum, hand) => sum + hand.length, 0) +
        stock.length + played.length + hiddenTrump;
      if (seen.size !== 40 || total !== 40) return null;

      return Game.hydrate(state, { hands, stock, played, trump });
    }

    /**
     * Vuelca un estado plano ya leído sobre una partida nueva. Lo comparten el
     * guardado (`fromState`, estricto) y la vista de red (`fromView`, parcial).
     */
    static hydrate(state, parts) {
      const { hands, stock, played, trump } = parts;
      const rebuild = (id) => (id == null ? null : G.Deck.cardById(id));
      const game = new G.Game({ seed: state.seed, matchTarget: state.matchTarget, variant: state.variant });
      game.seedFixed = !!state.seedFixed;
      game.variant = state.variant === "clasico" ? "clasico" : "mesa";
      state.players.forEach((saved, index) => {
        const player = game.players[index];
        player.hand = hands[index];
        player.voids = new Set(saved.voids || []);
        if (saved.aiLevel) player.aiLevel = saved.aiLevel;
        // El guardado local no lleva nombres (viven en guinote.names), pero la
        // vista de red sí: cada asiento juega con su apodo.
        if (typeof saved.name === "string" && saved.name) {
          player.name = saved.name;
          player.initial = saved.initial || Names.initial(saved.name);
        }
      });

      const rebuildPlay = (play) => ({ playerId: play.playerId, card: rebuild(play.card) });

      game.dealer = state.dealer;
      game.handNumber = state.handNumber;
      game.stones = state.stones.slice();
      game.handsWon = (state.handsWon || [0, 0]).slice();
      game.totalPoints = (state.totalPoints || [0, 0]).slice();
      game.matchOver = !!state.matchOver;
      game.phase = state.phase;
      game.stock = stock;
      game.trumpCard = trump;
      game.trumpSuit = state.trumpSuit || null;
      game.trumpCardDrawn = !!state.trumpCardDrawn;
      game.trumpCardDrawnBy = state.trumpCardDrawnBy == null ? null : state.trumpCardDrawnBy;
      game.arrastreAnnounced = !!state.arrastreAnnounced;
      game.trick = (state.trick || []).map(rebuildPlay);
      game.trickWinner = state.trickWinner == null
        ? null
        : game.trick.find((play) => play.playerId === state.trickWinner) || null;
      game.turn = state.turn;
      game.tricksPlayed = state.tricksPlayed;
      game.handPoints = state.handPoints.slice();
      game.cantePoints = (state.cantePoints || [0, 0]).slice();
      game.sungCantes = [0, 1].map((team) => {
        const list = state.sungCantes && state.sungCantes[team];
        if (Array.isArray(list)) {
          return list.filter((points) => points === 20 || points === 40);
        }
        // Guardados anteriores: los cantes se deducen de los puntos cantados.
        const total = (state.cantePoints || [0, 0])[team] || 0;
        const derived = [];
        if (total >= 40) derived.push(40);
        if (total - (total >= 40 ? 40 : 0) >= 20) derived.push(20);
        return derived;
      });
      game.lastTrickWinner = state.lastTrickWinner;
      game.lastTrickTeam = state.lastTrickTeam;
      game.played = played;
      game.lastPlay = state.lastPlay
        ? { playerId: state.lastPlay.playerId, card: rebuild(state.lastPlay.card), seq: state.lastPlay.seq }
        : null;
      game.playSeq = state.playSeq || 0;
      game.log = (state.log || []).slice();
      game.logSeq = state.logSeq || 0;
      game.lastHand = state.lastHand || null;
      game.history = (state.history || []).map((entry) => ({
        number: entry.number,
        plays: entry.plays.map(rebuildPlay),
        cards: entry.plays.map((play) => rebuild(play.card)),
        winnerId: entry.winnerId,
        winnerTeam: entry.winnerTeam,
        points: entry.points,
        cardPoints: entry.cardPoints,
        last: entry.last,
        draws: entry.draws.map((draw) => ({ playerId: draw.playerId, card: rebuild(draw.card), public: draw.public }))
      }));

      return game;
    }

    /**
     * Reconstruye la partida desde la vista que manda el servidor. Solo la mano
     * propia llega con cartas: las ajenas y el mazo llegan como huecos (null) y
     * por eso aquí no se valida el reparto de 40. Basta para que el dibujo,
     * `Rules.legalInfo` y los getters (`stockRemaining`, `arrastre`) funcionen.
     */
    static fromView(state) {
      if (!state || typeof state.seed !== "number") return null;
      if (!Array.isArray(state.players) || state.players.length !== PLAYER_COUNT) return null;

      const rebuild = (id) => (id == null ? null : G.Deck.cardById(id));
      const hands = state.players.map((player) => {
        const cards = Array.isArray(player.hand) ? player.hand : [];
        if (cards.length > 0) return cards.map(rebuild);
        return new Array(Math.max(0, Number(player.handCount) || 0)).fill(null);
      });
      const stock = new Array(Math.max(0, Number(state.stockCount) || 0)).fill(null);
      const played = (state.played || []).map(rebuild);

      return Game.hydrate(state, { hands, stock, played, trump: rebuild(state.trumpCard) });
    }

    /* ------------------------------ utilidades ----------------------------- */

    sortHand(player) {
      player.hand.sort(Game.compareCards(this.trumpSuit, "left"));
    }

    /**
     * Comparador de una mano: el triunfo a un lado (izquierda o derecha) y,
     * dentro de cada palo, la carta más fuerte primero. Lo comparten el motor,
     * que ordena las manos, y el dibujo, que respeta la preferencia del humano.
     */
    static compareCards(trumpSuit, order) {
      const trumpRank = order === "right" ? 100 : -1;
      const suitRank = (suit) => {
        if (suit === trumpSuit) return trumpRank;
        return G.SUIT_ORDER.indexOf(suit);
      };
      return (a, b) => {
        const sa = suitRank(a.suit);
        const sb = suitRank(b.suit);
        if (sa !== sb) return sa - sb;
        return b.power - a.power;
      };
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

  G.Names = Names;
  G.Game = Game;
})(window.Guinote = window.Guinote || {});
