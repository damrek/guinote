/* ==========================================================================
   ui.js · Controls, turns, pauses and user experience
   ========================================================================== */
(function (G) {
  "use strict";

  const Options = G.Options;

  /* Storage keys. They are frozen: a rename loses the saved match and names. */
  const MATCH_KEY = "guinote.match";
  const NAMES_KEY = "guinote.names";

  /* ---------------------------------------------------------------------
     Pacing of the automatic turns
     --------------------------------------------------------------------- */
  const TIMING = {
    overlayPoll: 180,
    aiDelayMin: 680,
    aiDelaySpread: 430,
    aiDelayFloor: 300,
    trickPause: 1150,
    trickPauseFloor: 480,
    countdownSeconds: 5
  };

  /* Below this width the coach is docked over the felt, so it starts folded. */
  function coachStartsCollapsed() {
    try {
      return window.matchMedia("(max-width: 1100px)").matches;
    } catch (error) {
      return false;
    }
  }

  /** Saved table names: { "0": "Ana", ... }. They are never trusted. */
  function readSavedNames() {
    try {
      const raw = window.localStorage.getItem(NAMES_KEY);
      if (!raw) return {};
      const saved = JSON.parse(raw);
      return saved && typeof saved === "object" ? saved : {};
    } catch (error) {
      return {};
    }
  }

  function readSavedMatch() {
    try {
      const raw = window.localStorage.getItem(MATCH_KEY);
      if (!raw) return null;
      return G.Game.fromState(JSON.parse(raw));
    } catch (error) {
      return null;
    }
  }

  class UI {
    constructor() {
      this.names = readSavedNames();
      this.game = new G.Game();
      G.Names.apply(this.game, this.names);
      this.renderRuleNames();
      this.renderer = new G.Renderer(this.game);
      this.renderer.onCardClick = (cardId, button) => this.onCardClick(cardId, button);
      this.renderer.onRename = (playerId, name) => this.onRename(playerId, name);
      this.mode = "local";
      this.lobby = new G.Lobby(this);

      this.runToken = 0;
      this.busy = false;
      this.countdownTimer = null;
      this.countdownValue = TIMING.countdownSeconds;
      this.resultShown = false;
      this.onlineAfk = null;
      this.onlineOffline = false;
      this.turnDeadline = null;
      this.turnClock = null;
      this.options = Options.read();
      this.coachCollapsed = coachStartsCollapsed();
      this.sound = new G.Sound();

      this.applyOptions();
      this.bindControls();
      this.bindDrawer();
      this.syncButtons();
    }

    /* ---------------------------------------------------------------------
       Boot and buttons
       --------------------------------------------------------------------- */
    boot() {
      const code = new URLSearchParams(location.search).get("sala");
      if (code) {
        this.lobby.connect(code, true);
        return;
      }
      const saved = readSavedMatch();
      if (saved) {
        this.game = saved;
        G.Names.apply(this.game, this.names);
        this.renderRuleNames();
        this.applyOptions();
        this.renderer.reset();
        this.renderer.render(this.game);
        this.syncButtons();
        this.renderer.showToast("Partida recuperada", "Sigues donde lo dejaste.", "us", 2400);
        this.advance();
        return;
      }
      this.startMatch();
    }

    /** Saves the match so it can be restored on reload. */
    persist() {
      if (this.mode !== "local") return;
      try {
        window.localStorage.setItem(MATCH_KEY, JSON.stringify(this.game.toState()));
      } catch (error) {
        /* Without storage the table lasts as long as the tab. */
      }
    }

    bindControls() {
      document.getElementById("btnNewMatch").addEventListener("click", () => this.requestNewMatch());
      document.getElementById("btnNewHand").addEventListener("click", () => this.requestNewHand());
      document.getElementById("btnReset").addEventListener("click", () => this.requestReset());
      document.getElementById("btnRules").addEventListener("click", () => this.renderer.openRules());
      document.getElementById("btnOnline").addEventListener("click", () => this.lobby.show());
      document.getElementById("btnOptions").addEventListener("click", () => {
        this.syncOptions();
        this.renderer.openOptions();
      });
      document.getElementById("fontSizeOptions").addEventListener("click", (event) => {
        const button = event.target.closest("[data-size]");
        if (button) this.setFontSize(button.dataset.size);
      });
      document.getElementById("cardSizeOptions").addEventListener("click", (event) => {
        const button = event.target.closest("[data-size]");
        if (button) this.setCardSize(button.dataset.size);
      });
      document.getElementById("animationSpeedOptions").addEventListener("click", (event) => {
        const button = event.target.closest("[data-speed]");
        if (button && !button.disabled) this.setAnimationSpeed(button.dataset.speed);
      });
      document.getElementById("btnOptionsAnimations").addEventListener("click", () => {
        this.setAnimations(!this.options.animations);
      });
      document.getElementById("optionsReset").addEventListener("click", () => this.resetOptions());
      document.getElementById("namesReset").addEventListener("click", () => this.resetNames());
      document.getElementById("btnClearLog").addEventListener("click", () => {
        this.game.log = [];
        this.renderer.invalidateLog();
        this.renderer.renderLog(this.game);
      });
      document.getElementById("btnReplayHand").addEventListener("click", () => this.requestReplayHand());
      document.getElementById("seedInput").addEventListener("change", (event) => {
        this.setSeed(event.target.value);
      });
      document.getElementById("seedRandom").addEventListener("click", () => this.setSeed(""));
      document.getElementById("aiLevelOptions").addEventListener("click", (event) => {
        const button = event.target.closest("[data-level]");
        if (button) this.setAiLevel(button.dataset.level);
      });
      document.getElementById("variantOptions").addEventListener("click", (event) => {
        const button = event.target.closest("[data-variant]");
        if (button) this.setVariant(button.dataset.variant);
      });
      document.getElementById("matchTargetInput").addEventListener("change", (event) => {
        this.setMatchTarget(event.target.value);
      });
      document.getElementById("btnOptionsSound").addEventListener("click", () => {
        this.setSound(!this.options.sound);
      });
      document.getElementById("btnOptionsCoach").addEventListener("click", () => {
        this.setCoach(!this.options.coach);
      });
      const coachToggle = document.getElementById("coachToggle");
      if (coachToggle) coachToggle.addEventListener("click", () => this.toggleCoach());
      document.getElementById("handTools").addEventListener("click", (event) => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        if (button.dataset.action === "hand-order") {
          this.setHandOrder(this.options.handOrder === "left" ? "right" : "left");
        } else if (button.dataset.action === "declare") {
          this.declarePair(Number(button.dataset.points), button.dataset.suit);
        } else if (button.dataset.action === "exchange") {
          this.exchangeSeven();
        } else if (button.dataset.action === "pass-exchange") {
          this.passExchange();
        } else if (button.dataset.action === "pass-cante") {
          this.passCante();
        }
      });
    }

    /* ---------------------------------------------------------------------
       Match panel (side drawer)
       --------------------------------------------------------------------- */
    bindDrawer() {
      this.drawer = document.getElementById("sidebar");
      this.drawerScrim = document.getElementById("drawerScrim");
      this.panelButton = document.getElementById("btnPanel");
      this.panelClose = document.getElementById("panelClose");
      if (!this.drawer || !this.panelButton) return;

      this.panelButton.addEventListener("click", () => this.toggleDrawer());
      if (this.panelClose) {
        this.panelClose.addEventListener("click", () => this.setDrawer(false));
      }
      if (this.drawerScrim) {
        this.drawerScrim.addEventListener("click", () => this.setDrawer(false));
      }
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (!this.drawerOpen() || this.renderer.overlayOpen()) return;
        this.setDrawer(false);
      });

      /* Match actions close the panel before opening their dialog:
         this way the focus the modal keeps does not stay inside the hidden drawer. */
      this.drawer.addEventListener("click", (event) => {
        const action = event.target.closest(
          "#btnNewHand, #btnReset, #btnReplayHand"
        );
        if (action) this.setDrawer(false);
      }, true);
    }

    drawerOpen() {
      return !!this.drawer && this.drawer.classList.contains("open");
    }

    /**
     * Opens or closes the panel. On close it returns focus to the button that opened it
     * and removes it from the accessibility tree and the tab order.
     */
    setDrawer(open) {
      if (!this.drawer) return;
      const next = !!open;
      const focusInside = this.drawer.contains(document.activeElement);
      /* Move focus out before hiding: otherwise the browser blocks aria-hidden. */
      if (!next && focusInside) {
        this.panelButton.focus({ preventScroll: true });
      }
      this.drawer.classList.toggle("open", next);
      this.drawer.setAttribute("aria-hidden", next ? "false" : "true");
      this.panelButton.setAttribute("aria-expanded", next ? "true" : "false");
      if (this.drawerScrim) this.drawerScrim.classList.toggle("open", next);

      if (next && this.panelClose) {
        this.panelClose.focus({ preventScroll: true });
      }
    }

    toggleDrawer() {
      this.setDrawer(!this.drawerOpen());
    }

    startMatch() {
      if (this.mode === "online") {
        const room = this.lobby && this.lobby.room;
        if (room && room.you === room.hostSeat) {
          this.lobby.send({ t: "newMatch" });
        } else {
          this.notify("Nueva partida", "Solo el anfitrión puede empezar otra partida.", "warn", 2400);
        }
        return;
      }
      this.beginRound();
      this.renderer.reset();
      this.game.newMatch({
        seed: this.options.seed,
        variant: this.options.variant,
        matchTarget: this.options.matchTarget
      });
      this.persist();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    startNextHand() {
      if (this.mode === "online") {
        this.stopCountdown();
        this.lobby.send({ t: "nextHand" });
        return;
      }
      this.stopCountdown();
      if (this.game.matchOver) return;
      if (this.game.phase !== "handEnd") return;
      this.beginRound();
      if (!this.game.nextHand()) {
        this.syncButtons();
        return;
      }
      this.persist();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    abandonAndDeal() {
      this.beginRound();
      this.game.dealNewHand();
      this.persist();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    /** Deals the same hand again, without touching the score. */
    replayHand() {
      this.beginRound();
      if (!this.game.replayHand()) {
        this.syncButtons();
        return;
      }
      this.persist();
      this.renderer.render(this.game);
      this.syncButtons();
      this.advance();
    }

    /** Cancels the running loop and leaves the interface ready for another hand. */
    beginRound() {
      this.stopCountdown();
      this.runToken += 1;
      this.busy = false;
      this.resultShown = false;
      this.renderer.hideResult();
      this.renderer.clearCoach();
    }

    requestNewMatch() {
      if (this.mode === "online") {
        this.renderer.openConfirm({
          title: "¿Empezar una partida nueva?",
          text: "Pedirás al servidor una partida nueva para toda la mesa. Solo puede hacerlo el anfitrión.",
          okLabel: "Sí, nueva partida",
          danger: true,
          onOk: () => this.startMatch()
        });
        return;
      }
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
      if (this.mode === "online") {
        if (this.game.phase === "handEnd") this.startNextHand();
        else this.notify("En online", "La mano se juega entera; pide la siguiente al terminarla.", "warn", 2600);
        return;
      }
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

    requestReplayHand() {
      if (this.mode === "online") {
        this.notify("En online", "Repetir la mano solo existe en la mesa local.", "warn", 2400);
        return;
      }
      if (this.game.matchOver) {
        this.renderer.showToast("La partida ha terminado",
          "Empieza una partida nueva para seguir jugando.", "warn", 2200);
        return;
      }
      if (this.game.phase === "idle") {
        this.startMatch();
        return;
      }
      if (this.game.phase === "handEnd" || this.game.phase === "matchEnd") {
        this.renderer.showToast("La mano ya está cerrada",
          "Usa «Nueva mano» o «Nueva partida».", "warn", 2200);
        return;
      }
      this.renderer.openConfirm({
        title: "¿Repetir la mano?",
        text: "Se repartirán las mismas cartas de la mano actual. El tanteo de la partida no cambia.",
        okLabel: "Sí, repetir",
        danger: true,
        onOk: () => this.replayHand()
      });
    }

    requestReset() {
      if (this.mode === "online") {
        this.notify("En online", "El marcador lo lleva el servidor; usa «Nueva partida».", "warn", 2400);
        return;
      }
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

    /* ---------------------------------------------------------------------
       Online mode
       --------------------------------------------------------------------- */
    defaultNick() {
      const own = this.names && this.names["0"];
      return own && own !== "Tú" ? own : "Jugador";
    }

    notify(title, text, tone, ms) {
      this.renderer.showToast(title, text, tone || "us", ms || 2400);
    }

    lobbyStatus(text) {
      const button = document.getElementById("btnOnline");
      if (button) button.dataset.status = text || "";
    }

    onRename(playerId, name) {
      if (this.mode !== "online") {
        this.renameSeat(playerId, name);
        return;
      }
      if (playerId !== 0 || !this.lobby) return;
      this.lobby.send({ t: "nick", name });
    }

    /** Socket state from the lobby: the table warns instead of freezing silently. */
    setOnlineConnection(connected) {
      if (this.mode !== "online") return;
      this.onlineOffline = !connected;
      this.renderer.setOnlineStatus(this.onlineAfk, null, this.onlineOffline);
    }

    /** Ticks the AFK countdown the server sends with every state. */
    syncOnlineClock(remainingMs) {
      this.turnDeadline = typeof remainingMs === "number"
        ? Date.now() + remainingMs
        : null;
      if (this.turnClock) {
        clearInterval(this.turnClock);
        this.turnClock = null;
      }
      if (this.turnDeadline == null) return;
      this.turnClock = setInterval(() => {
        const seconds = Math.max(0, Math.ceil((this.turnDeadline - Date.now()) / 1000));
        this.renderer.setOnlineStatus(this.onlineAfk, seconds * 1000, this.onlineOffline);
      }, 500);
    }

    stopOnlineClock() {
      if (this.turnClock) {
        clearInterval(this.turnClock);
        this.turnClock = null;
      }
      this.turnDeadline = null;
    }

    /** The server sends my seat's view; here the match is rebuilt from it. */
    onOnlineState(view) {
      const next = G.Game.fromView(view);
      if (!next) return;
      const first = this.mode !== "online";
      this.mode = "online";
      this.onlineOffline = false;
      this.onlineAfk = view.afk || null;
      this.syncOnlineClock(view.turnRemainingMs);
      this.renderer.setOnlineStatus(this.onlineAfk, view.turnRemainingMs, false);
      this.game = next;
      if (first) {
        /* The local turn loop must stop: its game object no longer exists. */
        this.runToken += 1;
        this.busy = false;
        this.stopCountdown();
        this.resultShown = false;
        this.renderer.hideResult();
        this.renderer.reset();
      }
      this.renderer.render(this.game);
      this.renderRuleNames();
      if (this.game.phase === "playing" && this.resultShown) {
        this.resultShown = false;
        this.stopCountdown();
        this.renderer.hideResult();
      }
      if (this.game.phase === "handEnd" || this.game.phase === "matchEnd") {
        if (!this.resultShown && this.game.lastHand) this.showHandResult(this.game.lastHand);
      }
      this.syncButtons();
    }

    leaveOnline() {
      this.mode = "local";
      this.runToken += 1;
      this.busy = false;
      this.stopCountdown();
      this.stopOnlineClock();
      this.onlineAfk = null;
      this.onlineOffline = false;
      this.renderer.setOnlineStatus(null, null, false);
      this.resultShown = false;
      this.renderer.hideResult();
      this.game = new G.Game();
      G.Names.apply(this.game, this.names);
      this.renderer.reset();
      this.renderer.render(this.game);
      this.renderRuleNames();
      this.syncButtons();
      this.lobbyStatus("");
      if (location.search.indexOf("sala=") >= 0) {
        history.replaceState(null, "", location.pathname);
      }
    }

    /* ---------------------------------------------------------------------
       Options and accessibility
       --------------------------------------------------------------------- */
    applyOptions() {
      Options.applyDocument(this.options);
      for (const player of this.game.players) {
        if (!player.isHuman) player.aiLevel = this.options.aiLevel;
      }
      this.renderer.setAnimations(this.options.animations, this.animationTime());
      this.renderer.setCoachVisible(this.options.coach);
      this.renderer.setCoachCollapsed(this.coachCollapsed);
      this.renderer.setHandOrder(this.options.handOrder);
      this.sound.setEnabled(this.options.sound);
      this.syncOptions();
    }

    animationTime() {
      return Options.animationTime(this.options);
    }

    saveOptions() {
      Options.save(this.options);
    }

    setFontSize(value) {
      if (!Options.accepts("fontSize", value) || value === this.options.fontSize) return;
      this.options.fontSize = value;
      this.applyOptions();
      this.saveOptions();
    }

    setCardSize(value) {
      if (!Options.accepts("cardSize", value) || value === this.options.cardSize) return;
      this.options.cardSize = value;
      this.applyOptions();
      this.saveOptions();
    }

    setAnimations(value) {
      this.options.animations = !!value;
      this.applyOptions();
      this.saveOptions();
    }

    setAnimationSpeed(value) {
      if (!Options.accepts("animationSpeed", value) || value === this.options.animationSpeed) return;
      if (!this.options.animations) return;
      this.options.animationSpeed = value;
      this.applyOptions();
      this.saveOptions();
    }

    setAiLevel(value) {
      if (!Options.accepts("aiLevel", value) || value === this.options.aiLevel) return;
      this.options.aiLevel = value;
      this.applyOptions();
      this.saveOptions();
    }

    /** The variant applies when a new match starts, not mid-hand. */
    setVariant(value) {
      if (!Options.accepts("variant", value) || value === this.options.variant) return;
      this.options.variant = value;
      this.syncOptions();
      this.saveOptions();
    }

    /** Stones to win: applies when a new match starts, never mid-match. */
    setMatchTarget(value) {
      const text = String(value == null ? "" : value).trim();
      if (!text) {
        this.syncOptions();
        return;
      }
      this.options.matchTarget = G.Game.matchTargetOf(text);
      this.syncOptions();
      this.saveOptions();
    }

    setSound(value) {
      this.options.sound = !!value;
      this.applyOptions();
      this.saveOptions();
    }

    setCoach(value) {
      this.options.coach = !!value;
      this.applyOptions();
      this.saveOptions();
    }

    /** Folds or unfolds the coach bar; only lives as long as the session. */
    toggleCoach() {
      this.coachCollapsed = !this.coachCollapsed;
      this.renderer.setCoachCollapsed(this.coachCollapsed);
    }

    /** Flips the hand's trumps, immediately and permanently. */
    setHandOrder(value) {
      const next = value === "right" ? "right" : "left";
      if (next === this.options.handOrder) return;
      this.options.handOrder = next;
      this.renderer.setHandOrder(next);
      this.saveOptions();
      this.renderer.render(this.game);
    }

    /** Manual cante from the human: 40 or 20 while holding the pair. */
    declarePair(points, suit) {
      if (this.mode === "online") {
        if (this.lobby) this.lobby.send({ t: "declare", points, suit });
        return;
      }
      const result = this.game.declarePair(0, points, suit);
      if (!result.ok) {
        this.renderer.showToast("No puedes cantar", result.error || "", "warn");
        return;
      }
      this.sound.play("declaration");
      this.renderer.showToast(
        "Cantas " + points,
        points === 40 ? "Rey y Sota de triunfo" : "Rey y Sota de " + suit,
        "us",
        2200
      );
      this.persist();
      this.renderer.render(this.game);
      this.advance();
    }

    /** Optional seven of trump: swap it for the face-up card. */
    exchangeSeven() {
      if (this.mode === "online") {
        if (this.lobby) this.lobby.send({ t: "exchange" });
        return;
      }
      const result = this.game.exchangeSeven(0);
      if (!result.ok) {
        this.renderer.showToast("No puedes cambiar", result.error || "", "warn");
        return;
      }
      this.sound.play("declaration");
      this.renderer.showToast("Cambias el siete", result.card.fullName, "us", 2200);
      this.persist();
      this.renderer.render(this.game);
      this.advance();
    }

    passExchange() {
      if (this.mode === "online") {
        if (this.lobby) this.lobby.send({ t: "passExchange" });
        return;
      }
      this.game.autoExchangeSeven(0);
      this.game.passExchange(0);
      this.persist();
      this.renderer.render(this.game);
      this.advance();
    }

    passCante() {
      if (this.mode === "online") {
        if (this.lobby) this.lobby.send({ t: "passCante" });
        return;
      }
      this.game.autoDeclareTeam(0);
      this.game.passCante(0);
      this.persist();
      this.renderer.render(this.game);
      this.advance();
    }

    resetOptions() {
      this.options = Options.defaults();
      this.applyOptions();
      this.saveOptions();
      this.renderer.render(this.game);
    }

    /* ---------------------------------------------------------------------
       Table names
       --------------------------------------------------------------------- */
    renameSeat(playerId, name) {
      const player = this.game.players[playerId];
      const clean = G.Names.clean(name);
      if (!player || !clean) return;
      player.name = clean;
      player.initial = G.Names.initial(clean);
      this.names = G.Names.read(this.game);
      try {
        window.localStorage.setItem(NAMES_KEY, JSON.stringify(this.names));
      } catch (error) {
        /* Without storage the name lasts as long as the tab. */
      }
      this.renderer.renderNames();
      this.renderRuleNames();
    }

    /** The rules text quotes the names that are actually on the table. */
    renderRuleNames() {
      const players = this.game && this.game.players;
      if (!Array.isArray(players)) return;
      document.querySelectorAll("[data-rule-seat]").forEach((node) => {
        const player = players[Number(node.dataset.ruleSeat)];
        if (player && player.name) node.textContent = player.name;
      });
    }

    resetNames() {
      G.Names.apply(this.game, {});
      this.names = {};
      try {
        window.localStorage.removeItem(NAMES_KEY);
      } catch (error) {
        /* Without storage there is nothing to delete. */
      }
      this.renderer.renderNames();
      this.renderRuleNames();
      const defaults = G.Names.defaults();
      this.renderer.showToast(
        "Nombres restaurados",
        "La mesa vuelve a " + defaults.slice(0, -1).join(", ") + " y " + defaults[defaults.length - 1] + ".",
        "us",
        2200
      );
    }

    /** The seed accepts digits; empty or with no numbers means random. */
    setSeed(value) {
      const digits = String(value == null ? "" : value).replace(/\D/g, "").slice(0, 10);
      const next = digits ? Number(digits) : null;
      if (next === this.options.seed) {
        this.syncOptions();
        return;
      }
      this.options.seed = next;
      this.applyOptions();
      this.saveOptions();
    }

    syncOptions() {
      document.querySelectorAll("#fontSizeOptions .option-chip").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.size === this.options.fontSize));
      });
      document.querySelectorAll("#cardSizeOptions .option-chip").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.size === this.options.cardSize));
      });

      const button = document.getElementById("btnOptionsAnimations");
      if (button) {
        button.classList.toggle("off", !this.options.animations);
        button.setAttribute("aria-pressed", String(this.options.animations));
        button.title = this.options.animations ? "Desactivar animaciones" : "Activar animaciones";
      }
      const label = document.getElementById("animationsLabel");
      if (label) label.textContent = this.options.animations ? "Activadas" : "Desactivadas";

      document.querySelectorAll("#animationSpeedOptions .option-chip").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.speed === this.options.animationSpeed));
        chip.disabled = !this.options.animations;
      });
      const speedHint = document.getElementById("animationSpeedHint");
      if (speedHint) speedHint.hidden = this.options.animations;

      const seedInput = document.getElementById("seedInput");
      if (seedInput && document.activeElement !== seedInput) {
        seedInput.value = this.options.seed == null ? "" : String(this.options.seed);
      }
      document.querySelectorAll("#aiLevelOptions .option-chip").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.level === this.options.aiLevel));
      });

      document.querySelectorAll("#variantOptions .option-chip").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.variant === this.options.variant));
      });

      const targetInput = document.getElementById("matchTargetInput");
      if (targetInput && document.activeElement !== targetInput) {
        targetInput.value = String(this.options.matchTarget);
      }

      const soundButton = document.getElementById("btnOptionsSound");
      if (soundButton) {
        soundButton.classList.toggle("off", !this.options.sound);
        soundButton.setAttribute("aria-pressed", String(this.options.sound));
        soundButton.title = this.options.sound ? "Desactivar el sonido" : "Activar el sonido";
      }
      const soundLabel = document.getElementById("soundLabel");
      if (soundLabel) soundLabel.textContent = this.options.sound ? "Activado" : "Desactivado";

      const coachButton = document.getElementById("btnOptionsCoach");
      if (coachButton) {
        coachButton.classList.toggle("off", !this.options.coach);
        coachButton.setAttribute("aria-pressed", String(this.options.coach));
        coachButton.title = this.options.coach ? "Desactivar el modo aprendiz" : "Activar el modo aprendiz";
      }
      const coachLabel = document.getElementById("coachLabel");
      if (coachLabel) coachLabel.textContent = this.options.coach ? "Activado" : "Desactivado";
    }

    syncButtons() {
      const newHand = document.getElementById("btnNewHand");
      const reset = document.getElementById("btnReset");
      if (this.mode === "online") {
        if (newHand) newHand.disabled = this.game.phase !== "handEnd";
        if (reset) reset.disabled = true;
        const onlineReset = document.getElementById("btnReplayHand");
        if (onlineReset) onlineReset.disabled = true;
        return;
      }
      if (newHand) {
        newHand.disabled = this.game.matchOver || this.game.phase === "idle";
      }
      if (reset) {
        reset.disabled = this.game.handNumber === 0 && this.game.phase === "idle";
      }
      const replay = document.getElementById("btnReplayHand");
      if (replay) {
        replay.disabled = this.game.phase === "idle" ||
          this.game.phase === "handEnd" ||
          this.game.phase === "matchEnd" ||
          this.game.matchOver;
      }
    }

    /* ---------------------------------------------------------------------
       Playing a card of the human
       --------------------------------------------------------------------- */
    onCardClick(cardId, button) {
      if (this.renderer.overlayOpen()) return;
      if (this.busy) return;
      if (this.game.phase !== "playing") return;
      if (this.game.turn !== 0) return;

      const player = this.game.players[0];
      const card = player.hand.find((entry) => entry && entry.id === cardId);
      if (!card) return;

      if (this.mode === "online") {
        if (!G.Rules.isLegal(this.game, player, card)) {
          const reason = G.Rules.legalReason(this.game, player, card);
          this.renderer.shakeCard(cardId);
          this.renderer.showToast("Jugada no permitida", reason || "", "warn", 2200);
          this.sound.play("invalid");
          return;
        }
        if (button) button.classList.add("selected");
        this.renderer.flashSeat(0);
        this.sound.play("card");
        this.lobby.send({ t: "play", card: cardId });
        return;
      }

      if (!G.Rules.isLegal(this.game, player, card)) {
        const reason = G.Rules.legalReason(this.game, player, card);
        this.renderer.shakeCard(cardId);
        this.renderer.showToast("Jugada no permitida", reason || "", "warn", 2200);
        this.sound.play("invalid");
        return;
      }

      const advice = this.options.coach
        ? G.Coach.advise(this.game, player, card)
        : null;

      const result = this.game.playCard(0, cardId);
      if (!result.ok) {
        this.renderer.showToast("No se pudo jugar", result.error || "", "warn", 2000);
        this.sound.play("invalid");
        return;
      }

      if (button) button.classList.add("selected");
      this.renderer.flashSeat(0);
      this.renderer.showCoach(advice);
      this.sound.play("card");
      this.persist();
      this.renderer.render(this.game);
      this.advance();
    }

    /* ---------------------------------------------------------------------
       Match loop: AI, pauses and trick closing
       --------------------------------------------------------------------- */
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
    }

    sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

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
    }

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
