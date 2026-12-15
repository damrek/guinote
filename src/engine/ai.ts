/* ==========================================================================
   ai.ts · Artificial intelligence for the three automatic players
   ==========================================================================
   The AI uses ONLY public or its own information:
     · its cards,
     · the face-up trump card and who drew it,
     · every played card,
     · the hand and stock sizes,
     · the suits a player has been proven void in
       (only inferred once the stock is exhausted, where following suit is mandatory).
   It never reads the other players' hands or the hidden stock.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const Rules = G.Rules;
  const LAST_TRICK_BONUS = G.Scoring.LAST_TRICK_BONUS;

  /* Minimal scoring noise: it avoids identical plays and makes the table less robotic. */
  const DECISION_NOISE = 0.11;

  /* With 4 cards left in the stock the last trick of the free phase is dealt. */
  const LAST_FREE_PHASE_DRAW = 4;

  /* Expert level: hidden-card worlds sampled per decision and a cap on
     simulated plays. 48 is the measured sweet spot: over 120 seeded matches
     against `normal` it won 95.0% (6 samples: 81.7%; 64: 93.3%). */
  const MC_SAMPLES = 48;
  const MC_ROLLOUT_LIMIT = 120;

  /**
   * Copy of the match for a simulation: `Game#clone` already copies every
   * field, so the narrative state is dropped here and the log is muted.
   * The real game is never mutated.
   */
  function cloneGame(source: Guinote.Game): Guinote.Game {
    const copy = source.clone();
    copy.players.forEach((player) => {
      player.isHuman = false;
    });
    copy.history = [];
    copy.log = [];
    copy.logSeq = 0;
    copy.lastHand = null;
    copy.addLog = function () {};
    return copy;
  }

  function shuffleInPlace(array: Guinote.Card[], rng: () => number): Guinote.Card[] {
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
  function fastPolicy(game: Guinote.Game, player: Guinote.Player): Guinote.Card {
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

  interface RolloutResult {
    points: number[];
    completed: boolean;
  }

  /** Ends the simulated hand and reports whether it reached hand end. */
  function rolloutHand(game: Guinote.Game): RolloutResult {
    let guard = 0;
    while (guard++ < MC_ROLLOUT_LIMIT) {
      const step = G.MatchRunner.nextStep(game, { activeSeats: [] });
      if (step.kind === "end") return { points: game.handPoints, completed: true };
      if (step.kind !== "auto") break;
      const applied = G.MatchRunner.applyStep(game, step, {
        activeSeats: [],
        decider: fastPolicy,
      });
      if (!applied.ok) break;
      if (game.phase === "handEnd" || game.phase === "matchEnd") {
        return { points: game.handPoints, completed: true };
      }
    }
    return { points: game.handPoints, completed: false };
  }

  /**
   * Probability that a hand of `handSize` cards, drawn from `N` unseen
   * cards, contains at least one of the `bad` cards we care about.
   * Hypergeometric distribution.
   */
  function atLeastOne(N: number, bad: number, handSize: number): number {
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

  /**
   * Deals the unknown cards into the foreign hands without placing a card of
   * a suit a player is known to be void in. The pool is mutated: the cards
   * left at the end are the hidden stock. Returns null if no valid deal exists.
   */
  function dealHiddenHands(
    pool: Guinote.Card[],
    sizes: number[],
    voids: Set<Guinote.Suit>[],
  ): Guinote.Card[][] | null {
    /* The common case: deal each hand in table order, taking the first legal
       card from the shuffled pool. This is the original sampler, and it never
       backtracks unless the deal would force a known void. */
    const greedyHands: Guinote.Card[][] = sizes.map(() => []);
    const greedyPool = pool.slice();
    let greedyOk = true;
    for (let index = 0; index < sizes.length && greedyOk; index++) {
      for (let slot = 0; slot < sizes[index]; slot++) {
        const pick = greedyPool.findIndex((card) => !voids[index].has(card.suit));
        if (pick < 0) {
          greedyOk = false;
          break;
        }
        greedyHands[index].push(greedyPool.splice(pick, 1)[0]);
      }
    }
    if (greedyOk) {
      pool.length = 0;
      pool.push(...greedyPool);
      return greedyHands;
    }

    /* Constrained fallback: backtrack over valid deals, filling the tightest
       hand first so an impossible suit combination is found quickly. */
    const hands: Guinote.Card[][] = sizes.map(() => []);
    const remaining = pool.slice();
    const order = sizes
      .map((size, index) => ({
        index,
        size,
        slack: remaining.filter((card) => !voids[index].has(card.suit)).length - size,
      }))
      .sort((a, b) => a.slack - b.slack);

    if (order.some((entry) => entry.slack < 0)) return null;

    let budget = 20000;
    const fill = (orderIndex: number, slot: number): boolean => {
      if (budget-- <= 0) return false;
      if (orderIndex >= order.length) return true;
      const { index, size } = order[orderIndex];
      if (slot >= size) return fill(orderIndex + 1, 0);
      for (let i = 0; i < remaining.length; i++) {
        const card = remaining[i];
        if (voids[index].has(card.suit)) continue;
        remaining.splice(i, 1);
        hands[index].push(card);
        if (fill(orderIndex, slot + 1)) return true;
        hands[index].pop();
        remaining.splice(i, 0, card);
      }
      return false;
    };

    if (!fill(0, 0)) return null;
    pool.length = 0;
    pool.push(...remaining);
    return hands;
  }

  /* Everything one decision reads: the game, the player, the trick and
     the counters the heuristics below work with. */
  interface Ctx {
    g: Guinote.Game;
    player: Guinote.Player;
    partner: Guinote.Player;
    trick: Guinote.Play[];
    ledSuit: Guinote.Suit | null;
    best: Guinote.Play | null;
    bestPlayer: Guinote.Player | null;
    partnerWinning: boolean;
    opponentWinning: boolean;
    playedIds: Set<number>;
    opponents: Guinote.Player[];
    opponentsBehind: Guinote.Player[];
    unseen: Guinote.Card[];
    trickPoints: number;
    stockRemaining: number;
    stockExhausted: boolean;
    isLastTrick: boolean;
    lastToPlay: boolean;
    position: number;
    myStones: number;
    oppStones: number;
    myPoints: number;
    oppPoints: number;
  }

  class AI {
    /* Fixed at construction. Declared, so nothing is emitted. */
    declare game: Guinote.Game;
    declare rng: () => number;

    constructor(game: Guinote.Game) {
      this.game = game;
      this.rng = game.rng || Math.random;
    }

    /** Chooses a legal card. It is the only entry point. */
    choose(player: Guinote.Player): Guinote.Card {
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
    rankCards(player: Guinote.Player): { card: Guinote.Card; score: number }[] {
      const legal = Rules.legalCards(this.game, player);
      if (legal.length === 0) return [];
      const ctx = this.makeContext(player);
      return legal
        .map((card) => ({ card, score: this.evaluate(card, ctx) }))
        .sort((a, b) => b.score - a.score);
    }

    /** Normal level: heuristic evaluation with a little noise. */
    chooseNormal(legal: Guinote.Card[], player: Guinote.Player): Guinote.Card {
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
    chooseEasy(legal: Guinote.Card[], player: Guinote.Player): Guinote.Card {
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
    chooseMonteCarlo(legal: Guinote.Card[], player: Guinote.Player): Guinote.Card | null {
      const worlds = [];
      for (let i = 0; i < MC_SAMPLES; i++) {
        const world = this.sampleWorld(player);
        if (world) worlds.push(world);
      }
      if (worlds.length === 0) return null;

      let best = null;
      let bestScore = -Infinity;

      for (const card of legal) {
        let total = 0;
        let valid = 0;
        for (const world of worlds) {
          const game = cloneGame(world);
          const result = game.playCard(player.id, card.id);
          if (!result.ok) continue;
          const rollout = rolloutHand(game);
          if (!rollout.completed) continue;
          total += rollout.points[player.team] - rollout.points[1 - player.team];
          valid += 1;
        }
        if (valid === 0) continue;
        const score = total / valid;
        if (score > bestScore) {
          bestScore = score;
          best = card;
        }
      }
      return best;
    }

    /**
     * Deals the unseen cards among the foreign hands and the stock, never
     * looking at the real hands: only their sizes and their voids.
     */
    sampleWorld(player: Guinote.Player): Guinote.Game | null {
      const world = cloneGame(this.game);
      const pool = shuffleInPlace(this.unseenCards(player).slice(), this.rng);
      const known = this.knownDrawnTrump();
      const pinned = new Map<number, Guinote.Card>();
      if (known && known.holderId !== player.id) {
        const holder = world.players.find((p) => p.id === known.holderId);
        if (!holder || holder.hand.length <= 0) return null;
        pinned.set(known.holderId, known.card);
      }

      const foreign = world.players.filter((opponent) => opponent.id !== player.id);
      const sizes = foreign.map(
        (opponent) => opponent.hand.length - (pinned.has(opponent.id) ? 1 : 0),
      );
      if (sizes.some((size) => size < 0)) return null;
      const hands = dealHiddenHands(
        pool,
        sizes,
        foreign.map((opponent) => opponent.voids),
      );
      if (!hands) return null;

      foreign.forEach((opponent, index) => {
        const fixed = pinned.get(opponent.id);
        opponent.hand = fixed ? [fixed, ...hands[index]] : hands[index];
      });
      world.stock = pool;
      return world;
    }

    /* ---------------------------------------------------------------------
       Decision context
       --------------------------------------------------------------------- */
    makeContext(player: Guinote.Player): Ctx {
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
        stockExhausted: g.stockExhausted,
        isLastTrick: g.isLastTrick,
        lastToPlay: trick.length === 3,
        position: trick.length,
        myStones: g.stones[player.team],
        oppStones: g.stones[1 - player.team],
        myPoints: g.handPoints[player.team],
        oppPoints: g.handPoints[1 - player.team],
      };
    }

    /**
     * Shuffles everything except the own cards, the played cards, the face-up
     * trump still in the stock and the publicly known drawn trump.
     */
    unseenCards(player: Guinote.Player): Guinote.Card[] {
      const g = this.game;
      const seen = new Set();
      for (const card of player.hand) seen.add(card.id);
      for (const card of g.played) seen.add(card.id);
      if (!g.trumpCardDrawn && g.trumpCard) seen.add(g.trumpCard.id);
      const known = this.knownDrawnTrump();
      if (known) seen.add(known.card.id);
      return G.FULL_DECK.filter((card) => !seen.has(card.id));
    }

    /** Publicly known drawn trump that is still held by its drawer. */
    knownDrawnTrump(): { card: Guinote.Card; holderId: number } | null {
      const g = this.game;
      if (!g.trumpCard || !g.trumpCardDrawn || g.trumpCardDrawnBy == null) return null;
      if (g.played.some((card) => card.id === g.trumpCard!.id)) return null;
      return { card: g.trumpCard, holderId: g.trumpCardDrawnBy };
    }

    /* ---------------------------------------------------------------------
       Risk: can any rival still to play beat this card?
       --------------------------------------------------------------------- */
    threatAgainst(bestPlay: Guinote.Play | null, ctx: Ctx, includeAll?: boolean): number {
      if (!bestPlay) return 0;
      const g = ctx.g;
      const bestCard = bestPlay.card;
      const led = ctx.ledSuit || bestCard.suit;
      const trump = g.trumpSuit;
      const unseenTotal = ctx.unseen.length;
      const knownTrump = this.knownDrawnTrump();

      let none = 1;

      for (const opp of ctx.opponents) {
        if (!includeAll && ctx.playedIds.has(opp.id)) continue;
        if (opp.hand.length <= 0) continue;

        // The face-up trump card is public information: if this rival drew
        // it and still holds it, we know for certain they have it.
        if (
          knownTrump &&
          knownTrump.holderId === opp.id &&
          Rules.beats(knownTrump.card, bestCard, led, trump)
        ) {
          return 1;
        }

        if (unseenTotal <= 0) continue;
        const available = this.countBeatersFor(opp, bestCard, led, trump, ctx);
        const probability = atLeastOne(unseenTotal, available, opp.hand.length);
        none *= 1 - probability;
      }

      return 1 - none;
    }

    /**
     * Number of unseen cards this rival could hold that would beat
     * the winning card, respecting the following-suit obligation in the endgame.
     */
    countBeatersFor(
      opp: Guinote.Player,
      bestCard: Guinote.Card,
      ledSuit: Guinote.Suit,
      trumpSuit: Guinote.Suit | null,
      ctx: Ctx,
    ): number {
      const unseen = ctx.unseen;

      // In the free phase everyone may play any card.
      if (!ctx.stockExhausted) {
        return unseen.filter(
          (card) => !opp.voids.has(card.suit) && Rules.beats(card, bestCard, ledSuit, trumpSuit),
        ).length;
      }

      const bestIsTrump = bestCard.suit === trumpSuit;

      // Only a proven void rules a line out. Without proof, the rival may be
      // void in the led suit and beat with a higher trump, so keep that
      // possibility in the count instead of treating "not proven" as holding it.
      if (bestIsTrump && ledSuit === trumpSuit && opp.voids.has(trumpSuit)) return 0;

      if (!bestIsTrump && opp.voids.has(ledSuit)) {
        return unseen.filter(
          (card) => card.suit === trumpSuit && Rules.beats(card, bestCard, ledSuit, trumpSuit),
        ).length;
      }

      return unseen.filter((card) => Rules.beats(card, bestCard, ledSuit, trumpSuit)).length;
    }

    isSuitBoss(card: Guinote.Card, ctx: Ctx): boolean {
      if (ctx.player.hand.some((c) => c.suit === card.suit && c.power > card.power)) {
        return false;
      }
      const known = this.knownDrawnTrump();
      if (known && known.card.suit === card.suit && known.card.power > card.power) {
        return false;
      }
      return !ctx.unseen.some((c) => c.suit === card.suit && c.power > card.power);
    }

    /* ---------------------------------------------------------------------
       Lead evaluation
       --------------------------------------------------------------------- */
    evaluateLead(card: Guinote.Card, ctx: Ctx): number {
      const g = ctx.g;
      const p = ctx.player;
      const trump = g.trumpSuit;
      const isTrump = card.suit === trump;
      const threat = this.threatAgainst({ playerId: p.id, card }, ctx, true);
      const safety = 1 - threat;
      const boss = this.isSuitBoss(card, ctx);
      const suitCount = p.hand.filter((c) => c.suit === card.suit).length;
      const trumpsInHand = p.hand.filter((c) => c.suit === trump).length;

      let score = 0;

      if (!ctx.stockExhausted) {
        /* FREE PHASE: dump blanks, shorten suits, save trumps. */
        if (isTrump) {
          score -= 1.05;
          if (trumpsInHand >= 4 && card.power <= 3) score += 0.25;
        } else {
          score += (9 - card.power) * 0.11; // low cards first
          score += (5 - Math.min(5, suitCount)) * 0.16; // short suits
          score += card.value === 0 ? 0.22 : -0.06 * card.value;
          if (boss && card.power >= 8) score += 0.45; // Ace/Three of the suit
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
    evaluateFollow(card: Guinote.Card, ctx: Ctx): number {
      const g = ctx.g;
      const p = ctx.player;
      const after = ctx.trick.concat([{ playerId: p.id, card }]);
      const afterBest = Rules.bestPlay(after, g.trumpSuit);
      const afterBestPlayer = g.players[afterBest!.playerId];
      const weWin = afterBestPlayer.team === p.team;
      const iWin = afterBest!.playerId === p.id;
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
        if (!ctx.stockExhausted) {
          const n = p.hand.filter((c) => c.suit === card.suit).length;
          score += (5 - Math.min(5, n)) * 0.05;
        }
      }

      /* Loading the partner: if they are winning, shedding points is good. */
      if (ctx.partnerWinning && weWin) {
        const load = card.value * (ctx.lastToPlay ? 0.24 : 0.12);
        score += load * (ctx.lastToPlay ? 1 : 0.55 + 0.7 * secure);
        if (card.power < ctx.best!.card.power) score += 0.14;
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
        if (!ctx.stockExhausted) cost *= 1.15;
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

      /* In the endgame, if we are behind, take a little more risk. */
      if (ctx.stockExhausted && ctx.myPoints - ctx.oppPoints < -15 && weWin) {
        score += 0.25;
      }

      return score;
    }

    evaluate(card: Guinote.Card, ctx: Ctx): number {
      return ctx.trick.length === 0 ? this.evaluateLead(card, ctx) : this.evaluateFollow(card, ctx);
    }
  }

  G.AI = AI;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
