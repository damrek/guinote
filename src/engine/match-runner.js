/* ==========================================================================
   match-runner.js · One phase driver for the browser, the server and the AI
   ==========================================================================
   The match asks for exactly one thing at a time: a human action, an automatic
   action, or the end of the hand. This module answers that question and applies
   the automatic steps; who waits, how long and what to paint stays in the
   callers. It is DOM-free and stateless, so Node tests can drive a whole match.
   ========================================================================== */
(function (G) {
  "use strict";

  const ACTIONS = {
    play: "play",
    exchange: "exchange",
    declare: "declare",
    closeTrick: "closeTrick"
  };

  /** Seats a present human controls; every other seat is played automatically. */
  function activeSeatsOf(game, options) {
    if (options && options.activeSeats != null) {
      return new Set(options.activeSeats);
    }
    return new Set(
      game.players.filter((player) => player.isHuman).map((player) => player.id)
    );
  }

  /** Lowest seat id matching `wanted`, or null. */
  function findSeat(game, active, wanted, canAct) {
    for (const player of game.players) {
      if (active.has(player.id) !== wanted) continue;
      if (canAct(player)) return player.id;
    }
    return null;
  }

  /**
   * What the match needs now.
   * Returns {kind:"wait"|"auto", action, seat}, {kind:"end", summary} or
   * {kind:"idle"}. Only performable automatic steps are named, so a caller
   * can never loop on an exchange or a cante nobody can make.
   */
  function nextStep(game, options = {}) {
    if (!game) return { kind: "idle" };

    const active = activeSeatsOf(game, options);

    if (game.phase === "playing") {
      const seat = game.turn;
      return { kind: active.has(seat) ? "wait" : "auto", action: ACTIONS.play, seat };
    }

    if (game.phase === "trickEnd") {
      const waiting = findSeat(game, active, true, (player) => game.canExchangeSeven(player.id));
      if (waiting != null) {
        return { kind: "wait", action: ACTIONS.exchange, seat: waiting };
      }
      const automatic = findSeat(game, active, false, (player) => game.canExchangeSeven(player.id));
      if (automatic != null) {
        return { kind: "auto", action: ACTIONS.exchange, seat: automatic };
      }
      return { kind: "auto", action: ACTIONS.closeTrick };
    }

    if (game.phase === "canteEnd") {
      if (game.lastTrickTeam == null || game.canteTaken) {
        return { kind: "auto", action: ACTIONS.closeTrick };
      }
      const canDeclare = (player) => game.availableDeclarations(player.id).length > 0;
      const waiting = findSeat(game, active, true, canDeclare);
      if (waiting != null) {
        return { kind: "wait", action: ACTIONS.declare, seat: waiting };
      }
      const automatic = findSeat(game, active, false, canDeclare);
      if (automatic != null) {
        return { kind: "auto", action: ACTIONS.declare, seat: automatic };
      }
      return { kind: "auto", action: ACTIONS.closeTrick };
    }

    if (game.phase === "handEnd" || game.phase === "matchEnd") {
      return { kind: "end", summary: game.lastHand || null };
    }

    return { kind: "idle" };
  }

  function playStep(game, step, options) {
    const player = game.players[step.seat];
    if (!player) return { ok: false, error: "Ese asiento no existe." };
    const decide = typeof options.decider === "function"
      ? options.decider
      : (currentGame, currentPlayer) => currentGame.ai.choose(currentPlayer);
    const card = decide(game, player);
    if (!card) return { ok: false, error: "El jugador automático no eligió carta." };
    const result = game.playCard(player.id, card.id);
    return result.ok
      ? { ok: true, action: ACTIONS.play, seat: player.id, result }
      : { ok: false, action: ACTIONS.play, seat: player.id, result, error: result.error };
  }

  function exchangeStep(game, step, options) {
    const winner = game.trickWinner && game.players[game.trickWinner.playerId];
    if (!winner) return { ok: false, error: "No hay baza que cerrar." };
    const result = game.autoExchangeSeven(winner.team, {
      skipSeats: Array.from(activeSeatsOf(game, options))
    });
    return result
      ? { ok: true, action: ACTIONS.exchange, seat: result.playerId, result }
      : { ok: false, action: ACTIONS.exchange, seat: step.seat, error: "No hay cambio posible." };
  }

  function declareStep(game, step, options) {
    const team = game.lastTrickTeam;
    if (team == null) return { ok: false, error: "No hay cante pendiente." };
    const result = game.autoDeclareTeam(team, {
      skipSeats: Array.from(activeSeatsOf(game, options))
    });
    return result
      ? { ok: true, action: ACTIONS.declare, seat: result.playerId, result }
      : { ok: false, action: ACTIONS.declare, seat: step.seat, error: "No hay cante posible." };
  }

  function closeTrickStep(game) {
    const result = game.phase === "canteEnd" ? game.closeTrick() : game.completeTrick();
    return result
      ? { ok: true, action: ACTIONS.closeTrick, result }
      : { ok: false, action: ACTIONS.closeTrick, error: "La baza no se puede cerrar." };
  }

  /**
   * Applies exactly one automatic step. It re-asks the match first, so a step
   * captured before an await (or before a state replacement) can never act on
   * a game that moved. Never throws.
   */
  function applyStep(game, step, options = {}) {
    if (!game || !step) {
      return { ok: false, error: "No hay paso que aplicar." };
    }
    const current = nextStep(game, options);
    if (current.kind !== "auto" ||
      current.action !== step.action ||
      current.seat !== step.seat) {
      return { ok: false, changed: true, error: "El estado de la partida ha cambiado." };
    }

    if (step.action === ACTIONS.play) return playStep(game, step, options);
    if (step.action === ACTIONS.exchange) return exchangeStep(game, step, options);
    if (step.action === ACTIONS.declare) return declareStep(game, step, options);
    if (step.action === ACTIONS.closeTrick) return closeTrickStep(game);
    return { ok: false, error: "Paso desconocido." };
  }

  G.MatchRunner = { nextStep, applyStep };
})(window.Guinote = window.Guinote || {});
