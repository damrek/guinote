/* ==========================================================================
   ui.js · Controles, turnos, pausas y experiencia de usuario
   ========================================================================== */
(function (G) {
  "use strict";

  class UI {
    constructor() {
      this.game = new G.Game();
      this.renderer = new G.Renderer(this.game);
      this.renderer.onCardClick = (cardId, button) => this.onCardClick(cardId, button);

      this.runToken = 0;
      this.busy = false;
      this.countdownTimer = null;
      this.countdownValue = 5;
      this.resultShown = false;
      this.animations = true;

      try {
        this.animations = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (error) {
        this.animations = true;
      }

      this.renderer.setAnimations(this.animations);
      this.updateAnimationsButton();
      this.bindControls();
      this.syncButtons();
    }

    /* ---------------------------------------------------------------------
       Arranque y botones
       --------------------------------------------------------------------- */
    boot() {
      this.startMatch();
    }

    bindControls() {
      document.getElementById("btnNewMatch").addEventListener("click", () => this.requestNewMatch());
      document.getElementById("btnNewHand").addEventListener("click", () => this.requestNewHand());
      document.getElementById("btnReset").addEventListener("click", () => this.requestReset());
      document.getElementById("btnAnimations").addEventListener("click", () => this.toggleAnimations());
      document.getElementById("btnRules").addEventListener("click", () => this.renderer.openRules());
      document.getElementById("btnClearLog").addEventListener("click", () => {
        this.game.log = [];
        this.renderer.logSig = "";
        this.renderer.renderLog(this.game);
      });
    }

    startMatch() {
      this.stopCountdown();
      this.runToken += 1;
      this.busy = false;
      this.resultShown = false;
      this.renderer.hideResult();
      this.renderer.reset();
      this.game.newMatch();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    startNextHand() {
      this.stopCountdown();
      if (this.game.matchOver) return;
      if (this.game.phase !== "handEnd") return;
      this.runToken += 1;
      this.busy = false;
      this.resultShown = false;
      this.renderer.hideResult();
      if (!this.game.nextHand()) {
        this.syncButtons();
        return;
      }
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    abandonAndDeal() {
      this.stopCountdown();
      this.runToken += 1;
      this.busy = false;
      this.resultShown = false;
      this.renderer.hideResult();
      this.game.dealNewHand();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    requestNewMatch() {
      if (this.game.handNumber > 0 && !this.game.matchOver) {
        this.renderer.openConfirm({
          title: "¿Empezar una partida nueva?",
          text: "Se abandonará la partida actual con el tanteo " +
            this.game.stones[0] + "–" + this.game.stones[1] +
            ". El marcador volverá a 0–0 y se repartirá una mano nueva.",
          okLabel: "Sí, nueva partida",
          danger: true,
          onOk: () => this.startMatch()
        });
        return;
      }
      this.startMatch();
    }

    requestNewHand() {
      if (this.game.matchOver) {
        this.renderer.showToast("La partida ha terminado", "Empieza una partida nueva para seguir jugando.", "warn", 2200);
        return;
      }
      if (this.game.phase === "idle") {
        this.startMatch();
        return;
      }
      if (this.game.phase === "handEnd") {
        this.startNextHand();
        return;
      }
      this.renderer.openConfirm({
        title: "¿Repartir otra mano?",
        text: "Se descartará la mano actual sin sumar puntos. El tanteo de la partida no cambia.",
        okLabel: "Sí, nueva mano",
        danger: true,
        onOk: () => this.abandonAndDeal()
      });
    }

    requestReset() {
      if (this.game.handNumber === 0) {
        this.startMatch();
        return;
      }
      this.renderer.openConfirm({
        title: "¿Reiniciar la partida?",
        text: "Se pondrá el marcador a 0–0 y se repartirá una mano nueva. Se perderá el tanteo actual " +
          this.game.stones[0] + "–" + this.game.stones[1] + ".",
        okLabel: "Sí, reiniciar",
        danger: true,
        onOk: () => this.startMatch()
      });
    }

    toggleAnimations() {
      this.animations = !this.animations;
      this.renderer.setAnimations(this.animations);
      this.updateAnimationsButton();
    }

    updateAnimationsButton() {
      const button = document.getElementById("btnAnimations");
      if (!button) return;
      button.classList.toggle("off", !this.animations);
      button.setAttribute("aria-pressed", String(this.animations));
      button.title = this.animations ? "Desactivar animaciones" : "Activar animaciones";
    }

    syncButtons() {
      const newHand = document.getElementById("btnNewHand");
      const reset = document.getElementById("btnReset");
      if (newHand) {
        newHand.disabled = this.game.matchOver || this.game.phase === "idle";
      }
      if (reset) {
        reset.disabled = this.game.handNumber === 0 && this.game.phase === "idle";
      }
    }

    /* ---------------------------------------------------------------------
       Jugar una carta del humano
       --------------------------------------------------------------------- */
    onCardClick(cardId, button) {
      if (this.renderer.overlayOpen()) return;
      if (this.busy) return;
      if (this.game.phase !== "playing") return;
      if (this.game.turn !== 0) return;

      const player = this.game.players[0];
      const card = player.hand.find((c) => c.id === cardId);
      if (!card) return;

      if (!G.Rules.isLegal(this.game, player, card)) {
        const reason = G.Rules.legalReason(this.game, player, card);
        this.renderer.shakeCard(cardId);
        this.renderer.showToast("Jugada no permitida", reason || "", "warn", 2200);
        return;
      }

      const result = this.game.playCard(0, cardId);
      if (!result.ok) {
        this.renderer.showToast("No se pudo jugar", result.error || "", "warn", 2000);
        return;
      }

      if (button) button.classList.add("selected");
      this.renderer.flashSeat(0);
      this.renderer.render(this.game);
      this.advance();
    }

    /* ---------------------------------------------------------------------
       Bucle de la partida: IA, pausas y cierre de bazas
       --------------------------------------------------------------------- */
    async advance() {
      if (this.busy) return;

      const token = ++this.runToken;
      this.busy = true;

      try {
        while (token === this.runToken) {
          if (this.renderer.overlayOpen()) {
            await this.sleep(180);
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

            await this.sleep(680 + Math.random() * 430);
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
            this.renderer.render(game);
            continue;
          }

          if (game.phase === "trickEnd") {
            this.renderer.render(game);
            await this.sleep(1150);
            if (token !== this.runToken) return;
            if (this.renderer.overlayOpen()) continue;
            if (game.phase !== "trickEnd") continue;

            const info = game.completeTrick();
            if (!info) return;

            this.renderer.render(game);
            if (info.points > 0) this.renderer.toastTrick(info);

            if (info.handOver) {
              this.showHandResult(info.summary);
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
    }

    sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    showHandResult(summary) {
      this.resultShown = true;

      if (summary.matchOver) {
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
    }

    startCountdown() {
      this.stopCountdown();
      this.countdownValue = 5;
      const text = this.renderer.el.autoNextText;
      if (text) text.textContent = "Siguiente mano en 5 s";

      this.countdownTimer = setInterval(() => {
        this.countdownValue -= 1;
        if (this.countdownValue <= 0) {
          this.stopCountdown();
          this.startNextHand();
          return;
        }
        if (text) text.textContent = "Siguiente mano en " + this.countdownValue + " s";
      }, 1000);
    }

    stopCountdown() {
      if (this.countdownTimer) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
      }
    }
  }

  G.UI = UI;

  function boot() {
    const ui = new UI();
    G.app = ui;
    ui.boot();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window.Guinote = window.Guinote || {});
