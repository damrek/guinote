/* ==========================================================================
   ui/renderer-overlays.ts · Overlays of Renderer: dialogs, result screen and toasts
   ==========================================================================
   Each prototype part keeps one drawing concern in its own file. The class lives in
   ui/renderer.ts, which loads first; the parts only add methods to it.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const TIMING = G.Renderer.TIMING;
  const stonesHTML = G.CardArt.stonesHTML;
  const selectSheetPane = G.SheetUI.select;
  const currentSheetPane = G.SheetUI.current;
  const defaultSheetPane = G.SheetUI.default;

  Object.assign(G.Renderer.prototype, {
    showToast(this: Guinote.Renderer, main: string, sub: string, tone?: string, duration?: number) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.innerHTML = main + (sub ? "<small>" + sub + "</small>" : "");
      this.el.toast.dataset.tone = tone || "";
      this.el.toast.classList.add("show");
      this.toastTimer = setTimeout(() => {
        this.el.toast.classList.remove("show");
      }, duration || TIMING.toast);
    },
    toastTrick(this: Guinote.Renderer, info: Guinote.TrickResult) {
      const winner = info.winner.player;
      const team = winner.team;
      const label = team === 0 ? "¡Baza para nosotros!" : "Baza para los rivales";
      this.showToast(
        label,
        "+" + info.points + " puntos",
        team === 0 ? "us" : "them",
        TIMING.trickToast,
      );
    },
    hideToast(this: Guinote.Renderer) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.classList.remove("show");
    },
    openOverlay(this: Guinote.Renderer, overlay: HTMLElement, focusTarget?: HTMLElement | null) {
      this.lastFocus = document.activeElement as HTMLElement | null;
      overlay.classList.add("open");
      overlay.setAttribute("aria-hidden", "false");
      if (focusTarget) {
        setTimeout(() => focusTarget.focus({ preventScroll: true }), TIMING.modalFocus);
      }
    },
    closeOverlay(this: Guinote.Renderer, overlay: HTMLElement) {
      overlay.classList.remove("open");
      overlay.setAttribute("aria-hidden", "true");
      if (this.lastFocus && this.lastFocus.focus) this.lastFocus.focus();
    },
    openConfirm(this: Guinote.Renderer, options: Guinote.ConfirmOptions) {
      this.confirmCallback = options.onOk || null;
      this.el.confirmTitle.textContent = options.title || "¿Continuar?";
      this.el.confirmText.textContent = options.text || "";
      this.el.confirmOk.textContent = options.okLabel || "Continuar";
      this.el.confirmOk.className = "btn " + (options.danger ? "danger" : "primary");
      this.openOverlay(this.el.overlayConfirm, this.el.confirmOk);
    },
    closeConfirm(this: Guinote.Renderer) {
      this.closeOverlay(this.el.overlayConfirm);
      this.confirmCallback = null;
    },
    openRules(this: Guinote.Renderer) {
      const modal = this.el.rulesModal;
      if (modal) {
        selectSheetPane(modal, currentSheetPane(modal) || defaultSheetPane(modal));
        const body = modal.querySelector(".sheet-body");
        if (body) body.scrollTop = 0;
      }
      this.openOverlay(this.el.overlayRules, modal);
    },
    closeRules(this: Guinote.Renderer) {
      this.closeOverlay(this.el.overlayRules);
    },
    openOptions(this: Guinote.Renderer) {
      const modal = this.el.optionsModal;
      if (modal) {
        selectSheetPane(modal, currentSheetPane(modal) || defaultSheetPane(modal));
        const body = modal.querySelector(".sheet-body");
        if (body) body.scrollTop = 0;
      }
      this.openOverlay(this.el.overlayOptions, modal);
    },
    closeOptions(this: Guinote.Renderer) {
      this.closeOverlay(this.el.overlayOptions);
    },
    showResult(
      this: Guinote.Renderer,
      summary: Guinote.HandSummary,
      isMatch: boolean,
      handlers?: Guinote.ResultHandlers | null,
    ) {
      this.resultHandlers = handlers || {};
      this.resultIsMatch = !!isMatch;
      const us = summary.points[0];
      const them = summary.points[1];
      const winner = summary.winnerTeam;

      this.el.resultEyebrow.textContent = isMatch
        ? "Partida a " + summary.target + " piedras"
        : "Mano " + summary.handNumber;

      if (isMatch) {
        this.el.resultTitle.textContent = winner === 0 ? "¡Victoria!" : "Derrota";
        this.el.resultSub.textContent =
          (winner === 0 ? "Habéis conquistado la mesa." : "Los rivales se llevan la partida.") +
          " Última mano: " +
          us +
          "–" +
          them +
          ".";
      } else {
        this.el.resultTitle.textContent =
          winner === 0 ? "¡Mano para nosotros!" : "Mano para los rivales";
        this.el.resultSub.textContent = summary.tie
          ? "Empate a 65: la última baza decide la piedra."
          : "La pareja con más puntos se lleva la piedra.";
        if (
          summary.declarationPoints &&
          (summary.declarationPoints[0] || summary.declarationPoints[1])
        ) {
          this.el.resultSub.textContent +=
            " Cantes: " + summary.declarationPoints[0] + "–" + summary.declarationPoints[1] + ".";
        }
      }

      const bigUs = isMatch ? summary.stones[0] : us;
      const bigThem = isMatch ? summary.stones[1] : them;
      this.el.resultScoreLabel.textContent = isMatch ? "Tanteo final" : "Puntos de la mano";
      this.el.resultScore.innerHTML =
        '<div class="rs-us">' +
        bigUs +
        "<small>Nosotros</small></div>" +
        '<div class="rs-sep">–</div>' +
        '<div class="rs-them">' +
        bigThem +
        "<small>Rivales</small></div>";

      this.el.resultStones.innerHTML =
        '<div class="result-stone-group us">Nosotros <span class="stones">' +
        stonesHTML(summary.stones[0], summary.target) +
        "</span></div>" +
        '<div class="result-stone-group them">Rivales <span class="stones">' +
        stonesHTML(summary.stones[1], summary.target) +
        "</span></div>";

      if (isMatch) {
        this.el.resultActions.innerHTML =
          '<button class="btn primary" type="button" data-action="newMatch">Jugar otra partida</button>' +
          '<button class="btn ghost" type="button" data-action="close">Ver la mesa</button>';
        this.el.autoNext.classList.add("hidden");
      } else {
        this.el.resultActions.innerHTML =
          '<button class="btn primary" type="button" data-action="next">Siguiente mano</button>';
        this.el.autoNext.classList.remove("hidden");
        this.el.autoNextText.textContent = "Siguiente mano en 5 s";
        const bar = this.el.autoNext.querySelector<HTMLElement>(".auto-bar");
        if (bar) {
          bar.style.animation = "none";
          void bar.offsetWidth;
          bar.style.animation = "";
        }
      }

      if (isMatch && winner === 0) this.el.confetti.replaceChildren(this.makeConfetti());
      else this.el.confetti.replaceChildren();

      this.el.overlayResult.classList.add("open");
      this.el.overlayResult.setAttribute("aria-hidden", "false");
      setTimeout(() => {
        const first = this.el.resultActions.querySelector("button");
        if (first) first.focus();
      }, TIMING.resultFocus);
    },
    hideResult(this: Guinote.Renderer) {
      this.el.overlayResult.classList.remove("open");
      this.el.overlayResult.setAttribute("aria-hidden", "true");
      this.el.confetti.innerHTML = "";
      this.resultHandlers = null;
      this.resultIsMatch = false;
    },
    /** Builds the confetti with CSSOM: the page allows no inline style attribute. */
    makeConfetti(this: Guinote.Renderer) {
      const colors = ["#e8c56a", "#6fdec0", "#f6efdc", "#c79a3f", "#ff9c96"];
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < 34; i++) {
        const piece = document.createElement("i");
        piece.style.left = (Math.random() * 100).toFixed(2) + "%";
        piece.style.setProperty("--dur", (2.4 + Math.random() * 2.1).toFixed(2) + "s");
        piece.style.setProperty("--delay", (Math.random() * 1.4).toFixed(2) + "s");
        piece.style.width = (4 + Math.random() * 5).toFixed(1) + "px";
        piece.style.height = (6 + Math.random() * 8).toFixed(1) + "px";
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        fragment.appendChild(piece);
      }
      return fragment;
    },
  });
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
