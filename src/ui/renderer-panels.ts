/* ==========================================================================
   ui/renderer-panels.ts · Side panels of Renderer: scoreboard rail, history, log and coach
   ==========================================================================
   Each prototype part keeps one drawing concern in its own file. The class lives in
   ui/renderer.ts, which loads first; the parts only add methods to it.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const SUITS = G.SUITS;
  const TEAM_NAMES = G.TEAM_NAMES;
  const cardHTML = G.CardArt.cardHTML;
  const chipHTML = G.CardArt.chipHTML;
  const suitIcon = G.CardArt.suitIcon;

  Object.assign(G.Renderer.prototype, {
    renderSidebar(this: Guinote.Renderer, game: Guinote.Game) {
      const trumpSig = [
        game.trumpSuit || "",
        game.trumpCard ? game.trumpCard.id : "",
        game.trumpCardDrawn ? 1 : 0,
        game.stockRemaining,
      ].join(":");

      if (trumpSig !== this.trumpPanelSig) {
        this.trumpPanelSig = trumpSig;

        if (!game.trumpCard) {
          this.el.sidebarTrump.innerHTML =
            '<div class="medallion"><svg viewBox="0 0 16 20" aria-hidden="true">' +
            '<use href="#ico-card"></use></svg></div>';
          this.el.trumpName.textContent = "Sin triunfo";
        } else if (game.stockRemaining === 0 || game.trumpCardDrawn) {
          this.el.sidebarTrump.innerHTML =
            '<div class="medallion">' + suitIcon(game.trumpSuit) + "</div>";
          this.el.trumpName.textContent = "Triunfo · " + SUITS[game.trumpSuit as Guinote.Suit].name;
        } else {
          this.el.sidebarTrump.innerHTML = cardHTML(game.trumpCard, { mini: true });
          this.el.trumpName.textContent = "Triunfo · " + SUITS[game.trumpSuit as Guinote.Suit].name;
        }
      }

      let chip = "En espera";
      let chipClass = "panel-chip";
      let phase = "Pulsa «Nueva partida» para sentarte a la mesa.";

      if (game.phase === "playing") {
        if (game.stockRemaining > 0) {
          chip = "Fase libre";
          phase =
            "Quedan <b>" +
            game.stockRemaining +
            "</b> cartas en el mazo. " +
            "Puedes jugar cualquier carta y guardar triunfos.";
        } else {
          chip = "Arrastre";
          chipClass = "panel-chip stock-exhausted";
          phase = "Mazo agotado. Asiste al palo y monta si puedes; si no tienes, falla.";
        }
      } else if (game.phase === "trickEnd") {
        chip = "Cerrando baza";
        phase = "Se están contando las cartas de la baza.";
      } else if (game.phase === "handEnd") {
        chip = "Mano cerrada";
        phase = "La siguiente mano se reparte automáticamente.";
      } else if (game.phase === "matchEnd") {
        chip = "Partida";
        phase = "Partida terminada. Puedes empezar otra desde la barra superior.";
      }

      this.el.phaseChip.textContent = chip;
      this.el.phaseChip.className = chipClass;
      this.el.phaseText.innerHTML = phase;

      const dealer = game.players[game.dealer] ? game.players[game.dealer].name : "—";
      const leaderId = game.trick.length > 0 ? game.trick[0].playerId : game.turn;
      const leader = game.players[leaderId] ? game.players[leaderId].name : "—";
      this.el.tableMeta.innerHTML =
        "Mano <b>" +
        game.handNumber +
        "</b>" +
        " · Baza <b>" +
        game.currentTrickNumber +
        " / " +
        game.totalTricks +
        "</b>" +
        " · Reparte <b>" +
        dealer +
        "</b>" +
        (game.phase === "playing" ? " · Sale <b>" + leader + "</b>" : "");
      this.el.handNoChip.textContent = "Mano " + game.handNumber;
      this.el.trickCountChip.textContent = game.tricksPlayed + " / " + game.totalTricks;
      if (this.el.seedValue) {
        this.el.seedValue.textContent = game.seed == null ? "—" : String(game.seed);
      }
    },
    renderHistory(this: Guinote.Renderer, game: Guinote.Game) {
      const last = game.history[game.history.length - 1];
      const sig = game.history.length + ":" + (last ? last.number : 0) + ":" + game.handNumber;
      if (sig === this.historySig) return;
      this.historySig = sig;

      if (game.history.length === 0) {
        this.el.history.innerHTML =
          '<p class="history-empty">Aún no se ha jugado ninguna baza.</p>';
        return;
      }

      const visible = game.history.slice(-5).reverse();
      this.el.history.innerHTML = visible
        .map((entry) => {
          const winner = game.players[entry.winnerId];
          const teamClass = entry.winnerTeam === 0 ? "us" : "them";
          const chips = entry.cards.map(chipHTML).join("");
          return (
            '<div class="history-item">' +
            '<div class="history-head">' +
            "<span>Baza " +
            entry.number +
            "</span>" +
            '<span class="history-win ' +
            teamClass +
            '">' +
            winner.name +
            " · " +
            TEAM_NAMES[entry.winnerTeam] +
            "</span>" +
            '<span class="history-points">+' +
            entry.points +
            (entry.last ? '<span class="ten">últimas</span>' : "") +
            "</span>" +
            "</div>" +
            '<div class="history-cards">' +
            chips +
            "</div>" +
            "</div>"
          );
        })
        .join("");
    },
    renderLog(this: Guinote.Renderer, game: Guinote.Game) {
      const last = game.log[game.log.length - 1];
      const sig = game.log.length + ":" + (last ? last.id : 0);
      if (sig === this.logSig) return;
      this.logSig = sig;

      if (game.log.length === 0) {
        this.el.log.innerHTML = '<p class="log-empty">Sin jugadas todavía.</p>';
        return;
      }

      const visible = game.log.slice(-70);
      this.el.log.innerHTML = visible
        .map((entry) => {
          return (
            '<div class="entry ' +
            entry.tone +
            '">' +
            '<span class="tag">M' +
            entry.hand +
            " B" +
            entry.trick +
            "</span>" +
            entry.text +
            "</div>"
          );
        })
        .join("");
      this.el.log.scrollTop = this.el.log.scrollHeight;
    },
    setCoachVisible(this: Guinote.Renderer, on: boolean) {
      if (!this.el.coachPanel) return;
      this.el.coachPanel.hidden = !on;
      if (!on) this.clearCoach();
    },
    setCoachCollapsed(this: Guinote.Renderer, collapsed: boolean) {
      if (!this.el.coachPanel || !this.el.coachToggle) return;
      this.el.coachPanel.classList.toggle("collapsed", collapsed);
      this.el.coachToggle.setAttribute("aria-expanded", String(!collapsed));
      this.el.coachToggle.setAttribute(
        "aria-label",
        collapsed ? "Desplegar el entrenador" : "Plegar el entrenador",
      );
    },
    showCoach(this: Guinote.Renderer, advice: Guinote.CoachAdvice | null) {
      if (!advice || !this.el.coachPanel || this.el.coachPanel.hidden) return;
      this.el.coachHeadline.textContent = advice.headline;
      this.el.coachReasons.textContent = advice.reasons.join(" ");
    },
    clearCoach(this: Guinote.Renderer) {
      if (!this.el.coachHeadline) return;
      this.el.coachHeadline.textContent = "Juega una carta y te cuento qué habría hecho yo.";
      this.el.coachReasons.textContent = "";
    },
  });
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
