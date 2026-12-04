/* ==========================================================================
   ui/ui-turns.js · Match loop: AI turns, pauses, trick closing and countdown
   ==========================================================================
   The UI class lives in ui/ui.js; this part adds the turn loop to its
   prototype, like ui/renderer-*.js does for the renderer.
   ========================================================================== */
(function (G) {
  "use strict";

  const TIMING = G.UI.TIMING;

  Object.assign(G.UI.prototype, {
  /** Plays the automatic turns until a human must act or the hand closes. */
  async advance() {
    if (this.mode !== "local") return;
    if (this.busy) return;

    const token = ++this.runToken;
    this.busy = true;

    try {
      while (token === this.runToken) {
        if (this.renderer.overlayOpen()) {
          await this.sleep(TIMING.overlayPoll);
          continue;
        }

        this.renderer.render(this.game);
        const game = this.game;

        if (game.phase === "playing") {
          const player = game.players[game.turn];

          if (player.isHuman) {
            this.busy = false;
            return;
          }

          const pace = this.animationTime();
          await this.sleep(Math.max(
            TIMING.aiDelayFloor,
            (TIMING.aiDelayMin + Math.random() * TIMING.aiDelaySpread) * pace
          ));
          if (token !== this.runToken) return;
          if (this.renderer.overlayOpen()) continue;
          if (game.phase !== "playing" || game.players[game.turn].isHuman) continue;

          const actor = game.players[game.turn];
          const card = game.ai.choose(actor);
          const result = game.playCard(actor.id, card.id);

          if (!result.ok) {
            console.error("Jugada de IA rechazada:", result.error);
            this.renderer.showToast("Error de la IA", result.error || "", "warn", 2500);
            return;
          }

          this.renderer.flashSeat(actor.id);
          this.sound.play("card");
          this.persist();
          this.renderer.render(game);
          continue;
        }

        if (game.phase === "trickEnd") {
          this.renderer.render(game);
          if (game.canExchangeSeven(0)) {
            this.busy = false;
            return;
          }
          game.autoExchangeSeven(1);
          game.autoExchangeSeven(0);
          this.persist();
          this.renderer.render(game);
          await this.sleep(Math.max(TIMING.trickPauseFloor, TIMING.trickPause * this.animationTime()));
          if (token !== this.runToken) return;
          if (this.renderer.overlayOpen()) continue;
          if (game.phase !== "trickEnd") continue;

          const info = game.completeTrick();
          if (!info) return;

          this.sound.play(info.winner.player.team === 0 ? "trickUs" : "trickThem");
          this.persist();
          this.renderer.render(game);
          if (info.points > 0) this.renderer.toastTrick(info);

          if (info.summary) {
            this.showHandResult(info.summary);
            return;
          }
          continue;
        }

        if (game.phase === "canteEnd") {
          this.renderer.render(game);
          if (game.availableDeclarations(0).length > 0) {
            this.busy = false;
            return;
          }
          game.autoDeclareTeam(0);
          game.autoDeclareTeam(1);
          const closed = game.closeTrick();
          this.persist();
          this.renderer.render(game);
          if (closed && closed.summary) {
            this.showHandResult(closed.summary);
            return;
          }
          continue;
        }

        if (game.phase === "handEnd" || game.phase === "matchEnd") {
          if (!this.resultShown) {
            this.showHandResult(game.lastHand);
          }
          return;
        }

        return;
      }
    } finally {
      if (token === this.runToken) this.busy = false;
    }
  },

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },

  showHandResult(summary) {
    this.resultShown = true;
    this.setDrawer(false);

    if (summary.matchOver) {
      this.sound.play(summary.winnerTeam === 0 ? "win" : "lose");
      this.renderer.showResult(summary, true, {
        newMatch: () => this.startMatch(),
        close: () => {
          this.renderer.hideResult();
          this.resultShown = false;
          this.syncButtons();
        }
      });
      return;
    }

    this.renderer.showResult(summary, false, {
      next: () => this.startNextHand()
    });
    this.startCountdown();
  },

  startCountdown() {
    this.stopCountdown();
    this.countdownValue = TIMING.countdownSeconds;
    const text = this.renderer.el.autoNextText;
    if (text) text.textContent = "Siguiente mano en " + this.countdownValue + " s";

    this.countdownTimer = setInterval(() => {
      this.countdownValue -= 1;
      if (this.countdownValue <= 0) {
        this.stopCountdown();
        this.startNextHand();
        return;
      }
      if (text) text.textContent = "Siguiente mano en " + this.countdownValue + " s";
    }, 1000);
  },

  stopCountdown() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }
  });
})(window.Guinote = window.Guinote || {});
