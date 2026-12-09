/* ==========================================================================
   guinote.d.ts · Ambient contract of the window.Guinote registry
   ==========================================================================
   Declaration-only, shared by every IIFE source as it migrates to .ts:
   tsc reads this file, emits nothing for it, and no page or tool ever loads
   it (index.html and tools/load-engine.js keep pointing at dist/src only).
   The namespace mirrors the members the IIFEs attach to window.Guinote:
   G at runtime, Guinote.* in type positions. */

declare namespace Guinote {
  /* ------------------------------ domain -------------------------------- */

  /** The four suits, in visual order: oros, copas, espadas, bastos. */
  type Suit = "oros" | "copas" | "espadas" | "bastos";

  /** Seat positions around the table. */
  type Seat = "bottom" | "left" | "top" | "right";

  /** AI strength (frozen literals: facil | normal | experto). */
  type AiLevel = "facil" | "normal" | "experto";

  interface SuitInfo {
    name: string;
    color: string;
    dark: string;
  }

  /** A row of the rank table: number, painted label, points, strength. */
  interface RankData {
    rank: number;
    label: string;
    name: string;
    value: number;
    power: number;
  }

  class Card {
    constructor(suit: Suit, rankData: RankData);
    suit: Suit;
    rank: number;
    label: string;
    name: string;
    value: number;
    power: number;
    id: string;
    get suitName(): string;
    get fullName(): string;
    get isFigure(): boolean;
    toString(): string;
  }

  /** Static deck helpers; every call returns fresh Card instances. */
  class Deck {
    static create(): Card[];
    static shuffle(cards: Card[] | null, rng?: () => number): Card[];
    static cardById(id: string): Card | null;
  }

  interface PlayerConfig {
    id: number;
    name: string;
    seat: Seat;
    team: number;
    isHuman?: boolean;
    initial: string;
    aiLevel?: AiLevel;
  }

  class Player {
    constructor(config: PlayerConfig);
    id: number;
    name: string;
    seat: Seat;
    team: number;
    isHuman: boolean;
    initial: string;
    aiLevel: AiLevel;
    /** Partner seat id, two positions around the table. */
    partnerId: number;
    hand: Card[];
    /** Suits the player is known to be out of (arrastre discards). */
    voids: Set<Suit>;
    get teamName(): string;
  }

  /* ------------------------------ scoring ------------------------------- */

  /** One card on the table: the card and who played it. */
  interface Play {
    card: Card;
    playerId: number;
  }

  /** A closed trick: its cards, the winning team and the last-trick flag. */
  interface Trick {
    cards: Card[];
    winnerTeam: number;
    last: boolean;
  }

  interface HandWinner {
    team: number;
    tie: boolean;
  }

  /** Pure static scoring helpers; never instantiated. */
  class Scoring {
    static cardPoints(cards: Card[]): number;
    static trickPoints(trick: Play[]): number;
    static handPoints(tricks: Trick[]): number[];
    static handWinner(points: number[], lastTrickTeam: number): HandWinner;
    static totalCardPoints(): number;
    /** Ten extra points for the winner of the tenth trick. */
    static LAST_TRICK_BONUS: number;
  }

  /* ------------------------------- rules -------------------------------- */

  /** LegalInfo.mode: why the returned cards are the legal set. */
  type LegalMode =
    | "free"
    | "assist-partner"
    | "free-partner"
    | "overtake"
    | "follow-suit"
    | "trump"
    | "free-void";

  interface LegalInfo {
    cards: Card[];
    mode: LegalMode;
    /** Frozen Spanish explanation shown when a play is rejected. */
    must: string | null;
  }

  /*
   * Structural reads of Rules: the live trick with the arrastre flag and
   * the trump suit on one side, the hand and the partner seat on the other.
   * A real Game satisfies both by construction.
   */
  interface RulesGame {
    trick: Play[];
    stockExhausted: boolean;
    trumpSuit: Suit | null;
  }

  interface RulesPlayer {
    hand: Card[];
    partnerId: number;
  }

