/* ==========================================================================
   renderer.js · Dibujo de naipes y actualización de la interfaz
   ========================================================================== */
(function (G) {
  "use strict";

  const SUITS = G.SUITS;
  const TEAM_NAMES = G.TEAM_NAMES;

  /* ------------------------------------------------------------------------
     Dibujo de naipes
     ------------------------------------------------------------------------ */

  const PIP_LAYOUTS = {
    1: [[50, 71, 39]],
    2: [[50, 45, 23], [50, 96, 23]],
    3: [[50, 37, 21], [50, 71, 21], [50, 105, 21]],
    4: [[34, 45, 21], [66, 45, 21], [34, 97, 21], [66, 97, 21]],
    5: [[34, 41, 19], [66, 41, 19], [50, 71, 19], [34, 101, 19], [66, 101, 19]],
    6: [[34, 37, 19], [66, 37, 19], [34, 71, 19], [66, 71, 19], [34, 105, 19], [66, 105, 19]],
    7: [[34, 34, 18], [66, 34, 18], [34, 64, 18], [66, 64, 18], [50, 80, 18], [34, 106, 18], [66, 106, 18]]
  };

  function suitIcon(suit, extraClass) {
    return '<svg class="' + (extraClass || "") + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<use href="#sym-' + suit + '"></use></svg>';
  }

  function pipsSVG(card) {
    const layout = PIP_LAYOUTS[card.rank] || [];
    const pips = layout.map(([cx, cy, size]) => {
      return '<use href="#sym-' + card.suit + '" x="' + (cx - size / 2) +
        '" y="' + (cy - size / 2) + '" width="' + size + '" height="' + size + '"></use>';
    }).join("");
    return '<svg class="art-svg" viewBox="0 0 100 140" aria-hidden="true">' + pips + "</svg>";
  }

  function courtFrame() {
    return '' +
      '<rect x="12" y="9" width="76" height="122" rx="11" fill="none" stroke="currentColor" stroke-opacity=".22"/>' +
      '<rect x="15" y="12" width="70" height="116" rx="9" fill="currentColor" opacity=".045"/>' +
      '<path d="M20 118c7-3 14-3 21 0M59 118c7-3 14-3 21 0" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width=".8"/>';
  }

  function courtSVG(card) {
    const s = card.suit;
    const useSuit = (x, y, size) =>
      '<use href="#sym-' + s + '" x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '"></use>';

    let figure = "";

    if (card.rank === 12) {
      /* REY: corona, barba y manto con el emblema del palo. */
      figure = '' +
        '<path d="M27 121c-2-24 4-42 14-51h18c10 9 16 27 14 51z" fill="currentColor" opacity=".84"/>' +
        '<path d="M33 82c4 12 6 26 6 39H30c-1-14 0-28 3-39z" fill="currentColor" opacity=".34"/>' +
        '<path d="M67 82c-4 12-6 26-6 39h9c1-14 0-28-3-39z" fill="currentColor" opacity=".34"/>' +
        '<path d="M34 70c10 10 22 10 32 0l3 9c-13 11-25 11-38 0z" fill="#f7efdd" stroke="#cbb98e" stroke-width=".8"/>' +
        '<circle cx="39" cy="75" r=".9" fill="#4b3b24"/><circle cx="45" cy="79" r=".9" fill="#4b3b24"/>' +
        '<circle cx="55" cy="79" r=".9" fill="#4b3b24"/><circle cx="61" cy="75" r=".9" fill="#4b3b24"/>' +
        '<path d="M43 62h14v14H43z" fill="#f0c9a0"/>' +
        '<ellipse cx="50" cy="45" rx="13" ry="14" fill="#f0c9a0"/>' +
        '<circle cx="36.5" cy="46" r="2.1" fill="#e2b68c"/><circle cx="63.5" cy="46" r="2.1" fill="#e2b68c"/>' +
        '<path d="M38 48c0 12 5 19 12 21 7-2 12-9 12-21-4 10-8 13-12 13s-8-3-12-13z" fill="#efe8da"/>' +
        '<path d="M44 55c4-2 8-2 12 0-2 2-4 2.5-6 2.5s-4-.5-6-2.5z" fill="#ded4bf"/>' +
        '<circle cx="45.5" cy="45" r="1.25" fill="#2b1c12"/><circle cx="54.5" cy="45" r="1.25" fill="#2b1c12"/>' +
        '<path d="M45 51c3 2.5 7 2.5 10 0" fill="none" stroke="#9c6048" stroke-width="1" stroke-linecap="round"/>' +
        '<path d="M35 36V22l7 6 8-11 8 11 7-6v14z" fill="#e8c56a" stroke="#a8791f" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<rect x="35" y="34" width="30" height="4" rx="1" fill="#c99a36" stroke="#a8791f" stroke-width=".7"/>' +
        '<circle cx="50" cy="25" r="1.8" fill="#b3262b"/><circle cx="42" cy="28" r="1.2" fill="#b3262b"/><circle cx="58" cy="28" r="1.2" fill="#b3262b"/>' +
        useSuit(40, 92, 20);
    } else if (card.rank === 11) {
      /* CABALLO: cabeza de caballo con brida y crin. */
      figure = '' +
        '<path d="M43 122c0-17 2-30 10-40-8-1-16 2-21-1-5-3-4-9 2-12l22-9c1-11 6-19 14-21 7-2 12 3 11 10l-4 8c4 11 3 29-1 41-3 10-4 18-4 24z" fill="#8b5a2b"/>' +
        '<path d="M55 60c-1-11 4-19 14-21-5 6-5 12-1 20-5-3-9-3-13 1z" fill="#5d3a1b"/>' +
        '<path d="M68 41l4-12 6 13z" fill="#7a4c22"/>' +
        '<path d="M32 81c-3 4-1 8 4 8 2 0 4-1 5-3-4-1-7-3-9-5z" fill="#a8713c"/>' +
        '<circle cx="34.5" cy="83.5" r="1.1" fill="#3a2310"/>' +
        '<circle cx="63" cy="57" r="1.6" fill="#2b1c12"/><circle cx="63.5" cy="56.5" r=".45" fill="#fff"/>' +
        '<path d="M35 77c7 3 15 3 22 0" fill="none" stroke="#e8c56a" stroke-width="1.3"/>' +
        '<path d="M57 76l9 15" stroke="#c99a36" stroke-width="1.1"/>' +
        '<path d="M55 64c4 2 7 5 8 9" fill="none" stroke="#6e4520" stroke-width="1" opacity=".65"/>' +
        useSuit(52, 98, 18);
    } else {
      /* SOTA: joven con gorro, airón y el emblema en la mano. */
      figure = '' +
        '<path d="M34 122c-1-24 3-41 12-49h8c9 8 13 25 12 49z" fill="currentColor" opacity=".84"/>' +
        '<rect x="38" y="96" width="24" height="5" rx="1" fill="#3a2a1a" opacity=".72"/>' +
        '<rect x="47" y="94.5" width="6" height="7" rx="1.5" fill="#e8c56a"/>' +
        '<path d="M42 72l8 10 8-10" fill="#f7efdd" stroke="#cbb98e" stroke-width=".8"/>' +
        '<path d="M45 61h10v13H45z" fill="#e8bd93"/>' +
        '<ellipse cx="50" cy="46" rx="12" ry="13" fill="#f0c9a0"/>' +
        '<path d="M37 45c-2-13 4-18 13-18s15 5 13 18c-3-9-7-11-13-11s-10 2-13 11z" fill="#6b3f1d"/>' +
        '<path d="M34 36c10-12 22-12 32 0l-3 5c-8-7-18-7-26 0z" fill="#7a1f2b"/>' +
        '<path d="M63 34c6-6 11-5 13-1-4 1-6 4-7 8z" fill="#e8c56a"/>' +
        '<circle cx="45.5" cy="45" r="1.2" fill="#2b1c12"/><circle cx="54.5" cy="45" r="1.2" fill="#2b1c12"/>' +
        '<path d="M46 51c2.5 2 5.5 2 8 0" fill="none" stroke="#9c6048" stroke-width="1" stroke-linecap="round"/>' +
        '<path d="M40 83h20v15c0 8-10 14-10 14s-10-6-10-14z" fill="#f7efdd" stroke="#cbb98e" stroke-width=".8"/>' +
        useSuit(44, 87, 12);
    }

    return '<svg class="art-svg" viewBox="0 0 100 140" aria-hidden="true">' +
      courtFrame() + figure + "</svg>";
  }

  function cardFaceHTML(card) {
    const art = card.isFigure ? courtSVG(card) : pipsSVG(card);
    const fig = card.isFigure ? '<span class="fig-label">' + card.name + "</span>" : "";
    return '<div class="card-skin">' +
      '<span class="corner tl"><b>' + card.label + '</b>' + suitIcon(card.suit) + "</span>" +
      '<div class="card-art">' + art + "</div>" +
      '<span class="corner br"><b>' + card.label + '</b>' + suitIcon(card.suit) + "</span>" +
      fig +
      "</div>";
  }

  function cardHTML(card, options) {
    const opts = options || {};
    const classes = ["card", "suit-" + card.suit];
    if (opts.mini) classes.push("mini");
    if (opts.extraClass) classes.push(opts.extraClass);
    return '<div class="' + classes.join(" ") + '"' +
      (opts.attrs ? " " + opts.attrs : "") +
      ' aria-label="' + card.fullName + '">' +
      cardFaceHTML(card) + "</div>";
  }

  function cardBackHTML(extraClass) {
    return '<div class="card card-back' + (extraClass ? " " + extraClass : "") +
      '" aria-hidden="true"><span class="back-emblem">G</span></div>';
  }

  function chipHTML(card) {
    return '<span class="chip suit-' + card.suit + '" title="' + card.fullName + '">' +
      card.label + suitIcon(card.suit) + "</span>";
  }

  function stonesHTML(count, total) {
    const n = total || 5;
    let html = "";
    for (let i = 0; i < n; i++) {
      html += '<span class="stone' + (i < count ? " on" : "") + '"></span>';
    }
    return html;
  }

  /* ------------------------------------------------------------------------
     Renderer
     ------------------------------------------------------------------------ */

  const byId = (id) => document.getElementById(id);

  class Renderer {
    constructor(game) {
      this.game = game;
      this.animations = true;
      this.onCardClick = null;
      this.trickEls = new Map();
      this.handSig = "";
      this.prevHandIds = new Set();
      this.historySig = "";
      this.logSig = "";
      this.stockSig = "";
      this.trumpPanelSig = "";
      this.resultHandlers = null;
      this.resultIsMatch = false;
      this.confirmCallback = null;
      this.lastFocus = null;
      this.toastTimer = null;

      this.el = {
        humanBar: byId("humanBar"),
        humanHand: byId("humanHand"),
        humanHint: null,
        stockArea: byId("stockArea"),
        statusBanner: byId("statusBanner"),
        statusMain: byId("statusMain"),
        statusSub: byId("statusSub"),
        trickArea: byId("trickArea"),
        toast: byId("tableToast"),
        stonesUs: byId("stonesUs"),
        stonesThem: byId("stonesThem"),
        ptsUs: byId("ptsUs"),
        ptsThem: byId("ptsThem"),
        sidebarTrump: byId("sidebarTrump"),
        trumpName: byId("trumpName"),
        phaseText: byId("phaseText"),
        phaseChip: byId("phaseChip"),
        tableMeta: byId("tableMeta"),
        handNoChip: byId("handNoChip"),
        trickCountChip: byId("trickCountChip"),
        tanteo: byId("tanteo"),
        history: byId("history"),
        log: byId("log"),
        overlayConfirm: byId("overlayConfirm"),
        confirmTitle: byId("confirmTitle"),
        confirmText: byId("confirmText"),
        confirmOk: byId("confirmOk"),
        confirmCancel: byId("confirmCancel"),
        overlayResult: byId("overlayResult"),
        resultEyebrow: byId("resultEyebrow"),
        resultTitle: byId("resultTitle"),
        resultSub: byId("resultSub"),
        resultScore: byId("resultScore"),
        resultScoreLabel: byId("resultScoreLabel"),
        resultStones: byId("resultStones"),
        resultActions: byId("resultActions"),
        autoNext: byId("autoNext"),
        autoNextText: byId("autoNextText"),
        confetti: byId("confetti"),
        overlayRules: byId("overlayRules"),
        rulesClose: byId("rulesClose"),
        rulesCloseTop: byId("rulesCloseTop")
      };

      this.buildBase();
      this.bindModalEvents();

      this.el.humanHand.addEventListener("click", (event) => {
        const button = event.target.closest("[data-card-id]");
        if (!button) return;
        if (this.onCardClick) this.onCardClick(button.dataset.cardId, button);
      });
    }

    /* ---------------------------------------------------------------------
       Construcción inicial
       --------------------------------------------------------------------- */
    buildBase() {
      const game = this.game;

      /* Asientos rivales */
      for (const player of game.players) {
        if (player.isHuman) continue;
        const isSide = player.seat === "left" || player.seat === "right";
        const pod = document.createElement("div");
        pod.className = "pod" + (isSide ? " side" : "");
        pod.id = "pod-" + player.id;
        pod.dataset.team = String(player.team);
        pod.innerHTML =
          '<div class="avatar">' + player.initial + "</div>" +
          '<div class="pod-main">' +
            '<div class="pod-name">' + player.name +
              " <small>" + G.TEAM_TAGS[player.team] + "</small></div>" +
            '<div class="pod-meta">' +
              '<span class="card-count"><svg viewBox="0 0 16 20" aria-hidden="true"><use href="#ico-card"></use></svg>' +
              '<span class="cc-num">0</span></span>' +
              '<span class="pod-status" id="status-' + player.id + '">En espera</span>' +
            "</div>" +
          "</div>" +
          '<div class="mini-fan" id="fan-' + player.id + '"></div>' +
          '<div class="turn-badge">Turno</div>';
        const target = byId("seat-" + player.seat);
        if (target) target.appendChild(pod);
      }

      /* Jugador humano */
      this.el.humanBar.innerHTML =
        '<div class="avatar">T</div>' +
        '<div class="pod-main">' +
          '<div class="human-name">Tú <small>Pareja A · con Nuria</small></div>' +
          '<div class="human-hint" id="humanHint">La mesa está lista.</div>' +
        "</div>" +
        '<span class="human-count" title="Cartas en tu mano">' +
          '<svg viewBox="0 0 16 20" aria-hidden="true"><use href="#ico-card"></use></svg>' +
          '<b id="humanCountNum">0</b>' +
        "</span>" +
        '<div class="turn-badge">Turno</div>';
      this.el.humanHint = byId("humanHint");

      /* Marcador de piedras */
      this.el.stonesUs.innerHTML = stonesHTML(0);
      this.el.stonesThem.innerHTML = stonesHTML(0);

      /* Tanteo lateral */
      this.el.tanteo.innerHTML =
        '<div class="tanteo-row us">' +
          '<div class="tanteo-team">Nosotros <small>Pareja A</small></div>' +
          '<div class="tanteo-stones" id="tanteoStonesUs"></div>' +
          '<div class="tanteo-pts"><b id="tanteoPtsUs">0</b><small>pts mano</small></div>' +
        "</div>" +
        '<div class="tanteo-row them">' +
          '<div class="tanteo-team">Rivales <small>Pareja B</small></div>' +
          '<div class="tanteo-stones" id="tanteoStonesThem"></div>' +
          '<div class="tanteo-pts"><b id="tanteoPtsThem">0</b><small>pts mano</small></div>' +
        "</div>" +
        '<div class="tanteo-foot"><span>Acumulado <b id="totalUs">0</b> – <b id="totalThem">0</b></span>' +
        '<span class="target">A ' + game.matchTarget + " piedras</span></div>";

      /* Etiqueta central de la baza */
      this.el.trickArea.innerHTML = '<div class="trick-center" id="trickCenter">Baza</div>';
      this.trickCenter = byId("trickCenter");
    }

    bindModalEvents() {
      this.el.confirmCancel.addEventListener("click", () => this.closeConfirm());
      this.el.confirmOk.addEventListener("click", () => {
        const cb = this.confirmCallback;
        this.closeConfirm();
        if (cb) cb();
      });
      this.el.overlayConfirm.addEventListener("click", (event) => {
        if (event.target === this.el.overlayConfirm) this.closeConfirm();
      });

      this.el.rulesClose.addEventListener("click", () => this.closeRules());
      this.el.rulesCloseTop.addEventListener("click", () => this.closeRules());
      this.el.overlayRules.addEventListener("click", (event) => {
        if (event.target === this.el.overlayRules) this.closeRules();
      });

      this.el.resultActions.addEventListener("click", (event) => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const handler = this.resultHandlers && this.resultHandlers[button.dataset.action];
        if (handler) handler();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (this.el.overlayConfirm.classList.contains("open")) {
          this.closeConfirm();
        } else if (this.el.overlayRules.classList.contains("open")) {
          this.closeRules();
        }
      });
    }

    /* ---------------------------------------------------------------------
       Render principal
       --------------------------------------------------------------------- */
    render(game) {
      this.game = game || this.game;
      this.renderSeats(this.game);
      this.renderHand(this.game);
      this.renderTrick(this.game);
      this.renderStock(this.game);
      this.renderScore(this.game);
      this.renderStatus(this.game);
      this.renderSidebar(this.game);
      this.renderHistory(this.game);
      this.renderLog(this.game);
    }

    isActive(player) {
      return this.game.phase === "playing" && this.game.turn === player.id;
    }

    renderSeats(game) {
      for (const player of game.players) {
        const pod = player.isHuman
          ? this.el.humanBar
          : byId("pod-" + player.id);
        if (!pod) continue;

        const active = this.isActive(player);
        pod.classList.toggle("active", active);
        pod.dataset.team = String(player.team);

        const count = pod.querySelector(".cc-num");
        if (count) count.textContent = String(player.hand.length);

        if (!player.isHuman) {
          this.updateFan(player);
          const status = byId("status-" + player.id);
          if (status) {
            status.classList.remove("thinking");
            let text = "En espera";
            if (active) {
              text = "Pensando";
              status.classList.add("thinking");
            } else if (
              game.phase === "trickEnd" &&
              game.trickWinner &&
              game.trickWinner.playerId === player.id
            ) {
              text = "Gana la baza";
            } else if (game.phase === "handEnd" || game.phase === "matchEnd") {
              text = "Mano cerrada";
            } else if (
              game.phase === "playing" &&
              game.lastPlay &&
              game.lastPlay.playerId === player.id
            ) {
              text = "Ha jugado";
            }
            status.textContent = text;
          }
        }

        if (player.isHuman) {
          const count = byId("humanCountNum");
          if (count) count.textContent = String(player.hand.length);
        }

        if (player.isHuman && this.el.humanHint) {
          const hint = this.el.humanHint;
          if (active) {
            const info = G.Rules.legalInfo(game, player);
            hint.innerHTML = info.must ? "<strong>" + info.must + "</strong>" : "Elige una carta.";
          } else if (game.phase === "trickEnd" && game.trickWinner) {
            const winner = game.players[game.trickWinner.playerId];
            hint.innerHTML = "Baza para <strong>" +
              (winner.team === 0 ? "nosotros" : "los rivales") + "</strong>.";
          } else if (game.phase === "handEnd" || game.phase === "matchEnd") {
            hint.textContent = game.lastHand
              ? (game.lastHand.winnerTeam === 0 ? "Mano ganada." : "Mano perdida.")
              : "Mano cerrada.";
          } else {
            hint.textContent = "Esperando tu turno…";
          }
        }
      }
    }

    updateFan(player) {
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
    }

    renderHand(game) {
      const player = game.players[0];
      const hand = player.hand;
      const humanTurn = game.phase === "playing" && game.turn === 0;

      const sig = hand.map((card) => card.id).join("|") +
        ":" + game.turn + ":" + game.phase + ":" + (humanTurn ? "1" : "0") +
        ":" + game.trumpSuit + ":" + game.stockRemaining;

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

      const html = hand.map((card, index) => {
        const classes = ["card", "suit-" + card.suit, "card-btn"];
        const isNew = !previous.has(card.id);
        if (isNew && this.animations) classes.push("enter");

        let title = card.fullName + (card.value ? " · " + card.value + " puntos" : "");
        if (legalInfo) {
          if (legalIds.has(card.id)) {
            classes.push("playable", "legal-glow");
          } else {
            classes.push("illegal");
            title += " — " + (legalInfo.must || "No es legal ahora mismo.");
          }
        } else {
          classes.push("inactive");
        }

        return '<button type="button" class="' + classes.join(" ") +
          '" data-card-id="' + card.id + '" aria-label="' + card.fullName +
          (card.value ? ", " + card.value + " puntos" : "") +
          '"' + (legalInfo && !legalIds.has(card.id) ? ' aria-disabled="true"' : "") +
          ' title="' + title + '" style="--i:' + index + '">' +
          cardFaceHTML(card) + "</button>";
      }).join("");

      this.el.humanHand.innerHTML = html;
      this.prevHandIds = current;
    }

    clearTrickEls() {
      for (const slot of this.trickEls.values()) {
        if (slot.parentNode) slot.parentNode.removeChild(slot);
      }
      this.trickEls.clear();
    }

    renderTrick(game) {
      const trick = game.trick;

      if (!trick || trick.length === 0) {
        this.clearTrickEls();
        if (this.trickCenter) {
          if (game.phase === "idle") {
            this.trickCenter.innerHTML = "Baza";
          } else if (game.phase === "handEnd" || game.phase === "matchEnd") {
            this.trickCenter.innerHTML = "Mano cerrada";
          } else {
            this.trickCenter.innerHTML = "Baza <b>" + (game.tricksPlayed + 1) + "</b>";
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
        const seat = player.seat;
        const seatIndex = { bottom: 0, left: 1, top: 2, right: 3 }[seat];
        const direction = seat;

        const slot = document.createElement("div");
        slot.className = "trick-slot";
        slot.dataset.seat = String(seatIndex);
        slot.dataset.playerId = String(play.playerId);
        slot.dataset.cardId = play.card.id;

        const card = document.createElement("div");
        card.className = "card suit-" + play.card.suit +
          (this.animations ? " enter-" + direction : "");
        card.dataset.cardId = play.card.id;
        card.setAttribute("aria-label", play.card.fullName);
        card.innerHTML = cardFaceHTML(play.card);

        slot.appendChild(card);
        this.el.trickArea.appendChild(slot);
        this.trickEls.set(play.playerId, slot);
      }

      const winnerId = game.phase === "trickEnd" && game.trickWinner
        ? game.trickWinner.playerId
        : null;

      for (const [playerId, slot] of this.trickEls) {
        slot.classList.toggle("winner", winnerId !== null && playerId === winnerId);
        slot.classList.toggle("loser", winnerId !== null && playerId !== winnerId);
      }

      if (this.trickCenter) {
        const points = trick.reduce((sum, play) => sum + play.card.value, 0);
        this.trickCenter.innerHTML = "Baza <b>" + (game.tricksPlayed + 1) + "</b> · " +
          points + " pts";
      }
    }

    renderStock(game) {
      const sig = [game.stockRemaining, game.stock.length, game.trumpCardDrawn,
        game.trumpSuit, game.trumpCard ? game.trumpCard.id : "", game.handNumber].join(":");
      if (sig === this.stockSig) return;
      this.stockSig = sig;

      const remaining = game.stockRemaining;

      if (!game.trumpCard) {
        this.el.stockArea.className = "stock-area";
        this.el.stockArea.innerHTML =
          '<div class="stock-deck"><div class="back-stack">' +
            cardBackHTML() + cardBackHTML() + cardBackHTML() +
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
          '<div class="stock-medallion">' + suitIcon(game.trumpSuit) + "</div>" +
          '<span class="stock-label">Arrastre</span>';
        this.el.stockArea.setAttribute("aria-label",
          "Mazo agotado. Triunfo: " + SUITS[game.trumpSuit].name);
        return;
      }

      this.el.stockArea.className = "stock-area";
      this.el.stockArea.innerHTML =
        '<div class="stock-deck"><div class="back-stack">' +
          cardBackHTML() + cardBackHTML() + cardBackHTML() +
        '</div><span class="stock-count">' + remaining + "</span></div>" +
        '<div class="stock-trump">' +
          (game.trumpCardDrawn
            ? '<div class="stock-medallion">' + suitIcon(game.trumpSuit) + "</div>"
            : cardHTML(game.trumpCard, { mini: true })) +
          '<span class="stock-label">Triunfo · ' + SUITS[game.trumpSuit].name + "</span>" +
        "</div>";

      this.el.stockArea.setAttribute("aria-label",
        "Quedan " + remaining + " cartas. Triunfo: " + SUITS[game.trumpSuit].name);
    }

    renderScore(game) {
      this.el.ptsUs.textContent = String(game.handPoints[0]);
      this.el.ptsThem.textContent = String(game.handPoints[1]);
      this.el.stonesUs.innerHTML = stonesHTML(game.stones[0]);
      this.el.stonesThem.innerHTML = stonesHTML(game.stones[1]);

      const tUs = byId("tanteoStonesUs");
      const tThem = byId("tanteoStonesThem");
      if (tUs) tUs.innerHTML = stonesHTML(game.stones[0]);
      if (tThem) tThem.innerHTML = stonesHTML(game.stones[1]);

      const pUs = byId("tanteoPtsUs");
      const pThem = byId("tanteoPtsThem");
      if (pUs) pUs.textContent = String(game.handPoints[0]);
      if (pThem) pThem.textContent = String(game.handPoints[1]);

      const totalUs = byId("totalUs");
      const totalThem = byId("totalThem");
      if (totalUs) totalUs.textContent = String(game.totalPoints[0]);
      if (totalThem) totalThem.textContent = String(game.totalPoints[1]);
    }

    renderStatus(game) {
      let main = "La mesa está lista";
      let sub = "Pulsa «Nueva partida»";
      let tone = "";

      if (game.phase === "idle") {
        main = "La mesa está lista";
        sub = "Pulsa «Nueva partida»";
      } else if (game.phase === "playing") {
        const player = game.players[game.turn];
        if (player.isHuman) {
          main = "Tu turno";
          sub = "Mano " + game.handNumber + " · Baza " + (game.tricksPlayed + 1) + " de 10";
          tone = "warn";
        } else {
          main = "Turno de " + player.name;
          sub = game.arrastre ? "Arrastre · pensando carta" : "Fase libre · pensando carta";
        }
      } else if (game.phase === "trickEnd" && game.trickWinner) {
        const winner = game.players[game.trickWinner.playerId];
        const points = G.Scoring.trickPoints(game.trick) + (game.tricksPlayed === 9 ? 10 : 0);
        main = "Baza para " + (winner.team === 0 ? "nosotros" : "los rivales");
        sub = "+" + points + " puntos · " + winner.name;
        tone = winner.team === 0 ? "us" : "them";
      } else if (game.phase === "handEnd") {
        main = "Mano terminada";
        sub = game.lastHand
          ? game.lastHand.points[0] + " – " + game.lastHand.points[1]
          : "";
      } else if (game.phase === "matchEnd") {
        main = "Partida terminada";
        sub = "Tanteo final " + game.stones[0] + " – " + game.stones[1];
      }

      this.el.statusMain.textContent = main;
      this.el.statusSub.textContent = sub;
      this.el.statusBanner.dataset.tone = tone;
    }

    renderSidebar(game) {
      const trumpSig = [
        game.trumpSuit || "",
        game.trumpCard ? game.trumpCard.id : "",
        game.trumpCardDrawn ? 1 : 0,
        game.stockRemaining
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
          this.el.trumpName.textContent = "Triunfo · " + SUITS[game.trumpSuit].name;
        } else {
          this.el.sidebarTrump.innerHTML = cardHTML(game.trumpCard, { mini: true });
          this.el.trumpName.textContent = "Triunfo · " + SUITS[game.trumpSuit].name;
        }
      }

      let chip = "En espera";
      let chipClass = "panel-chip";
      let phase = "Pulsa «Nueva partida» para sentarte a la mesa.";

      if (game.phase === "playing") {
        if (game.stockRemaining > 0) {
          chip = "Fase libre";
          phase = "Quedan <b>" + game.stockRemaining + "</b> cartas en el mazo. " +
            "Puedes jugar cualquier carta y guardar triunfos.";
        } else {
          chip = "Arrastre";
          chipClass = "panel-chip arrastre";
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
        "Mano <b>" + game.handNumber + "</b>" +
        " · Baza <b>" + Math.min(game.tricksPlayed + 1, 10) + " / 10</b>" +
        " · Reparte <b>" + dealer + "</b>" +
        (game.phase === "playing" ? " · Sale <b>" + leader + "</b>" : "");
      this.el.handNoChip.textContent = "Mano " + game.handNumber;
      this.el.trickCountChip.textContent = game.tricksPlayed + " / 10";
    }

    renderHistory(game) {
      const last = game.history[game.history.length - 1];
      const sig = game.history.length + ":" + (last ? last.number : 0) + ":" + game.handNumber;
      if (sig === this.historySig) return;
      this.historySig = sig;

      if (game.history.length === 0) {
        this.el.history.innerHTML = '<p class="history-empty">Aún no se ha jugado ninguna baza.</p>';
        return;
      }

      const visible = game.history.slice(-5).reverse();
      this.el.history.innerHTML = visible.map((entry) => {
        const winner = game.players[entry.winnerId];
        const teamClass = entry.winnerTeam === 0 ? "us" : "them";
        const chips = entry.cards.map(chipHTML).join("");
        return '<div class="history-item">' +
          '<div class="history-head">' +
            '<span>Baza ' + entry.number + "</span>" +
            '<span class="history-win ' + teamClass + '">' + winner.name + " · " +
              TEAM_NAMES[entry.winnerTeam] + "</span>" +
            '<span class="history-points">+' + entry.points +
              (entry.last ? '<span class="ten">últimas</span>' : "") + "</span>" +
          "</div>" +
          '<div class="history-cards">' + chips + "</div>" +
        "</div>";
      }).join("");
    }

    renderLog(game) {
      const last = game.log[game.log.length - 1];
      const sig = game.log.length + ":" + (last ? last.id : 0);
      if (sig === this.logSig) return;
      this.logSig = sig;

      if (game.log.length === 0) {
        this.el.log.innerHTML = '<p class="log-empty">Sin jugadas todavía.</p>';
        return;
      }

      const visible = game.log.slice(-70);
      this.el.log.innerHTML = visible.map((entry) => {
        return '<div class="entry ' + entry.tone + '">' +
          '<span class="tag">M' + entry.hand + " B" + entry.trick + "</span>" +
          entry.text +
        "</div>";
      }).join("");
      this.el.log.scrollTop = this.el.log.scrollHeight;
    }

    /* ---------------------------------------------------------------------
       Avisos y animaciones
       --------------------------------------------------------------------- */
    showToast(main, sub, tone, duration) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.innerHTML = main + (sub ? "<small>" + sub + "</small>" : "");
      this.el.toast.dataset.tone = tone || "";
      this.el.toast.classList.add("show");
      this.toastTimer = setTimeout(() => {
        this.el.toast.classList.remove("show");
      }, duration || 1800);
    }

    toastTrick(info) {
      const winner = info.winner.player;
      const team = winner.team;
      const label = team === 0 ? "¡Baza para nosotros!" : "Baza para los rivales";
      this.showToast(label, "+" + info.points + " puntos", team === 0 ? "us" : "them", 1700);
    }

    flashSeat(playerId) {
      const pod = playerId === 0 ? this.el.humanBar : byId("pod-" + playerId);
      if (!pod) return;
      pod.classList.remove("played");
      void pod.offsetWidth;
      pod.classList.add("played");
      setTimeout(() => pod.classList.remove("played"), 480);
    }

    shakeCard(cardId) {
      const button = this.el.humanHand.querySelector('[data-card-id="' + cardId + '"]');
      if (!button) return;
      button.classList.remove("hint-wrong");
      void button.offsetWidth;
      button.classList.add("hint-wrong");
      setTimeout(() => button.classList.remove("hint-wrong"), 340);
    }

    setAnimations(on) {
      this.animations = !!on;
      document.body.classList.toggle("no-anim", !on);
    }

    reset() {
      this.handSig = "";
      this.prevHandIds = new Set();
      this.historySig = "";
      this.logSig = "";
      this.stockSig = "";
      this.trumpPanelSig = "";
      this.clearTrickEls();
      this.el.humanHand.innerHTML = "";
      this.hideToast();
    }

    hideToast() {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.classList.remove("show");
    }

    /* ---------------------------------------------------------------------
       Modales
       --------------------------------------------------------------------- */
    openConfirm(options) {
      this.lastFocus = document.activeElement;
      this.confirmCallback = options.onOk || null;
      this.el.confirmTitle.textContent = options.title || "¿Continuar?";
      this.el.confirmText.textContent = options.text || "";
      this.el.confirmOk.textContent = options.okLabel || "Continuar";
      this.el.confirmOk.className = "btn " + (options.danger ? "danger" : "primary");
      this.el.overlayConfirm.classList.add("open");
      this.el.overlayConfirm.setAttribute("aria-hidden", "false");
      setTimeout(() => this.el.confirmOk.focus(), 40);
    }

    closeConfirm() {
      this.el.overlayConfirm.classList.remove("open");
      this.el.overlayConfirm.setAttribute("aria-hidden", "true");
      this.confirmCallback = null;
      if (this.lastFocus && this.lastFocus.focus) this.lastFocus.focus();
    }

    openRules() {
      this.lastFocus = document.activeElement;
      const modal = byId("rulesModal");
      if (modal) modal.scrollTop = 0;
      this.el.overlayRules.classList.add("open");
      this.el.overlayRules.setAttribute("aria-hidden", "false");
      setTimeout(() => {
        if (modal) modal.focus({ preventScroll: true });
      }, 40);
    }

    closeRules() {
      this.el.overlayRules.classList.remove("open");
      this.el.overlayRules.setAttribute("aria-hidden", "true");
      if (this.lastFocus && this.lastFocus.focus) this.lastFocus.focus();
    }

    showResult(summary, isMatch, handlers) {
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
        this.el.resultSub.textContent = (winner === 0
          ? "Habéis conquistado la mesa."
          : "Los rivales se llevan la partida.") +
          " Última mano: " + us + "–" + them + ".";
      } else {
        this.el.resultTitle.textContent = winner === 0 ? "¡Mano para nosotros!" : "Mano para los rivales";
        this.el.resultSub.textContent = summary.tie
          ? "Empate a 65: la última baza decide la piedra."
          : "La pareja con más puntos se lleva la piedra.";
      }

      const bigUs = isMatch ? summary.stones[0] : us;
      const bigThem = isMatch ? summary.stones[1] : them;
      this.el.resultScoreLabel.textContent = isMatch ? "Tanteo final" : "Puntos de la mano";
      this.el.resultScore.innerHTML =
        '<div class="rs-us">' + bigUs + "<small>Nosotros</small></div>" +
        '<div class="rs-sep">–</div>' +
        '<div class="rs-them">' + bigThem + "<small>Rivales</small></div>";

      this.el.resultStones.innerHTML =
        '<div class="result-stone-group us">Nosotros <span class="stones">' +
          stonesHTML(summary.stones[0]) + "</span></div>" +
        '<div class="result-stone-group them">Rivales <span class="stones">' +
          stonesHTML(summary.stones[1]) + "</span></div>";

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
        const bar = this.el.autoNext.querySelector(".auto-bar");
        if (bar) {
          bar.style.animation = "none";
          void bar.offsetWidth;
          bar.style.animation = "";
        }
      }

      this.el.confetti.innerHTML = isMatch && winner === 0
        ? this.makeConfetti()
        : "";

      this.el.overlayResult.classList.add("open");
      this.el.overlayResult.setAttribute("aria-hidden", "false");
      setTimeout(() => {
        const first = this.el.resultActions.querySelector("button");
        if (first) first.focus();
      }, 50);
    }

    hideResult() {
      this.el.overlayResult.classList.remove("open");
      this.el.overlayResult.setAttribute("aria-hidden", "true");
      this.el.confetti.innerHTML = "";
      this.resultHandlers = null;
      this.resultIsMatch = false;
    }

    makeConfetti() {
      const colors = ["#e8c56a", "#6fdec0", "#f6efdc", "#c79a3f", "#ff9c96"];
      let html = "";
      for (let i = 0; i < 34; i++) {
        const left = (Math.random() * 100).toFixed(2);
        const duration = (2.4 + Math.random() * 2.1).toFixed(2);
        const delay = (Math.random() * 1.4).toFixed(2);
        const width = (4 + Math.random() * 5).toFixed(1);
        const height = (6 + Math.random() * 8).toFixed(1);
        const color = colors[Math.floor(Math.random() * colors.length)];
        html += '<i style="left:' + left + "%;--dur:" + duration + "s;--delay:" +
          delay + "s;width:" + width + "px;height:" + height + "px;background:" +
          color + '"></i>';
      }
      return html;
    }

    overlayOpen() {
      return this.el.overlayConfirm.classList.contains("open") ||
        this.el.overlayRules.classList.contains("open") ||
        this.el.overlayResult.classList.contains("open");
    }
  }

  G.Renderer = Renderer;
  G.CardArt = { cardFaceHTML, cardHTML, cardBackHTML, chipHTML, pipsSVG, courtSVG };
})(window.Guinote = window.Guinote || {});
