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

  const RANK_BY_VALUE = RANKS.reduce((acc, r) => {
    acc[r.rank] = r;
    return acc;
  }, {});

  const TEAM_NAMES = ["Nosotros", "Rivales"];
  const TEAM_TAGS = ["Pareja A", "Pareja B"];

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
      const deck = cards || Deck.create();
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = deck[i];
        deck[i] = deck[j];
        deck[j] = tmp;
      }
      return deck;
    }

    static cardById(id) {
      const parts = String(id).split("-");
      const rank = RANK_BY_VALUE[Number(parts[1])];
      if (!parts[0] || !rank || !SUITS[parts[0]]) return null;
      return new Card(parts[0], rank);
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
      this.partnerId = (this.id + 2) % 4;

      this.hand = [];
      this.won = [];
      this.tricksWon = 0;
      this.pointsWon = 0;
      this.voids = new Set();           // palos de los que se sabe que está vacío
    }

    get teamName() {
      return TEAM_NAMES[this.team];
    }
  }

  G.SUITS = SUITS;
  G.SUIT_ORDER = SUIT_ORDER;
  G.RANKS = RANKS;
  G.RANK_BY_VALUE = RANK_BY_VALUE;
  G.TEAM_NAMES = TEAM_NAMES;
  G.TEAM_TAGS = TEAM_TAGS;
  G.Card = Card;
  G.Deck = Deck;
  G.FULL_DECK = FULL_DECK;
  G.Player = Player;
})(window.Guinote = window.Guinote || {});
