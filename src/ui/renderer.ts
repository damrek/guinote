/* ==========================================================================
   renderer.ts · Card drawing and interface updates
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const byId = G.byId;
  const escapeHtml = G.escapeHtml;

  /* Painting helpers and the shared sheet live in their own modules. */
  const { setStones } = G.CardArt;
  const { init: initSheet } = G.SheetUI;

  const TIMING: Guinote.RendererTiming = {
    modalFocus: 40,
    resultFocus: 50,
    playedFlash: 480,
    cardShake: 340,
    toast: 1800,
    trickToast: 1700,
  };

  /* ------------------------------------------------------------------------
     Renderer
     ------------------------------------------------------------------------ */

  /**
   * Draws the table. The table, the side panels and the overlays are separate
   * parts (ui/renderer-*.ts) added to this prototype when those files load.
   */
  class Renderer {
    /* Constructor-assigned state: declared, so nothing is emitted. */
    declare game: Guinote.Game;
    declare animations: boolean;
    declare animTime: number;
    declare onCardClick: ((cardId: string, button: HTMLElement) => void) | null;
    declare onRename: ((playerId: number, name: string) => void) | null;
    declare trickEls: Map<number, HTMLElement>;
    declare handSig: string;
    declare toolsSig: string;
    declare handOrder: "left" | "right";
    declare prevHandIds: Set<string>;
    declare historySig: string;
    declare logSig: string;
    declare stockSig: string;
    declare trumpPanelSig: string;
    declare resultHandlers: Partial<Record<string, () => void>> | null;
    declare resultIsMatch: boolean;
    declare confirmCallback: (() => void) | null;
    declare lastFocus: HTMLElement | null;
    declare toastTimer: Guinote.TimerHandle | null;
    declare onlineAfk: boolean[] | null;
    declare onlineOffline: boolean;
    declare onlineTurnSeconds: number | null;
    declare el: Guinote.RendererElements;
    /* Assigned by buildBase from the markup it paints itself. */
    declare trickCenter: HTMLElement | null;

    /* Methods the part files add to this prototype when they load.
       Every non-null `!` marks an id proven present in index.html
       (the layout suite pins them all). */
    declare renderNames: () => void;
    declare editName: (playerId: number) => void;
    declare isActive: (player: Guinote.Player) => boolean;
    declare renderSeats: (game: Guinote.Game) => void;
    declare updateSeatCount: (player: Guinote.Player, pod: HTMLElement) => void;
    declare renderOpponentStatus: (
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) => void;
    declare opponentStatusText: (
      player: Guinote.Player,
      game: Guinote.Game,
      active: boolean,
    ) => string;
    declare renderHumanHint: (player: Guinote.Player, game: Guinote.Game, active: boolean) => void;
    declare humanHintHTML: (player: Guinote.Player, game: Guinote.Game, active: boolean) => string;
    declare updateFan: (player: Guinote.Player) => void;
    declare renderHand: (game: Guinote.Game) => void;
    declare renderHandTools: (game: Guinote.Game) => void;
    declare setHandOrder: (order: string) => void;
    declare restoreHandFocus: (cardId: string) => void;
    declare clearTrickEls: () => void;
    declare renderTrick: (game: Guinote.Game) => void;
    declare renderStock: (game: Guinote.Game) => void;
    declare renderScore: (game: Guinote.Game) => void;
    declare setOnlineStatus: (
      afk: boolean[] | null,
      remainingMs?: number | null,
      offline?: boolean,
    ) => void;
    declare onlineCountdown: () => string;
    declare renderStatus: (game: Guinote.Game) => void;
    declare flashSeat: (playerId: number | undefined) => void;
    declare shakeCard: (cardId: string) => void;
    declare renderSidebar: (game: Guinote.Game) => void;
    declare renderHistory: (game: Guinote.Game) => void;
    declare renderLog: (game: Guinote.Game) => void;
    declare setCoachVisible: (on: boolean) => void;
    declare setCoachCollapsed: (collapsed: boolean) => void;
    declare showCoach: (advice: Guinote.CoachAdvice | null) => void;
    declare clearCoach: () => void;
    declare showToast: (main: string, sub: string, tone?: string, duration?: number) => void;
    declare toastTrick: (info: Guinote.TrickResult) => void;
    declare hideToast: () => void;
    declare openOverlay: (overlay: HTMLElement, focusTarget?: HTMLElement | null) => void;
    declare closeOverlay: (overlay: HTMLElement) => void;
    declare openConfirm: (options: Guinote.ConfirmOptions) => void;
    declare closeConfirm: () => void;
    declare openRules: () => void;
    declare closeRules: () => void;
    declare openOptions: () => void;
    declare closeOptions: () => void;
    declare showResult: (
      summary: Guinote.HandSummary,
      isMatch: boolean,
      handlers?: Guinote.ResultHandlers | null,
    ) => void;
    declare hideResult: () => void;
    declare makeConfetti: () => DocumentFragment;

    /* Filled right after registration (G.Renderer.TIMING below). */
    declare static TIMING: Guinote.RendererTiming;

    constructor(game: Guinote.Game) {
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
      this.onlineAfk = null;
      this.onlineOffline = false;
      this.onlineTurnSeconds = null;

      this.el = {
        humanBar: byId("humanBar")!,
        humanHand: byId("humanHand")!,
        handTools: byId("handTools")!,
        humanHint: null,
        humanCountNum: null,
        stockArea: byId("stockArea")!,
        statusBanner: byId("statusBanner")!,
        statusMain: byId("statusMain")!,
        statusSub: byId("statusSub")!,
        statusSr: byId("statusSr"),
        trickArea: byId("trickArea")!,
        toast: byId("tableToast")!,
        stonesUs: byId("stonesUs"),
        stonesThem: byId("stonesThem"),
        stonesTarget: byId("stonesTarget"),
        matchUs: byId("matchUs")!,
        matchThem: byId("matchThem")!,
        handUs: byId("handUs")!,
        handThem: byId("handThem")!,
        sidebarTrump: byId("sidebarTrump")!,
        trumpName: byId("trumpName")!,
        phaseText: byId("phaseText")!,
        phaseChip: byId("phaseChip")!,
        tableMeta: byId("tableMeta")!,
        handNoChip: byId("handNoChip")!,
        trickCountChip: byId("trickCountChip")!,
        scoreboard: byId("scoreboard")!,
        history: byId("history")!,
        log: byId("log")!,
        seedValue: byId("seedValue"),
        coachPanel: byId("coachPanel"),
        felt: byId("felt"),
        coachToggle: byId("coachToggle"),
        coachHeadline: byId("coachHeadline")!,
        coachReasons: byId("coachReasons")!,
        overlayConfirm: byId("overlayConfirm")!,
        confirmTitle: byId("confirmTitle")!,
        confirmText: byId("confirmText")!,
        confirmOk: byId("confirmOk")!,
        confirmCancel: byId("confirmCancel")!,
        overlayResult: byId("overlayResult")!,
        resultEyebrow: byId("resultEyebrow")!,
        resultTitle: byId("resultTitle")!,
        resultSub: byId("resultSub")!,
        resultScore: byId("resultScore")!,
        resultScoreLabel: byId("resultScoreLabel")!,
        resultStones: byId("resultStones")!,
        resultActions: byId("resultActions")!,
        autoNext: byId("autoNext")!,
        autoNextText: byId("autoNextText")!,
        confetti: byId("confetti")!,
        overlayRules: byId("overlayRules")!,
        rulesModal: byId("rulesModal"),
        rulesCloseTop: byId("rulesCloseTop")!,
        overlayOptions: byId("overlayOptions")!,
        optionsModal: byId("optionsModal"),
        optionsCloseTop: byId("optionsCloseTop")!,
      } as Guinote.RendererElements;

      this.buildBase();
      this.bindModalEvents();
      initSheet(this.el.rulesModal);
      initSheet(this.el.optionsModal);

      this.el.humanHand.addEventListener("click", (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-card-id]");
        if (!button) return;
        if (this.onCardClick) this.onCardClick(button.dataset.cardId!, button);
      });
      document.addEventListener("click", (event) => {
        const target = (event.target as HTMLElement).closest<HTMLElement>("[data-name-seat]");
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
          '<div class="avatar">' +
          escapeHtml(player.initial) +
          "</div>" +
          '<div class="pod-main">' +
          '<div class="pod-name">' +
          '<button class="name-btn" type="button" data-name-seat="' +
          player.id +
          '"' +
          ' title="Cambiar el nombre de ' +
          escapeHtml(player.name) +
          '"' +
          ' aria-label="Cambiar el nombre de ' +
          escapeHtml(player.name) +
          '">' +
          escapeHtml(player.name) +
          "</button>" +
          "<small>" +
          G.TEAM_TAGS[player.team] +
          "</small></div>" +
          '<div class="pod-meta">' +
          '<span class="card-count"><svg viewBox="0 0 16 20" aria-hidden="true"><use href="#ico-card"></use></svg>' +
          '<span class="cc-num">0</span></span>' +
          '<span class="pod-status" id="status-' +
          player.id +
          '">En espera</span>' +
          "</div>" +
          "</div>" +
          '<div class="mini-fan" id="fan-' +
          player.id +
          '"></div>' +
          '<div class="turn-badge">Turno</div>';
        const target = byId("seat-" + player.seat);
        if (target) target.appendChild(pod);
      }

      /* Human player */
      const human = game.players[0];
      const partner = game.players[human.partnerId];
      this.el.humanBar.innerHTML =
        '<div class="avatar" id="humanAvatar">' +
        escapeHtml(human.initial) +
        "</div>" +
        '<div class="pod-main">' +
        '<div class="human-name">' +
        '<button class="name-btn" type="button" data-name-seat="' +
        human.id +
        '"' +
        ' title="Cambiar tu nombre" aria-label="Cambiar tu nombre">' +
        escapeHtml(human.name) +
        "</button>" +
        '<small id="humanPartner">Pareja A · con ' +
        escapeHtml(partner.name) +
        "</small>" +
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
      this.el.scoreboard.innerHTML =
        '<div class="hand-score-row us">' +
        '<div class="hand-score-team">Nosotros <small>Pareja A</small></div>' +
        '<div class="hand-score-stones" id="scoreboardStonesUs"></div>' +
        '<div class="hand-score-pts"><b id="scoreboardPointsUs">0</b><small>pts mano</small></div>' +
        "</div>" +
        '<div class="hand-score-row them">' +
        '<div class="hand-score-team">Rivales <small>Pareja B</small></div>' +
        '<div class="hand-score-stones" id="scoreboardStonesThem"></div>' +
        '<div class="hand-score-pts"><b id="scoreboardPointsThem">0</b><small>pts mano</small></div>' +
        "</div>" +
        '<div class="hand-score-foot"><span>Puntos <b id="totalUs">0</b> – <b id="totalThem">0</b></span>' +
        '<span class="target" id="scoreboardTarget">A ' +
        game.matchTarget +
        " piedras</span></div>";

      this.el.scoreboardStonesUs = byId("scoreboardStonesUs");
      this.el.scoreboardStonesThem = byId("scoreboardStonesThem");
      this.el.scoreboardPointsUs = byId("scoreboardPointsUs")!;
      this.el.scoreboardPointsThem = byId("scoreboardPointsThem")!;
      this.el.totalUs = byId("totalUs")!;
      this.el.totalThem = byId("totalThem")!;
      this.el.scoreboardTarget = byId("scoreboardTarget");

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
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
        if (!button) return;
        const handler = this.resultHandlers && this.resultHandlers[button.dataset.action!];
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
    render(game: Guinote.Game) {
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
       Notices and animations
       --------------------------------------------------------------------- */

    setAnimations(on: boolean, animTime?: number) {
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

    overlayOpen() {
      return [
        this.el.overlayConfirm,
        this.el.overlayRules,
        this.el.overlayOptions,
        this.el.overlayResult,
      ].some((overlay) => overlay.classList.contains("open"));
    }

    /* ---------------------------------------------------------------------
       Overlay state and focus
       --------------------------------------------------------------------- */

    activeOverlay() {
      return (
        [
          this.el.overlayConfirm,
          this.el.overlayRules,
          this.el.overlayOptions,
          this.el.overlayResult,
        ].find((overlay) => overlay.classList.contains("open")) || null
      );
    }

    /** Keeps Tab and Shift+Tab inside the open dialog. */
    trapFocus(event: KeyboardEvent) {
      const overlay = this.activeOverlay();
      if (!overlay) return;
      const focusables = Array.from(
        overlay.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getClientRects().length > 0);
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
  G.Renderer.TIMING = TIMING;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
