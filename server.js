/* ==========================================================================
   server.js · Authoritative and static guiñote server
   ==========================================================================
   Usage:  npm start            (http://localhost:8787)
           PORT=3000 npm start
           HOST=127.0.0.1 npm start   this machine only; by default it listens on
                                      the whole local network to play on a LAN.

   It serves the game (index.html, css, js, assets) and the same port handles the
   rooms' WebSocket at /ws. The match state lives here: the
   browser only receives the view of its seat.
   ========================================================================== */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");
const { loadEngine, ROOT } = require("./tools/load-engine");
const { RoomRegistry } = require("./server/rooms");
const { buildView } = require("./server/view");

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_PAYLOAD = 8 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2"
};

/* Only what the game needs is published; never server/, tests/ or .git. */
const PUBLIC_DIRS = ["css", "src", "assets"];
const PUBLIC_FILES = ["index.html", "favicon.ico"];

function resolvePublic(pathname) {
  const rel = pathname.replace(/^\/+/, "");
  if (!rel) return path.join(ROOT, "index.html");
  const top = rel.split("/")[0];
  if (PUBLIC_DIRS.includes(top) && rel.includes("/")) {
    const root = path.resolve(ROOT, top);
    const full = path.resolve(ROOT, rel);
    /* Decoded `%2f` can smuggle `..` past the URL parser: stay inside the folder. */
    return full.startsWith(root + path.sep) ? full : null;
  }
  if (PUBLIC_FILES.includes(rel)) return path.resolve(ROOT, rel);
  return null;
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (error) {
    res.writeHead(400).end("Petición no válida");
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  const full = resolvePublic(pathname);
  if (!full || (!full.startsWith(ROOT + path.sep))) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
    return;
  }
  fs.readFile(full, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(data);
  });
}

function sendJson(socket, message) {
  if (!socket || socket.readyState !== 1) return;
  try {
    socket.send(JSON.stringify(message));
  } catch (error) {
    /* broken socket: the close event will handle it */
  }
}

function createServer(options = {}) {
  const G = options.engine || loadEngine();
  const registry = options.registry || new RoomRegistry({ G });
  const server = http.createServer(serveStatic);
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_PAYLOAD });

  const sweeper = setInterval(() => registry.sweep(), 60 * 1000);
  if (sweeper.unref) sweeper.unref();

  wss.on("connection", (ws) => {
    const session = { room: null, seat: null };
    /* Adapter: rooms speak in objects and here they are serialized to JSON. */
    const link = {
      send: (message) => sendJson(ws, message),
      close: () => {
        try {
          ws.close();
        } catch (error) {
          /* already closed */
        }
      }
    };
    session.link = link;

    const fail = (message) => sendJson(ws, { t: "error", message });

    const enter = (room, seat, token, rejoined) => {
      session.room = room;
      session.seat = seat;
      sendJson(ws, {
        t: "joined",
        code: room.code,
        seat,
        token,
        rejoined: !!rejoined,
        link: "/?sala=" + room.code
      });
      if (room.status === "waiting") sendJson(ws, { t: "room", room: room.snapshot(seat) });
      else sendJson(ws, { t: "state", view: buildView(room.game, seat) });
      for (const entry of room.chat.slice(-10)) sendJson(ws, { t: "chat", message: entry });
      room.broadcastRoom();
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

      if (msg.t === "create") {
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
        enter(created.room, joined.seat, joined.token, false);
        return;
      }

      if (msg.t === "hello") {
        const joined = registry.join({ code: msg.code, token: msg.token, nick: msg.nick, socket: link });
        if (!joined.ok) {
          fail(joined.error);
          return;
        }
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
        case "sit": result = room.sit(seat, Number(msg.seat)); break;
        case "ready": result = room.setReady(seat, msg.value); break;
        case "nick": result = room.setNick(seat, msg.name); break;
        case "chat": result = room.chatMessage(seat, msg.text); break;
        case "start": result = room.start(seat); break;
        case "kick": result = room.kick(seat, Number(msg.seat)); break;
        case "play": result = room.play(seat, msg.card); break;
        case "declare": result = room.declare(seat, msg.points, msg.suit); break;
        case "exchange": result = room.exchange(seat); break;
        case "passExchange": result = room.passExchange(seat); break;
        case "passCante": result = room.passCante(seat); break;
        case "nextHand": result = room.nextHand(seat); break;
        case "newMatch": result = room.newMatch(seat); break;
        case "config": result = room.setConfig(seat, msg.matchTarget); break;
        case "ping":
          sendJson(ws, { t: "pong" });
          return;
        default:
          fail("Acción desconocida.");
          return;
      }
      if (!result.ok) fail(result.error);
    });

    ws.on("close", () => {
      if (session.room && session.seat != null) {
        session.room.leave(session.seat, link);
      }
    });
    ws.on("error", () => {
      /* a broken client must not bring the room down */
    });
  });

  return {
    server,
    wss,
    registry,
    listen(port = PORT, host = HOST) {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => resolve(server.address()));
      });
    },
    close() {
      clearInterval(sweeper);
      for (const room of registry.rooms.values()) room.cancelTimer();
      return new Promise((resolve) => {
        wss.close(() => server.close(() => resolve()));
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch (error) {
            /* nothing */
          }
        }
      });
    }
  };
}

if (require.main === module) {
  const app = createServer();
  app.listen().then((address) => {
    const port = address.port;
    console.log("Guiñote online en http://localhost:" + port);
    console.log("Sala nueva: abre el juego y pulsa «Jugar online», o comparte el enlace.");
  });
}

module.exports = { createServer };
