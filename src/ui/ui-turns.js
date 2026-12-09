/* ==========================================================================
   ui/ui-turns.js · Match loop: AI turns, pauses, trick closing and countdown
   ==========================================================================
   The UI class lives in ui/ui.js; this part adds the turn loop to its
   prototype, like ui/renderer-*.js does for the renderer.
   ========================================================================== */
(function (G) {
  "use strict";

  const TIMING = G.UI.TIMING;

  /* Locally only seat 0 is a person; seats 1-3 and the partner are automatic. */
  const LOCAL_ACTIVE_SEATS = [0];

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
          const step = G.MatchRunner.nextStep(game, { activeSeats: LOCAL_ACTIVE_SEATS });

          if (step.kind !== "auto") {
            if (step.kind === "wait" && step.action === "play" && !this.awaitingHuman) {
              this.awaitingHuman = true;
              this.sound.play("turn");
            }
            if (step.kind === "end" && !this.resultShown && step.summary) {
              this.showHandResult(step.summary);
            }
            return;
          }

          /* An automatic step means the human already acted on their turn. */
          if (this.awaitingHuman) this.awaitingHuman = false;

          const pause = this.paceFor(step, game.phase);
          if (pause > 0) await this.sleep(pause);
          if (token !== this.runToken) return;
          if (this.renderer.overlayOpen()) continue;

          const applied = G.MatchRunner.applyStep(game, step, {
            activeSeats: LOCAL_ACTIVE_SEATS,
          });
          if (!applied.ok) {
            if (applied.changed) continue;
            console.error("Paso automático rechazado:", applied.error);
            this.renderer.showToast("Error de la partida", applied.error || "", "warn", 2500);
            return;
          }

          if (step.action === "play") {
            this.renderer.flashSeat(step.seat);
            this.sound.play("card");
            this.cueArrastre();
          } else if (step.action === "closeTrick" && applied.result && applied.result.winner) {
            const info = applied.result;
            this.sound.play(info.winner.player.team === 0 ? "trickUs" : "trickThem");
            if (info.points > 0) this.renderer.toastTrick(info);
          }

          this.persist();
          this.renderer.render(game);
        }
      } finally {
        if (token === this.runToken) this.busy = false;
      }
    },

    /** Delay before an automatic step; the exchange and the cante are instant. */
    paceFor(step, phase) {
      if (step.action === "play") {
        return Math.max(
          TIMING.aiDelayFloor,
          (TIMING.aiDelayMin + Math.random() * TIMING.aiDelaySpread) * this.animationTime(),
        );
      }
      if (step.action === "closeTrick" && phase === "trickEnd") {
        return Math.max(TIMING.trickPauseFloor, TIMING.trickPause * this.animationTime());
      }
      return 0;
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
          },
        });
        return;
      }

      /* A non-final hand is a stone on the scoreboard: give it its own voice. */
      this.sound.play("stone");
      this.renderer.showResult(summary, false, {
        next: () => this.startNextHand(),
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
    },
  });
})((window.Guinote = window.Guinote || {}));
