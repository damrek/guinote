/* ==========================================================================
   guinote.d.ts · Ambient contract of the window.Guinote registry
   ==========================================================================
   Declaration-only, shared by every IIFE source as it migrates to .ts:
   tsc reads this file, emits nothing for it, and no page or tool ever loads
   it (index.html and tools/load-engine.js keep pointing at dist/src only).
   The namespace mirrors the members the IIFEs attach to window.Guinote:
   G at runtime, Guinote.* in type positions. */

declare namespace Guinote {
  /**
   * Timer handle as the page receives it: `setTimeout` returns a number in the
   * browser and a Timeout object in Node, and the one tsconfig typechecks this
   * tree with `types: ["node"]`. The alias keeps browser code free of the Node
   * namespace; oxlint's per-folder globals — not tsc — are what keep `process`
   * and `Buffer` out of `src/`.
   */
  type TimerHandle = ReturnType<typeof setTimeout>;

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
    /** Seeded decision noise; the seeded tests replace it to pin the deal. */
    rng: () => number;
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

  /* ======================= interface layer (T7) ========================= */

  /* ------------------------------ shared --------------------------------- */

  /** Cached id lookup; null when the element is absent. */
  function byId(id: string): HTMLElement | null;
  /** Names are typed by the user: they reach innerHTML only through this. */
  function escapeHtml(value: unknown): string;

  /* ----------------------------- card art -------------------------------- */

  /** Classes and attributes cardHTML accepts beyond the card itself. */
  interface CardArtOptions {
    mini?: boolean;
    extraClass?: string;
    attrs?: string;
  }

  interface CardArtApi {
    /** Suit symbol; a null trump never reaches the paint. */
    suitIcon(suit: Suit | null, extraClass?: string): string;
    cardFaceHTML(card: Card): string;
    cardHTML(card: Card, options?: CardArtOptions): string;
    cardBackHTML(extraClass?: string): string;
    chipHTML(card: Card): string;
    stonesHTML(count: number, total?: number): string;
    /** Paints the stones and announces them: color alone conveys nothing. */
    setStones(el: HTMLElement | null, count: number, total?: number): void;
  }

  /** Pure string builders: cards, suit symbols, stone counters. */
  let CardArt: CardArtApi;

  /* ------------------------------- sheet --------------------------------- */

  interface SheetUIApi {
    /** Wires pane switching and the mobile accordion. */
    init(root: HTMLElement | null): void;
    /** Opens one pane by name, the default pane when the name is empty. */
    select(root: HTMLElement | null, name: string | null | undefined): string | null | undefined;
    current(root: HTMLElement): string | null | undefined;
    default(root: HTMLElement): string | null | undefined;
  }

  /** The one-open-pane state of the rules, options and room windows. */
  let SheetUI: SheetUIApi;

  /* ------------------------------ options -------------------------------- */

  /** Fields validated against their frozen string sets. */
  type OptionsField = "fontSize" | "cardSize" | "animationSpeed" | "aiLevel" | "variant";

  /** Persisted preferences; every stored string is frozen. */
  interface OptionsData {
    fontSize: string;
    cardSize: string;
    animations: boolean;
    animationSpeed: string;
    aiLevel: AiLevel;
    variant: Variant;
    matchTarget: number;
    handOrder: "left" | "right";
    sound: boolean;
    soundVolume: number;
    coach: boolean;
    seed: number | null;
  }

  interface OptionsApi {
    /** Is `value` one of the frozen strings accepted for that option? */
    accepts(field: OptionsField, value: unknown): boolean;
    defaults(): OptionsData;
    /** Saved preferences merged over the defaults; anything invalid is ignored. */
    read(): OptionsData;
    save(options: OptionsData): void;
    /** Mirrors the preferences into the attributes the stylesheet reads. */
    applyDocument(options: OptionsData): void;
    animationTime(options: OptionsData): number;
  }

  /** Defaults, reading, saving and applying of `guinote.options`. */
  let Options: OptionsApi;

  /* ------------------------------- sound --------------------------------- */

  /** One WebAudio tone: frequency, duration and envelope controls. */
  interface ToneOptions {
    freq: number;
    dur: number;
    type?: OscillatorType;
    /** Peak scale relative to the palette level. */
    rel?: number;
    delay?: number;
    glideTo?: number;
    glideTime?: number;
  }

