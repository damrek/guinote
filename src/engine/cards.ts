/* ==========================================================================
   cards.ts · Spanish 40-card deck, cards and players
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  /* The four suits. The color is used both on the table and on the cards. */
  const SUITS = {
    oros: { name: "Oros", color: "#a97a12", dark: "#7c5708" },
    copas: { name: "Copas", color: "#a9292f", dark: "#7a171c" },
    espadas: { name: "Espadas", color: "#28518b", dark: "#183764" },
    bastos: { name: "Bastos", color: "#3f6d35", dark: "#2b4d23" },
  };

  /* Visual order of the suits in the hand. */
  const SUIT_ORDER: Guinote.Suit[] = ["oros", "copas", "espadas", "bastos"];

  /* Ten cards per suit. Strength runs from 9 (Ace) to 0 (Two). */
  const RANKS = [
    { rank: 1, label: "1", name: "As", value: 11, power: 9 },
    { rank: 2, label: "2", name: "Dos", value: 0, power: 0 },
    { rank: 3, label: "3", name: "Tres", value: 10, power: 8 },
    { rank: 4, label: "4", name: "Cuatro", value: 0, power: 1 },
    { rank: 5, label: "5", name: "Cinco", value: 0, power: 2 },
    { rank: 6, label: "6", name: "Seis", value: 0, power: 3 },
    { rank: 7, label: "7", name: "Siete", value: 0, power: 4 },
    { rank: 10, label: "10", name: "Sota", value: 2, power: 5 },
    { rank: 11, label: "11", name: "Caballo", value: 3, power: 6 },
    { rank: 12, label: "12", name: "Rey", value: 4, power: 7 },
  ];

  /* Index by card number (1, 2, 3 … 12) to rebuild cards from an id. */
  const RANK_BY_NUMBER = RANKS.reduce<Record<number, Guinote.RankData>>((acc, rank) => {
    acc[rank.rank] = rank;
    return acc;
  }, {});

  const TEAM_NAMES = ["Nosotros", "Rivales"];
  const TEAM_TAGS = ["Pareja A", "Pareja B"];
  const PLAYER_COUNT = 4;

  class Card {
    /* Identity is fixed at construction. Declared, so nothing is emitted. */
    declare suit: Guinote.Suit;
    declare rank: number;
    declare label: string;
    declare name: string;
    declare value: number;
    declare power: number;
    declare id: string;

    constructor(suit: Guinote.Suit, rankData: Guinote.RankData) {
      this.suit = suit;
      this.rank = rankData.rank;
      this.label = rankData.label;
      this.name = rankData.name;
      this.value = rankData.value;
      this.power = rankData.power;
      this.id = suit + "-" + rankData.rank;
    }

    get suitName(): string {
      return SUITS[this.suit].name;
    }

    get fullName(): string {
      return this.name + " de " + this.suit;
    }

    get isFigure(): boolean {
      return this.rank >= 10;
    }

    toString(): string {
      return this.fullName;
    }
  }

  /* Deterministic generator (mulberry32): the same seed gives the same sequence. */
  function mulberry32(seed: number): () => number {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Mixes a seed with the hand number: every hand gets its own deal. */
  function mixSeed(seed: number, handNumber: number): number {
    return (seed ^ Math.imul(handNumber, 0x9e3779b1)) >>> 0;
  }

  /* Full deck. Every call creates fresh instances (40 unique cards). */
  class Deck {
    static create(): Guinote.Card[] {
      const cards: Guinote.Card[] = [];
      for (const suit of SUIT_ORDER) {
        for (const rank of RANKS) {
          cards.push(new Card(suit, rank));
        }
      }
      return cards;
    }

    static shuffle(cards: Guinote.Card[] | null, rng: () => number = Math.random) {
      const deck = (cards || Deck.create()).slice();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      return deck;
    }

    static cardById(id: string): Guinote.Card | null {
      const [suit, rawRank] = String(id).split("-");
      const rank = RANK_BY_NUMBER[Number(rawRank)];
      if (!suit || !rank || !SUITS[suit as Guinote.Suit]) return null;
      return new Card(suit as Guinote.Suit, rank);
    }
  }

  /* An immutable reference deck, useful for counting unseen cards. */
  const FULL_DECK = Deck.create();

  class Player {
    /* Identity plus the play state (hand and voids fill during play).
       Declared, so nothing is emitted for any of them. */
    declare id: number;
    declare name: string;
    declare seat: Guinote.Seat;
    declare team: number;
    declare isHuman: boolean;
    declare initial: string;
    declare aiLevel: Guinote.AiLevel;
    declare partnerId: number;
    declare hand: Guinote.Card[];
    declare voids: Set<Guinote.Suit>;

    constructor(config: Guinote.PlayerConfig) {
      this.id = config.id;
      this.name = config.name;
      this.seat = config.seat; // bottom | left | top | right
      this.team = config.team; // 0 = our team, 1 = rivals
      this.isHuman = !!config.isHuman;
      this.initial = config.initial;
      this.aiLevel = config.aiLevel || "normal"; // facil | normal | experto
      this.partnerId = (this.id + 2) % PLAYER_COUNT;

      this.hand = [];
      this.voids = new Set(); // suits the player is known to be out of
    }

    get teamName(): string {
      return TEAM_NAMES[this.team];
    }
  }

  G.SUITS = SUITS;
  G.SUIT_ORDER = SUIT_ORDER;
  G.RANKS = RANKS;
  G.RANK_BY_NUMBER = RANK_BY_NUMBER;
  G.TEAM_NAMES = TEAM_NAMES;
  G.TEAM_TAGS = TEAM_TAGS;
  G.Card = Card;
  G.Deck = Deck;
  G.mulberry32 = mulberry32;
  G.mixSeed = mixSeed;
  G.FULL_DECK = FULL_DECK;
  G.Player = Player;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