  class Rules {
    static beats(a: Card, b: Card | null, ledSuit: Suit, trumpSuit: Suit | null): boolean;
    static bestPlay(trick: Play[] | null, trumpSuit: Suit | null): Play | null;
    static trickWinner(trick: Play[] | null, trumpSuit: Suit | null): Play | null;
    static legalInfo(game: RulesGame, player: RulesPlayer): LegalInfo;
    static legalCards(game: RulesGame, player: RulesPlayer): Card[];
    static isLegal(game: RulesGame, player: RulesPlayer, card: Card): boolean;
    static legalReason(game: RulesGame, player: RulesPlayer, card: Card): string | null;
  }

  /* ------------------------------- game --------------------------------- */

  /*
   * Rule variants. The frozen values live in saved matches, in
   * `guinote.options` and in the `data-variant` attributes the UI reads.
   */
  type Variant = "mesa" | "clasico";

  interface VariantMap {
    standard: Variant;
    classic: Variant;
  }

  /** Hand phases: each one says what the match waits for next. */
  type Phase = "idle" | "playing" | "trickEnd" | "canteEnd" | "handEnd" | "matchEnd";

  /** Options of the Game constructor and newMatch; both accept `{}`. */
  interface GameOptions {
    rng?: () => number;
    seed?: number | null;
    matchTarget?: number | string | null;
    variant?: string;
  }

  /** One line of the match log. */
  interface LogEntry {
    id: number;
    hand: number;
    trick: number;
    text: string;
    tone: string;
  }

  /** The last card played, kept with its sequence number for the view. */
  interface PlayRecord {
    playerId: number;
    card: Card;
    seq: number;
  }

  /** A cante a team has already sung; a legacy 20 carries no suit. */
  interface DeclaredCall {
    points: number;
    suit: Suit | null;
  }

  /** A cante the player holds right now. */
  interface CanteOption {
    points: number;
    suit: Suit;
  }

  /** One draw after a trick; only public ones leave the engine. */
  interface Draw {
    playerId: number;
    card: Card;
    public: boolean;
  }

  /** A closed trick as the engine keeps it in `history`. */
  interface TrickEntry {
    number: number;
    plays: Play[];
    cards: Card[];
    winnerId: number;
    winnerTeam: number;
    points: number;
    cardPoints: number;
    last: boolean;
    draws: Draw[];
  }

  /** A closed trick as saves and views carry it: ids, never Card objects. */
  interface SavedTrickEntry {
    number: number;
    plays: { playerId: number; card: string }[];
    winnerId: number;
    winnerTeam: number;
    points: number;
    cardPoints: number;
    last: boolean;
    draws: { playerId: number; card: string; public: boolean }[];
  }

  /** End-of-hand summary in the engine's domain shape. */
  interface HandSummary {
    handNumber: number;
    points: number[];
    declarationPoints: number[];
    winnerTeam: number;
    tie: boolean;
    matchOver: boolean;
    stones: number[];
    handsWon: number[];
    totalPoints: number[];
    target: number;
  }

  /** End-of-hand summary in the frozen save shape (`cantePoints`). */
  interface SavedHandSummary extends Omit<HandSummary, "declarationPoints"> {
    cantePoints: number[];
  }

  /*
   * Discriminated results so the literal `ok` flags stay narrow at every
   * producer; consumers branch on `result.ok`.
   */
  type PlayResult = { ok: false; error: string } | { ok: true; complete: boolean };
  type ExchangeResult = { ok: false; error: string } | { ok: true; card: Card };
  type DeclareResult = { ok: false; error: string } | { ok: true; points: number; suit: Suit };
  type PassResult = { ok: false; error: string } | { ok: true };

  /** startHand: the seat that leads and the trump suit it turned up. */
  interface StartHandResult {
    first: number;
    trumpSuit: Suit | null;
  }

  /** completeTrick: `summary` only when closing also finished the hand. */
  interface TrickResult {
    winner: { playerId: number; player: Player };
    points: number;
    entry: TrickEntry;
    handOver: boolean;
    stockExhausted: boolean;
    stockRemaining: number;
    summary?: HandSummary;
  }