  /** One filtered noise burst. */
  interface BurstOptions {
    dur: number;
    rel?: number;
    band?: number;
    q?: number;
    delay?: number;
    attack?: number;
  }

  /** Every cue is synthesized: no files, no dependencies. */
  class Sound {
    constructor();
    /** Only a user gesture may create the AudioContext. */
    setEnabled(on: boolean): void;
    /** User volume 0-100, as stored in the options. */
    setVolume(value: number): void;
    ensure(): AudioContext | null;
    tone(options: ToneOptions): void;
    burst(options: BurstOptions): void;
    play(name: string): void;
    /** Auditions a card, a won trick and a cante at the current volume. */
    playTest(): void;
  }

  /* ------------------------------ renderer ------------------------------- */

  /** Pacing of the renderer's own timeouts (Renderer.TIMING). */
  interface RendererTiming {
    modalFocus: number;
    resultFocus: number;
    playedFlash: number;
    cardShake: number;
    toast: number;
    trickToast: number;
  }

  /** The confirm dialog: labels and the only callback it keeps. */
  interface ConfirmOptions {
    title?: string;
    text?: string;
    okLabel?: string;
    danger?: boolean;
    onOk?: () => void;
  }

  /** Buttons the result screen can show, each with its own handler. */
  interface ResultHandlers {
    newMatch?: () => void;
    close?: () => void;
    next?: () => void;
    /* The screen dispatches on data-action strings it has not enumerated. */
    [action: string]: (() => void) | undefined;
  }

  /*
   * Cached DOM handles. Non-null entries are dereferenced without a guard
   * and exist in index.html (the layout suite pins every one); nullable
   * entries are null-checked at each use, filled after buildBase paints
   * them, or handed to helpers that accept null.
   */
  interface RendererElements {
    humanBar: HTMLElement;
    humanHand: HTMLElement;
    handTools: HTMLElement;
    humanHint: HTMLElement | null;
    humanCountNum: HTMLElement | null;
    stockArea: HTMLElement;
    statusBanner: HTMLElement;
    statusMain: HTMLElement;
    statusSub: HTMLElement;
    statusSr: HTMLElement | null;
    trickArea: HTMLElement;
    toast: HTMLElement;
    stonesUs: HTMLElement | null;
    stonesThem: HTMLElement | null;
    stonesTarget: HTMLElement | null;
    matchUs: HTMLElement;
    matchThem: HTMLElement;
    handUs: HTMLElement;
    handThem: HTMLElement;
    sidebarTrump: HTMLElement;
    trumpName: HTMLElement;
    phaseText: HTMLElement;
    phaseChip: HTMLElement;
    tableMeta: HTMLElement;
    handNoChip: HTMLElement;
    trickCountChip: HTMLElement;
    scoreboard: HTMLElement;
    history: HTMLElement;
    log: HTMLElement;
    seedValue: HTMLElement | null;
    coachPanel: HTMLElement | null;
    felt: HTMLElement | null;
    coachToggle: HTMLElement | null;
    coachHeadline: HTMLElement;
    coachReasons: HTMLElement;
    overlayConfirm: HTMLElement;
    confirmTitle: HTMLElement;
    confirmText: HTMLElement;
    confirmOk: HTMLElement;
    confirmCancel: HTMLElement;
    overlayResult: HTMLElement;
    resultEyebrow: HTMLElement;
    resultTitle: HTMLElement;
    resultSub: HTMLElement;
    resultScore: HTMLElement;
    resultScoreLabel: HTMLElement;
    resultStones: HTMLElement;
    resultActions: HTMLElement;
    autoNext: HTMLElement;
    autoNextText: HTMLElement;
    confetti: HTMLElement;
    overlayRules: HTMLElement;
    rulesModal: HTMLElement | null;
    rulesCloseTop: HTMLElement;
    overlayOptions: HTMLElement;
    optionsModal: HTMLElement | null;
    optionsCloseTop: HTMLElement;
    /* Filled by buildBase from the markup it paints itself. */
    scoreboardStonesUs: HTMLElement | null;
    scoreboardStonesThem: HTMLElement | null;
    scoreboardPointsUs: HTMLElement;
    scoreboardPointsThem: HTMLElement;
    totalUs: HTMLElement;
    totalThem: HTMLElement;
    scoreboardTarget: HTMLElement | null;
  }

