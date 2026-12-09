/* ==========================================================================
   server/session.ts · One WebSocket session: join, actions, close
   ==========================================================================
   server.ts owns the HTTP server, the heartbeat and the per-IP cap; this file
   turns each accepted socket into a session that talks to a room.
   ========================================================================== */
"use strict";

import type { IncomingMessage } from "http";
import type * as Ws from "ws";

/** The room and registry a session talks to, as server/rooms.ts builds them. */
type Rooms = typeof import("./rooms");
type Room = InstanceType<Rooms["Room"]>;
type RoomRegistry = InstanceType<Rooms["RoomRegistry"]>;

/** What the room needs from a socket: the JSON link built below. */
interface RoomLink {
  send(message: unknown): void;
  close(): void;
}

/** The heartbeat flag the ping loop keeps on every client socket. */
interface ClientSocket extends Ws.WebSocket {
  isAlive?: boolean;
}

/** Sliding-window counters, as server.ts builds them. */
interface RateGuard {
  allow(name: string, key: string, now?: number): boolean;
  prune(now?: number): void;
}

/** One accepted socket: its id, its room and the seat it holds. */
interface SessionState {
  id: number;
  room: Room | null;
  seat: number | null;
  ip: string;
  link?: RoomLink;
}

/** What a client may ask for: `t` picks the action, the room validates. */
type ClientMessage =
  | { t: "create"; nick?: unknown; matchTarget?: unknown; variant?: unknown }
  | { t: "hello"; code?: unknown; token?: unknown; nick?: unknown }
  | { t: "sit"; seat?: unknown }
  | { t: "ready"; value?: unknown }
  | { t: "nick"; name?: unknown }
  | { t: "chat"; text?: unknown }
  | { t: "start" }
  | { t: "kick"; seat?: unknown }
  | { t: "play"; card?: unknown }
  | { t: "declare"; points?: unknown; suit: Guinote.Suit }
  | { t: "exchange" }
  | { t: "passExchange" }
  | { t: "passCante" }
  | { t: "nextHand" }
  | { t: "newMatch" }
  | { t: "config"; matchTarget?: unknown }
  | { t: "ping" };

/** What `attachSession` wires into a room. */
interface AttachOptions {
  ws: ClientSocket;
  req: IncomingMessage;
  registry: RoomRegistry;
  rate: RateGuard;
  log: (name: string, event: string, fields?: Record<string, unknown>) => void;
  perIp: Map<string, number>;
  maxPerIp: number;
  nextId: () => number;
}

function sendJson(socket: Ws.WebSocket | null, message: unknown) {
  if (!socket || socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    /* broken socket: the close event will handle it */
  }
}

/**
 * Wires one accepted WebSocket to a room. `nextId` hands out the session id
 * and `perIp`/`maxPerIp` enforce the per-address connection cap.
 */