  /** closeTrick after the cante window; null outside `canteEnd`. */
  type CloseTrickResult = { summary: HandSummary | null } | null;

  /** toState: the frozen `v: 1` save contract, plain data only. */
  interface MatchState {
    v: 1;
    seed: number | null;
    seedFixed: boolean;
    matchTarget: number;
    variant: Variant;
    dealer: number;
    handNumber: number;
    stones: number[];
    handsWon: number[];
    totalPoints: number[];
    matchOver: boolean;
    phase: Phase;
    stock: string[];
    trumpCard: string | null;
    trumpSuit: Suit | null;
    trumpCardDrawn: boolean;
    trumpCardDrawnBy: number | null;
    arrastreAnnounced: boolean;
    trick: { playerId: number; card: string }[];
    trickWinner: number | null;
    turn: number;
    tricksPlayed: number;
    handPoints: number[];
    cantePoints: number[];
    canteTaken: boolean;
    exchangeDone: boolean;
    sungCantes: number[][];
    sungCanteSuits: (Suit | null)[][];
    lastTrickWinner: number | null;
    lastTrickTeam: number | null;
    played: string[];
    lastPlay: { playerId: number; card: string; seq: number } | null;
    playSeq: number;
    log: LogEntry[];
    logSeq: number;
    lastHand: SavedHandSummary | null;
    players: { id: number; hand: string[]; voids: Suit[]; aiLevel: AiLevel }[];
    history: SavedTrickEntry[];
  }

  /** Per-seat data hydrate reads from a saved player. */
  interface HydratePlayer {
    voids?: Suit[];
    aiLevel?: AiLevel;
    name?: string;
    initial?: string;
  }

  /*
   * What hydrate accepts: required where it reads without a fallback,
   * optional wherever it substitutes a default. fromState passes a full
   * MatchState; fromView passes the server view, which shares this core.
   */
  interface HydrateState {
    seed: number | null;
    seedFixed: boolean;
    players: HydratePlayer[];
    dealer: number;
    handNumber: number;
    stones: number[];
    phase: Phase;
    turn: number;
    tricksPlayed: number;
    handPoints: number[];
    lastTrickWinner: number | null;
    lastTrickTeam: number | null;
    lastHand: SavedHandSummary | null;
    matchTarget?: number | string | null;
    variant?: string;
    handsWon?: number[];
    totalPoints?: number[];
    matchOver?: boolean;
    trumpSuit?: Suit | null;
    trumpCardDrawn?: boolean;
    trumpCardDrawnBy?: number | null;
    arrastreAnnounced?: boolean;
    trick?: { playerId: number; card: string }[];
    trickWinner?: number | null;
    cantePoints?: number[];
    sungCantes?: number[][];
    sungCanteSuits?: (Suit | null)[][];
    canteTaken?: boolean;
    exchangeDone?: boolean;
    lastPlay?: { playerId: number; card: string; seq: number } | null;
    playSeq?: number;
    log?: LogEntry[];
    logSeq?: number;
    history?: SavedTrickEntry[];
  }

  /** The server view: the hydrate core plus the viewer's own hand. */
  interface ViewState extends HydrateState {
    players: (HydratePlayer & { hand?: string[]; handCount?: number })[];
    trumpCard: string | null;
    stockCount?: number;
    played?: string[];
  }

  /** Editable seat names: shown on the table, never part of the rules. */
  interface NamesApi {
    MAX: number;
    defaults(): string[];
    clean(raw: unknown): string;
    initial(name: string | null | undefined): string;
    apply(game: Game | null, map: Record<string, string> | null | undefined): void;
    read(game: Game | null): Record<string, string>;
  }

  class AI {
    constructor(game: Game);
    /** Chooses a legal card; the only entry point. */
    choose(player: Player): Card;
    /** Legal cards sorted by heuristic score, without noise or randomness. */
    rankCards(player: Player): { card: Card; score: number }[];
  }