  /**
   * Draws the table. The class lives in ui/renderer.ts; ui/renderer-*.ts
   * add the part methods to this prototype when those files load.
   */
  class Renderer {
    constructor(game: Game);
    game: Game;
    animations: boolean;
    animTime: number;
    onCardClick: ((cardId: string, button: HTMLElement) => void) | null;
    onRename: ((playerId: number, name: string) => void) | null;
    trickEls: Map<number, HTMLElement>;
    handSig: string;
    toolsSig: string;
    handOrder: "left" | "right";
    prevHandIds: Set<string>;
    historySig: string;
    logSig: string;
    stockSig: string;
    trumpPanelSig: string;
    resultHandlers: Partial<Record<string, () => void>> | null;
    resultIsMatch: boolean;
    confirmCallback: (() => void) | null;
    lastFocus: HTMLElement | null;
    toastTimer: TimerHandle | null;
    onlineAfk: boolean[] | null;
    onlineOffline: boolean;
    onlineTurnSeconds: number | null;
    /** Every index.html id the renderer paints through. */
    el: RendererElements;
    trickCenter: HTMLElement | null;

    render(game: Game): void;
    setAnimations(on: boolean, animTime?: number): void;
    reset(): void;
    /** Forces the log to repaint on the next call to renderLog. */
    invalidateLog(): void;
    overlayOpen(): boolean;
    activeOverlay(): HTMLElement | null;
    /** Keeps Tab and Shift+Tab inside the open dialog. */
    trapFocus(event: KeyboardEvent): void;

    /* Table part (ui/renderer-table.ts). */
    /** Repaints names and initials without touching the rest of the table. */
    renderNames(): void;
    /** Turns the clicked name into a text field; saves on confirm. */
    editName(playerId: number): void;
    isActive(player: Player): boolean;
    renderSeats(game: Game): void;
    updateSeatCount(player: Player, pod: HTMLElement): void;
    renderOpponentStatus(player: Player, game: Game, active: boolean): void;
    opponentStatusText(player: Player, game: Game, active: boolean): string;
    renderHumanHint(player: Player, game: Game, active: boolean): void;
    humanHintHTML(player: Player, game: Game, active: boolean): string;
    updateFan(player: Player): void;
    renderHand(game: Game): void;
    renderHandTools(game: Game): void;
    /** Human preference: trumps on the left or on the right. */
    setHandOrder(order: string): void;
    /** Returns focus to the hand after repainting it, without scroll jumps. */
    restoreHandFocus(cardId: string): void;
    clearTrickEls(): void;
    renderTrick(game: Game): void;
    renderStock(game: Game): void;
    renderScore(game: Game): void;
    /** Room-only status: a lost socket and the AFK seat the AI will cover. */
    setOnlineStatus(afk: boolean[] | null, remainingMs?: number | null, offline?: boolean): void;
    onlineCountdown(): string;
    renderStatus(game: Game): void;
    flashSeat(playerId: number | undefined): void;
    shakeCard(cardId: string): void;

    /* Panels part (ui/renderer-panels.ts). */
    renderSidebar(game: Game): void;
    renderHistory(game: Game): void;
    renderLog(game: Game): void;
    setCoachVisible(on: boolean): void;
    setCoachCollapsed(collapsed: boolean): void;
    showCoach(advice: CoachAdvice | null): void;
    clearCoach(): void;

    /* Overlays part (ui/renderer-overlays.ts). */
    showToast(main: string, sub: string, tone?: string, duration?: number): void;
    toastTrick(info: TrickResult): void;
    hideToast(): void;
    openOverlay(overlay: HTMLElement, focusTarget?: HTMLElement | null): void;
    closeOverlay(overlay: HTMLElement): void;
    openConfirm(options: ConfirmOptions): void;
    closeConfirm(): void;
    openRules(): void;
    closeRules(): void;
    openOptions(): void;
    closeOptions(): void;
    showResult(summary: HandSummary, isMatch: boolean, handlers?: ResultHandlers | null): void;
    hideResult(): void;
    /** Builds the confetti with CSSOM: the page allows no inline style. */
    makeConfetti(): DocumentFragment;

