/* ==========================================================================
   cartas.js · Baraja española de 40 cartas, cartas y jugadores
   ========================================================================== */
(function (G) {
  "use strict";

  /* Los cuatro palos. El color se usa tanto en la mesa como en los naipes. */
  const SUITS = {
    oros:    { name: "Oros",    color: "#a97a12", dark: "#7c5708" },
    copas:   { name: "Copas",   color: "#a9292f", dark: "#7a171c" },
    espadas: { name: "Espadas", color: "#28518b", dark: "#183764" },
    bastos:  { name: "Bastos",  color: "#3f6d35", dark: "#2b4d23" }
  };

  /* Orden visual de los palos en la mano. */
  const SUIT_ORDER = ["oros", "copas", "espadas", "bastos"];

  /* Diez cartas por palo. La fuerza va de 9 (As) a 0 (Dos). */
  const RANKS = [
    { rank: 1,  label: "1",  name: "As",      value: 11, power: 9 },
    { rank: 2,  label: "2",  name: "Dos",     value: 0,  power: 0 },
    { rank: 3,  label: "3",  name: "Tres",    value: 10, power: 8 },
    { rank: 4,  label: "4",  name: "Cuatro",  value: 0,  power: 1 },
    { rank: 5,  label: "5",  name: "Cinco",   value: 0,  power: 2 },
    { rank: 6,  label: "6",  name: "Seis",    value: 0,  power: 3 },
    { rank: 7,  label: "7",  name: "Siete",   value: 0,  power: 4 },
    { rank: 10, label: "10", name: "Sota",    value: 2,  power: 5 },
    { rank: 11, label: "11", name: "Caballo", value: 3,  power: 6 },
    { rank: 12, label: "12", name: "Rey",     value: 4,  power: 7 }
  ];

  /* Índice por número de carta (1, 2, 3 … 12) para reconstruir naipes por id. */
  const RANK_BY_NUMBER = RANKS.reduce((acc, rank) => {
    acc[rank.rank] = rank;
    return acc;
  }, {});

  const TEAM_NAMES = ["Nosotros", "Rivales"];
  const TEAM_TAGS = ["Pareja A", "Pareja B"];
  const PLAYER_COUNT = 4;

  class Card {
    constructor(suit, rankData) {
      this.suit = suit;
      this.rank = rankData.rank;
      this.label = rankData.label;
      this.name = rankData.name;
      this.value = rankData.value;
      this.power = rankData.power;
      this.id = suit + "-" + rankData.rank;
    }

    get suitName() {
      return SUITS[this.suit].name;
    }

    get fullName() {
      return this.name + " de " + this.suit;
    }

    get isFigure() {
      return this.rank >= 10;
    }

    toString() {
      return this.fullName;
    }
  }

  /* Generador determinista (mulberry32): la misma semilla da la misma secuencia. */
  function mulberry32(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Mezcla una semilla con el número de mano: cada mano tiene su propio reparto. */
  function mixSeed(seed, handNumber) {
    return (seed ^ Math.imul(handNumber, 0x9E3779B1)) >>> 0;
  }

  /* Baraja completa. Cada llamada crea instancias nuevas (40 cartas únicas). */
  class Deck {
    static create() {
      const cards = [];
      for (const suit of SUIT_ORDER) {
        for (const rank of RANKS) {
          cards.push(new Card(suit, rank));
        }
      }
      return cards;
    }

    static shuffle(cards, rng = Math.random) {
      const deck = (cards || Deck.create()).slice();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      return deck;
    }

    static cardById(id) {
      const [suit, rawRank] = String(id).split("-");
      const rank = RANK_BY_NUMBER[Number(rawRank)];
      if (!suit || !rank || !SUITS[suit]) return null;
      return new Card(suit, rank);
    }
  }

  /* Una baraja de referencia, inmutable, útil para contar cartas no vistas. */
  const FULL_DECK = Deck.create();

  class Player {
    constructor(config) {
      this.id = config.id;
      this.name = config.name;
      this.seat = config.seat;          // bottom | left | top | right
      this.team = config.team;          // 0 = nosotros, 1 = rivales
      this.isHuman = !!config.isHuman;
      this.initial = config.initial;
      this.aiLevel = config.aiLevel || "normal";   // facil | normal | experto
      this.partnerId = (this.id + 2) % PLAYER_COUNT;

      this.hand = [];
      this.voids = new Set();           // palos de los que se sabe que está vacío
    }

    get teamName() {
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
})(window.Guinote = window.Guinote || {});