  /** Overall match state and hand flow; the engine's single source of truth. */
  class Game {
    constructor(options?: GameOptions);

    /* Match configuration. */
    rng: () => number;
    seedMode: "rng" | "seed";
    seedFixed: boolean;
    seed: number | null;
    matchTarget: number;
    variant: Variant;
    players: Player[];
    ai: AI;

    /* Match progress. */
    dealer: number;
    handNumber: number;
    stones: number[];
    handsWon: number[];
    totalPoints: number[];
    matchOver: boolean;
    phase: Phase;

    /* Stock and trump. */
    stock: Card[];
    trumpCard: Card | null;
    trumpSuit: Suit | null;
    trumpCardDrawn: boolean;
    trumpCardDrawnBy: number | null;
    stockExhaustedAnnounced: boolean;

    /* Live trick and cante window. */
    trick: Play[];
    trickWinner: Play | null;
    turn: number;
    tricksPlayed: number;
    handPoints: number[];
    declarationPoints: number[];
    declaredCalls: DeclaredCall[][];
    canteTaken: boolean;
    exchangeDone: boolean;
    lastTrickWinner: number | null;
    lastTrickTeam: number | null;

    /* Narrative state. */
    history: TrickEntry[];
    played: Card[];
    lastPlay: PlayRecord | null;
    playSeq: number;
    log: LogEntry[];
    logSeq: number;
    lastHand: HandSummary | null;

    /* Queries. */
    get currentPlayer(): Player;
    get stockRemaining(): number;
    get stockExhausted(): boolean;
    get isLastTrick(): boolean;
    get currentTrickNumber(): number;
    get totalTricks(): number;

    playerById(id: number): Player | null;
    /** Deal generator: determined by the seed and the hand number. */
    dealRng(handNumber: number): () => number;

    /* Classic variant: the seven exchange and the cantes. */
    canExchangeSeven(playerId: number): boolean;
    exchangeSeven(playerId: number): ExchangeResult;
    passExchange(playerId: number): PassResult;
    autoExchangeSeven(
      team: number,
      options?: { skipSeats?: number[]; includeHuman?: boolean },
    ): { playerId: number; card: Card } | null;
    availableDeclarations(playerId: number): CanteOption[];
    canteOptions(player: Player): CanteOption[];
    hasDeclared(team: number, option: CanteOption): boolean;
    declarePair(playerId: number, points: number, suit: Suit): DeclareResult;
    passCante(playerId: number): PassResult;
    autoDeclareTeam(
      team: number,
      options?: { skipSeats?: number[]; includeHuman?: boolean },
    ): { playerId: number; points: number; suit: Suit } | null;

    /* Match flow. */
    newMatch(options?: GameOptions): Game;
    nextHand(): boolean;
    /** Abandons the current hand and deals another without scoring it. */
    dealNewHand(): Game;
    /** Re-deals the current hand with the same seed, score untouched. */
    replayHand(): boolean;
    startHand(): StartHandResult;
    resetHandState(): void;

    /* Plays. */
    playCard(playerId: number, cardId: string): PlayResult;
    completeTrick(): TrickResult | null;
    closeTrick(): CloseTrickResult;
    recordTrick(
      winningPlayer: Player,
      trickScore: { cardPoints: number; points: number; last: boolean },
    ): TrickEntry;
    drawAfterTrick(winningPlayer: Player, entry: TrickEntry): void;
    announceStockExhausted(): void;
    finishHand(): HandSummary;
    /** Faithful copy sharing the deck cards and the AI. */
    clone(): Game;
    toState(): MatchState;

    /* Utilities. */
    sortHand(player: Player): void;
    addLog(text: string, tone?: string): void;
    /** Accounted cards: must be 40 throughout a hand. */
    accountedCards(): number;