    static TIMING: RendererTiming;
  }

  /* --------------------------------- ui ---------------------------------- */

  /** Pacing of the automatic turns (UI.TIMING). */
  interface UiTiming {
    overlayPoll: number;
    aiDelayMin: number;
    aiDelaySpread: number;
    aiDelayFloor: number;
    trickPause: number;
    trickPauseFloor: number;
    countdownSeconds: number;
  }

  /** The server view as ui-online receives it: AFK seats and the clock. */
  interface OnlineView extends ViewState {
    afk?: boolean[] | null;
    turnRemainingMs?: number | null;
  }

  /**
   * The table controller. The class lives in ui/ui.ts; ui-turns.ts adds the
   * match loop and ui-online.ts the server bridge to its prototype.
   */
  class UI {
    constructor();
    /* Table state. */
    names: Record<string, string>;
    game: Game;
    renderer: Renderer;
    mode: "local" | "online";
    lobby: Lobby;
    options: OptionsData;
    sound: Sound;
    /** Session-only fold state of the coach bar. */
    coachCollapsed: boolean;
    /** Stock level already seen, so its fall to zero can be heard once. */
    stockSeen: number;
    /* Turn loop bookkeeping. */
    runToken: number;
    busy: boolean;
    countdownTimer: TimerHandle | null;
    countdownValue: number;
    resultShown: boolean;
    awaitingHuman: boolean;
    /* Online bridge state. */
    onlineAfk: boolean[] | null;
    onlineOffline: boolean;
    turnDeadline: number | null;
    turnClock: TimerHandle | null;
    /* Drawer handles, bound once. */
    drawer: HTMLElement | null;
    drawerScrim: HTMLElement | null;
    panelButton: HTMLElement;
    panelClose: HTMLElement | null;

    boot(): void;
    /** Saves the match so it can be restored on reload. */
    persist(): void;
    bindControls(): void;
    bindDrawer(): void;
    drawerOpen(): boolean;
    /** Opens or closes the panel, moving focus with it. */
    setDrawer(open: boolean): void;
    toggleDrawer(): void;

    /* Match flow. */
    startMatch(): void;
    startNextHand(): void;
    abandonAndDeal(): void;
    /** Deals the same hand again, without touching the score. */
    replayHand(): void;
    /** Cancels the running loop and leaves the interface ready. */
    beginRound(): void;
    requestNewMatch(): void;
    requestNewHand(): void;
    requestReplayHand(): void;
    requestReset(): void;
    onRename(playerId: number, name: string): void;

    /* Options and accessibility. */
    applyOptions(): void;
    animationTime(): number;
    saveOptions(): void;
    setFontSize(value: string | undefined): void;
    setCardSize(value: string | undefined): void;
    setAnimations(value: boolean): void;
    setAnimationSpeed(value: string | undefined): void;
    setAiLevel(value: string | undefined): void;
    /** The variant applies when a new match starts, not mid-hand. */
    setVariant(value: string | undefined): void;
    /** Stones to win: applies when a new match starts, never mid-match. */
    setMatchTarget(value: string): void;
    setSound(value: boolean): void;
    /** Live volume 0-100: the pane slider and the topbar popover share it. */
    setSoundVolume(value: number | string): void;
    /** Remembers the stock level after a deal or a restore, without a cue. */
    syncStockSeen(): void;
    /** The arrastre begins when the stock empties; announce it once. */
    cueArrastre(): void;
    soundPopOpen(): boolean;
    setSoundPop(open: boolean): void;
    toggleSoundPop(): void;
    setCoach(value: boolean): void;
    /** Folds or unfolds the coach bar; only lives as long as the session. */
    toggleCoach(): void;
    /** Flips the hand's trumps, immediately and permanently. */
    setHandOrder(value: string): void;

    /* Classic variant actions from the hand tools. */
    /** Manual cante from the human: 40 or 20 while holding the pair. */
    declarePair(points: number, suit: string | undefined): void;
    /** Optional seven of trump: swap it for the face-up card. */
    exchangeSeven(): void;
    passExchange(): void;
    passCante(): void;
    resetOptions(): void;

