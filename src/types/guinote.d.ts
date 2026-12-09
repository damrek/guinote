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
  /** Deterministic rng factory: the same seed gives the same sequence. */
  function mulberry32(seed: number): () => number;
  /** Mixes a seed with the hand number: every hand gets its own deal. */
  function mixSeed(seed: number, handNumber: number): number;
}

/* The IIFE registry bootstrap: window.Guinote fills up one IIFE at a time. */
interface Window {
  Guinote: typeof Guinote;
}
