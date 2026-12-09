/* ==========================================================================
   ui/ui-online.js · Online bridge: state from the server, AFK clock, reconnection
   ==========================================================================
   The UI class lives in ui/ui.js; this part adds the online mode to its
   prototype. The server is the only authority: every state rebuilds the match.
   ========================================================================== */
(function (G) {
  "use strict";

  Object.assign(G.UI.prototype, {
    defaultNick() {
      const own = this.names && this.names["0"];
      return own && own !== "Tú" ? own : "Jugador";
    },

    notify(title, text, tone, ms) {
      this.renderer.showToast(title, text, tone || "us", ms || 2400);
    },

    lobbyStatus(text) {
      const button = document.getElementById("btnOnline");
      if (button) button.dataset.status = text || "";
    },

    /** Socket state from the lobby: the table warns instead of freezing silently. */
    setOnlineConnection(connected) {
      if (this.mode !== "online") return;
      this.onlineOffline = !connected;
      this.renderer.setOnlineStatus(this.onlineAfk, null, this.onlineOffline);
    },

    /** Ticks the AFK countdown the server sends with every state. */
    syncOnlineClock(remainingMs) {
      this.turnDeadline = typeof remainingMs === "number" ? Date.now() + remainingMs : null;
      if (this.turnClock) {
        clearInterval(this.turnClock);
        this.turnClock = null;
      }
      if (this.turnDeadline == null) return;
      this.turnClock = setInterval(() => {
        const seconds = Math.max(0, Math.ceil((this.turnDeadline - Date.now()) / 1000));
        this.renderer.setOnlineStatus(this.onlineAfk, seconds * 1000, this.onlineOffline);
      }, 500);
    },

    stopOnlineClock() {
      if (this.turnClock) {
        clearInterval(this.turnClock);
        this.turnClock = null;
      }
      this.turnDeadline = null;
    },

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
    },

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
    },
  });
})((window.Guinote = window.Guinote || {}));