function attachSession(options: AttachOptions) {
  const { ws, req, registry, rate, log, perIp, maxPerIp, nextId } = options;
  const ip = (req && req.socket && req.socket.remoteAddress) || "desconocida";
  const opened = (perIp.get(ip) || 0) + 1;
  perIp.set(ip, opened);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const left = (perIp.get(ip) || 1) - 1;
    if (left > 0) perIp.set(ip, left);
    else perIp.delete(ip);
  };
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });
  if (opened > maxPerIp) {
    log("warn", "ws.too_many", { ip, open: opened });
    try {
      ws.close(1013, "Demasiadas conexiones");
    } catch (error) {
      /* already closed */
    }
    ws.on("close", release);
    return;
  }

  const session: SessionState = {
    id: nextId(),
    room: null,
    seat: null,
    ip,
  };
  /* Adapter: rooms speak in objects and here they are serialized to JSON. */
  const link: RoomLink = {
    send: (message) => sendJson(ws, message),
    close: () => {
      try {
        ws.close();
      } catch (error) {
        /* already closed */
      }
    },
  };
  session.link = link;

  const fail = (message: string) => sendJson(ws, { t: "error", message });

  const enter = (room: Room, seat: number, token: unknown, rejoined: boolean) => {
    session.room = room;
    session.seat = seat;
    sendJson(ws, {
      t: "joined",
      code: room.code,
      seat,
      token,
      rejoined: !!rejoined,
      link: "/?sala=" + room.code,
    });
    if (room.status === "waiting") sendJson(ws, { t: "room", room: room.snapshot(seat) });
    else sendJson(ws, { t: "state", view: room.viewFor(seat) });
    for (const entry of room.chat.slice(-10)) sendJson(ws, { t: "chat", message: entry });
    room.broadcastRoom();
    /* Re-arm a rejoin's AFK timer, but after `joined`: pump() can broadcast a state. */
    room.pump();
  };

  const handle = (msg: ClientMessage) => {
    if (msg.t === "create") {
      if (!rate.allow("create", "ip:" + session.ip)) {
        log("warn", "rate.limited", { limit: "create" });
        fail("Demasiadas salas seguidas. Espera un minuto.");
        return;
      }
      const created = registry.create({ variant: msg.variant, matchTarget: msg.matchTarget });
      if (!created.ok) {
        fail(created.error);
        return;
      }
      const joined = created.room.join({ nick: msg.nick, socket: link });
      if (!joined.ok) {
        fail(joined.error);
        return;
      }
      log("info", "room.create", { code: created.room.code, seat: joined.seat });
      enter(created.room, joined.seat, joined.token, false);
      return;
    }

    if (msg.t === "hello") {
      if (!rate.allow("join", "ip:" + session.ip)) {
        log("warn", "rate.limited", { limit: "join" });
        fail("Demasiados intentos de entrada. Espera un minuto.");
        return;
      }
      const joined = registry.join({
        code: msg.code,
        token: msg.token,
        nick: msg.nick,
        socket: link,
      });
      if (!joined.ok) {
        fail(joined.error);
        return;
      }
      log("info", "room.join", {
        code: joined.room.code,
        seat: joined.seat,
        rejoined: !!joined.rejoined,
      });
      enter(joined.room, joined.seat, joined.token, joined.rejoined);
      return;
    }

    const room = session.room;
    const seat = session.seat;
    if (!room || seat == null) {
      fail("Entra en una sala primero.");
      return;
    }

    let result;
    switch (msg.t) {
      case "sit":
        result = room.sit(seat, Number(msg.seat));
        break;
      case "ready":
        result = room.setReady(seat, msg.value);
        break;
      case "nick":
        result = room.setNick(seat, msg.name);
        break;
      case "chat":
        if (!rate.allow("chat", "socket:" + session.id)) {
          log("warn", "rate.limited", { limit: "chat", room: room.code, seat });
          fail("Vas demasiado rápido. Espera unos segundos.");
          return;
        }
        result = room.chatMessage(seat, msg.text);
        break;
      case "start":
        result = room.start(seat);
        break;
      case "kick":
        result = room.kick(seat, Number(msg.seat));
        break;
      case "play":
        result = room.play(seat, msg.card);
        break;
      case "declare":
        result = room.declare(seat, msg.points, msg.suit);
        break;
      case "exchange":
        result = room.exchange(seat);
        break;
      case "passExchange":
        result = room.passExchange(seat);
        break;
      case "passCante":
        result = room.passCante(seat);
        break;
      case "nextHand":
        result = room.nextHand(seat);
        break;
      case "newMatch":
        result = room.newMatch(seat);
        break;
      case "config":
        result = room.setConfig(seat, msg.matchTarget);
        break;
      case "ping":
        sendJson(ws, { t: "pong" });
        return;
      default:
        fail("Acción desconocida.");
        return;
    }
    if (!result.ok) fail(result.error);
  };

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch (error) {
      fail("Mensaje no válido.");
      return;
    }
    if (!msg || typeof msg.t !== "string") return;
    /* One throwing room must not take the process down with it. */
    try {
      handle(msg);
    } catch (error) {
      log("error", "message.failed", {
        type: msg.t,
        room: session.room ? session.room.code : null,
        seat: session.seat,
        message: error && (error as { message?: string }).message,
      });
      fail("Error interno.");
    }
  });

  ws.on("close", () => {
    release();
    if (!session.room || session.seat == null) return;
    try {
      session.room.leave(session.seat, link);
    } catch (error) {
      log("error", "room.leave_failed", {
        room: session.room.code,
        seat: session.seat,
        message: error && (error as { message?: string }).message,
      });
    }
  });
  ws.on("error", () => {
    /* a broken client must not bring the room down */
  });
}

export = { attachSession, sendJson };
