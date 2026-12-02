/* ==========================================================================
   server/rooms.js · Rooms, seats, reconnection and authoritative match
   ==========================================================================
   Without transport dependencies: a "socket" is any object with
   send(msg) and close(), so the real server and the tests share the
   same logic. The server deals, validates and decides; each client only
   receives the view of its seat (server/view.js).
   ========================================================================== */
"use strict";

const { randomInt, randomBytes } = require("crypto");
const { buildView } = require("./view");

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 5;
const CHAT_LIMIT = 40;
const CHAT_MAX = 140;
const NICKS = ["Bruno", "Nuria", "Carla", "Anfitrión"];

const SEAT_LABELS = ["Abajo", "Izquierda", "Arriba", "Derecha"];

function randomCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function cleanNick(raw, fallback) {
  const value = String(raw == null ? "" : raw).replace(/[<>&]/g, " ").replace(/\s+/g, " ").trim();
  if (!value) return fallback;
  return value.slice(0, 14);
}

class Room {
  constructor(options) {
    this.code = options.code;
    this.G = options.G;
    this.variant = options.variant === "clasico" ? "clasico" : "mesa";
    this.matchTarget = this.G.Game.matchTargetOf(options.matchTarget);
    this.delays = Object.assign({ ai: 900, trick: 1400, hand: 8000 }, options.delays || {});
    this.seats = [null, null, null, null];
    this.status = "waiting";
    this.game = null;
    this.chat = [];
    this.timer = null;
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

  isHost(seat) {
    return this.hostSeat() === seat;
  }

  /** Public view of the room, without tokens. */
  snapshot(viewerSeat) {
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
        isHost: host === index
      }))
    };
  }

  countHumans() {
    return this.seats.filter(Boolean).length;
  }

  /* ------------------------------ sending -------------------------------- */

  send(seatIndex, message) {
    const seat = this.seats[seatIndex];
    if (!seat || !seat.socket) return;
    try {
      seat.socket.send(message);
    } catch (error) {
      /* the socket is gone: reconnection will handle the rest */
    }
  }

  sendError(seatIndex, message) {
    this.send(seatIndex, { t: "error", message });
  }

  broadcast() {
    for (let index = 0; index < this.seats.length; index++) {
      const seat = this.seats[index];
      if (!seat || !seat.socket) continue;
      if (this.status === "waiting") {
        this.send(index, { t: "room", room: this.snapshot(index) });
      } else if (this.game) {
        this.send(index, { t: "state", view: buildView(this.game, index) });
      }
    }
  }

  broadcastRoom() {
    for (let index = 0; index < this.seats.length; index++) {
      if (this.seats[index] && this.seats[index].socket) {
        this.send(index, { t: "room", room: this.snapshot(index) });
      }
    }
  }

  broadcastChat(entry) {
    for (let index = 0; index < this.seats.length; index++) {
      if (this.seats[index] && this.seats[index].socket) {
        this.send(index, { t: "chat", message: entry });
      }
    }
  }

  /* ------------------------------ seats ---------------------------------- */

  join(options) {
    const token = options.token;
    const socket = options.socket;

    if (token) {
      const index = this.seats.findIndex((seat) => seat && seat.token === token);
      if (index >= 0) {
        const seat = this.seats[index];
        seat.socket = socket;
        seat.connected = true;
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
      connected: true
    };
    this.emptySince = null;
    return { ok: true, seat: free, token: newToken, rejoined: false };
  }

  leave(seatIndex, socket) {
    const seat = this.seats[seatIndex];
    if (!seat) return;
    // A reconnection may already have placed another socket: the old close does not win.
    if (socket && seat.socket && seat.socket !== socket) return;
    seat.socket = null;
    seat.connected = false;
    if (this.connectedSeats().length === 0) {
      this.emptySince = Date.now();
    }
    if (this.status === "waiting") this.broadcastRoom();
    else this.pump();
  }

  /* ------------------------------ actions -------------------------------- */

  setNick(seatIndex, raw) {
    const seat = this.seats[seatIndex];
    if (!seat) return { ok: false, error: "Ese asiento no es tuyo." };
    seat.nick = cleanNick(raw, seat.nick);
    if (this.game) {
      const player = this.game.players[seatIndex];
      if (player) {
        player.name = seat.nick;
        player.initial = this.G.Names.initial(seat.nick);
      }
    }
    this.broadcast();
    return { ok: true };
  }

  sit(seatIndex, target) {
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

  setReady(seatIndex, value) {
    const seat = this.seats[seatIndex];
    if (!seat) return { ok: false, error: "Ese asiento no es tuyo." };
    seat.ready = !!value;
    this.broadcastRoom();
    return { ok: true };
  }

  chatMessage(seatIndex, raw) {
    const seat = this.seats[seatIndex];
    const text = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
    if (!seat || !text) return { ok: false, error: "Mensaje vacío." };
    const entry = { seat: seatIndex, nick: seat.nick, text, at: Date.now() };
    this.chat.push(entry);
    if (this.chat.length > CHAT_LIMIT) this.chat.shift();
    this.broadcastChat(entry);
    return { ok: true };
  }

  kick(seatIndex, target) {
    if (!this.isHost(seatIndex)) return { ok: false, error: "Solo el anfitrión puede expulsar." };
    if (target === seatIndex) return { ok: false, error: "No puedes expulsarte a ti mismo." };
    const seat = this.seats[target];
    if (!seat) return { ok: false, error: "Ese asiento ya está libre." };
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

  start(seatIndex) {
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
    for (const seat of this.seats) if (seat) seat.ready = false;
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  play(seatIndex, cardId) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    if (this.game.turn !== seatIndex) return { ok: false, error: "No es tu turno." };
    const result = this.game.playCard(seatIndex, String(cardId || ""));
    if (!result.ok) return result;
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  declare(seatIndex, points, suit) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    const result = this.game.declarePair(seatIndex, Number(points), suit);
    if (!result.ok) return result;
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  exchange(seatIndex) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    const result = this.game.exchangeSeven(seatIndex);
    if (!result.ok) return result;
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  passExchange(seatIndex) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    const player = this.game.players[seatIndex];
    if (!player) return { ok: false, error: "Ese asiento no existe." };
    this.game.autoExchangeSeven(player.team, { skipSeats: this.connectedHumans(player.team) });
    const result = this.game.passExchange(seatIndex);
    this.broadcast();
    this.pump();
    return result;
  }

  passCante(seatIndex) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    const player = this.game.players[seatIndex];
    if (!player) return { ok: false, error: "Ese asiento no existe." };
    this.game.autoDeclareTeam(player.team, { skipSeats: this.connectedHumans(player.team) });
    const result = this.game.passCante(seatIndex);
    this.broadcast();
    this.pump();
    return result;
  }

  /** Seats of a team currently held by a connected human. */
  connectedHumans(team) {
    if (!this.game) return [];
    return this.game.players
      .filter((player) => player.team === team &&
        this.seats[player.id] && this.seats[player.id].connected)
      .map((player) => player.id);
  }

  nextHand(seatIndex) {
    if (!this.game || this.status !== "playing") return { ok: false, error: "La partida no está en marcha." };
    if (!this.seats[seatIndex] || !this.seats[seatIndex].connected) {
      return { ok: false, error: "Ese asiento no está conectado." };
    }
    if (this.game.phase !== "handEnd") return { ok: false, error: "La mano todavía no ha terminado." };
    this.cancelTimer();
    this.game.nextHand();
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  newMatch(seatIndex) {
    if (!this.isHost(seatIndex)) return { ok: false, error: "Solo el anfitrión puede empezar otra partida." };
    if (!this.game) return { ok: false, error: "La partida no está en marcha." };
    this.cancelTimer();
    this.game.newMatch({ variant: this.variant, matchTarget: this.matchTarget });
    this.status = "playing";
    this.broadcast();
    this.pump();
    return { ok: true };
  }

  /** Host only, while the room waits: stones needed to win the match. */
  setConfig(seatIndex, matchTarget) {
    if (this.status !== "waiting") return { ok: false, error: "La partida ya ha empezado." };
    if (!this.isHost(seatIndex)) return { ok: false, error: "Solo el anfitrión puede cambiar la partida." };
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

  schedule(ms, action) {
    this.cancelTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      action();
      this.pump();
    }, ms);
    if (this.timer.unref) this.timer.unref();
  }

  /** The AI covers any seat without a connected human and closes the tricks. */
  pump() {
    if (!this.game || this.status !== "playing" || this.timer) return;
    const game = this.game;

    if (game.phase === "playing") {
      const actor = game.players[game.turn];
      const seat = this.seats[actor.id];
      if (seat && seat.connected) return;
      this.schedule(this.delays.ai, () => {
        if (this.game.phase !== "playing") return;
        const current = this.game.players[this.game.turn];
        if (this.seats[current.id] && this.seats[current.id].connected) return;
        const card = this.game.ai.choose(current);
        this.game.playCard(current.id, card.id);
        this.broadcast();
      });
      return;
    }

    if (game.phase === "trickEnd") {
      const winner = game.trickWinner && game.players[game.trickWinner.playerId];
      if (winner) {
        const humans = this.connectedHumans(winner.team);
        if (humans.some((id) => game.canExchangeSeven(id))) return;
        game.autoExchangeSeven(winner.team, { skipSeats: humans });
      }
      this.broadcast();
      this.schedule(this.delays.trick, () => {
        if (this.game.phase === "trickEnd") this.game.completeTrick();
        this.broadcast();
      });
      return;
    }

    if (game.phase === "canteEnd") {
      const team = game.lastTrickTeam;
      if (team != null) {
        const humans = this.connectedHumans(team);
        if (humans.some((id) => game.availableDeclarations(id).length > 0)) return;
        game.autoDeclareTeam(team, { skipSeats: humans });
      }
      game.closeTrick();
      this.broadcast();
      this.pump();
      return;
    }

    if (game.phase === "handEnd") {
      this.schedule(this.delays.hand, () => {
        if (this.game.phase !== "handEnd") return;
        this.game.nextHand();
        this.broadcast();
      });
      return;
    }

    if (game.phase === "matchEnd") {
      this.status = "finished";
      this.cancelTimer();
    }
  }
}

class RoomRegistry {
  constructor(options) {
    this.G = options.G;
    this.rooms = new Map();
    this.maxRooms = options.maxRooms || 200;
    this.idleMs = options.idleMs == null ? 30 * 60 * 1000 : options.idleMs;
  }

  create(options = {}) {
    if (this.rooms.size >= this.maxRooms) return { ok: false, error: "Hay demasiadas salas abiertas." };
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();
    const room = new Room({
      code,
      G: this.G,
      variant: options.variant,
      matchTarget: options.matchTarget,
      delays: options.delays
    });
    this.rooms.set(code, room);
    return { ok: true, room };
  }

  get(code) {
    const key = String(code || "").trim().toUpperCase();
    return this.rooms.get(key) || null;
  }

  join(options) {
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
        this.rooms.delete(code);
      }
    }
  }
}

module.exports = { Room, RoomRegistry, SEAT_LABELS, cleanNick, randomCode, CODE_LENGTH };
