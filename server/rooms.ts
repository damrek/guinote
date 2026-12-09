/* ==========================================================================
   server/rooms.ts · Rooms, seats, reconnection and authoritative match
   ==========================================================================
   Without transport dependencies: a "socket" is any object with
   send(msg) and close(), so the real server and the tests share the
   same logic. The server deals, validates and decides; each client only
   receives the view of its seat (server/view.ts).
   ========================================================================== */
"use strict";

const { randomInt, randomBytes } = require("crypto") as typeof import("crypto");
const { buildView } = require("./view") as typeof import("./view");

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;
const CHAT_LIMIT = 40;
const CHAT_MAX = 140;
/* A connected human who does not act for this long is played by the AI. */
const AFK_MS = 45 * 1000;
const NICKS = ["Bruno", "Nuria", "Carla", "Anfitrión"];

const SEAT_LABELS = ["Abajo", "Izquierda", "Arriba", "Derecha"];

/** Anything the room can talk through: the server link or a test double. */
interface RoomSocket {
  send(message: unknown): void;
  close(): void;
}

/** One occupied seat: its token, its name and its live socket. */
interface Seat {
  token: string;
  nick: string;
  ready: boolean;
  socket: RoomSocket | null;
  connected: boolean;
  afk: boolean;
}

/** One line of the room chat, broadcast to every seat. */
interface ChatEntry {
  seat: number;
  nick: string;
  text: string;
  at: number;
}

/** Structured one-line log: level, event and optional extra fields. */
type LogFn = (name: string, event: string, fields?: Record<string, unknown>) => void;

/** Automatic step the pump can schedule (`cante` is the AFK window's kind). */
type RunnerKind = Guinote.RunnerAction | "cante";

/** The countdown the room keeps while it waits for a human. */
interface PendingTurn {
  seat: number;
  kind: RunnerKind;
  deadline: number;
  timer: NodeJS.Timeout;
}

/** Only the performable steps: `delayFor` and `runsNow` read their action. */
type AutoStep = Extract<Guinote.RunnerStep, { kind: "auto" }>;

/** The engine view of a seat, plus the AFK and clock state the room adds. */
type SeatView = ReturnType<typeof buildView> & { afk?: boolean[]; turnRemainingMs?: number | null };

/** Delays of the room's own timers, in ms. */
interface RoomDelays {
  ai: number;
  trick: number;
  hand: number;
}

/** What `join` accepts: a reconnection token or a fresh nickname. */
interface JoinOptions {
  token?: unknown;
  socket: RoomSocket;
  nick?: unknown;
}

/** What `join` answers: the seat and token on success, why not otherwise. */
type JoinResult =
  | { ok: false; error: string }
  | { ok: true; seat: number; token: unknown; rejoined: boolean };

/** Every seat action answers a frozen error or plain success. */
type ActionResult = { ok: false; error: string } | { ok: true };

function randomCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function cleanNick(raw: unknown, fallback: string) {
  const value = String(raw == null ? "" : raw)
    .replace(/[<>&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return fallback;
  return value.slice(0, 14);
}

class Room {
  declare code: string;
  declare G: typeof Guinote;
  declare variant: Guinote.Variant;
  declare matchTarget: number;
  declare delays: RoomDelays;
  declare afkMs: number;
  declare log: LogFn;
  declare seats: (Seat | null)[];
  declare status: "waiting" | "playing" | "finished";
  declare game: Guinote.Game | null;
  declare chat: ChatEntry[];
  declare timer: NodeJS.Timeout | null;
  declare pending: PendingTurn | null;
  declare halted: boolean;
  declare emptySince: number | null;

  constructor(options: {
    code: string;
    G: typeof Guinote;
    variant?: unknown;
    matchTarget?: unknown;
    delays?: Partial<RoomDelays> | null;
    afkMs?: number | null;
    log?: LogFn;
  }) {
    this.code = options.code;
    this.G = options.G;
    this.variant = options.variant === "clasico" ? "clasico" : "mesa";
    this.matchTarget = this.G.Game.matchTargetOf(options.matchTarget);
    this.delays = Object.assign({ ai: 900, trick: 1400, hand: 8000 }, options.delays || {});
    this.afkMs = options.afkMs == null ? AFK_MS : options.afkMs;
    this.log = typeof options.log === "function" ? options.log : function () {};
    this.seats = [null, null, null, null];
    this.status = "waiting";
    this.game = null;
    this.chat = [];
    this.timer = null;
    this.pending = null;
    this.halted = false;
    this.emptySince = null;
  }

  /* ----------------------------- queries --------------------------------- */

  humans() {
    return this.seats.filter(Boolean);
  }

  connectedSeats() {
    return this.seats
      .map((seat, index) => (seat && seat.connected ? index : -1))
      .filter((index) => index >= 0);
  }

  hostSeat() {
    const connected = this.connectedSeats();
    if (connected.length > 0) return connected[0];
    const any = this.seats.findIndex(Boolean);
    return any >= 0 ? any : null;
  }

  isHost(seat: number) {
    return this.hostSeat() === seat;
  }

  /** Public view of the room, without tokens. */
  snapshot(viewerSeat: number | null): Guinote.LobbyRoom {
    const host = this.hostSeat();
    return {
      code: this.code,
      link: "/?sala=" + this.code,
      status: this.status,
      hostSeat: host,
      you: viewerSeat == null ? null : viewerSeat,
      variant: this.variant,
      matchTarget: this.matchTarget,
      seats: this.seats.map((seat, index) => ({
        seat: index,
        label: SEAT_LABELS[index],
        team: index % 2,
        free: !seat,
        nick: seat ? seat.nick : NICKS[index],
        ready: seat ? !!seat.ready : false,
        connected: seat ? !!seat.connected : false,
        isHost: host === index,
      })),
    };
  }

  countHumans() {
    return this.seats.filter(Boolean).length;
  }

  /* ------------------------------ sending -------------------------------- */

  send(seatIndex: number, message: unknown) {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.socket) return;
    try {
      seat.socket.send(message);
    } catch (error) {
      /* the socket is gone: reconnection will handle the rest */
    }
  }

  sendError(seatIndex: number, message: string) {
    this.send(seatIndex, { t: "error", message });
  }

  /**
   * View of the match for one seat plus the room-only status the engine cannot
   * know: which seats are AFK and how long the current human has left.
   */
  viewFor(viewerSeat: number) {
    const view: SeatView = buildView(this.game!, viewerSeat);
    view.afk = [0, 1, 2, 3].map((id) => {
      const seat = this.seats[(id + viewerSeat) % 4];
      return !!(seat && seat.afk);
    });
    view.turnRemainingMs = this.pending ? Math.max(0, this.pending.deadline - Date.now()) : null;
    return view;
  }

  broadcast() {
    for (let index = 0; index < this.seats.length; index++) {
      const seat = this.seats[index];
      if (!seat || !seat.socket) continue;
      if (this.status === "waiting") {
        this.send(index, { t: "room", room: this.snapshot(index) });
      } else if (this.game) {
        this.send(index, { t: "state", view: this.viewFor(index) });
      }
    }
  }

  broadcastRoom() {
    for (let index = 0; index < this.seats.length; index++) {
      if (this.seats[index] && this.seats[index]!.socket) {
        this.send(index, { t: "room", room: this.snapshot(index) });
      }
    }
  }

  broadcastChat(entry: ChatEntry) {
    for (let index = 0; index < this.seats.length; index++) {
      if (this.seats[index] && this.seats[index]!.socket) {
        this.send(index, { t: "chat", message: entry });
      }
    }
  }

  /* ------------------------------ seats ---------------------------------- */

  /** Keeps the engine player in sync with the seat that occupies it. */
  syncPlayer(seatIndex: number) {
    const seat = this.seats[seatIndex];
    const player = this.game && this.game.players[seatIndex];
    if (!seat || !player) return;
    player.name = seat.nick;
    player.initial = this.G.Names.initial(seat.nick);
    player.isHuman = true;
  }

  join(options: JoinOptions): JoinResult {
    const token = options.token;
    const socket = options.socket;

    if (token) {
      const index = this.seats.findIndex((seat) => seat && seat.token === token);
      if (index >= 0) {
        const seat = this.seats[index]!;
        seat.socket = socket;
        seat.connected = true;
        seat.afk = false;
        if (this.pending && this.pending.seat === index) this.clearPending();
        this.syncPlayer(index);
        this.emptySince = null;
        return { ok: true, seat: index, token, rejoined: true };
      }
    }

    const free = this.seats.findIndex((seat) => !seat);
    if (free < 0) return { ok: false, error: "La sala está llena." };

    const newToken = randomBytes(12).toString("hex");
    this.seats[free] = {
      token: newToken,
      nick: cleanNick(options.nick, NICKS[free]),
      ready: false,
      socket,
      connected: true,
      afk: false,
    };
    /* Joining a match already in progress takes over the free seat. */
    this.syncPlayer(free);
    this.emptySince = null;
    return { ok: true, seat: free, token: newToken, rejoined: false };
  }

  leave(seatIndex: number, socket: RoomSocket | null) {
    const seat = this.seats[seatIndex];
    if (!seat) return;
    // A reconnection may already have placed another socket: the old close does not win.
    if (socket && seat.socket && seat.socket !== socket) return;
    seat.socket = null;
    seat.connected = false;
    if (this.pending && this.pending.seat === seatIndex) this.clearPending();
    if (this.connectedSeats().length === 0) {
      this.emptySince = Date.now();
    }
    if (this.status === "waiting") this.broadcastRoom();
    else this.pump();
  }

  /* ------------------------------ actions -------------------------------- */

  setNick(seatIndex: number, raw: unknown): ActionResult {
    const seat = this.seats[seatIndex];
    if (!seat) return { ok: false, error: "Ese asiento no es tuyo." };
    seat.nick = cleanNick(raw, seat.nick);
    this.syncPlayer(seatIndex);
    this.broadcast();
    return { ok: true };
  }

  sit(seatIndex: number, target: number): ActionResult | { ok: true; seat: number } {
    const seat = this.seats[seatIndex];
    if (!seat) return { ok: false, error: "Ese asiento no es tuyo." };
    if (this.status !== "waiting") return { ok: false, error: "La partida ya ha empezado." };
    if (!Number.isInteger(target) || target < 0 || target > 3) {
      return { ok: false, error: "Ese asiento no existe." };
    }
    if (target === seatIndex) return { ok: true };
    if (this.seats[target]) return { ok: false, error: "Ese asiento está ocupado." };

    this.seats[target] = seat;
    this.seats[seatIndex] = null;
    this.broadcastRoom();
    return { ok: true, seat: target };
  }

  setReady(seatIndex: number, value: unknown): ActionResult {
    const seat = this.seats[seatIndex];
    if (!seat) return { ok: false, error: "Ese asiento no es tuyo." };
    seat.ready = !!value;
    this.broadcastRoom();
    return { ok: true };
  }

  /** Any human sign of life cancels the AFK state and its countdown. */
  touch(seatIndex: number) {
    const seat = this.seats[seatIndex];
    if (seat) seat.afk = false;
    if (this.pending && this.pending.seat === seatIndex) this.clearPending();
  }

  chatMessage(seatIndex: number, raw: unknown): ActionResult {
    const seat = this.seats[seatIndex];
    const text = String(raw == null ? "" : raw)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, CHAT_MAX);
    if (!seat || !text) return { ok: false, error: "Mensaje vacío." };
    this.touch(seatIndex);
    const entry = { seat: seatIndex, nick: seat.nick, text, at: Date.now() };
    this.chat.push(entry);
    if (this.chat.length > CHAT_LIMIT) this.chat.shift();
    this.broadcastChat(entry);
    return { ok: true };
  }

  kick(seatIndex: number, target: number): ActionResult {
    if (!this.isHost(seatIndex)) return { ok: false, error: "Solo el anfitrión puede expulsar." };
    if (target === seatIndex) return { ok: false, error: "No puedes expulsarte a ti mismo." };
    const seat = this.seats[target];
    if (!seat) return { ok: false, error: "Ese asiento ya está libre." };
    if (this.pending && this.pending.seat === target) this.clearPending();
    if (seat.socket) {
      try {
        seat.socket.send({ t: "kicked" });
        seat.socket.close();
      } catch (error) {
        /* never mind: the seat is freed anyway */
      }
    }
    this.seats[target] = null;
    this.broadcastRoom();
    return { ok: true };
  }

  start(seatIndex: number): ActionResult {
    if (this.status !== "waiting") return { ok: false, error: "La partida ya ha empezado." };
    if (!this.isHost(seatIndex)) return { ok: false, error: "Solo el anfitrión puede empezar." };
    if (this.countHumans() === 0) return { ok: false, error: "No hay nadie en la mesa." };

    const game = new this.G.Game({ variant: this.variant, matchTarget: this.matchTarget });
    for (let index = 0; index < this.seats.length; index++) {
      const seat = this.seats[index];
      if (!seat) continue;
      const player = game.players[index];
      player.name = seat.nick;
      player.initial = this.G.Names.initial(seat.nick);
      player.isHuman = true;
    }
    game.newMatch({ variant: this.variant, matchTarget: this.matchTarget });
    this.game = game;
    this.status = "playing";
    this.halted = false;
    this.clearPending();
    for (const seat of this.seats) {
      if (!seat) continue;
      seat.ready = false;
      seat.afk = false;
    }
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  play(seatIndex: number, cardId: unknown): ActionResult | Guinote.PlayResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    if (this.game.turn !== seatIndex) return { ok: false, error: "No es tu turno." };
    const result = this.game.playCard(seatIndex, String(cardId || ""));
    if (!result.ok) return result;
    this.touch(seatIndex);
    /* A human who comes back before the AI's timer fires takes over the turn. */
    this.cancelTimer();
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  declare(
    seatIndex: number,
    points: unknown,
    suit: Guinote.Suit,
  ): ActionResult | Guinote.DeclareResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    const result = this.game.declarePair(seatIndex, Number(points), suit);
    if (!result.ok) return result;
    this.touch(seatIndex);
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  exchange(seatIndex: number): ActionResult | Guinote.ExchangeResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    const result = this.game.exchangeSeven(seatIndex);
    if (!result.ok) return result;
    this.touch(seatIndex);
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  passExchange(seatIndex: number): Guinote.PassResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    const player = this.game.players[seatIndex];
    if (!player) return { ok: false, error: "Ese asiento no existe." };
    this.game.autoExchangeSeven(player.team, { skipSeats: this.connectedHumans(player.team) });
    const result = this.game.passExchange(seatIndex);
    this.touch(seatIndex);
    this.broadcast();
    this.pump();
    return result;
  }

  passCante(seatIndex: number): Guinote.PassResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    const player = this.game.players[seatIndex];
    if (!player) return { ok: false, error: "Ese asiento no existe." };
    this.game.autoDeclareTeam(player.team, { skipSeats: this.connectedHumans(player.team) });
    const result = this.game.passCante(seatIndex);
    this.touch(seatIndex);
    this.broadcast();
    this.pump();
    return result;
  }

  /** Seats of a team currently held by a connected human. */
  connectedHumans(team: number) {
    if (!this.game) return [];
    return this.game.players
      .filter(
        (player) =>
          player.team === team && this.seats[player.id] && this.seats[player.id]!.connected,
      )
      .map((player) => player.id);
  }

  /** Seats a connected, non-AFK human currently controls. */
  activeSeats() {
    return this.seats
      .map((seat, index) => (seat && seat.connected && !seat.afk ? index : -1))
      .filter((index) => index >= 0);
  }

  nextHand(seatIndex: number): ActionResult {
    if (!this.game || this.status !== "playing")
      return { ok: false, error: "La partida no está en marcha." };
    if (!this.seats[seatIndex] || !this.seats[seatIndex].connected) {
      return { ok: false, error: "Ese asiento no está conectado." };
    }
    if (this.game.phase !== "handEnd")
      return { ok: false, error: "La mano todavía no ha terminado." };
    this.touch(seatIndex);
    this.cancelTimer();
    this.clearPending();
    this.game.nextHand();
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  newMatch(seatIndex: number): ActionResult {
    if (!this.isHost(seatIndex))
      return { ok: false, error: "Solo el anfitrión puede empezar otra partida." };
    if (!this.game) return { ok: false, error: "La partida no está en marcha." };
    this.touch(seatIndex);
    this.cancelTimer();
    this.clearPending();
    this.halted = false;
    this.game.newMatch({ variant: this.variant, matchTarget: this.matchTarget });
    this.status = "playing";
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  /** Host only, while the room waits: stones needed to win the match. */
  setConfig(seatIndex: number, matchTarget: unknown): ActionResult {
    if (this.status !== "waiting") return { ok: false, error: "La partida ya ha empezado." };
    if (!this.isHost(seatIndex))
      return { ok: false, error: "Solo el anfitrión puede cambiar la partida." };
    const target = this.G.Game.matchTargetOf(matchTarget);
    if (target === this.matchTarget) return { ok: true };
    this.matchTarget = target;
    this.broadcastRoom();
    return { ok: true };
  }

  /* ------------------------------- engine -------------------------------- */

  cancelTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  clearPending() {
    if (this.pending && this.pending.timer) clearTimeout(this.pending.timer);
    this.pending = null;
  }

  /**
   * A connected human's turn: the table waits for them, but only for `afkMs`.
   * When the deadline passes the seat is marked AFK and the AI takes over.
   */
  awaitHuman(seatIndex: number, kind: RunnerKind) {
    if (this.pending && this.pending.seat === seatIndex && this.pending.kind === kind) return;
    this.clearPending();
    const deadline = Date.now() + this.afkMs;
    const timer = setTimeout(() => this.afkTimeout(seatIndex, kind), this.afkMs);
    if (timer.unref) timer.unref();
    this.pending = { seat: seatIndex, kind, deadline, timer };
    this.broadcast();
  }

  afkTimeout(seatIndex: number, kind: RunnerKind) {
    if (!this.pending || this.pending.seat !== seatIndex || this.pending.kind !== kind) return;
    this.pending = null;
    const seat = this.seats[seatIndex];
    const player = this.game && this.game.players[seatIndex];
    if (seat && seat.connected && player) {
      seat.afk = true;
      this.log("warn", "room.afk", { room: this.code, seat: seatIndex, kind });
      this.game!.addLog(
        "<b>" + player.name + "</b> no responde: juega la IA.",
        player.team === 0 ? "us" : "them",
      );
    }
    this.broadcast();
    this.pump();
  }

  /** Stops the room instead of letting a bad timer kill the process. */
  halt(error: unknown) {
    if (this.halted) return;
    this.halted = true;
    this.cancelTimer();
    this.clearPending();
    this.log("error", "room.halted", {
      room: this.code,
      message: error && (error as { message?: string }).message,
    });
    for (let index = 0; index < this.seats.length; index++) {
      this.send(index, {
        t: "error",
        message: "La partida se ha detenido por un error interno.",
      });
    }
  }

  schedule(ms: number, action: () => void) {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.halted) return;
      try {
        action();
        this.pump();
      } catch (error) {
        this.halt(error);
      }
    }, ms);
    if (this.timer.unref) this.timer.unref();
  }

  /** The AI covers every seat without an active human and closes the tricks. */
  pump() {
    if (this.halted) return;
    try {
      this.pumpUnsafe();
    } catch (error) {
      this.halt(error);
    }
  }

  /** Delay before a scheduled step; the exchange and the cante run at once. */
  delayFor(step: AutoStep) {
    return step.action === "play" ? this.delays.ai : this.delays.trick;
  }

  /** Steps the old pump applied inside the same tick, before re-pumping. */
  runsNow(step: AutoStep, phase: Guinote.Phase) {
    if (step.action === "exchange" || step.action === "declare") return true;
    return step.action === "closeTrick" && phase === "canteEnd";
  }

  /** Applies one automatic step and broadcasts; returns false when it went stale. */
  applyAuto(step: AutoStep) {
    const applied = this.G.MatchRunner.applyStep(this.game, step, {
      activeSeats: this.activeSeats(),
    });
    if (!applied.ok && applied.changed) return false;
    if (!applied.ok) throw new Error(applied.error || "Paso automático rechazado.");
    this.broadcast();
    return true;
  }

  pumpUnsafe() {
    if (!this.game || this.status !== "playing" || this.timer) return;
    const game = this.game;
    const step = this.G.MatchRunner.nextStep(game, { activeSeats: this.activeSeats() });

    if (step.kind === "wait") {
      /* Keep the frozen AFK kind for the cante window: it is logged and compared. */
      this.awaitHuman(step.seat, step.action === "declare" ? "cante" : step.action);
      return;
    }

    if (step.kind === "end") {
      this.clearPending();
      if (game.phase === "matchEnd") {
        this.status = "finished";
        this.cancelTimer();
        return;
      }
      this.schedule(this.delays.hand, () => {
        if (this.game!.phase !== "handEnd") return;
        this.game!.nextHand();
        this.broadcast();
      });
      return;
    }

    if (step.kind !== "auto") return;

    this.clearPending();
    const phaseBefore = game.phase;

    if (this.runsNow(step, phaseBefore)) {
      this.applyAuto(step);
      this.pump();
      return;
    }

    this.schedule(this.delayFor(step), () => {
      /* A rejoin or an AFK change during the delay must win: re-read the seats. */
      const applied = this.G.MatchRunner.applyStep(this.game, step, {
        activeSeats: this.activeSeats(),
      });
      if (!applied.ok && applied.changed) return;
      if (!applied.ok) throw new Error(applied.error || "Paso automático rechazado.");
      this.broadcast();
    });
  }
}

