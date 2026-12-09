/* ==========================================================================
   game.ts · Overall match state and hand flow
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const Rules = G.Rules;
  const Scoring = G.Scoring;

  const HAND_SIZE = 6;
  const TRICKS_PER_HAND = 10;
  const LOG_LIMIT = 320;
  const LAST_TRICK_BONUS = Scoring.LAST_TRICK_BONUS;

  /* Classic cantes: Rey + Sota. 40 is the trump pair, 20 each other suit. */
  const CANTE_RANKS = [12, 10];

  /* Stones needed to win: the table configures them, never below three. */
  const MIN_STONES = 3;
  const MAX_STONES = 20;
  const DEFAULT_STONES = 5;

  /*
   * Rule variants. The string values are frozen: they live in the saved match,
   * in `guinote.options` and in the `data-variant` attributes the UI reads.
   */
  const VARIANTS: Guinote.VariantMap = { standard: "mesa", classic: "clasico" };

  /** Clamps a requested match target; anything unusable falls back to five. */
  function matchTargetOf(value: unknown): number {
    if (value == null || String(value).trim() === "") return DEFAULT_STONES;
    const stones = Math.floor(Number(value));
    if (!Number.isFinite(stones)) return DEFAULT_STONES;
    return Math.min(MAX_STONES, Math.max(MIN_STONES, stones));
  }

  /* Random seed for a new match. */
  function randomSeed(): number {
    return Math.floor(Math.random() * 0xffffffff) >>> 0;
  }

  const PLAYER_SEATS: Guinote.PlayerConfig[] = [
    { id: 0, name: "Tú", seat: "bottom", team: 0, isHuman: true, initial: "T" },
    { id: 1, name: "Bruno", seat: "left", team: 1, isHuman: false, initial: "B" },
    { id: 2, name: "Nuria", seat: "top", team: 0, isHuman: false, initial: "N" },
    { id: 3, name: "Carla", seat: "right", team: 1, isHuman: false, initial: "C" },
  ];
  const PLAYER_COUNT = PLAYER_SEATS.length;

  /* Editable names: they change what is shown, never the rules or the AI. */
  const NAME_MAX = 14;
  const DEFAULT_NAMES = PLAYER_SEATS.map((seat) => seat.name);

  /*
   * lastHand crosses the save boundary under two spellings: the engine keeps
   * `declarationPoints`, the frozen save keeps `cantePoints`. The converters
   * assign one and delete the other, so they work on this intersection (both
   * optional) and return it as the target shape.
   */
  type SummaryBase = Omit<Guinote.HandSummary, "declarationPoints"> & {
    declarationPoints?: number[];
    cantePoints?: number[];
  };

  /* A play in saved form: the seat plus the card id, never a Card object. */
  type Saved = { playerId: number; card: string };

  const Names = {
    MAX: NAME_MAX,

    defaults(): string[] {
      return DEFAULT_NAMES.slice();
    },

    /** Makes a name safe to paint: flat, short and without HTML markup. */
    clean(raw: unknown): string {
      if (typeof raw !== "string") return "";
      // Control characters are exactly what gets stripped here.
      // eslint-disable-next-line no-control-regex
      const flat = raw.replace(/[<>]/g, " ").replace(/[\u0000-\u001f\u007f]/g, " ");
      return flat.replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
    },

    /** Avatar initial; falls back to "?" when the name has no letters or digits. */
    initial(name: string | null | undefined): string {
      const text = String(name == null ? "" : name).replace(/[^\p{L}\p{N}]+/gu, "");
      if (!text) return "?";
      return text.charAt(0).toLocaleUpperCase("es");
    },

    /**
     * Applies a {id: name} map to the match seats. An empty or invalid value
     * resets that seat to its original name.
     */
    apply(game: Guinote.Game | null, map: Record<string, string> | null | undefined): void {
      if (!game || !Array.isArray(game.players)) return;
      const source: Record<string, string> = map && typeof map === "object" ? map : {};
      game.players.forEach((player, index) => {
        const name = Names.clean(source[String(player.id)]) || DEFAULT_NAMES[index];
        player.name = name;
        player.initial = Names.initial(name);
      });
    },

    /** Serializable map of the names currently on the table. */
    read(game: Guinote.Game | null): Record<string, string> {
      const map: Record<string, string> = {};
      if (!game || !Array.isArray(game.players)) return map;
      game.players.forEach((player) => {
        map[String(player.id)] = player.name;
      });
      return map;
    },
  };

  class Game {
    /* Match configuration and hand state, all fixed in the constructor.
       Declared, so nothing is emitted for any of them. */
    declare rng: () => number;
    declare seedMode: "rng" | "seed";
    declare seedFixed: boolean;
    declare seed: number | null;
    declare matchTarget: number;
    declare variant: Guinote.Variant;
    declare players: Guinote.Player[];
    declare ai: Guinote.AI;
    declare dealer: number;
    declare handNumber: number;
    declare stones: number[];
    declare handsWon: number[];
    declare totalPoints: number[];
    declare matchOver: boolean;
    declare phase: Guinote.Phase;
    declare stock: Guinote.Card[];
    declare trumpCard: Guinote.Card | null;
    declare trumpSuit: Guinote.Suit | null;
    declare trumpCardDrawn: boolean;
    declare trumpCardDrawnBy: number | null;
    declare stockExhaustedAnnounced: boolean;
    declare trick: Guinote.Play[];
    declare trickWinner: Guinote.Play | null;
    declare turn: number;
    declare tricksPlayed: number;
    declare handPoints: number[];
    declare declarationPoints: number[];
    declare declaredCalls: Guinote.DeclaredCall[][];
    declare canteTaken: boolean;
    declare exchangeDone: boolean;
    declare lastTrickWinner: number | null;
    declare lastTrickTeam: number | null;
    declare history: Guinote.TrickEntry[];
    declare played: Guinote.Card[];
    declare lastPlay: Guinote.PlayRecord | null;
    declare playSeq: number;
    declare log: Guinote.LogEntry[];
    declare logSeq: number;
    declare lastHand: Guinote.HandSummary | null;

    /* Statics assigned right after the class body. */
    declare static MIN_STONES: number;
    declare static MAX_STONES: number;
    declare static VARIANTS: Guinote.VariantMap;
    declare static matchTargetOf: (value: unknown) => number;

    constructor(options: Guinote.GameOptions = {}) {
      this.rng = options.rng || Math.random;
      // With an external rng (tests) the deal comes from it; otherwise seeds rule.
      this.seedMode = options.rng ? "rng" : "seed";
      this.seedFixed = options.seed != null;
      this.seed =
        options.seed != null ? options.seed >>> 0 : this.seedMode === "seed" ? randomSeed() : null;
      this.matchTarget = matchTargetOf(options.matchTarget);
      // Standard = 130 points without declarations; classic adds them and the seven exchange.
      this.variant =
        options.variant === Game.VARIANTS.classic ? Game.VARIANTS.classic : Game.VARIANTS.standard;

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
      this.stockExhaustedAnnounced = false;

      this.trick = [];
      this.trickWinner = null;
      this.turn = 0;
      this.tricksPlayed = 0;
      this.handPoints = [0, 0];
      this.declarationPoints = [0, 0];
      this.declaredCalls = [[], []];
      this.canteTaken = false;
      this.exchangeDone = false;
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

    /* ------------------------------ queries -------------------------------- */

    get currentPlayer(): Guinote.Player {
      return this.players[this.turn];
    }

    get stockRemaining(): number {
      return this.stock.length + (this.trumpCard && !this.trumpCardDrawn ? 1 : 0);
    }

    get stockExhausted(): boolean {
      return this.handNumber > 0 && this.stockRemaining === 0;
    }

    get isLastTrick(): boolean {
      return this.tricksPlayed === TRICKS_PER_HAND - 1;
    }

    get currentTrickNumber(): number {
      return Math.min(this.tricksPlayed + 1, TRICKS_PER_HAND);
    }

    get totalTricks(): number {
      return TRICKS_PER_HAND;
    }

    playerById(id: number): Guinote.Player | null {
      return this.players.find((p) => p.id === id) || null;
    }

    /** Deal generator: determined by the seed and the hand number. */
    dealRng(handNumber: number): () => number {
      if (this.seedMode === "rng" || this.seed == null) return this.rng;
      return G.mulberry32(G.mixSeed(this.seed, handNumber));
    }

    /* ------------------------------ classic variant ------------------------ */

    /**
     * The seven of trump can be exchanged for the face-up card after the team
     * wins a trick and before drawing, when that card is worth points.
     */
    canExchangeSeven(playerId: number): boolean {
      if (this.variant !== Game.VARIANTS.classic || this.phase !== "trickEnd") return false;
      if (this.exchangeDone || !this.trickWinner) return false;
      if (!this.trumpCard || this.trumpCardDrawn || this.trumpCard.value <= 0) return false;
      const player = this.players[playerId];
      const winner = this.players[this.trickWinner.playerId];
      if (!player || !winner || player.team !== winner.team) return false;
      return player.hand.some((card) => card.id === this.trumpSuit! + "-7");
    }

    /** Swaps the player's seven of trump for the face-up card. */
    exchangeSeven(playerId: number): Guinote.ExchangeResult {
      const player = this.players[playerId];
      if (!player || !this.canExchangeSeven(playerId)) {
        return { ok: false, error: "Ahora mismo no puedes cambiar el siete." };
      }

      const index = player.hand.findIndex((card) => card.id === this.trumpSuit! + "-7");
      const visible = this.trumpCard!;
      player.hand.splice(index, 1, visible);
      this.trumpCard = G.Deck.cardById(this.trumpSuit! + "-7");
      this.exchangeDone = true;
      this.sortHand(player);
      this.addLog(
        "<b>" + player.name + "</b> cambia el siete de triunfo por " + visible.fullName + ".",
        player.team === 0 ? "us" : "them",
      );
      return { ok: true, card: visible };
    }

    /** Declines the exchange for the current trick. */
    passExchange(playerId: number): Guinote.PassResult {
      const player = this.players[playerId];
      const winner = this.trickWinner && this.players[this.trickWinner.playerId];
      if (
        !player ||
        !winner ||
        player.team !== winner.team ||
        this.phase !== "trickEnd" ||
        this.exchangeDone
      ) {
        return { ok: false, error: "No hay cambio que pasar." };
      }
      this.exchangeDone = true;
      return { ok: true };
    }

    /**
     * Automatic seven exchange for an AI team. Human seats only move when
     * includeHuman is set (offline simulations and covered online seats).
     */
    autoExchangeSeven(
      team: number,
      options: { skipSeats?: number[]; includeHuman?: boolean } = {},
    ): { playerId: number; card: Guinote.Card } | null {
      if (this.variant !== Game.VARIANTS.classic || this.phase !== "trickEnd") return null;
      if (this.exchangeDone || !this.trickWinner) return null;
      const winner = this.players[this.trickWinner.playerId];
      if (!winner || winner.team !== team) return null;
      const skip = new Set(options.skipSeats || []);
      for (const player of this.players) {
        if (player.team !== team) continue;
        if (skip.has(player.id)) continue;
        if (!options.skipSeats && player.isHuman && !options.includeHuman) continue;
        if (this.canExchangeSeven(player.id)) {
          const result = this.exchangeSeven(player.id);
          if (result.ok) return { playerId: player.id, card: result.card };
        }
      }
      return null;
    }

    /**
     * Cantes the player can sing right now: only the team that won the last
     * trick, after the draw and before the next card, one per won trick.
     */
    availableDeclarations(playerId: number): Guinote.CanteOption[] {
      if (this.variant !== Game.VARIANTS.classic) return [];
      if (this.phase !== "canteEnd" || this.canteTaken) return [];
      const player = this.players[playerId];
      if (!player || !this.trumpSuit) return [];
      if (player.team !== this.lastTrickTeam) return [];
      return this.canteOptions(player).filter((option) => !this.hasDeclared(player.team, option));
    }

    /** Cante pairs the player holds: the trump 40 and each non-trump 20. */
    canteOptions(player: Guinote.Player): Guinote.CanteOption[] {
      const options = [];
      for (const suit of G.SUIT_ORDER) {
        const pair = CANTE_RANKS.map((rank) => suit + "-" + rank);
        if (!pair.every((id) => player.hand.some((card) => card.id === id))) continue;
        options.push({ points: suit === this.trumpSuit ? 40 : 20, suit });
      }
      return options;
    }

    /** Has the team already sung this cante (a legacy cante blocks all 20s)? */
    hasDeclared(team: number, option: Guinote.CanteOption): boolean {
      return this.declaredCalls[team].some((declared) => {
        if (declared.points !== option.points) return false;
        if (option.points === 40) return true;
        return declared.suit == null || declared.suit === option.suit;
      });
    }

    /**
     * Manual cante: the human declares 40 or 20 while holding the pair.
     * Returns {ok, error?, points?, suit?}.
     */
    declarePair(playerId: number, points: number, suit: Guinote.Suit): Guinote.DeclareResult {
      const player = this.players[playerId];
      if (!player) return { ok: false, error: "Ahora mismo no puedes cantar eso." };
      const option = this.availableDeclarations(playerId).find(
        (entry) => entry.points === points && entry.suit === suit,
      );
      if (!option) return { ok: false, error: "Ahora mismo no puedes cantar eso." };

      const team = player.team;
      this.handPoints[team] += points;
      this.totalPoints[team] += points;
      this.declarationPoints[team] += points;
      this.declaredCalls[team].push({ points, suit });
      this.canteTaken = true;
      this.addLog(
        "<b>" +
          player.name +
          "</b> canta " +
          points +
          (points === 40 ? " de triunfo." : " en " + G.SUITS[suit].name + "."),
        team === 0 ? "us" : "them",
      );
      return { ok: true, points, suit };
    }

    /** The human declines to sing in this trick. */
    passCante(playerId: number): Guinote.PassResult {
      const player = this.players[playerId];
      if (!player || this.phase !== "canteEnd" || player.team !== this.lastTrickTeam) {
        return { ok: false, error: "No hay cante que pasar." };
      }
      this.canteTaken = true;
      return { ok: true };
    }

    /** Automatic cante for an AI team (40 first, then the first 20). */
    autoDeclareTeam(
      team: number,
      options: { skipSeats?: number[]; includeHuman?: boolean } = {},
    ): { playerId: number; points: number; suit: Guinote.Suit } | null {
      if (this.variant !== Game.VARIANTS.classic || this.phase !== "canteEnd") return null;
      if (this.canteTaken || this.lastTrickTeam !== team) return null;
      const skip = new Set(options.skipSeats || []);
      const candidates = [];
      for (const player of this.players) {
        if (player.team !== team) continue;
        if (skip.has(player.id)) continue;
        if (!options.skipSeats && player.isHuman && !options.includeHuman) continue;
        for (const option of this.availableDeclarations(player.id)) {
          candidates.push({ playerId: player.id, points: option.points, suit: option.suit });
        }
      }
      if (candidates.length === 0) return null;
      candidates.sort((a, b) => b.points - a.points);
      const chosen = candidates[0];
      const result = this.declarePair(chosen.playerId, chosen.points, chosen.suit);
      return result.ok ? chosen : null;
    }

    /* ------------------------------ match ---------------------------------- */

    /**
     * Starts a match. A numeric `seed` pins it; `seed: null` draws a
     * new one; without the key the seed set at construction is kept.
     */
    newMatch(options: Guinote.GameOptions = {}): Guinote.Game {
      if ("seed" in options) {
        this.seed = options.seed == null ? randomSeed() : options.seed >>> 0;
        this.seedFixed = options.seed != null;
      } else if (this.seedMode === "seed" && !this.seedFixed) {
        this.seed = randomSeed();
      }

      if (options.variant) {
        this.variant =
          options.variant === Game.VARIANTS.classic
            ? Game.VARIANTS.classic
            : Game.VARIANTS.standard;
      }

      if ("matchTarget" in options) {
        this.matchTarget = matchTargetOf(options.matchTarget);
      }

      this.handNumber = 0;
      this.dealer = 3; // This way the human leads the first hand.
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

    nextHand(): boolean {
      if (this.matchOver) return false;
      // The player who won the last trick deals next; the fallback keeps
      // abandoned and synthetic hands rotating.
      this.dealer =
        this.lastTrickWinner == null ? (this.dealer + 1) % PLAYER_COUNT : this.lastTrickWinner;
      this.startHand();
      return true;
    }

    /** Abandons the current hand and deals another without scoring it. */
    dealNewHand(): Guinote.Game {
      // The abandoned hand must not leave partial points in the running total.
      this.totalPoints[0] -= this.handPoints[0];
      this.totalPoints[1] -= this.handPoints[1];
      this.addLog("Mano abandonada: se reparte de nuevo.", "sys");
      this.dealer = (this.dealer + 1) % PLAYER_COUNT;
      this.startHand();
      return this;
    }

    /** Re-deals the current hand with the same seed, without touching the score. */
    replayHand(): boolean {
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

    startHand(): Guinote.StartHandResult {
      this.handNumber += 1;
      this.resetHandState();

      const deck = G.Deck.shuffle(G.Deck.create(), this.dealRng(this.handNumber));
      const first = (this.dealer + 1) % PLAYER_COUNT;

      // One card at a time, starting with the player to the dealer's right.
      for (let round = 0; round < HAND_SIZE; round++) {
        for (let i = 0; i < PLAYER_COUNT; i++) {
          this.players[(first + i) % PLAYER_COUNT].hand.push(deck.pop()!);
        }
      }

      // 16 cards remain. The last one is turned up and will be the last drawn.
      this.stock = deck; // 15 hidden cards
      this.trumpCard = this.stock.pop()!; // face-up trump card
      this.trumpSuit = this.trumpCard.suit;

      this.turn = first;

      for (const player of this.players) this.sortHand(player);

      this.addLog(
        "Mano " +
          this.handNumber +
          " · reparte " +
          this.players[this.dealer].name +
          " · triunfo " +
          G.SUITS[this.trumpSuit].name +
          " · sale " +
          this.players[this.turn].name,
        "sys",
      );

      return { first, trumpSuit: this.trumpSuit };
    }

    /** Clears the match and the players to start a hand. */
    resetHandState(): void {
      this.phase = "playing";
      this.stock = [];
      this.trick = [];
      this.trickWinner = null;
      this.tricksPlayed = 0;
      this.handPoints = [0, 0];
      this.declarationPoints = [0, 0];
      this.declaredCalls = [[], []];
      this.canteTaken = false;
      this.exchangeDone = false;
      this.history = [];
      this.played = [];
      this.lastPlay = null;
      this.lastTrickWinner = null;
      this.lastTrickTeam = null;
      this.trumpCard = null;
      this.trumpSuit = null;
      this.trumpCardDrawn = false;
      this.trumpCardDrawnBy = null;
      this.stockExhaustedAnnounced = false;

      for (const player of this.players) {
        player.hand = [];
        player.voids = new Set();
      }
    }

    /* ------------------------------ plays ---------------------------------- */

    /**
     * Plays a card. Returns {ok, error?, complete?}.
     * All legality validation goes through Rules.
     */
    playCard(playerId: number, cardId: string): Guinote.PlayResult {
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
          error: Rules.legalReason(this, player, card) || "Jugada no permitida.",
        };
      }

      // Once the stock is exhausted, playing off the led suit proves the player is void in it.
      if (this.trick.length > 0 && this.stockExhausted) {
        const ledSuit = this.trick[0].card.suit;
        if (card.suit !== ledSuit) player.voids.add(ledSuit);
      }

      player.hand.splice(index, 1);
      this.trick.push({ playerId, card });
      this.played.push(card);
      this.lastPlay = { playerId, card, seq: ++this.playSeq };

      this.addLog(
        "<b>" + player.name + "</b> juega " + card.fullName,
        player.team === 0 ? "us" : "them",
      );

      if (this.trick.length === PLAYER_COUNT) {
        this.trickWinner = Rules.trickWinner(this.trick, this.trumpSuit);
        this.phase = "trickEnd";
        this.exchangeDone = false;
        return { ok: true, complete: true };
      }

      this.turn = (playerId + 1) % PLAYER_COUNT;
      return { ok: true, complete: false };
    }

    /**
     * Closes the trick: adds points, draws cards and clears the table. In the
     * classic variant it opens the cante window; closeTrick() then resumes.
     */
    completeTrick(): Guinote.TrickResult | null {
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
      this.announceStockExhausted();

      const handOver = this.players.every((player) => player.hand.length === 0);
      const result: Guinote.TrickResult = {
        winner: { playerId: winningPlayer.id, player: winningPlayer },
        points,
        entry,
        handOver,
        stockExhausted: this.stockExhausted,
        stockRemaining: this.stockRemaining,
      };

      if (this.variant === Game.VARIANTS.classic) {
        this.phase = "canteEnd";
        this.canteTaken = false;
        return result;
      }

      if (handOver) {
        result.summary = this.finishHand();
        return result;
      }

      this.phase = "playing";
      this.turn = winningPlayer.id;
      return result;
    }

    /** Closes the cante window: deals the next trick or finishes the hand. */
    closeTrick(): Guinote.CloseTrickResult {
      if (this.phase !== "canteEnd") return null;
      this.canteTaken = false;
      const handOver = this.players.every((player) => player.hand.length === 0);
      if (handOver) return { summary: this.finishHand() };
      this.phase = "playing";
      this.turn = this.lastTrickWinner!;
      return { summary: null };
    }

    /** Adds the trick points to the winner and records them in the history. */
    recordTrick(
      winningPlayer: Guinote.Player,
      { cardPoints, points, last }: { cardPoints: number; points: number; last: boolean },
    ): Guinote.TrickEntry {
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
        draws: [],
      };
      this.history.push(entry);
      this.tricksPlayed += 1;

      this.addLog(
        "Baza " +
          this.tricksPlayed +
          " para " +
          G.TEAM_NAMES[team] +
          " · +" +
          points +
          (last ? " (incluye las 10 de últimas)" : ""),
        team === 0 ? "us" : "them",
      );

      return entry;
    }

    /** Draw: starts with the winner and continues clockwise. */
    drawAfterTrick(winningPlayer: Guinote.Player, entry: Guinote.TrickEntry): void {
      if (this.stockRemaining <= 0) return;

      for (let i = 0; i < PLAYER_COUNT; i++) {
        const playerId = (winningPlayer.id + i) % PLAYER_COUNT;
        const player = this.players[playerId];
        let card = null;

        if (this.stock.length > 0) {
          card = this.stock.pop();
        } else if (!this.trumpCardDrawn) {
          card = this.trumpCard!;
          this.trumpCardDrawn = true;
          this.trumpCardDrawnBy = playerId;
          this.addLog(
            "<b>" + player.name + "</b> roba la carta de triunfo: " + card.fullName + ".",
            "sys",
          );
        }

        if (!card) break;

        player.hand.push(card);
        this.sortHand(player);
        entry.draws.push({ playerId, card, public: card === this.trumpCard });
      }
    }

    announceStockExhausted(): void {
      if (this.stockRemaining > 0 || this.stockExhaustedAnnounced) return;
      this.stockExhaustedAnnounced = true;
      this.addLog("El mazo está agotado: comienza el arrastre.", "sys");
    }

    finishHand(): Guinote.HandSummary {
      const points = this.handPoints.slice();
      const result = Scoring.handWinner(points, this.lastTrickTeam!);
      const winnerTeam = result.team;

      this.stones[winnerTeam] += 1;
      this.handsWon[winnerTeam] += 1;
      this.matchOver = this.stones[winnerTeam] >= this.matchTarget;

      const summary = {
        handNumber: this.handNumber,
        points,
        declarationPoints: this.declarationPoints.slice(),
        winnerTeam,
        tie: result.tie,
        matchOver: this.matchOver,
        stones: this.stones.slice(),
        handsWon: this.handsWon.slice(),
        totalPoints: this.totalPoints.slice(),
        target: this.matchTarget,
      };
      this.lastHand = summary;
      this.phase = this.matchOver ? "matchEnd" : "handEnd";

      this.addLog(
        "Mano " +
          this.handNumber +
          " para " +
          G.TEAM_NAMES[winnerTeam] +
          " · " +
          points[0] +
          "–" +
          points[1] +
          (result.tie ? " (empate, decide la última baza)" : ""),
        winnerTeam === 0 ? "us" : "them",
      );

      if (this.matchOver) {
        this.addLog(
          "¡Partida para " +
            G.TEAM_NAMES[winnerTeam] +
            "! Tanteo final " +
            this.stones[0] +
            "–" +
            this.stones[1] +
            ".",
          "sys",
        );
      }

      return summary;
    }

    /* ------------------------------ snapshot ------------------------------- */

    /**
     * Faithful copy of the match, sharing the deck cards but not the mutable
     * containers. The AI is shared on purpose: it holds no state of its own
     * beyond the game it was built with, and a simulation never asks it.
     */
    clone(): Guinote.Game {
      const copy = Object.create(Game.prototype);
      copy.rng = this.rng;
      copy.seedMode = this.seedMode;
      copy.seedFixed = this.seedFixed;
      copy.seed = this.seed;
      copy.matchTarget = this.matchTarget;
      copy.variant = this.variant;
      copy.ai = this.ai;
      copy.dealer = this.dealer;
      copy.handNumber = this.handNumber;
      copy.stones = this.stones.slice();
      copy.handsWon = this.handsWon.slice();
      copy.totalPoints = this.totalPoints.slice();
      copy.matchOver = this.matchOver;
      copy.phase = this.phase;
      copy.stock = this.stock.slice();
      copy.trumpCard = this.trumpCard;
      copy.trumpSuit = this.trumpSuit;
      copy.trumpCardDrawn = this.trumpCardDrawn;
      copy.trumpCardDrawnBy = this.trumpCardDrawnBy;
      copy.stockExhaustedAnnounced = this.stockExhaustedAnnounced;
      copy.trick = this.trick.map((play) => ({ playerId: play.playerId, card: play.card }));
      copy.trickWinner = this.trickWinner;
      copy.turn = this.turn;
      copy.tricksPlayed = this.tricksPlayed;
      copy.handPoints = this.handPoints.slice();
      copy.declarationPoints = this.declarationPoints.slice();
      copy.declaredCalls = this.declaredCalls.map((list) =>
        list.map((call) => ({ points: call.points, suit: call.suit })),
      );
      copy.canteTaken = this.canteTaken;
      copy.exchangeDone = this.exchangeDone;
      copy.lastTrickWinner = this.lastTrickWinner;
      copy.lastTrickTeam = this.lastTrickTeam;
      copy.history = this.history.slice();
      copy.played = this.played.slice();
      copy.lastPlay = this.lastPlay;
      copy.playSeq = this.playSeq;
      copy.log = this.log.slice();
      copy.logSeq = this.logSeq;
      copy.lastHand = this.lastHand;
      copy.players = this.players.map((player) => {
        const seat = Object.create(G.Player.prototype);
        seat.id = player.id;
        seat.name = player.name;
        seat.seat = player.seat;
        seat.team = player.team;
        seat.isHuman = player.isHuman;
        seat.initial = player.initial;
        seat.partnerId = player.partnerId;
        seat.aiLevel = player.aiLevel;
        seat.hand = player.hand.slice();
        seat.voids = new Set(player.voids);
        return seat;
      });
      return copy;
    }

    /* ------------------------------ save ----------------------------------- */

    /*
     * The saved shape is a frozen data contract (`v: 1`): its keys keep the
     * names the first release shipped with, even where the in-memory field is
     * now English. A save stored in localStorage must keep loading, so the
     * domain shape is translated here and nowhere else.
     */

    /** `lastHand` summary: domain shape -> frozen save shape. */
    static lastHandToState(summary: Guinote.HandSummary | null): Guinote.SavedHandSummary | null {
      if (!summary) return null;
      const saved: SummaryBase = Object.assign({}, summary);
      saved.cantePoints = summary.declarationPoints;
      delete saved.declarationPoints;
      return saved as Guinote.SavedHandSummary;
    }

    /** `lastHand` summary: frozen save shape -> domain shape. */
    static lastHandFromState(saved: SummaryBase | null): Guinote.HandSummary | null {
      if (!saved) return null;
      const summary: SummaryBase = Object.assign({}, saved);
      summary.declarationPoints = saved.declarationPoints || saved.cantePoints || [0, 0];
      delete summary.cantePoints;
      return summary as Guinote.HandSummary;
    }

    /** Serializable match state: plain data only. */
    toState(): Guinote.MatchState {
      const cardIds = (cards: Guinote.Card[]): string[] => cards.map((card) => card.id);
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
        arrastreAnnounced: this.stockExhaustedAnnounced,
        trick: this.trick.map((play) => ({ playerId: play.playerId, card: play.card.id })),
        trickWinner: this.trickWinner ? this.trickWinner.playerId : null,
        turn: this.turn,
        tricksPlayed: this.tricksPlayed,
        handPoints: this.handPoints.slice(),
        cantePoints: this.declarationPoints.slice(),
        canteTaken: this.canteTaken,
        exchangeDone: this.exchangeDone,
        sungCantes: this.declaredCalls.map((list) => list.map((call) => call.points)),
        sungCanteSuits: this.declaredCalls.map((list) => list.map((call) => call.suit)),
        lastTrickWinner: this.lastTrickWinner,
        lastTrickTeam: this.lastTrickTeam,
        played: cardIds(this.played),
        lastPlay: this.lastPlay
          ? {
              playerId: this.lastPlay.playerId,
              card: this.lastPlay.card.id,
              seq: this.lastPlay.seq,
            }
          : null,
        playSeq: this.playSeq,
        log: this.log.slice(),
        logSeq: this.logSeq,
        lastHand: Game.lastHandToState(this.lastHand),
        players: this.players.map((player) => ({
          id: player.id,
          hand: cardIds(player.hand),
          voids: Array.from(player.voids),
          aiLevel: player.aiLevel,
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
            public: draw.public,
          })),
        })),
      };
    }

    /**
     * Rebuilds a saved match. Returns null when the state is incomplete
     * or does not account for the 40 cards: it is never trusted.
     */
    static fromState(state: Guinote.MatchState | null): Guinote.Game | null {
      if (!state || state.v !== 1) return null;
      if (typeof state.seed !== "number") return null;
      if (!Array.isArray(state.players) || state.players.length !== PLAYER_COUNT) return null;
      if (!["idle", "playing", "trickEnd", "canteEnd", "handEnd", "matchEnd"].includes(state.phase))
        return null;
      if (!Array.isArray(state.stones) || state.stones.length !== 2) return null;

      const rebuild = (id: string | null) => (id == null ? null : G.Deck.cardById(id));
      const hands = state.players.map((player) => (player.hand || []).map(rebuild));
      const stock = (state.stock || []).map(rebuild);
      const played = (state.played || []).map(rebuild);
      const trump = rebuild(state.trumpCard);
      if (hands.some((hand) => hand.some((card) => !card))) return null;
      if (stock.some((card) => !card) || played.some((card) => !card)) return null;
      if (state.trumpCard != null && !trump) return null;

      const seen = new Set();
      for (const hand of hands as Guinote.Card[][]) for (const card of hand) seen.add(card.id);
      for (const card of stock as Guinote.Card[]) seen.add(card.id);
      for (const card of played as Guinote.Card[]) seen.add(card.id);
      if (trump && !state.trumpCardDrawn) seen.add(trump.id);

      const hiddenTrump = trump && !state.trumpCardDrawn ? 1 : 0;
      const total =
        hands.reduce((sum, hand) => sum + hand.length, 0) +
        stock.length +
        played.length +
        hiddenTrump;
      if (seen.size !== 40 || total !== 40) return null;

      return Game.hydrate(state, { hands, stock, played, trump });
    }

    /**
     * Pours an already-read plain state into a fresh match. It is shared by the
     * save (`fromState`, strict) and the network view (`fromView`, partial).
     */
    static hydrate(
      state: Guinote.HydrateState,
      parts: {
        hands: (Guinote.Card | null)[][];
        stock: (Guinote.Card | null)[];
        played: (Guinote.Card | null)[];
        trump: Guinote.Card | null;
      },
    ): Guinote.Game {
      const { hands, stock, played, trump } = parts;
      const rebuild = (id: string | null) => (id == null ? null : G.Deck.cardById(id));
      const game = new G.Game({
        seed: state.seed,
        matchTarget: state.matchTarget,
        variant: state.variant,
      });
      game.seedFixed = !!state.seedFixed;
      game.variant =
        state.variant === Game.VARIANTS.classic ? Game.VARIANTS.classic : Game.VARIANTS.standard;
      state.players.forEach((saved, index) => {
        const player = game.players[index];
        player.hand = hands[index] as Guinote.Card[];
        player.voids = new Set(saved.voids || []);
        if (saved.aiLevel) player.aiLevel = saved.aiLevel;
        // The local save carries no names (they live in guinote.names), but the
        // network view does: every seat plays with its nickname.
        if (typeof saved.name === "string" && saved.name) {
          player.name = saved.name;
          player.initial = saved.initial || Names.initial(saved.name);
        }
      });

      const rebuildPlay = (play: Saved) => ({ playerId: play.playerId, card: rebuild(play.card) });

      game.dealer = state.dealer;
      game.handNumber = state.handNumber;
      game.stones = state.stones.slice();
      game.handsWon = (state.handsWon || [0, 0]).slice();
      game.totalPoints = (state.totalPoints || [0, 0]).slice();
      game.matchOver = !!state.matchOver;
      game.phase = state.phase;
      game.stock = stock as Guinote.Card[];
      game.trumpCard = trump;
      game.trumpSuit = state.trumpSuit || null;
      game.trumpCardDrawn = !!state.trumpCardDrawn;
      game.trumpCardDrawnBy = state.trumpCardDrawnBy == null ? null : state.trumpCardDrawnBy;
      game.stockExhaustedAnnounced = !!state.arrastreAnnounced;
      game.trick = (state.trick || []).map(rebuildPlay) as Guinote.Play[];
      game.trickWinner =
        state.trickWinner == null
          ? null
          : game.trick.find((play) => play.playerId === state.trickWinner) || null;
      game.turn = state.turn;
      game.tricksPlayed = state.tricksPlayed;
      game.handPoints = state.handPoints.slice();
      game.declarationPoints = (state.cantePoints || [0, 0]).slice();
      game.declaredCalls = [0, 1].map((team) => {
        const list = state.sungCantes && state.sungCantes[team];
        const suits = state.sungCanteSuits && state.sungCanteSuits[team];
        if (Array.isArray(list)) {
          return list
            .map((points, index) => {
              const suit = Array.isArray(suits) && G.SUITS[suits[index]!] ? suits[index] : null;
              return { points, suit };
            })
            .filter((call) => call.points === 20 || call.points === 40);
        }
        // Older saves: cantes are derived from the sung points.
        const total = (state.cantePoints || [0, 0])[team] || 0;
        const derived = [];
        if (total >= 40) derived.push({ points: 40, suit: null });
        if (total - (total >= 40 ? 40 : 0) >= 20) derived.push({ points: 20, suit: null });
        return derived;
      });
      game.canteTaken = !!state.canteTaken;
      game.exchangeDone = !!state.exchangeDone;
      game.lastTrickWinner = state.lastTrickWinner;
      game.lastTrickTeam = state.lastTrickTeam;
      game.played = played as Guinote.Card[];
      game.lastPlay = state.lastPlay
        ? {
            playerId: state.lastPlay.playerId,
            card: rebuild(state.lastPlay.card) as Guinote.Card,
            seq: state.lastPlay.seq,
          }
        : null;
      game.playSeq = state.playSeq || 0;
      game.log = (state.log || []).slice();
      game.logSeq = state.logSeq || 0;
      game.lastHand = Game.lastHandFromState(state.lastHand);
      game.history = (state.history || []).map((entry) => ({
        number: entry.number,
        plays: entry.plays.map(rebuildPlay) as Guinote.Play[],
        cards: entry.plays.map((play) => rebuild(play.card)) as Guinote.Card[],
        winnerId: entry.winnerId,
        winnerTeam: entry.winnerTeam,
        points: entry.points,
        cardPoints: entry.cardPoints,
        last: entry.last,
        draws: entry.draws.map((draw) => ({
          playerId: draw.playerId,
          card: rebuild(draw.card),
          public: draw.public,
        })) as Guinote.Draw[],
      }));

      return game;
    }

    /**
     * Rebuilds the match from the view the server sends. Only the own hand
     * arrives with cards: foreign hands and the stock arrive as gaps (null), which
     * is why the 40-card deal is not validated here. It is enough for the drawing,
     * `Rules.legalInfo` and the getters (`stockRemaining`, `stockExhausted`) to work.
     */
    static fromView(state: Guinote.ViewState | null): Guinote.Game | null {
      if (!state || typeof state.seed !== "number") return null;
      if (!Array.isArray(state.players) || state.players.length !== PLAYER_COUNT) return null;

      const rebuild = (id: string | null) => (id == null ? null : G.Deck.cardById(id));
      const hands = state.players.map((player) => {
        const cards = Array.isArray(player.hand) ? player.hand : [];
        if (cards.length > 0) return cards.map(rebuild);
        return Array.from({ length: Math.max(0, Number(player.handCount) || 0) }, () => null);
      });
      const stock = Array.from({ length: Math.max(0, Number(state.stockCount) || 0) }, () => null);
      const played = (state.played || []).map(rebuild);

      return Game.hydrate(state, { hands, stock, played, trump: rebuild(state.trumpCard) });
    }

    /* ------------------------------ utilities ------------------------------ */

    sortHand(player: Guinote.Player): void {
      player.hand.sort(Game.compareCards(this.trumpSuit, "left"));
    }

    /**
     * Hand comparator: trump to one side (left or right) and,
     * within each suit, the strongest card first. It is shared by the engine,
     * which sorts the hands, and the drawing, which honors the human preference.
     */
    static compareCards(
      trumpSuit: Guinote.Suit | null,
      order: "left" | "right",
    ): (a: Guinote.Card, b: Guinote.Card) => number {
      const trumpRank = order === "right" ? 100 : -1;
      const suitRank = (suit: Guinote.Suit): number => {
        if (suit === trumpSuit) return trumpRank;
        return G.SUIT_ORDER.indexOf(suit);
      };
      return (a: Guinote.Card, b: Guinote.Card): number => {
        const sa = suitRank(a.suit);
        const sb = suitRank(b.suit);
        if (sa !== sb) return sa - sb;
        return b.power - a.power;
      };
    }

    addLog(text: string, tone: string = "dim"): void {
      this.log.push({
        id: ++this.logSeq,
        hand: this.handNumber,
        trick: this.currentTrickNumber,
        text,
        tone,
      });
      if (this.log.length > LOG_LIMIT) {
        this.log.splice(0, this.log.length - LOG_LIMIT);
      }
    }

    /**
     * Number of accounted cards. It must be 40 throughout the hand:
     * hands + hidden stock + face-up trump + played cards.
     */
    accountedCards(): number {
      const hands = this.players.reduce((sum, p) => sum + p.hand.length, 0);
      const trump = this.trumpCard && !this.trumpCardDrawn ? 1 : 0;
      return hands + this.stock.length + trump + this.played.length;
    }
  }

  Game.MIN_STONES = MIN_STONES;
  Game.MAX_STONES = MAX_STONES;
  Game.VARIANTS = VARIANTS;
  Game.matchTargetOf = matchTargetOf;

  G.Names = Names;
  G.Game = Game;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
