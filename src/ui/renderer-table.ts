/* ==========================================================================
   ui/renderer-table.ts · Table part of Renderer: seats, hand, trick, stock and score
   ==========================================================================
   Each prototype part keeps one drawing concern in its own file. The class lives in
   ui/renderer.ts, which loads first; the parts only add methods to it.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const SUITS = G.SUITS;
  const byId = G.byId;
  const SEAT_INDEX = { bottom: 0, left: 1, top: 2, right: 3 };
  const TIMING = G.Renderer.TIMING;
  const suitIcon = G.CardArt.suitIcon;
  const setStones = G.CardArt.setStones;
  const cardFaceHTML = G.CardArt.cardFaceHTML;
  const cardHTML = G.CardArt.cardHTML;
  const cardBackHTML = G.CardArt.cardBackHTML;

  Object.assign(G.Renderer.prototype, {
    /** Repaints the names and initials without touching the rest of the table. */
    renderNames(this: Guinote.Renderer) {
      const game = this.game;
      if (!game || !Array.isArray(game.players)) return;
      for (const player of game.players) {
        const button = document.querySelector<HTMLElement>('[data-name-seat="' + player.id + '"]');
        if (button) {
          button.textContent = player.name;
          button.setAttribute("title", "Cambiar el nombre de " + player.name);
          button.setAttribute("aria-label", "Cambiar el nombre de " + player.name);
        }
        const pod = byId("pod-" + player.id);
        const avatar = pod ? pod.querySelector(".avatar") : null;
        if (avatar) avatar.textContent = player.initial;
      }
      const human = game.players.find((player) => player.isHuman) || game.players[0];
      const humanAvatar = byId("humanAvatar");
      if (humanAvatar) humanAvatar.textContent = human.initial;
      const humanPartner = byId("humanPartner");
      if (humanPartner) {
        const partner = game.players[human.partnerId];
        humanPartner.textContent = "Pareja A · con " + (partner ? partner.name : "—");
      }
    },
    /** Turns the clicked name into a text field; saves on confirm. */
    editName(this: Guinote.Renderer, playerId: number) {
      const player = this.game.players[playerId];
      const button = document.querySelector<HTMLElement>('[data-name-seat="' + playerId + '"]');
      if (!player || !button || button.hidden) return;

      const container = button.parentElement!;
      const input = document.createElement("input");
      input.type = "text";
      input.className = "name-input";
      input.maxLength = G.Names.MAX;
      input.value = player.name;
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-label", "Nombre del asiento " + (player.seat || player.id));
      button.hidden = true;
      container.insertBefore(input, button);
      input.focus();
      input.select();

      let settled = false;
      const finish = (commit: boolean) => {
        if (settled) return;
        settled = true;
        const value = G.Names.clean(input.value);
        input.remove();
        button.hidden = false;
        if (commit && value && this.onRename) this.onRename(playerId, value);
        button.focus({ preventScroll: true });
      };

      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(false);
        }
      });
      input.addEventListener("blur", () => finish(true));
    },
    isActive(this: Guinote.Renderer, player: Guinote.Player) {
      return this.game.phase === "playing" && this.game.turn === player.id;
    },
    renderSeats(this: Guinote.Renderer, game: Guinote.Game) {
      for (const player of game.players) {
        const active = this.isActive(player);
        const pod = player.isHuman ? this.el.humanBar : byId("pod-" + player.id);
        if (!pod) continue;

        pod.classList.toggle("active", active);
        pod.dataset.team = String(player.team);
        this.updateSeatCount(player, pod);

        if (player.isHuman) {
          this.renderHumanHint(player, game, active);
        } else {
          this.renderOpponentStatus(player, game, active);
        }
      }
    },
    updateSeatCount(this: Guinote.Renderer, player: Guinote.Player, pod: HTMLElement) {
      if (player.isHuman) {
        if (this.el.humanCountNum) this.el.humanCountNum.textContent = String(player.hand.length);
        return;
      }
      const count = pod.querySelector(".cc-num");
      if (count) count.textContent = String(player.hand.length);
    },
    renderOpponentStatus(
      this: Guinote.Renderer,
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) {
      this.updateFan(player);
      const status = byId("status-" + player.id);
      if (!status) return;
      status.classList.toggle("thinking", active);
      status.textContent = this.opponentStatusText(player, game, active);
    },
    opponentStatusText(
      this: Guinote.Renderer,
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) {
      if (this.onlineAfk && this.onlineAfk[player.id] && game.phase === "playing") return "Ausente";
      if (active) return "Pensando";
      if (
        game.phase === "trickEnd" &&
        game.trickWinner &&
        game.trickWinner.playerId === player.id
      ) {
        return "Gana la baza";
      }
      if (game.phase === "handEnd" || game.phase === "matchEnd") return "Mano cerrada";
      if (game.phase === "playing" && game.lastPlay && game.lastPlay.playerId === player.id) {
        return "Ha jugado";
      }
      return "En espera";
    },
    renderHumanHint(
      this: Guinote.Renderer,
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) {
      if (this.el.humanHint) {
        this.el.humanHint.innerHTML = this.humanHintHTML(player, game, active);
      }
    },
    humanHintHTML(
      this: Guinote.Renderer,
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) {
      if (active) {
        const info = G.Rules.legalInfo(game, player);
        return info.must ? "<strong>" + info.must + "</strong>" : "Elige una carta.";
      }
      if (game.phase === "trickEnd" && game.trickWinner) {
        const winner = game.players[game.trickWinner.playerId];
        return (
          "Baza para <strong>" + (winner.team === 0 ? "nosotros" : "los rivales") + "</strong>."
        );
      }
      if (game.phase === "handEnd" || game.phase === "matchEnd") {
        return game.lastHand
          ? game.lastHand.winnerTeam === 0
            ? "Mano ganada."
            : "Mano perdida."
          : "Mano cerrada.";
      }
      return "Esperando tu turno…";
    },
    updateFan(this: Guinote.Renderer, player: Guinote.Player) {
      const fan = byId("fan-" + player.id);
      if (!fan) return;
      const n = player.hand.length;
      if (fan.dataset.count === String(n)) return;
      fan.dataset.count = String(n);
      fan.innerHTML = "";
      if (n === 0) {
        fan.classList.add("empty");
        return;
      }
      fan.classList.remove("empty");
      fan.style.setProperty("--n", String(n));
      for (let i = 0; i < n; i++) {
        const back = document.createElement("span");
        back.className = "mini-back";
        back.style.setProperty("--i", String(i));
        back.style.setProperty("--n", String(n));
        fan.appendChild(back);
      }
    },
    renderHand(this: Guinote.Renderer, game: Guinote.Game) {
      const player = game.players[0];
      const hand = player.hand.slice().sort(G.Game.compareCards(game.trumpSuit, this.handOrder));
      const humanTurn = game.phase === "playing" && game.turn === 0;

      const sig =
        hand.map((card) => card.id).join("|") +
        ":" +
        game.turn +
        ":" +
        game.phase +
        ":" +
        (humanTurn ? "1" : "0") +
        ":" +
        game.trumpSuit +
        ":" +
        game.stockRemaining +
        ":" +
        this.handOrder;

      if (sig === this.handSig) return;
      this.handSig = sig;

      if (hand.length === 0) {
        this.el.humanHand.innerHTML = '<div class="hand-empty">Sin cartas</div>';
        this.prevHandIds = new Set();
        return;
      }

      const legalInfo = humanTurn ? G.Rules.legalInfo(game, player) : null;
      const legalIds = new Set(legalInfo ? legalInfo.cards.map((card) => card.id) : []);
      const previous = this.prevHandIds;
      const current = new Set(hand.map((card) => card.id));

      // Replacing the innerHTML destroys focus: remember where it was to restore it.
      const active = document.activeElement as HTMLElement | null;
      const focusedCardId =
        active && active.dataset && this.el.humanHand.contains(active)
          ? active.dataset.cardId
          : null;

      const html = hand
        .map((card) => {
          const classes = ["card", "suit-" + card.suit, "card-btn"];
          const isNew = !previous.has(card.id);
          if (isNew && this.animations) classes.push("enter");

          let title = card.fullName + (card.value ? " · " + card.value + " puntos" : "");
          let label = card.fullName + (card.value ? ", " + card.value + " puntos" : "");
          let disabledAttr = "";
          if (legalInfo) {
            if (legalIds.has(card.id)) {
              classes.push("playable", "legal-glow");
            } else {
              classes.push("illegal");
              title += " — " + (legalInfo.must || "No es legal ahora mismo.");
              label +=
                ". No es legal ahora mismo: " + (legalInfo.must || "no puedes jugar esta carta.");
            }
          } else {
            classes.push("inactive");
            label += ". Espera tu turno.";
            disabledAttr = ' aria-disabled="true"';
          }

          return (
            '<button type="button" class="' +
            classes.join(" ") +
            '" data-card-id="' +
            card.id +
            '" aria-label="' +
            label +
            '"' +
            disabledAttr +
            ' title="' +
            title +
            '">' +
            cardFaceHTML(card) +
            "</button>"
          );
        })
        .join("");

      this.el.humanHand.innerHTML = html;
      this.prevHandIds = current;
      if (focusedCardId) this.restoreHandFocus(focusedCardId);
    },
    renderHandTools(this: Guinote.Renderer, game: Guinote.Game) {
      const player = game.players[0];
      const available = game.availableDeclarations ? game.availableDeclarations(0) : [];
      const canExchange = game.canExchangeSeven ? game.canExchangeSeven(0) : false;
      const showOrder = player.hand.length > 0;
      const sig = [
        this.handOrder,
        showOrder ? "1" : "0",
        game.handNumber,
        game.phase,
        game.canteTaken ? "1" : "0",
        canExchange ? "1" : "0",
        game.trumpCard ? game.trumpCard.id : "",
        available.map((option) => option.points + ":" + option.suit).join(","),
      ].join(":");
      if (sig === this.toolsSig) return;
      this.toolsSig = sig;

      const parts = [];
      if (showOrder) {
        const side = this.handOrder === "left" ? "izquierda" : "derecha";
        const other = this.handOrder === "left" ? "derecha" : "izquierda";
        parts.push(
          '<button class="hand-chip" type="button" data-action="hand-order" ' +
            'title="Poner los triunfos a la ' +
            other +
            '">Triunfo a la ' +
            side +
            "</button>",
        );
      }
      if (canExchange) {
        const visible = game.trumpCard ? game.trumpCard.fullName : "la carta descubierta";
        parts.push(
          '<button class="hand-chip declaration" type="button" data-action="exchange" ' +
            'title="Cambiar el siete de triunfo por ' +
            visible +
            '">Cambiar el siete</button>' +
            '<button class="hand-chip" type="button" data-action="pass-exchange" ' +
            'title="Conservar el siete de triunfo">No cambiar</button>',
        );
      }
      for (const option of available) {
        const points = option.points;
        const pair = points === 40 ? "Rey y Sota de triunfo" : "Rey y Sota de " + option.suit;
        const label = points === 40 ? "Cantar 40" : "Cantar 20 en " + option.suit;
        parts.push(
          '<button class="hand-chip declaration" type="button" data-action="declare" ' +
            'data-points="' +
            points +
            '" data-suit="' +
            option.suit +
            '" ' +
            'title="Cantar ' +
            points +
            " con " +
            pair +
            '">' +
            label +
            "</button>",
        );
      }
      if (available.length > 0) {
        parts.push(
          '<button class="hand-chip" type="button" data-action="pass-cante" ' +
            'title="No cantar en esta baza">Pasar</button>',
        );
      }

      this.el.handTools.hidden = parts.length === 0;
      this.el.handTools.innerHTML = parts.join("");
    },
    /** Human preference: trumps on the left or on the right. */
    setHandOrder(this: Guinote.Renderer, order: string) {
      const next = order === "right" ? "right" : "left";
      if (next === this.handOrder) return;
      this.handOrder = next;
      this.handSig = "";
      this.toolsSig = "";
    },
    /** Returns focus to the hand after repainting it, without scroll jumps. */
    restoreHandFocus(this: Guinote.Renderer, cardId: string) {
      const same = this.el.humanHand.querySelector('[data-card-id="' + cardId + '"]');
      const target = same || this.el.humanHand.querySelector(".playable") || this.el.humanHand;
      (target as HTMLElement).focus({ preventScroll: true });
    },
    clearTrickEls(this: Guinote.Renderer) {
      for (const slot of this.trickEls.values()) {
        if (slot.parentNode) slot.parentNode.removeChild(slot);
      }
      this.trickEls.clear();
    },
    renderTrick(this: Guinote.Renderer, game: Guinote.Game) {
      const trick = game.trick;

      if (!trick || trick.length === 0) {
        this.clearTrickEls();
        if (this.trickCenter) {
          if (game.phase === "idle") {
            this.trickCenter.innerHTML = "Baza";
          } else if (game.phase === "handEnd" || game.phase === "matchEnd") {
            this.trickCenter.innerHTML = "Mano cerrada";
          } else {
            this.trickCenter.innerHTML = "Baza <b>" + game.currentTrickNumber + "</b>";
          }
        }
        return;
      }

      for (let i = 0; i < trick.length; i++) {
        const play = trick[i];
        const existing = this.trickEls.get(play.playerId);
        if (existing && existing.dataset.cardId === play.card.id) continue;
        if (existing) {
          existing.remove();
          this.trickEls.delete(play.playerId);
        }

        const player = game.players[play.playerId];
        const direction = player.seat;

        const slot = document.createElement("div");
        slot.className = "trick-slot";
        slot.dataset.seat = String(SEAT_INDEX[direction]);
        slot.dataset.playerId = String(play.playerId);
        slot.dataset.cardId = play.card.id;

        const card = document.createElement("div");
        card.className =
          "card suit-" + play.card.suit + (this.animations ? " enter-" + direction : "");
        card.dataset.cardId = play.card.id;
        card.setAttribute("aria-label", play.card.fullName);
        card.innerHTML = cardFaceHTML(play.card);

        slot.appendChild(card);
        this.el.trickArea.appendChild(slot);
        this.trickEls.set(play.playerId, slot);
      }

      const winnerId =
        game.phase === "trickEnd" && game.trickWinner ? game.trickWinner.playerId : null;

      for (const [playerId, slot] of this.trickEls) {
        slot.classList.toggle("winner", winnerId !== null && playerId === winnerId);
        slot.classList.toggle("loser", winnerId !== null && playerId !== winnerId);
      }

      if (this.trickCenter) {
        const points = trick.reduce((sum, play) => sum + play.card.value, 0);
        this.trickCenter.innerHTML =
          "Baza <b>" + game.currentTrickNumber + "</b> · " + points + " pts";
      }
    },
    renderStock(this: Guinote.Renderer, game: Guinote.Game) {
      const sig = [
        game.stockRemaining,
        game.stock.length,
        game.trumpCardDrawn,
        game.trumpSuit,
        game.trumpCard ? game.trumpCard.id : "",
        game.handNumber,
      ].join(":");
      if (sig === this.stockSig) return;
      this.stockSig = sig;

      const remaining = game.stockRemaining;

      if (!game.trumpCard) {
        this.el.stockArea.className = "stock-area";
        this.el.stockArea.innerHTML =
          '<div class="stock-deck"><div class="back-stack">' +
          cardBackHTML() +
          cardBackHTML() +
          cardBackHTML() +
          "</div></div>" +
          '<div class="stock-trump"><div class="stock-medallion">' +
          '<svg viewBox="0 0 16 20" aria-hidden="true"><use href="#ico-card"></use></svg>' +
          '</div><span class="stock-label">Mazo</span></div>';
        this.el.stockArea.setAttribute("aria-label", "Mazo sin repartir");
        return;
      }

      if (remaining === 0) {
        this.el.stockArea.className = "stock-area empty";
        this.el.stockArea.innerHTML =
          '<div class="stock-medallion">' +
          suitIcon(game.trumpSuit) +
          "</div>" +
          '<span class="stock-label">Arrastre</span>';
        this.el.stockArea.setAttribute(
          "aria-label",
          "Mazo agotado. Triunfo: " + SUITS[game.trumpSuit as Guinote.Suit].name,
        );
        return;
      }

      this.el.stockArea.className = "stock-area";
      this.el.stockArea.innerHTML =
        '<div class="stock-deck"><div class="back-stack">' +
        cardBackHTML() +
        cardBackHTML() +
        cardBackHTML() +
        '</div><span class="stock-count">' +
        remaining +
        "</span></div>" +
        '<div class="stock-trump">' +
        (game.trumpCardDrawn
          ? '<div class="stock-medallion">' + suitIcon(game.trumpSuit) + "</div>"
          : cardHTML(game.trumpCard, { mini: true })) +
        '<span class="stock-label">Triunfo · ' +
        SUITS[game.trumpSuit as Guinote.Suit].name +
        "</span>" +
        "</div>";

      this.el.stockArea.setAttribute(
        "aria-label",
        "Quedan " + remaining + " cartas. Triunfo: " + SUITS[game.trumpSuit as Guinote.Suit].name,
      );
    },
    renderScore(this: Guinote.Renderer, game: Guinote.Game) {
      /* The match is measured in piedras; the hand only in points. */
      this.el.matchUs.textContent = String(game.stones[0]);
      this.el.matchThem.textContent = String(game.stones[1]);
      this.el.handUs.textContent = String(game.handPoints[0]);
      this.el.handThem.textContent = String(game.handPoints[1]);
      setStones(this.el.stonesUs, game.stones[0], game.matchTarget);
      setStones(this.el.stonesThem, game.stones[1], game.matchTarget);
      if (this.el.stonesTarget) {
        this.el.stonesTarget.innerHTML = "A <b>" + game.matchTarget + "</b> piedras";
      }

      setStones(this.el.scoreboardStonesUs, game.stones[0], game.matchTarget);
      setStones(this.el.scoreboardStonesThem, game.stones[1], game.matchTarget);
      if (this.el.scoreboardTarget) {
        this.el.scoreboardTarget.textContent = "A " + game.matchTarget + " piedras";
      }
      this.el.scoreboardPointsUs.textContent = String(game.handPoints[0]);
      this.el.scoreboardPointsThem.textContent = String(game.handPoints[1]);
      this.el.totalUs.textContent = String(game.totalPoints[0]);
      this.el.totalThem.textContent = String(game.totalPoints[1]);
    },
    /**
     * Room-only status the engine cannot know: a lost socket and the AFK seat
     * that is about to be played by the AI. `remainingMs` is the server's wait.
     */
    setOnlineStatus(
      this: Guinote.Renderer,
      afk: boolean[] | null,
      remainingMs?: number | null,
      offline?: boolean,
    ) {
      this.onlineAfk = afk || null;
      this.onlineOffline = !!offline;
      this.onlineTurnSeconds =
        typeof remainingMs === "number" ? Math.max(0, Math.ceil(remainingMs / 1000)) : null;
      if (this.game) this.renderStatus(this.game);
    },
    onlineCountdown(this: Guinote.Renderer) {
      if (this.onlineTurnSeconds == null) return "";
      return " · la IA juega en " + this.onlineTurnSeconds + " s";
    },
    renderStatus(this: Guinote.Renderer, game: Guinote.Game) {
      let main = "La mesa está lista";
      let sub = "Pulsa «Nueva partida»";
      let tone = "";
      let sr = "";

      if (this.onlineOffline) {
        main = "Sin conexión";
        sub = "Reconectando con la mesa…";
        tone = "warn";
      } else if (game.phase === "idle") {
        main = "La mesa está lista";
        sub = "Pulsa «Nueva partida»";
      } else if (game.phase === "playing") {
        const player = game.players[game.turn];
        const absent = !!(this.onlineAfk && this.onlineAfk[player.id]);
        if (player.isHuman) {
          /* The seat and the hand carry the turn visually; the banner keeps the
           table state and only announces the turn to assistive tech. */
          main = absent
            ? "Juega la IA por ti"
            : "Baza " + game.currentTrickNumber + " de " + game.totalTricks;
          sub = absent
            ? "No has respondido" + this.onlineCountdown()
            : "Mano " + game.handNumber + this.onlineCountdown();
          sr = absent ? "" : "Tu turno. ";
          if (absent) tone = "warn";
        } else {
          main = "Turno de " + player.name + (absent ? " · ausente" : "");
          sub = absent
            ? "La IA juega por " + player.name + this.onlineCountdown()
            : game.stockExhausted
              ? "Arrastre · pensando carta"
              : "Fase libre · pensando carta";
          if (absent) tone = "warn";
        }
      } else if (game.phase === "trickEnd" && game.trickWinner) {
        const winner = game.players[game.trickWinner.playerId];
        const points =
          G.Scoring.trickPoints(game.trick) + (game.isLastTrick ? G.Scoring.LAST_TRICK_BONUS : 0);
        main = "Baza para " + (winner.team === 0 ? "nosotros" : "los rivales");
        sub = "+" + points + " puntos · " + winner.name;
        tone = winner.team === 0 ? "us" : "them";
      } else if (game.phase === "handEnd") {
        main = "Mano terminada";
        sub = game.lastHand ? game.lastHand.points[0] + " – " + game.lastHand.points[1] : "";
      } else if (game.phase === "matchEnd") {
        main = "Partida terminada";
        sub = "Tanteo final " + game.stones[0] + " – " + game.stones[1];
      }

      if (this.el.statusSr) this.el.statusSr.textContent = sr;
      this.el.statusMain.textContent = main;
      this.el.statusSub.textContent = sub;
      this.el.statusBanner.dataset.tone = tone;
    },
    flashSeat(this: Guinote.Renderer, playerId: number | undefined) {
      const pod = playerId === 0 ? this.el.humanBar : byId("pod-" + playerId);
      if (!pod) return;
      pod.classList.remove("played");
      void pod.offsetWidth;
      pod.classList.add("played");
      setTimeout(
        () => pod.classList.remove("played"),
        Math.round(TIMING.playedFlash * this.animTime),
      );
    },
    shakeCard(this: Guinote.Renderer, cardId: string) {
      const button = this.el.humanHand.querySelector('[data-card-id="' + cardId + '"]');
      if (!button) return;
      button.classList.remove("hint-wrong");
      void (button as HTMLElement).offsetWidth;
      button.classList.add("hint-wrong");
      setTimeout(
        () => button.classList.remove("hint-wrong"),
        Math.round(TIMING.cardShake * this.animTime),
      );
    },
  });
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