class RoomRegistry {
  declare G: typeof Guinote;
  declare rooms: Map<string, Room>;
  declare maxRooms: number;
  declare idleMs: number;
  declare afkMs: number | undefined;
  declare log: LogFn | undefined;

  constructor(options: {
    G: typeof Guinote;
    maxRooms?: number;
    idleMs?: number | null;
    afkMs?: number;
    log?: LogFn;
  }) {
    this.G = options.G;
    this.rooms = new Map();
    this.maxRooms = options.maxRooms || 200;
    this.idleMs = options.idleMs == null ? 30 * 60 * 1000 : options.idleMs;
    this.afkMs = options.afkMs;
    this.log = options.log;
  }

  create(
    options: { variant?: unknown; matchTarget?: unknown; delays?: Partial<RoomDelays> } = {},
  ): { ok: false; error: string } | { ok: true; room: Room } {
    if (this.rooms.size >= this.maxRooms)
      return { ok: false, error: "Hay demasiadas salas abiertas." };
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const room = new Room({
      code,
      G: this.G,
      variant: options.variant,
      matchTarget: options.matchTarget,
      delays: options.delays,
      afkMs: this.afkMs,
      log: this.log,
    });
    this.rooms.set(code, room);
    return { ok: true, room };
  }

  get(code: unknown) {
    const key = String(code || "")
      .trim()
      .toUpperCase();
    return this.rooms.get(key) || null;
  }

  join(
    options: JoinOptions & { code?: unknown },
  ):
    | { ok: false; error: string }
    | { ok: true; room: Room; seat: number; token: unknown; rejoined: boolean } {
    const room = this.get(options.code);
    if (!room) return { ok: false, error: "Esa sala no existe." };
    const result = room.join(options);
    if (!result.ok) return result;
    return { ok: true, room, seat: result.seat, token: result.token, rejoined: result.rejoined };
  }

  /** Deletes empty rooms with no match in progress. */
  sweep(now = Date.now()) {
    for (const [code, room] of this.rooms) {
      if (room.connectedSeats().length > 0) {
        room.emptySince = null;
        continue;
      }
      if (room.emptySince == null) room.emptySince = now;
      if (now - room.emptySince > this.idleMs) {
        room.cancelTimer();
        room.clearPending();
        this.rooms.delete(code);
      }
    }
  }
}

export = { Room, RoomRegistry, SEAT_LABELS, cleanNick, randomCode, CODE_LENGTH };
