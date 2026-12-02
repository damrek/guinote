/* ==========================================================================
   ai.js · Artificial intelligence for the three automatic players
   ==========================================================================
   The AI uses ONLY public or its own information:
     · its cards,
     · the face-up trump card and who drew it,
     · every played card,
     · the hand and stock sizes,
     · the suits a player has been proven void in
       (only inferred during arrastre, where following suit is mandatory).
   It never reads the other players' hands or the hidden stock.
   ========================================================================== */
(function (G) {
  "use strict";

  const Rules = G.Rules;
  const LAST_TRICK_BONUS = G.Scoring.LAST_TRICK_BONUS;

  /* Minimal scoring noise: it avoids identical plays and makes the table less robotic. */
  const DECISION_NOISE = 0.11;

  /* With 4 cards left in the stock the last trick of the free phase is dealt. */
  const LAST_FREE_PHASE_DRAW = 4;

  /* Expert level: hands sampled per decision and a cap on simulated plays. */
  const MC_SAMPLES = 6;
  const MC_ROLLOUT_LIMIT = 120;

  /**
   * Minimal deep copy of the match to simulate without touching the real one.
   * It reuses the Game prototype, so the queries and playCard keep
   * working just like on the table.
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
   * Fast policy for simulations: sheds strength and points, and avoids
   * leading trump. It is the same for every candidate, so comparing
   * averages stays valid even though it is not optimal.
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

  /** Ends the simulated hand and returns each team's points. */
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
   * Probability that a hand of `handSize` cards, drawn from `N` unseen
   * cards, contains at least one of the `bad` cards we care about.
   * Hypergeometric distribution.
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

    /** Chooses a legal card. It is the only entry point. */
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

    /** Legal cards sorted by the heuristic score, without noise or randomness. */
    rankCards(player) {
      const legal = Rules.legalCards(this.game, player);
      if (legal.length === 0) return [];
      const ctx = this.makeContext(player);
      return legal
        .map((card) => ({ card, score: this.evaluate(card, ctx) }))
        .sort((a, b) => b.score - a.score);
    }

    /** Normal level: heuristic evaluation with a little noise. */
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

    /** Easy level: sometimes plays at random and otherwise with a lot of noise. */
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
     * Expert level: average of several hands sampled from the unseen stock.
     * Each sample deals the hidden cards respecting hand sizes and
     * known-void suits; then it plays the candidate card and finishes
     * the hand with the fast policy.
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
     * Deals the unseen cards among the foreign hands and the stock, never
     * looking at the real hands: only their sizes and their voids.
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
       Decision context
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

    /** Shuffles everything except the own cards, the played cards and the trump still in the stock. */
    unseenCards(player) {
      const g = this.game;
      const seen = new Set();
      for (const card of player.hand) seen.add(card.id);
      for (const card of g.played) seen.add(card.id);
      if (!g.trumpCardDrawn && g.trumpCard) seen.add(g.trumpCard.id);
      return G.FULL_DECK.filter((card) => !seen.has(card.id));
    }

    /* ---------------------------------------------------------------------
       Risk: can any rival still to play beat this card?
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

        // The face-up trump card is public information: if this rival drew
        // it, we know for certain they hold it.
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
     * Number of unseen cards this rival could hold that would beat
     * the winning card, respecting the following-suit obligation in arrastre.
     */
    countBeatersFor(opp, bestCard, ledSuit, trumpSuit, ctx) {
      const unseen = ctx.unseen;

      // In the free phase everyone may play any card.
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
        // Trump over a led suit that is not trump: only someone without the
        // led suit can beat it (and truly void in it).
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
       Lead evaluation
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
        /* FREE PHASE: dump blanks, shorten suits, save trumps. */
        if (isTrump) {
          score -= 1.05;
          if (trumpsInHand >= 4 && card.power <= 3) score += 0.25;
        } else {
          score += (9 - card.power) * 0.11;                  // low cards first
          score += (5 - Math.min(5, suitCount)) * 0.16;      // short suits
          score += card.value === 0 ? 0.22 : -0.06 * card.value;
          if (boss && card.power >= 8) score += 0.45;        // Ace/Three of the suit
        }
        score += safety * 0.45;
        if (ctx.isLastTrick) score += safety * 3.6 + card.value * 0.08;
      } else {
        /* ARRASTRE: cash winners and drag trumps. */
        score += safety * 2.7;
        score += boss ? 0.85 : -0.15;
        if (card.value > 0) score += card.value * 0.055 * safety;

        if (isTrump) {
          if (trumpsInHand >= 3) score += 0.75;
          else if (trumpsInHand === 1) score -= 0.35;
          if (card.power >= 8) score += 0.25;
        }

        // Do not lead a suit a rival has already been proven void in.
        for (const opp of ctx.opponents) {
          if (opp.voids.has(card.suit) && opp.hand.length > 0) {
            score -= 0.95;
          }
        }

        if (ctx.isLastTrick) score += safety * 3.4 + card.value * 0.08;
      }

      // Do not give away a guiñote when the lead has little chance of winning.
      if (card.value >= 10 && safety < 0.3 && !ctx.isLastTrick) {
        score -= 0.85;
      }

      // If ahead on the scoreboard, take a little more care of point cards.
      if (ctx.myStones > ctx.oppStones && card.value >= 10) score -= 0.15;

      return score;
    }

    /* ---------------------------------------------------------------------
       Evaluation of a card when a trick is already open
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

      /* Loading the partner: if they are winning, shedding points is good. */
      if (ctx.partnerWinning && weWin) {
        const load = card.value * (ctx.lastToPlay ? 0.24 : 0.12);
        score += load * (ctx.lastToPlay ? 1 : 0.55 + 0.7 * secure);
        if (card.power < ctx.best.card.power) score += 0.14;
      }

      /* Overtaking the partner does not give the trick to the team and spends strength. */
      if (ctx.partnerWinning && iWin) {
        score -= 1.25 + card.power * 0.075;
        if (ctx.isLastTrick) score += 0.55;
      }

      /* Cost of spending a trump. */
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

      /* Spending a guiñote without winning is especially bad. */
      if (card.value >= 10) {
        if (!weWin) score -= 0.85;
        else score -= 0.12;
      }

      if (!weWin) score += (9 - card.power) * 0.055;

      /* Do not give away points when losing and playing last. */
      if (!weWin && ctx.lastToPlay) score -= card.value * 0.055;

      /* The last trick is worth 10 extra points. */
      if (ctx.isLastTrick) {
        if (iWin) score += 3.2;
        else if (weWin) score += 1.3;
        else score -= 1.1;
      }

      /*
       * The last trick of the free phase: winning it forces you to draw first and
       * leaves the trump exposed for the last one to draw. It is usually better
       * not to take it unless the trick is worth many points.
       */
      if (g.stockRemaining === LAST_FREE_PHASE_DRAW && weWin && !ctx.isLastTrick) {
        score -= 1.15;
      }

      /* If I am last and my partner is winning, load the maximum points. */
      if (ctx.lastToPlay && ctx.partnerWinning) {
        score += card.value * 0.16;
      }

      /* In arrastre, if we are behind, take a little more risk. */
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