    /* Table names. */
    renameSeat(playerId: number, name: string): void;
    /** The rules text quotes the names that are actually on the table. */
    renderRuleNames(): void;
    resetNames(): void;
    /** The seed accepts digits; empty or with no numbers means random. */
    setSeed(value: string): void;
    syncOptions(): void;
    syncButtons(): void;
    /** The human's card click; `button` is the painted card. */
    onCardClick(cardId: string, button: HTMLElement | null): void;

    /* Match loop, added by ui-turns.ts when it loads. */
    /** Plays the automatic turns until a human must act or the hand closes. */
    advance(): Promise<void>;
    /** Delay before an automatic step; the exchange and the cante are instant. */
    paceFor(step: Extract<RunnerStep, { kind: "auto" }>, phase: Phase): number;
    sleep(ms: number): Promise<void>;
    showHandResult(summary: HandSummary): void;
    startCountdown(): void;
    stopCountdown(): void;

    /* Online bridge, added by ui-online.js when it loads. */
    defaultNick(): string;
    notify(title: string, text: string, tone?: string, ms?: number): void;
    lobbyStatus(text: string): void;
    /** Socket state from the lobby: the table warns instead of freezing. */
    setOnlineConnection(connected: boolean): void;
    /** Ticks the AFK countdown the server sends with every state. */
    syncOnlineClock(remainingMs: number | null | undefined): void;
    stopOnlineClock(): void;
    /** The server sends my seat's view; here the match is rebuilt from it. */
    onOnlineState(view: OnlineView): void;
    leaveOnline(): void;

    static TIMING: UiTiming;
  }

  /** The live interface instance, created once at boot. */
  let app: UI;

  /* --------------------------------- net ---------------------------------- */

  /*
   * The transport dispatches one parsed server message per call; the
   * lobby is its only consumer, so the handler names are fixed here.
   */
  interface NetHandlers {
    open?(payload: unknown): void;
    message?(payload: unknown): void;
    close?(payload: unknown): void;
    giveup?(payload: unknown): void;
  }

  /** WebSocket transport for online mode; the waiting room drives it. */
  class Net {
    constructor(handlers?: NetHandlers);
    handlers: NetHandlers;
    /** ws:// or wss:// endpoint; null when the page is not served over http(s). */
    url: string | null;
    socket: WebSocket | null;
    closed: boolean;
    retries: number;
    timer: TimerHandle | null;
    /** Seat, room code and reconnection token of this connection. */
    seat: number | null;
    code: string | null;
    token: string | null;
    available(): boolean;
    /** Dispatches one parsed server message to its handler, if any. */
    emit(type: keyof NetHandlers, payload?: unknown): void;
    /** Opens the socket; false when no server can be reached from this page. */
    open(): boolean;
    /** Serializes and sends; false when the socket is not open. */
    send(message: unknown): boolean;
    close(): void;
    /** Server-side URL: true when the page is served over http(s). */
    static canConnect(): boolean;
  }

  /** One seat of the waiting room, as the server snapshots it. */
  interface LobbySeat {
    seat: number;
    label: string;
    team: number;
    free: boolean;
    nick: string;
    ready: boolean;
    connected: boolean;
    isHost: boolean;
  }

  /*
   * The room the server broadcasts. `you` and `hostSeat` are null while
   * the viewer holds no seat; `status` moves on to playing/finished.
   */
  interface LobbyRoom {
    code: string;
    link: string;
    status: "waiting" | "playing" | "finished";
    hostSeat: number | null;
    you: number | null;
    variant: Variant;
    matchTarget: number;
    seats: LobbySeat[];
  }

  /** The waiting room: the table only opens it and steers it through. */
  class Lobby {
    constructor(app: UI);
    /** The room this connection is in; null before joining and after leaving. */
    room: LobbyRoom | null;
    show(): void;
    connect(code: string, auto?: boolean): void;
    /** Sends a message; false when the room is not reachable. */
    send(message: unknown): boolean;
  }
}

/* The IIFE registry bootstrap: window.Guinote fills up one IIFE at a time. */
interface Window {
  Guinote: typeof Guinote;
}
