/* ==========================================================================
   lobby.ts · Waiting room: create or join, seats, ready and chat
   ==========================================================================
   It talks to `Net` and to the UI: when a match state arrives it hands it to
   `app.onOnlineState`, and when the room changes it repaints the seat list.
   Reconnection tokens live in localStorage keyed by room code.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const ROOMS_KEY = "guinote.rooms";

  function readRoomTokens(): Record<string, string> {
    try {
      const raw = window.localStorage.getItem(ROOMS_KEY);
      if (!raw) return {};
      const saved = JSON.parse(raw);
      return saved && typeof saved === "object" ? saved : {};
    } catch (error) {
      return {};
    }
  }

  function saveRoomToken(code: string | null, token: string | null): void {
    try {
      const tokens = readRoomTokens();
      if (token) tokens[code as string] = token;
      else delete tokens[code as string];
      window.localStorage.setItem(ROOMS_KEY, JSON.stringify(tokens));
    } catch (error) {
      /* without storage reconnection does not survive a reload */
    }
  }

  const byId = G.byId;
  const escapeHtml = G.escapeHtml;

  /** One line of the room chat, as the server stores it. */
  interface ChatEntry {
    seat: number;
    nick: string;
    text: string;
  }

  /*
   * The messages the lobby acts on, discriminated by `t`. Anything else the
   * server sends (e.g. `pong`) falls through the switch to its default arm.
   */
  type ServerMessage =
    | { t: "joined"; seat: number; code: string; token: string; rejoined?: boolean }
    | { t: "room"; room: Guinote.LobbyRoom }
    | { t: "chat"; message: ChatEntry }
    | { t: "state"; view: Guinote.OnlineView }
    | { t: "error"; message?: string }
    | { t: "kicked" };

  /* Every index.html id the lobby paints through; byId types the base
     HTMLElement, so inputs, selects and buttons carry a proven cast. */
  interface LobbyElements {
    overlay: HTMLElement | null;
    modal: HTMLElement | null;
    closeTop: HTMLElement | null;
    start: HTMLElement | null;
    room: HTMLElement | null;
    nick: HTMLInputElement | null;
    stones: HTMLInputElement | null;
    variant: HTMLSelectElement | null;
    code: HTMLInputElement | null;
    create: HTMLButtonElement | null;
    join: HTMLButtonElement | null;
    codeLabel: HTMLElement | null;
    status: HTMLElement | null;
    targetLabel: HTMLElement | null;
    targetRow: HTMLElement | null;
    targetInput: HTMLInputElement | null;
    copy: HTMLElement | null;
    seats: HTMLElement | null;
    log: HTMLElement | null;
    form: HTMLElement | null;
    text: HTMLInputElement | null;
    ready: HTMLElement | null;
    startButton: HTMLElement | null;
    leave: HTMLElement | null;
    hint: HTMLElement | null;
    empty: HTMLElement | null;
  }

  class Lobby {
    declare app: Guinote.UI;
    declare net: Guinote.Net | null;
    declare room: Guinote.LobbyRoom | null;
    declare seat: number | null;
    declare code: string | null;
    declare autojoin: boolean;
    declare pendingCreate: boolean;
    declare el: LobbyElements;

    constructor(app: Guinote.UI) {
      this.app = app;
      this.net = null;
      this.room = null;
      this.seat = null;
      this.code = null;
      this.autojoin = false;

      this.el = {
        overlay: byId("overlayLobby"),
        modal: byId("lobbyModal"),
        closeTop: byId("lobbyCloseTop"),
        start: byId("lobbyStart"),
        room: byId("lobbyRoom"),
        nick: byId("lobbyNick") as HTMLInputElement | null,
        stones: byId("lobbyStones") as HTMLInputElement | null,
        variant: byId("lobbyVariant") as HTMLSelectElement | null,
        code: byId("lobbyCode") as HTMLInputElement | null,
        create: byId("lobbyCreate") as HTMLButtonElement | null,
        join: byId("lobbyJoin") as HTMLButtonElement | null,
        codeLabel: byId("lobbyCodeLabel"),
        status: byId("lobbyStatus"),
        targetLabel: byId("lobbyTargetLabel"),
        targetRow: byId("lobbyTargetRow"),
        targetInput: byId("lobbyTargetInput") as HTMLInputElement | null,
        copy: byId("lobbyCopy"),
        seats: byId("lobbySeats"),
        log: byId("lobbyLog"),
        form: byId("lobbyForm"),
        text: byId("lobbyText") as HTMLInputElement | null,
        ready: byId("lobbyReady"),
        startButton: byId("lobbyStartBtn"),
        leave: byId("lobbyLeave"),
        hint: byId("lobbyHint"),
        empty: byId("lobbyEmpty"),
      };

      this.bind();
      this.setNickDefault();
    }

    setNickDefault(): void {
      if (!this.el.nick) return;
      const names = this.app && this.app.names;
      const own = (names && names["0"]) || "";
      this.el.nick.value = own && own !== "Tú" ? own : "";
      this.el.nick.placeholder = own || "Tu nombre";
    }

    bind(): void {
      if (this.el.create) this.el.create.addEventListener("click", () => this.create());
      if (this.el.join) this.el.join.addEventListener("click", () => this.joinFromInput());
      if (this.el.code) {
        this.el.code.addEventListener("keydown", (event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            this.joinFromInput();
          }
        });
      }
      if (G.SheetUI) G.SheetUI.init(this.el.modal);
      if (this.el.closeTop) this.el.closeTop.addEventListener("click", () => this.hide());
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        if (this.el.overlay && this.el.overlay.classList.contains("open")) this.hide();
      });
      if (this.el.overlay) {
        this.el.overlay.addEventListener("click", (event) => {
          if (event.target === this.el.overlay) this.hide();
        });
      }
      if (this.el.copy) this.el.copy.addEventListener("click", () => this.copyLink());
      if (this.el.targetInput) {
        this.el.targetInput.addEventListener("change", () => this.setTarget());
      }
      if (this.el.ready) this.el.ready.addEventListener("click", () => this.toggleReady());
      if (this.el.startButton)
        this.el.startButton.addEventListener("click", () => this.startMatch());
      if (this.el.leave) this.el.leave.addEventListener("click", () => this.leave());
      if (this.el.form) {
        this.el.form.addEventListener("submit", (event) => {
          event.preventDefault();
          this.sendChat();
        });
      }
      if (this.el.seats) {
        this.el.seats.addEventListener("click", (event) => {
          const sit: HTMLElement | null = (event.target as Element).closest("[data-sit]");
          if (sit) {
            this.send({ t: "sit", seat: Number(sit.dataset.sit) });
            return;
          }
          const kick: HTMLElement | null = (event.target as Element).closest("[data-kick]");
          if (kick) this.send({ t: "kick", seat: Number(kick.dataset.kick) });
        });
      }
    }

    /* --------------------------- opening ----------------------------------- */

    show(): void {
      if (!this.el.overlay) return;
      this.setNickDefault();
      this.el.overlay.classList.add("open");
      this.el.overlay.setAttribute("aria-hidden", "false");
      this.showSection(this.room ? "room" : "join");
      if (!G.Net.canConnect()) {
        this.renderOffline();
        return;
      }
      this.clearOffline();
      if (this.room) this.renderRoom();
      setTimeout(() => {
        const target = this.room ? this.el.modal : this.el.nick;
        if (target) target.focus({ preventScroll: true });
      }, 40);
    }

    /** Switches section in the room window. */
    showSection(name: string): void {
      if (G.SheetUI) G.SheetUI.select(this.el.modal, name);
    }

    clearOffline(): void {
      if (this.el.create) this.el.create.disabled = false;
      if (this.el.join) this.el.join.disabled = false;
      if (this.el.hint) this.el.hint.hidden = true;
      if (this.el.status && !this.room) this.el.status.textContent = "Sin sala";
    }

    hide(): void {
      if (!this.el.overlay) return;
      this.el.overlay.classList.remove("open");
      this.el.overlay.setAttribute("aria-hidden", "true");
    }

    renderOffline(): void {
      if (this.el.status) this.el.status.textContent = "Sin servidor";
      if (this.el.hint) {
        this.el.hint.hidden = false;
        this.el.hint.innerHTML =
          "El online necesita el servidor del juego. Arráncalo con <code>npm start</code> " +
          "y abre <code>http://localhost:8787</code>. Sin servidor puedes seguir jugando " +
          "en local abriendo <code>index.html</code>.";
      }
      if (this.el.create) this.el.create.disabled = true;
      if (this.el.join) this.el.join.disabled = true;
    }

    /* --------------------------- connection -------------------------------- */

    connect(code: string, auto?: boolean): void {
      this.code = String(code || "").toUpperCase();
      this.autojoin = !!auto;
      if (this.net && this.net.available() && this.net.socket && this.net.socket.readyState === 1) {
        this.onOpen();
        return;
      }
      if (this.net) this.net.close();
      this.net = new G.Net({
        open: () => this.onOpen(),
        message: (message: ServerMessage) => this.onMessage(message),
        close: () => this.onClose(),
        giveup: () => this.onGiveUp(),
      });
      if (!this.net.available()) {
        this.renderOffline();
        return;
      }
      this.net.open();
    }

    onOpen(): void {
      this.app.setOnlineConnection(true);
      if (this.pendingCreate) {
        this.pendingCreate = false;
        this.net!.send({
          t: "create",
          nick: this.nickValue(),
          matchTarget: this.stonesValue(),
          variant: this.variantValue(),
        });
        return;
      }
      this.hello();
    }

    hello(): void {
      if (!this.net) return;
      const tokens = readRoomTokens();
      const token = this.code ? tokens[this.code] || null : null;
      this.net.send({
        t: "hello",
        code: this.code,
        token,
        nick: this.nickValue(),
      });
    }

    nickValue(): string {
      const value = this.el.nick ? this.el.nick.value.trim() : "";
      return value.slice(0, 14) || this.app.defaultNick();
    }

    /** Stones typed in the create form, clamped to the engine's range. */
    stonesValue(): number {
      const raw = this.el.stones ? String(this.el.stones.value).trim() : "";
      return raw ? G.Game.matchTargetOf(raw) : 5;
    }

    /** Variant chosen in the create form; the server applies it to the room. */
    variantValue(): Guinote.Variant {
      const value = this.el.variant ? this.el.variant.value : "mesa";
      return value === "clasico" ? "clasico" : "mesa";
    }

    /** The host changes the target while the room is still waiting. */
    setTarget(): void {
      const room = this.room;
      if (!room || !this.el.targetInput || room.you !== room.hostSeat) return;
      this.send({ t: "config", matchTarget: G.Game.matchTargetOf(this.el.targetInput.value) });
    }

    create(): void {
      const ready = !!(this.net && this.net.socket && this.net.socket.readyState === 1);
      this.pendingCreate = !ready;
      if (ready) {
        this.net!.send({
          t: "create",
          nick: this.nickValue(),
          matchTarget: this.stonesValue(),
          variant: this.variantValue(),
        });
        return;
      }
      if (!this.net || !this.net.available()) this.connect("", false);
      else if (!this.net.socket) this.net.open();
    }

    joinFromInput(): void {
      const code = (this.el.code ? this.el.code.value : "").trim().toUpperCase();
      if (code.length < 3) {
        this.app.notify("Código de sala", "Escribe el código que te han pasado.", "warn");
        return;
      }
      this.connect(code, false);
    }

    /* ---------------------------- messages --------------------------------- */

    onMessage(message: ServerMessage): void {
      if (!message || !message.t) return;
      switch (message.t) {
        case "joined":
          this.seat = message.seat;
          this.code = message.code;
          this.net!.seat = message.seat;
          this.net!.token = message.token;
          this.net!.code = message.code;
          saveRoomToken(message.code, message.token);
          /* Reloading must return to this seat: boot() reads ?sala= from the URL. */
          if (location.search.indexOf("sala=" + this.code) < 0) {
            history.replaceState(null, "", location.pathname + "?sala=" + this.code);
          }
          if (this.el.start) this.el.start.hidden = true;
          if (this.el.room) this.el.room.hidden = false;
          this.showSection("room");
          if (message.rejoined) {
            this.app.notify("De vuelta en la mesa", "Sala " + message.code + ".", "us", 2400);
          }
          break;
        case "room":
          this.room = message.room;
          this.code = message.room.code;
          this.renderRoom();
          break;
        case "chat":
          if (message.message && message.message.seat !== this.seat) {
            this.app.sound.play("chat");
          }
          this.appendChat(message.message);
          break;
        case "state":
          this.hide();
          if (this.room) {
            this.room.status = message.view.matchOver ? "finished" : "playing";
          }
          this.app.onOnlineState(message.view);
          break;
        case "error":
          this.app.notify("La mesa dice", message.message || "Algo no ha ido bien.", "warn", 2600);
          if (!this.room) this.show();
          break;
        case "kicked":
          this.app.notify("Fuera de la sala", "El anfitrión te ha expulsado.", "warn", 3000);
          saveRoomToken(this.code, null);
          this.app.leaveOnline();
          this.leave(true);
          break;
        default:
          break;
      }
    }

    onClose(): void {
      this.app.setOnlineConnection(false);
      if (this.room || this.seat != null) {
        if (this.el.status) this.el.status.textContent = "Reconectando…";
        this.app.lobbyStatus("Reconectando…");
      }
    }

    onGiveUp(): void {
      /* Drop the dead socket so Create/Join reconnect; close first so its
         "Reconectando…" message precedes this warning. */
      if (this.net) {
        this.net.close();
        this.net = null;
      }
      this.app.setOnlineConnection(false);
      if (this.el.status) this.el.status.textContent = "Sin conexión";
      this.app.lobbyStatus("Sin conexión");
      this.app.notify(
        "Sin conexión",
        "El servidor no responde. Abre «Online» para volver a intentarlo.",
        "warn",
        4000,
      );
    }

    /* ----------------------------- painting -------------------------------- */

    renderRoom(): void {
      const room = this.room;
      if (!room) return;
      const mine = room.seats.find((seat) => seat.seat === this.seat);

      if (this.el.codeLabel) this.el.codeLabel.textContent = room.code;
      if (this.el.status) {
        this.el.status.textContent =
          room.status === "waiting"
            ? "Sala abierta · " + room.seats.filter((seat) => !seat.free).length + " de 4"
            : room.status === "finished"
              ? "Partida terminada"
              : "En partida";
      }
      if (this.el.start) this.el.start.hidden = true;
      if (this.el.room) this.el.room.hidden = false;
      if (this.el.empty) this.el.empty.hidden = true;

      const target = G.Game.matchTargetOf(room.matchTarget);
      if (this.el.targetLabel) {
        this.el.targetLabel.innerHTML = "A <b>" + target + "</b> piedras";
      }
      const canConfig = room.status === "waiting" && room.you === room.hostSeat;
      if (this.el.targetRow) this.el.targetRow.hidden = !canConfig;
      if (this.el.targetInput && document.activeElement !== this.el.targetInput) {
        this.el.targetInput.value = String(target);
      }

      if (this.el.seats) {
        this.el.seats.innerHTML = room.seats
          .map((seat) => {
            const tags = [];
            if (seat.seat === this.seat) tags.push('<span class="lobby-tag you">Tú</span>');
            if (seat.isHost) tags.push('<span class="lobby-tag host">Anfitrión</span>');
            if (seat.free) tags.push('<span class="lobby-tag ai">IA</span>');
            else if (seat.ready) tags.push('<span class="lobby-tag ready">Listo</span>');
            if (!seat.free && !seat.connected)
              tags.push('<span class="lobby-tag off">Sin conexión</span>');

            let action = "";
            if (room.status === "waiting" && seat.free && seat.seat !== this.seat) {
              action =
                '<button class="tiny-link" type="button" data-sit="' +
                seat.seat +
                '">Sentarme</button>';
            }
            const canKick =
              room.status === "waiting" &&
              !seat.free &&
              seat.seat !== this.seat &&
              room.you === room.hostSeat;
            if (canKick) {
              action +=
                '<button class="tiny-link" type="button" data-kick="' +
                seat.seat +
                '">Expulsar</button>';
            }

            return (
              '<li class="lobby-seat' +
              (seat.seat === this.seat ? " me" : "") +
              '" data-team="' +
              seat.team +
              '">' +
              '<span class="lobby-where">' +
              seat.label +
              " · Pareja " +
              (seat.team === 0 ? "A" : "B") +
              "</span>" +
              '<span class="lobby-nick">' +
              escapeHtml(seat.free ? "Asiento libre" : seat.nick) +
              "</span>" +
              '<span class="lobby-tags">' +
              tags.join("") +
              "</span>" +
              '<span class="lobby-actions">' +
              action +
              "</span>" +
              "</li>"
            );
          })
          .join("");
      }

      const ready = !!(mine && mine.ready);
      if (this.el.ready) {
        this.el.ready.hidden = room.status !== "waiting" || !mine;
        this.el.ready.textContent = ready ? "Quitar «listo»" : "Estoy listo";
        this.el.ready.setAttribute("aria-pressed", String(ready));
        this.el.ready.classList.toggle("on", ready);
      }
      if (this.el.startButton) {
        this.el.startButton.hidden = !(room.status === "waiting" && room.you === room.hostSeat);
      }
      this.app.lobbyStatus(room.status === "waiting" ? "Sala " + room.code : "En partida");
    }

    appendChat(entry: ChatEntry): void {
      if (!this.el.log) return;
      const empty = this.el.log.querySelector(".lobby-log-empty");
      if (empty) empty.remove();
      const line = document.createElement("p");
      line.className = "lobby-line";
      line.innerHTML =
        '<b data-seat="' +
        entry.seat +
        '">' +
        escapeHtml(entry.nick) +
        "</b> " +
        escapeHtml(entry.text);
      this.el.log.appendChild(line);
      this.el.log.scrollTop = this.el.log.scrollHeight;
    }

    copyLink(): void {
      if (!this.room) return;
      const url = location.origin + this.room.link;
      const done = () => this.app.notify("Enlace copiado", url, "us", 2200);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(url)
          .then(done, () => this.app.notify("Enlace", url, "us", 4000));
      } else {
        this.app.notify("Enlace de la sala", url, "us", 4200);
      }
    }

    /* ---------------------------- actions ---------------------------------- */

    send(message: unknown): boolean {
      if (!this.net || !this.net.send(message)) {
        this.app.notify("Sin conexión", "La sala no responde; espera un momento.", "warn", 2400);
        return false;
      }
      return true;
    }

    toggleReady(): void {
      const mine = this.room && this.room.seats.find((seat) => seat.seat === this.seat);
      this.send({ t: "ready", value: !(mine && mine.ready) });
    }

    startMatch(): void {
      this.send({ t: "start" });
    }

    sendChat(): void {
      const text = this.el.text ? this.el.text.value.trim() : "";
      if (!text) return;
      if (this.send({ t: "chat", text })) this.el.text!.value = "";
    }

    leave(silent?: boolean): void {
      const code = this.code;
      if (code) saveRoomToken(code, null);
      if (this.net) this.net.close();
      this.net = null;
      this.room = null;
      this.seat = null;
      this.code = null;
      this.pendingCreate = false;
      if (this.el.seats) this.el.seats.innerHTML = "";
      if (this.el.log) {
        this.el.log.innerHTML = '<p class="lobby-log-empty">Todavía no hay mensajes.</p>';
      }
      if (this.el.room) this.el.room.hidden = true;
      if (this.el.start) this.el.start.hidden = false;
      if (this.el.empty) this.el.empty.hidden = false;
      this.showSection("join");
      if (this.el.status) this.el.status.textContent = "Sin sala";
      if (!silent) {
        this.app.leaveOnline();
        this.hide();
      }
    }
  }

  G.Lobby = Lobby;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
