/* ==========================================================================
   renderer.js · Card drawing and interface updates
   ========================================================================== */
(function (G) {
  "use strict";

  const SUITS = G.SUITS;
  const TEAM_NAMES = G.TEAM_NAMES;

  const SEAT_INDEX = { bottom: 0, left: 1, top: 2, right: 3 };
  const TIMING = {
    modalFocus: 40,
    resultFocus: 50,
    playedFlash: 480,
    cardShake: 340,
    toast: 1800,
    trickToast: 1700
  };

  /* ------------------------------------------------------------------------
     Windows with a side rail (rules, options and room)
     On desktop the rail switches panes; on narrow screens the panes
     fold as an accordion, so the same state serves both.
     ------------------------------------------------------------------------ */
  const SHEET_MOBILE = "(max-width: 760px)";

  function sheetMobile() {
    return window.matchMedia(SHEET_MOBILE).matches;
  }

  function defaultSheetPane(root) {
    const item = root.querySelector(".sheet-nav-item");
    return item ? item.dataset.pane : null;
  }

  function currentSheetPane(root) {
    const open = root.querySelector(".sheet-pane.is-open");
    return open ? open.dataset.pane : null;
  }

  function selectSheetPane(root, name) {
    if (!root) return null;
    const mobile = sheetMobile();
    const target = name || defaultSheetPane(root);
    root.querySelectorAll(".sheet-nav-item").forEach((item) => {
      const active = item.dataset.pane === target;
      item.setAttribute("aria-expanded", String(active));
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });
    root.querySelectorAll(".sheet-pane").forEach((pane) => {
      pane.classList.toggle("is-open", pane.dataset.pane === target);
    });
    const body = root.querySelector(".sheet-body");
    if (body && !mobile) body.scrollTop = 0;
    return target;
  }

  function initSheet(root) {
    if (!root) return;
    selectSheetPane(root, currentSheetPane(root) || defaultSheetPane(root));
    root.addEventListener("click", (event) => {
      const item = event.target.closest(".sheet-nav-item");
      if (!item) return;
      selectSheetPane(root, item.dataset.pane);
    });
    const mq = window.matchMedia(SHEET_MOBILE);
    const onChange = () => {
      selectSheetPane(root, currentSheetPane(root) || defaultSheetPane(root));
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  /* ------------------------------------------------------------------------
     Card drawing
     ------------------------------------------------------------------------ */

  function suitIcon(suit, extraClass) {
    return '<svg class="' + (extraClass || "") + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<use href="#sym-' + suit + '"></use></svg>';
  }

  /* Real deck: every card is a crop of assets/cards/<suit>-<rank>.png. */
  function cardFaceHTML(card) {
    return '<div class="card-skin">' +
      '<img class="card-img" src="assets/cards/' + card.id + '.png" width="208" height="319"' +
      ' alt="" draggable="false">' +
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
      '" aria-hidden="true">' +
      '<img class="card-img" src="assets/cards/back.png" width="208" height="319"' +
      ' alt="" draggable="false">' +
      "</div>";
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

  /**
   * Paints the stones and announces them: color alone does not convey the score.
   */
  function setStones(el, count, total) {
    if (!el) return;
    const n = total || 5;
    el.innerHTML = stonesHTML(count, n);
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", count + " de " + n + " piedras");
  }

  /* ------------------------------------------------------------------------
     Renderer
     ------------------------------------------------------------------------ */

  const byId = (id) => document.getElementById(id);

  /** Names are typed by the user: they are always escaped before painting. */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  class Renderer {
    constructor(game) {
      this.game = game;
      this.animations = true;
      this.animTime = 1;
      this.onCardClick = null;
      this.onRename = null;
      this.trickEls = new Map();
      this.handSig = "";
      this.toolsSig = "";
      this.handOrder = "left";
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
        handTools: byId("handTools"),
        humanHint: null,
        humanCountNum: null,
        stockArea: byId("stockArea"),
        statusBanner: byId("statusBanner"),
        statusMain: byId("statusMain"),
        statusSub: byId("statusSub"),
        trickArea: byId("trickArea"),
        toast: byId("tableToast"),
        stonesUs: byId("stonesUs"),
        stonesThem: byId("stonesThem"),
        stonesTarget: byId("stonesTarget"),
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
        seedValue: byId("seedValue"),
        coachPanel: byId("coachPanel"),
        felt: byId("felt"),
        coachToggle: byId("coachToggle"),
        coachHeadline: byId("coachHeadline"),
        coachReasons: byId("coachReasons"),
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
        rulesModal: byId("rulesModal"),
        rulesCloseTop: byId("rulesCloseTop"),
        overlayOptions: byId("overlayOptions"),
        optionsModal: byId("optionsModal"),
        optionsCloseTop: byId("optionsCloseTop")
      };

      this.buildBase();
      this.bindModalEvents();
      initSheet(this.el.rulesModal);
      initSheet(this.el.optionsModal);

      this.el.humanHand.addEventListener("click", (event) => {
        const button = event.target.closest("[data-card-id]");
        if (!button) return;
        if (this.onCardClick) this.onCardClick(button.dataset.cardId, button);
      });
      document.addEventListener("click", (event) => {
        const target = event.target.closest("[data-name-seat]");
        if (!target) return;
        this.editName(Number(target.dataset.nameSeat));
      });
    }

    /* ---------------------------------------------------------------------
       Initial construction
       --------------------------------------------------------------------- */
    buildBase() {
      const game = this.game;

      /* Rival seats */
      for (const player of game.players) {
        if (player.isHuman) continue;
        const isSide = player.seat === "left" || player.seat === "right";
        const pod = document.createElement("div");
        pod.className = "pod" + (isSide ? " side" : "");
        pod.id = "pod-" + player.id;
        pod.dataset.team = String(player.team);
        pod.innerHTML =
          '<div class="avatar">' + escapeHtml(player.initial) + "</div>" +
          '<div class="pod-main">' +
            '<div class="pod-name">' +
              '<button class="name-btn" type="button" data-name-seat="' + player.id + '"' +
                ' title="Cambiar el nombre de ' + escapeHtml(player.name) + '"' +
                ' aria-label="Cambiar el nombre de ' + escapeHtml(player.name) + '">' +
                escapeHtml(player.name) + "</button>" +
              "<small>" + G.TEAM_TAGS[player.team] + "</small></div>" +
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

      /* Human player */
      const human = game.players[0];
      const partner = game.players[human.partnerId];
      this.el.humanBar.innerHTML =
        '<div class="avatar" id="humanAvatar">' + escapeHtml(human.initial) + "</div>" +
        '<div class="pod-main">' +
          '<div class="human-name">' +
            '<button class="name-btn" type="button" data-name-seat="' + human.id + '"' +
              ' title="Cambiar tu nombre" aria-label="Cambiar tu nombre">' +
              escapeHtml(human.name) + "</button>" +
            '<small id="humanPartner">Pareja A · con ' + escapeHtml(partner.name) + "</small>" +
          "</div>" +
          '<div class="human-hint" id="humanHint">La mesa está lista.</div>' +
        "</div>" +
        '<span class="human-count" title="Cartas en tu mano">' +
          '<svg viewBox="0 0 16 20" aria-hidden="true"><use href="#ico-card"></use></svg>' +
          '<b id="humanCountNum">0</b>' +
        "</span>" +
        '<div class="turn-badge">Turno</div>';
      this.el.humanHint = byId("humanHint");
      this.el.humanCountNum = byId("humanCountNum");

      /* Stone scoreboard */
      setStones(this.el.stonesUs, 0, game.matchTarget);
      setStones(this.el.stonesThem, 0, game.matchTarget);

      /* Side score */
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
        '<span class="target" id="tanteoTarget">A ' + game.matchTarget + " piedras</span></div>";

      this.el.tanteoStonesUs = byId("tanteoStonesUs");
      this.el.tanteoStonesThem = byId("tanteoStonesThem");
      this.el.tanteoPtsUs = byId("tanteoPtsUs");
      this.el.tanteoPtsThem = byId("tanteoPtsThem");
      this.el.totalUs = byId("totalUs");
      this.el.totalThem = byId("totalThem");
      this.el.tanteoTarget = byId("tanteoTarget");

      /* Central trick label */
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

      this.el.rulesCloseTop.addEventListener("click", () => this.closeRules());
      this.el.overlayRules.addEventListener("click", (event) => {
        if (event.target === this.el.overlayRules) this.closeRules();
      });

      this.el.optionsCloseTop.addEventListener("click", () => this.closeOptions());
      this.el.overlayOptions.addEventListener("click", (event) => {
        if (event.target === this.el.overlayOptions) this.closeOptions();
      });

      this.el.resultActions.addEventListener("click", (event) => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const handler = this.resultHandlers && this.resultHandlers[button.dataset.action];
        if (handler) handler();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          if (this.el.overlayConfirm.classList.contains("open")) {
            this.closeConfirm();
          } else if (this.el.overlayRules.classList.contains("open")) {
            this.closeRules();
          } else if (this.el.overlayOptions.classList.contains("open")) {
            this.closeOptions();
          }
          return;
        }
        if (event.key === "Tab") this.trapFocus(event);
      });
    }

    /* ---------------------------------------------------------------------
       Main render
       --------------------------------------------------------------------- */
    render(game) {
      this.game = game || this.game;
      this.renderSeats(this.game);
      this.renderHand(this.game);
      this.renderHandTools(this.game);
      this.renderTrick(this.game);
      this.renderStock(this.game);
      this.renderScore(this.game);
      this.renderStatus(this.game);
      this.renderSidebar(this.game);
      this.renderHistory(this.game);
      this.renderLog(this.game);
      this.renderNames();
    }

    /* ---------------------------------------------------------------------
       Editable names
       --------------------------------------------------------------------- */
    /** Repaints the names and initials without touching the rest of the table. */
    renderNames() {
      const game = this.game;
      if (!game || !Array.isArray(game.players)) return;
      for (const player of game.players) {
        const button = document.querySelector('[data-name-seat="' + player.id + '"]');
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
    }

    /** Turns the clicked name into a text field; saves on confirm. */
    editName(playerId) {
      const player = this.game.players[playerId];
      const button = document.querySelector('[data-name-seat="' + playerId + '"]');
      if (!player || !button || button.hidden) return;

      const container = button.parentElement;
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
      const finish = (commit) => {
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
    }

    isActive(player) {
      return this.game.phase === "playing" && this.game.turn === player.id;
    }

    renderSeats(game) {
      for (const player of game.players) {
        const active = this.isActive(player);
        const pod = player.isHuman
          ? this.el.humanBar
          : byId("pod-" + player.id);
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
    }

    updateSeatCount(player, pod) {
      if (player.isHuman) {
        if (this.el.humanCountNum) this.el.humanCountNum.textContent = String(player.hand.length);
        return;
      }
      const count = pod.querySelector(".cc-num");
      if (count) count.textContent = String(player.hand.length);
    }

    renderOpponentStatus(player, game, active) {
      this.updateFan(player);
      const status = byId("status-" + player.id);
      if (!status) return;
      status.classList.toggle("thinking", active);
      status.textContent = this.opponentStatusText(player, game, active);
    }

    opponentStatusText(player, game, active) {
      if (active) return "Pensando";
      if (
        game.phase === "trickEnd" &&
        game.trickWinner &&
        game.trickWinner.playerId === player.id
      ) {
        return "Gana la baza";
      }
      if (game.phase === "handEnd" || game.phase === "matchEnd") return "Mano cerrada";
      if (
        game.phase === "playing" &&
        game.lastPlay &&
        game.lastPlay.playerId === player.id
      ) {
        return "Ha jugado";
      }
      return "En espera";
    }

    renderHumanHint(player, game, active) {
      if (this.el.humanHint) {
        this.el.humanHint.innerHTML = this.humanHintHTML(player, game, active);
      }
    }

    humanHintHTML(player, game, active) {
      if (active) {
        const info = G.Rules.legalInfo(game, player);
        return info.must ? "<strong>" + info.must + "</strong>" : "Elige una carta.";
      }
      if (game.phase === "trickEnd" && game.trickWinner) {
        const winner = game.players[game.trickWinner.playerId];
        return "Baza para <strong>" +
          (winner.team === 0 ? "nosotros" : "los rivales") + "</strong>.";
      }
      if (game.phase === "handEnd" || game.phase === "matchEnd") {
        return game.lastHand
          ? (game.lastHand.winnerTeam === 0 ? "Mano ganada." : "Mano perdida.")
          : "Mano cerrada.";
      }
      return "Esperando tu turno…";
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
      const hand = player.hand
        .slice()
        .sort(G.Game.compareCards(game.trumpSuit, this.handOrder));
      const humanTurn = game.phase === "playing" && game.turn === 0;

      const sig = hand.map((card) => card.id).join("|") +
        ":" + game.turn + ":" + game.phase + ":" + (humanTurn ? "1" : "0") +
        ":" + game.trumpSuit + ":" + game.stockRemaining + ":" + this.handOrder;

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
      const active = document.activeElement;
      const focusedCardId =
        active && active.dataset && this.el.humanHand.contains(active)
          ? active.dataset.cardId
          : null;

      const html = hand.map((card, index) => {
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
            label += ". No es legal ahora mismo: " +
              (legalInfo.must || "no puedes jugar esta carta.");
          }
        } else {
          classes.push("inactive");
          label += ". Espera tu turno.";
          disabledAttr = ' aria-disabled="true"';
        }

        return '<button type="button" class="' + classes.join(" ") +
          '" data-card-id="' + card.id + '" aria-label="' + label +
          '"' + disabledAttr + ' title="' + title + '" style="--i:' + index + '">' +
          cardFaceHTML(card) + "</button>";
      }).join("");

      this.el.humanHand.innerHTML = html;
      this.prevHandIds = current;
      if (focusedCardId) this.restoreHandFocus(focusedCardId);
    }

    /**
     * Chips above the hand: the trump side and the cantes the human
     * can declare right now. They delegate to ui.js through `data-action`.
     */
    renderHandTools(game) {
      const player = game.players[0];
      const available = game.availableCantes ? game.availableCantes(0) : [];
      const showOrder = player.hand.length > 0;
      const sig = [
        this.handOrder,
        showOrder ? "1" : "0",
        game.handNumber,
        available.join(",")
      ].join(":");
      if (sig === this.toolsSig) return;
      this.toolsSig = sig;

      const parts = [];
      if (showOrder) {
        const side = this.handOrder === "left" ? "izquierda" : "derecha";
        const other = this.handOrder === "left" ? "derecha" : "izquierda";
        parts.push(
          '<button class="hand-chip" type="button" data-action="hand-order" ' +
          'title="Poner los triunfos a la ' + other + '">Triunfo a la ' + side +
          "</button>"
        );
      }
      for (const points of available) {
        const pair = points === 40 ? "As y Tres de triunfo" : "Rey y Caballo de triunfo";
        parts.push(
          '<button class="hand-chip cante" type="button" data-action="cante" ' +
          'data-points="' + points + '" title="Cantar ' + points + " con " + pair +
          '">Cantar ' + points + "</button>"
        );
      }

      this.el.handTools.hidden = parts.length === 0;
      this.el.handTools.innerHTML = parts.join("");
    }

    /** Human preference: trumps on the left or on the right. */
    setHandOrder(order) {
      const next = order === "right" ? "right" : "left";
      if (next === this.handOrder) return;
      this.handOrder = next;
      this.handSig = "";
      this.toolsSig = "";
    }

    /** Returns focus to the hand after repainting it, without scroll jumps. */
    restoreHandFocus(cardId) {
      const same = this.el.humanHand.querySelector('[data-card-id="' + cardId + '"]');
      const target = same ||
        this.el.humanHand.querySelector(".playable") ||
        this.el.humanHand;
      target.focus({ preventScroll: true });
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
        this.trickCenter.innerHTML = "Baza <b>" + game.currentTrickNumber + "</b> · " +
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
      setStones(this.el.stonesUs, game.stones[0], game.matchTarget);
      setStones(this.el.stonesThem, game.stones[1], game.matchTarget);
      if (this.el.stonesTarget) {
        this.el.stonesTarget.innerHTML = "Primero a <b>" + game.matchTarget + "</b> piedras";
      }

      setStones(this.el.tanteoStonesUs, game.stones[0], game.matchTarget);
      setStones(this.el.tanteoStonesThem, game.stones[1], game.matchTarget);
      if (this.el.tanteoTarget) {
        this.el.tanteoTarget.textContent = "A " + game.matchTarget + " piedras";
      }
      this.el.tanteoPtsUs.textContent = String(game.handPoints[0]);
      this.el.tanteoPtsThem.textContent = String(game.handPoints[1]);
      this.el.totalUs.textContent = String(game.totalPoints[0]);
      this.el.totalThem.textContent = String(game.totalPoints[1]);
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
          sub = "Mano " + game.handNumber + " · Baza " + game.currentTrickNumber +
            " de " + game.totalTricks;
          tone = "warn";
        } else {
          main = "Turno de " + player.name;
          sub = game.arrastre ? "Arrastre · pensando carta" : "Fase libre · pensando carta";
        }
      } else if (game.phase === "trickEnd" && game.trickWinner) {
        const winner = game.players[game.trickWinner.playerId];
        const points = G.Scoring.trickPoints(game.trick) +
          (game.isLastTrick ? G.Scoring.LAST_TRICK_BONUS : 0);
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
        " · Baza <b>" + game.currentTrickNumber + " / " + game.totalTricks + "</b>" +
        " · Reparte <b>" + dealer + "</b>" +
        (game.phase === "playing" ? " · Sale <b>" + leader + "</b>" : "");
      this.el.handNoChip.textContent = "Mano " + game.handNumber;
      this.el.trickCountChip.textContent = game.tricksPlayed + " / " + game.totalTricks;
      if (this.el.seedValue) {
        this.el.seedValue.textContent = game.seed == null ? "—" : String(game.seed);
      }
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
       Notices and animations
       --------------------------------------------------------------------- */
    showToast(main, sub, tone, duration) {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.innerHTML = main + (sub ? "<small>" + sub + "</small>" : "");
      this.el.toast.dataset.tone = tone || "";
      this.el.toast.classList.add("show");
      this.toastTimer = setTimeout(() => {
        this.el.toast.classList.remove("show");
      }, duration || TIMING.toast);
    }

    toastTrick(info) {
      const winner = info.winner.player;
      const team = winner.team;
      const label = team === 0 ? "¡Baza para nosotros!" : "Baza para los rivales";
      this.showToast(label, "+" + info.points + " puntos", team === 0 ? "us" : "them", TIMING.trickToast);
    }

    flashSeat(playerId) {
      const pod = playerId === 0 ? this.el.humanBar : byId("pod-" + playerId);
      if (!pod) return;
      pod.classList.remove("played");
      void pod.offsetWidth;
      pod.classList.add("played");
      setTimeout(() => pod.classList.remove("played"), Math.round(TIMING.playedFlash * this.animTime));
    }

    shakeCard(cardId) {
      const button = this.el.humanHand.querySelector('[data-card-id="' + cardId + '"]');
      if (!button) return;
      button.classList.remove("hint-wrong");
      void button.offsetWidth;
      button.classList.add("hint-wrong");
      setTimeout(() => button.classList.remove("hint-wrong"), Math.round(TIMING.cardShake * this.animTime));
    }

    setAnimations(on, animTime) {
      this.animations = !!on;
      this.animTime = animTime || 1;
      document.body.classList.toggle("no-anim", !on);
    }

    reset() {
      this.handSig = "";
      this.toolsSig = "";
      this.prevHandIds = new Set();
      this.historySig = "";
      this.invalidateLog();
      this.stockSig = "";
      this.trumpPanelSig = "";
      this.clearTrickEls();
      this.el.humanHand.innerHTML = "";
      this.hideToast();
    }

    /** Forces the log to repaint on the next call to renderLog. */
    invalidateLog() {
      this.logSig = "";
    }

    hideToast() {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.el.toast.classList.remove("show");
    }

    /* ---------------------------------------------------------------------
       Modals
       --------------------------------------------------------------------- */
    openOverlay(overlay, focusTarget) {
      this.lastFocus = document.activeElement;
      overlay.classList.add("open");
      overlay.setAttribute("aria-hidden", "false");
      if (focusTarget) {
        setTimeout(() => focusTarget.focus({ preventScroll: true }), TIMING.modalFocus);
      }
    }

    closeOverlay(overlay) {
      overlay.classList.remove("open");
      overlay.setAttribute("aria-hidden", "true");
      if (this.lastFocus && this.lastFocus.focus) this.lastFocus.focus();
    }

    openConfirm(options) {
      this.confirmCallback = options.onOk || null;
      this.el.confirmTitle.textContent = options.title || "¿Continuar?";
      this.el.confirmText.textContent = options.text || "";
      this.el.confirmOk.textContent = options.okLabel || "Continuar";
      this.el.confirmOk.className = "btn " + (options.danger ? "danger" : "primary");
      this.openOverlay(this.el.overlayConfirm, this.el.confirmOk);
    }

    closeConfirm() {
      this.closeOverlay(this.el.overlayConfirm);
      this.confirmCallback = null;
    }

    openRules() {
      const modal = this.el.rulesModal;
      if (modal) {
        selectSheetPane(modal, currentSheetPane(modal) || defaultSheetPane(modal));
        const body = modal.querySelector(".sheet-body");
        if (body) body.scrollTop = 0;
      }
      this.openOverlay(this.el.overlayRules, modal);
    }

    closeRules() {
      this.closeOverlay(this.el.overlayRules);
    }

    openOptions() {
      const modal = this.el.optionsModal;
      if (modal) {
        selectSheetPane(modal, currentSheetPane(modal) || defaultSheetPane(modal));
        const body = modal.querySelector(".sheet-body");
        if (body) body.scrollTop = 0;
      }
      this.openOverlay(this.el.overlayOptions, modal);
    }

    closeOptions() {
      this.closeOverlay(this.el.overlayOptions);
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
        if (summary.cantePoints && (summary.cantePoints[0] || summary.cantePoints[1])) {
          this.el.resultSub.textContent += " Cantes: " + summary.cantePoints[0] +
            "–" + summary.cantePoints[1] + ".";
        }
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
          stonesHTML(summary.stones[0], summary.target) + "</span></div>" +
        '<div class="result-stone-group them">Rivales <span class="stones">' +
          stonesHTML(summary.stones[1], summary.target) + "</span></div>";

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
      }, TIMING.resultFocus);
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
      return [
        this.el.overlayConfirm,
        this.el.overlayRules,
        this.el.overlayOptions,
        this.el.overlayResult
      ].some((overlay) => overlay.classList.contains("open"));
    }

    /* ---------------------------------------------------------------------
       Coach
       --------------------------------------------------------------------- */
    setCoachVisible(on) {
      if (!this.el.coachPanel) return;
      this.el.coachPanel.hidden = !on;
      if (!on) this.clearCoach();
      this.syncCoachClasses();
    }

    /* The coach folds into a single bar so it never covers the trick. */
    setCoachCollapsed(collapsed) {
      if (!this.el.coachPanel || !this.el.coachToggle) return;
      this.el.coachPanel.classList.toggle("collapsed", collapsed);
      this.el.coachToggle.setAttribute("aria-expanded", String(!collapsed));
      this.el.coachToggle.setAttribute(
        "aria-label",
        collapsed ? "Desplegar el entrenador" : "Plegar el entrenador"
      );
      this.syncCoachClasses();
    }

    /* The felt moves the trick up only while the coach takes its space. */
    syncCoachClasses() {
      const panel = this.el.coachPanel;
      const felt = this.el.felt;
      if (!panel || !felt) return;
      const visible = !panel.hidden;
      felt.classList.toggle("coach-on", visible);
      felt.classList.toggle("coach-open", visible && !panel.classList.contains("collapsed"));
    }

    showCoach(advice) {
      if (!advice || !this.el.coachPanel || this.el.coachPanel.hidden) return;
      this.el.coachHeadline.textContent = advice.headline;
      this.el.coachReasons.textContent = advice.reasons.join(" ");
    }

    clearCoach() {
      if (!this.el.coachHeadline) return;
      this.el.coachHeadline.textContent = "Juega una carta y te cuento qué habría hecho yo.";
      this.el.coachReasons.textContent = "";
    }

    activeOverlay() {
      return [
        this.el.overlayConfirm,
        this.el.overlayRules,
        this.el.overlayOptions,
        this.el.overlayResult
      ].find((overlay) => overlay.classList.contains("open")) || null;
    }

    /** Keeps Tab and Shift+Tab inside the open dialog. */
    trapFocus(event) {
      const overlay = this.activeOverlay();
      if (!overlay) return;
      const focusables = Array.from(overlay.querySelectorAll(
        'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )).filter((element) => element.getClientRects().length > 0);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const inside = overlay.contains(document.activeElement);
      if (event.shiftKey && (!inside || document.activeElement === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  G.Renderer = Renderer;
  G.SheetUI = { init: initSheet, select: selectSheetPane, current: currentSheetPane };
  G.CardArt = { cardFaceHTML, cardHTML, cardBackHTML, chipHTML };
})(window.Guinote = window.Guinote || {});