    /* Statics assigned after the class body; compareCards and the save
       converters are declared methods on the class itself. */
    static VARIANTS: VariantMap;
    static MIN_STONES: number;
    static MAX_STONES: number;
    static matchTargetOf: (value: unknown) => number;
    static compareCards(
      trumpSuit: Suit | null,
      order: "left" | "right",
    ): (a: Card, b: Card) => number;
    static lastHandToState(summary: HandSummary | null): SavedHandSummary | null;
    static lastHandFromState(saved: SavedHandSummary | null): HandSummary | null;
    /** Rebuilds a saved match; null when the state is not trusted. */
    static fromState(state: MatchState | null): Game | null;
    static hydrate(
      state: HydrateState,
      parts: {
        hands: (Card | null)[][];
        stock: (Card | null)[];
        played: (Card | null)[];
        trump: Card | null;
      },
    ): Game;
    static fromView(state: ViewState | null): Game | null;
  }

  /* ---------------------------- match runner ----------------------------- */

  /*
   * Declared now because ai.ts drives simulated hands through it; the
   * source file itself migrates in a later unit.
   */

  /** What the match can ask for: one action at a time. */
  type RunnerAction = "play" | "exchange" | "declare" | "closeTrick";

  type RunnerStep =
    | { kind: "wait"; action: RunnerAction; seat: number }
    | { kind: "auto"; action: RunnerAction; seat?: number }
    | { kind: "end"; summary: HandSummary | null }
    | { kind: "idle" };

  /** Seats present humans control; every other seat plays automatically. */
  interface RunnerOptions {
    activeSeats?: number[];
    decider?: (game: Game, player: Player) => Card | null;
  }

  interface RunnerApplyResult {
    ok: boolean;
    action?: RunnerAction;
    seat?: number;
    result?: unknown;
    error?: string;
    changed?: boolean;
  }

  interface MatchRunnerApi {
    /** What the match needs now; only performable steps are named. */
    nextStep(game: Game | null | undefined, options?: RunnerOptions): RunnerStep;
    /**
     * Applies exactly one automatic step; re-asks the match first. A nullish
     * game or step is rejected as a no-op, never an error.
     */
    applyStep(
      game: Game | null | undefined,
      step: RunnerStep | null | undefined,
      options?: RunnerOptions,
    ): RunnerApplyResult;
  }

  /* ------------------------------- coach -------------------------------- */

  /** What `Coach.advise` returns: the human's play and the coach's pick. */
  interface CoachAdvice {
    /** Whether the played card was also the coach's pick. */
    same: boolean;
    /** The card the human actually played. */
    played: Card;
    /** The card the coach would have played. */
    best: Card;
    /** How much more the best card scored than the played one. */
    gap: number;
    headline: string;
    /** At most two checkable reasons. */
    reasons: string[];
  }

  /** Apprentice mode: explains the human's play from the noise-free ranking. */
  class Coach {
    /** The comparison; null when the player has no legal plays. */
    static advise(game: Game, player: Player, played: Card): CoachAdvice | null;
  }

  /* ----------------------------- registry ------------------------------- */

  /* The IIFE files assign these onto window.Guinote as they load, so the
     registry members are mutable bindings in the type system. */
  let SUITS: Record<Suit, SuitInfo>;
  let SUIT_ORDER: Suit[];
  let RANKS: RankData[];
  let RANK_BY_NUMBER: Record<number, RankData>;
  let TEAM_NAMES: string[];
  let TEAM_TAGS: string[];
  /** Reference deck (40 unique cards), for counting unseen cards. */
  let FULL_DECK: Card[];
  /** Editable seat names: they change what is shown, never the rules. */
  let Names: NamesApi;
  /** One phase driver for the browser, the server and the AI. */
  let MatchRunner: MatchRunnerApi;
  /** Deterministic rng factory: the same seed gives the same sequence. */
  function mulberry32(seed: number): () => number;
  /** Mixes a seed with the hand number: every hand gets its own deal. */
  function mixSeed(seed: number, handNumber: number): number;
}

/* The IIFE registry bootstrap: window.Guinote fills up one IIFE at a time. */
interface Window {
  Guinote: typeof Guinote;
}
