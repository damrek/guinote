/* ==========================================================================
   ai.js · Inteligencia artificial de los tres jugadores automáticos
   ==========================================================================
   La IA SOLO utiliza información pública o propia:
     · sus cartas,
     · la carta de triunfo descubierta y quién la robó,
     · todas las cartas jugadas,
     · el tamaño de las manos y del mazo,
     · los palos de los que un jugador ha demostrado estar vacío
       (solo se deduce en la fase de arrastre, donde es obligatorio asistir).
   Nunca lee las manos de los demás jugadores ni el contenido oculto del mazo.
   ========================================================================== */
(function (G) {
  "use strict";

  const Rules = G.Rules;
  const LAST_TRICK_BONUS = G.Scoring.LAST_TRICK_BONUS;

  /* Ruido mínimo en la puntuación: evita jugadas idénticas y hace la mesa menos robótica. */
  const DECISION_NOISE = 0.11;

  /* Con 4 cartas en el mazo se reparte la última baza de la fase libre. */
  const LAST_FREE_PHASE_DRAW = 4;

  /* Nivel experto: manos muestreadas por decisión y techo de jugadas simuladas. */
  const MC_SAMPLES = 6;
  const MC_ROLLOUT_LIMIT = 120;

  /**
   * Copia profunda mínima de la partida para simular sin tocar la real.
   * Reutiliza el prototipo de Game, así que las consultas y playCard siguen
   * funcionando igual que en la mesa.
   */
  function cloneGame(source) {
    const copy = Object.create(G.Game.prototype);
    copy.rng = source.rng;
    copy.seedMode = source.seedMode;
    copy.seed = source.seed;
    copy.seedFixed = source.seedFixed;
    copy.matchTarget = source.matchTarget;
    copy.variant = source.variant;
    copy.ai = source.ai;
    copy.dealer = source.dealer;
    copy.handNumber = source.handNumber;
    copy.stones = source.stones.slice();
    copy.handsWon = source.handsWon.slice();
    copy.totalPoints = source.totalPoints.slice();
    copy.matchOver = source.matchOver;
    copy.phase = source.phase;
    copy.stock = source.stock.slice();
    copy.trumpCard = source.trumpCard;
    copy.trumpSuit = source.trumpSuit;
    copy.trumpCardDrawn = source.trumpCardDrawn;
    copy.trumpCardDrawnBy = source.trumpCardDrawnBy;
    copy.arrastreAnnounced = source.arrastreAnnounced;
    copy.trick = source.trick.map((play) => ({ playerId: play.playerId, card: play.card }));
    copy.trickWinner = source.trickWinner;
    copy.turn = source.turn;
    copy.tricksPlayed = source.tricksPlayed;
    copy.handPoints = source.handPoints.slice();
    copy.cantePoints = (source.cantePoints || [0, 0]).slice();
    copy.sungCantes = (source.sungCantes || [[], []]).map((list) => list.slice());
    copy.lastTrickWinner = source.lastTrickWinner;
    copy.lastTrickTeam = source.lastTrickTeam;
    copy.history = [];
    copy.played = source.played.slice();
    copy.lastPlay = source.lastPlay;
    copy.playSeq = source.playSeq;
    copy.log = [];
    copy.logSeq = 0;
    copy.lastHand = null;
    copy.players = source.players.map((player) => {
      const copyPlayer = Object.create(G.Player.prototype);
      copyPlayer.id = player.id;
      copyPlayer.name = player.name;
      copyPlayer.seat = player.seat;
      copyPlayer.team = player.team;
      copyPlayer.isHuman = false;
      copyPlayer.initial = player.initial;
      copyPlayer.partnerId = player.partnerId;
      copyPlayer.hand = player.hand.slice();
      copyPlayer.voids = new Set(player.voids);
      copyPlayer.aiLevel = player.aiLevel;
      return copyPlayer;
    });
    copy.addLog = function () {};
    return copy;
  }

  function shuffleInPlace(array, rng) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  /**
   * Política rápida para las simulaciones: suelta fuerza y puntos, y evita
   * salir de triunfo. La misma para todos los candidatos, así que comparar
   * medias sigue siendo válido aunque no sea óptima.
   */
  function fastPolicy(game, player) {
    const legal = Rules.legalCards(game, player);
    if (legal.length === 1) return legal[0];
    const leading = game.trick.length === 0;
    const trump = game.trumpSuit;
    let best = legal[0];
    let bestScore = Infinity;
    for (const card of legal) {
      let score = card.power + card.value * 0.6;
      if (leading && card.suit === trump) score += 8;
      if (score < bestScore) {
        bestScore = score;
        best = card;
      }
    }
    return best;
  }

  /** Termina la mano simulada y devuelve los puntos de cada pareja. */
  function rolloutHand(game) {
    let guard = 0;
    while (guard++ < MC_ROLLOUT_LIMIT) {
      if (game.phase === "playing") {
        const player = game.currentPlayer;
        const card = fastPolicy(game, player);
        const result = game.playCard(player.id, card.id);
        if (!result.ok) break;
      } else if (game.phase === "trickEnd") {
        game.completeTrick();
      } else {
        break;
      }
    }
    return game.handPoints;
  }

  /**
   * Probabilidad de que una mano de `handSize` cartas, extraída de `N` cartas
   * no vistas, contenga al menos una de las `bad` cartas que nos interesan.
   * Distribución hipergeométrica.
   */
  function atLeastOne(N, bad, handSize) {
    if (bad <= 0 || handSize <= 0 || N <= 0) return 0;
    if (bad >= N) return 1;
    let none = 1;
    for (let i = 0; i < handSize; i++) {
      const numerator = N - bad - i;
      const denominator = N - i;
      if (numerator <= 0) return 1;
      none *= numerator / denominator;
    }
    return Math.max(0, Math.min(1, 1 - none));
  }

  class AI {
    constructor(game) {
      this.game = game;
      this.rng = game.rng || Math.random;
    }

    /** Elige una carta legal. Es el único punto de entrada. */
    choose(player) {
      const legal = Rules.legalCards(this.game, player);
      if (legal.length === 0) {
        throw new Error("La IA no tiene jugadas legales: estado inconsistente.");
      }
      if (legal.length === 1) return legal[0];

      const level = player.aiLevel || "normal";
      if (level === "experto") {
        const pick = this.chooseMonteCarlo(legal, player);
        if (pick) return pick;
      }
      if (level === "facil") return this.chooseEasy(legal, player);
      return this.chooseNormal(legal, player);
    }

    /** Cartas legales ordenadas por la evaluación heurística, sin ruido ni azar. */
    rankCards(player) {
      const legal = Rules.legalCards(this.game, player);
      if (legal.length === 0) return [];
      const ctx = this.makeContext(player);
      return legal
        .map((card) => ({ card, score: this.evaluate(card, ctx) }))
        .sort((a, b) => b.score - a.score);
    }

    /** Nivel normal: evaluación heurística con un poco de ruido. */
    chooseNormal(legal, player) {
      const ctx = this.makeContext(player);
      let best = legal[0];
      let bestScore = -Infinity;

      for (const card of legal) {
        const score = this.evaluate(card, ctx) + this.rng() * DECISION_NOISE;
        if (score > bestScore) {
          bestScore = score;
          best = card;
        }
      }
      return best;
    }

    /** Nivel fácil: a veces juega al azar y el resto con mucho ruido. */
    chooseEasy(legal, player) {
      if (this.rng() < 0.45) {
        return legal[Math.floor(this.rng() * legal.length)];
      }
      const ctx = this.makeContext(player);
      let best = legal[0];
      let bestScore = -Infinity;

      for (const card of legal) {
        const score = this.evaluate(card, ctx) + this.rng() * DECISION_NOISE * 4;
        if (score > bestScore) {
          bestScore = score;
          best = card;
        }
      }
      return best;
    }

    /**
     * Nivel experto: media de varias manos muestreadas del mazo no visto.
     * Cada muestra reparte las cartas ocultas respetando tamaños de mano y
     * palos conocidos como vacíos; después juega la carta candidata y termina
     * la mano con la política rápida.
     */
    chooseMonteCarlo(legal, player) {
      const worlds = [];
      for (let i = 0; i < MC_SAMPLES; i++) worlds.push(this.sampleWorld(player));

      let best = null;
      let bestScore = -Infinity;

      for (const card of legal) {
        let total = 0;
        for (const world of worlds) {
          const game = cloneGame(world);
          const result = game.playCard(player.id, card.id);
          if (!result.ok) {
            total -= 500;
            continue;
          }
          if (game.phase === "trickEnd") game.completeTrick();
          const points = rolloutHand(game);
          total += points[player.team] - points[1 - player.team];
        }
        if (total > bestScore) {
          bestScore = total;
          best = card;
        }
      }
      return best;
    }

    /**
     * Reparte las cartas no vistas entre las manos ajenas y el mazo, sin
     * mirar nunca las manos reales: solo sus tamaños y sus vacíos.
     */
    sampleWorld(player) {
      const world = cloneGame(this.game);
      const pool = shuffleInPlace(this.unseenCards(player).slice(), this.rng);

      for (const opponent of world.players) {
        if (opponent.id === player.id) continue;
        const size = opponent.hand.length;
        const hand = [];
        for (let i = 0; i < size && pool.length > 0; i++) {
          let pick = pool.findIndex((card) => !opponent.voids.has(card.suit));
          if (pick < 0) pick = 0;
          hand.push(pool.splice(pick, 1)[0]);
        }
        opponent.hand = hand;
      }
      world.stock = pool;
      return world;
    }

    /* ---------------------------------------------------------------------
       Contexto de la decisión
       --------------------------------------------------------------------- */
    makeContext(player) {
      const g = this.game;
      const trick = g.trick;
      const ledSuit = trick.length ? trick[0].card.suit : null;
      const best = trick.length ? Rules.bestPlay(trick, g.trumpSuit) : null;
      const bestPlayer = best ? g.players[best.playerId] : null;
      const partner = g.players[player.partnerId];
      const playedIds = new Set(trick.map((play) => play.playerId));
      const opponents = g.players.filter((p) => p.team !== player.team);

      return {
        g,
        player,
        partner,
        trick,
        ledSuit,
        best,
        bestPlayer,
        partnerWinning: !!(best && best.playerId === partner.id),
        opponentWinning: !!(best && bestPlayer && bestPlayer.team !== player.team),
        playedIds,
        opponents,
        opponentsBehind: opponents.filter((p) => !playedIds.has(p.id) && p.hand.length > 0),
        unseen: this.unseenCards(player),
        trickPoints: trick.reduce((sum, play) => sum + play.card.value, 0),
        stockRemaining: g.stockRemaining,
        arrastre: g.arrastre,
        isLastTrick: g.isLastTrick,
        lastToPlay: trick.length === 3,
        position: trick.length,
        myStones: g.stones[player.team],
        oppStones: g.stones[1 - player.team],
        myPoints: g.handPoints[player.team],
        oppPoints: g.handPoints[1 - player.team]
      };
    }

    /** Baraja menos las cartas propias, las jugadas y el triunfo aún en el mazo. */
    unseenCards(player) {
      const g = this.game;
      const seen = new Set();
      for (const card of player.hand) seen.add(card.id);
      for (const card of g.played) seen.add(card.id);
      if (!g.trumpCardDrawn && g.trumpCard) seen.add(g.trumpCard.id);
      return G.FULL_DECK.filter((card) => !seen.has(card.id));
    }

    /* ---------------------------------------------------------------------
       Riesgo: ¿puede algún rival que queda por jugar superar esta carta?
       --------------------------------------------------------------------- */
    threatAgainst(bestPlay, ctx, includeAll) {
      if (!bestPlay) return 0;
      const g = ctx.g;
      const bestCard = bestPlay.card;
      const led = ctx.ledSuit || bestCard.suit;
      const trump = g.trumpSuit;
      const unseenTotal = ctx.unseen.length;
      if (unseenTotal <= 0) return 0;

      let none = 1;

      for (const opp of ctx.opponents) {
        if (!includeAll && ctx.playedIds.has(opp.id)) continue;
        if (opp.hand.length <= 0) continue;

        // La carta de triunfo descubierta es información pública: si la robó
        // este rival, sabemos exactamente que la tiene.
        if (
          g.trumpCardDrawnBy === opp.id &&
          g.trumpCard &&
          Rules.beats(g.trumpCard, bestCard, led, trump)
        ) {
          return 1;
        }

        const available = this.countBeatersFor(opp, bestCard, led, trump, ctx);
        const probability = atLeastOne(unseenTotal, available, opp.hand.length);
        none *= 1 - probability;
      }

      return 1 - none;
    }

    /**
     * Número de cartas no vistas que este rival podría tener y que superarían
     * la carta que va ganando, respetando la obligación de asistir en arrastre.
     */
    countBeatersFor(opp, bestCard, ledSuit, trumpSuit, ctx) {
      const unseen = ctx.unseen;

      // En fase libre todo el mundo puede jugar cualquier carta.
      if (!ctx.arrastre) {
        return unseen.filter(
          (card) =>
            !opp.voids.has(card.suit) &&
            Rules.beats(card, bestCard, ledSuit, trumpSuit)
        ).length;
      }

      const bestIsTrump = bestCard.suit === trumpSuit;

      if (bestIsTrump) {
        if (ledSuit === trumpSuit) {
          if (opp.voids.has(trumpSuit)) return 0;
          return unseen.filter(
            (card) => card.suit === trumpSuit && card.power > bestCard.power
          ).length;
        }
        // Triunfo sobre un palo de salida que no es triunfo: solo puede
        // superarlo quien no tenga el palo de salida (y esté vacío de verdad).
        if (!opp.voids.has(ledSuit)) return 0;
        return unseen.filter(
          (card) => card.suit === trumpSuit && card.power > bestCard.power
        ).length;
      }

      if (opp.voids.has(ledSuit)) {
        return unseen.filter(
          (card) =>
            card.suit === trumpSuit &&
            Rules.beats(card, bestCard, ledSuit, trumpSuit)
        ).length;
      }

      return unseen.filter(
        (card) => card.suit === ledSuit && card.power > bestCard.power
      ).length;
    }

    isSuitBoss(card, ctx) {
      if (ctx.player.hand.some((c) => c.suit === card.suit && c.power > card.power)) {
        return false;
      }
      return !ctx.unseen.some((c) => c.suit === card.suit && c.power > card.power);
    }

    /* ---------------------------------------------------------------------
       Evaluación de la salida
       --------------------------------------------------------------------- */
    evaluateLead(card, ctx) {
      const g = ctx.g;
      const p = ctx.player;
      const trump = g.trumpSuit;
      const isTrump = card.suit === trump;
      const threat = this.threatAgainst(
        { playerId: p.id, card },
        ctx,
        true
      );
      const safety = 1 - threat;
      const boss = this.isSuitBoss(card, ctx);
      const suitCount = p.hand.filter((c) => c.suit === card.suit).length;
      const trumpsInHand = p.hand.filter((c) => c.suit === trump).length;

      let score = 0;

      if (!ctx.arrastre) {
        /* FASE LIBRE: soltar blancas, acortar palos, guardar triunfos. */
        if (isTrump) {
          score -= 1.05;
          if (trumpsInHand >= 4 && card.power <= 3) score += 0.25;
        } else {
          score += (9 - card.power) * 0.11;                  // bajas primero
          score += (5 - Math.min(5, suitCount)) * 0.16;      // palos cortos
          score += card.value === 0 ? 0.22 : -0.06 * card.value;
          if (boss && card.power >= 8) score += 0.45;        // As/Tres del palo
        }
        score += safety * 0.45;
        if (ctx.isLastTrick) score += safety * 3.6 + card.value * 0.08;
      } else {
        /* ARRASTRE: cobrar ganadores y arrastrar triunfos. */
        score += safety * 2.7;
        score += boss ? 0.85 : -0.15;
        if (card.value > 0) score += card.value * 0.055 * safety;

        if (isTrump) {
          if (trumpsInHand >= 3) score += 0.75;
          else if (trumpsInHand === 1) score -= 0.35;
          if (card.power >= 8) score += 0.25;
        }

        // No salir de un palo del que un rival ya ha demostrado estar vacío.
        for (const opp of ctx.opponents) {
          if (opp.voids.has(card.suit) && opp.hand.length > 0) {
            score -= 0.95;
          }
        }

        if (ctx.isLastTrick) score += safety * 3.4 + card.value * 0.08;
      }

      // No regalar un guiñote si la salida tiene pocas probabilidades.
      if (card.value >= 10 && safety < 0.3 && !ctx.isLastTrick) {
        score -= 0.85;
      }

      // Si va por delante en el tanteo, cuida algo más las cartas de puntos.
      if (ctx.myStones > ctx.oppStones && card.value >= 10) score -= 0.15;

      return score;
    }

    /* ---------------------------------------------------------------------
       Evaluación de una carta cuando ya hay baza
       --------------------------------------------------------------------- */
    evaluateFollow(card, ctx) {
      const g = ctx.g;
      const p = ctx.player;
      const after = ctx.trick.concat([{ playerId: p.id, card }]);
      const afterBest = Rules.bestPlay(after, g.trumpSuit);
      const afterBestPlayer = g.players[afterBest.playerId];
      const weWin = afterBestPlayer.team === p.team;
      const iWin = afterBest.playerId === p.id;
      const total = ctx.trickPoints + card.value + (ctx.isLastTrick ? LAST_TRICK_BONUS : 0);
      const threat = ctx.lastToPlay ? 0 : this.threatAgainst(afterBest, ctx);
      const secure = 1 - threat;

      let score = 0;

      if (weWin) {
        score += (iWin ? 2.5 : 1.6) * (0.35 + 0.65 * secure);
        score += total * 0.095 * secure + total * 0.035 * (1 - secure);
        if (ctx.opponentWinning) score += 0.95 * secure;
        if (ctx.isLastTrick) score += 2.4 * secure;
      } else {
        score -= total * 0.07;
        if (card.value > 0) score -= 0.32 + 0.055 * card.value;
        score += 0.2;
        if (!ctx.arrastre) {
          const n = p.hand.filter((c) => c.suit === card.suit).length;
          score += (5 - Math.min(5, n)) * 0.05;
        }
      }

      /* Cargar al compañero: si va ganando, soltar puntos es bueno. */
      if (ctx.partnerWinning && weWin) {
        const load = card.value * (ctx.lastToPlay ? 0.24 : 0.12);
        score += load * (ctx.lastToPlay ? 1 : 0.55 + 0.7 * secure);
        if (card.power < ctx.best.card.power) score += 0.14;
      }

      /* Pisar al compañero no aporta la baza a la pareja y gasta fuerza. */
      if (ctx.partnerWinning && iWin) {
        score -= 1.25 + card.power * 0.075;
        if (ctx.isLastTrick) score += 0.55;
      }

      /* Coste de gastar un triunfo. */
      if (card.suit === g.trumpSuit) {
        const trumps = p.hand.filter((c) => c.suit === g.trumpSuit).length;
        let cost = 0.52 + 0.09 * card.power;
        if (!ctx.arrastre) cost *= 1.15;
        if (trumps >= 4) cost *= 0.7;
        if (!weWin) cost *= 1.55;
        if (weWin && total < 9 && !ctx.isLastTrick) cost += 0.75;
        if (ctx.isLastTrick) cost *= 0.45;
        score -= cost;
      }

      /* Gastar un guiñote sin ganar es especialmente malo. */
      if (card.value >= 10) {
        if (!weWin) score -= 0.85;
        else score -= 0.12;
      }

      if (!weWin) score += (9 - card.power) * 0.055;

      /* No regalar puntos si se pierde y se es el último en jugar. */
      if (!weWin && ctx.lastToPlay) score -= card.value * 0.055;

      /* La última baza vale 10 puntos extra. */
      if (ctx.isLastTrick) {
        if (iWin) score += 3.2;
        else if (weWin) score += 1.3;
        else score -= 1.1;
      }

      /*
       * La última baza de la fase libre: ganarla obliga a robar primero y
       * deja el triunfo descubierto para el último que roba. Suele interesar
       * no matar salvo que la baza tenga muchos puntos.
       */
      if (g.stockRemaining === LAST_FREE_PHASE_DRAW && weWin && !ctx.isLastTrick) {
        score -= 1.15;
      }

      /* Si soy el último y mi pareja gana, cargar el máximo de puntos. */
      if (ctx.lastToPlay && ctx.partnerWinning) {
        score += card.value * 0.16;
      }

      /* En arrastre, si vamos por detrás, arriesgar un poco más. */
      if (ctx.arrastre && ctx.myPoints - ctx.oppPoints < -15 && weWin) {
        score += 0.25;
      }

      return score;
    }

    evaluate(card, ctx) {
      return ctx.trick.length === 0
        ? this.evaluateLead(card, ctx)
        : this.evaluateFollow(card, ctx);
    }
  }

  G.AI = AI;
})(window.Guinote = window.Guinote || {});
