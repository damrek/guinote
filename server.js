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
const zlib = require("zlib");
const { WebSocketServer } = require("ws");
const { loadEngine, ROOT } = require("./tools/load-engine");
const { RoomRegistry } = require("./server/rooms");

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_PAYLOAD = 8 * 1024;
const LOG_LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
/* Basic abuse limits: one socket cannot flood chat, one address cannot create rooms. */
const RATE_LIMITS = {
  chat: { windowMs: 10 * 1000, max: 10 },
  create: { windowMs: 60 * 1000, max: 5 },
  join: { windowMs: 60 * 1000, max: 30 }
};
const MAX_RATE_KEYS = 4096;
const MAX_PER_IP = 12;
const HEARTBEAT_MS = 30 * 1000;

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

/* Text types worth compressing; PNG and the other binaries are already packed. */
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".svg"]);
const MIN_GZIP = 1024;
const TEXT_CACHE = "no-cache";
/* Card art is frozen per filename: a new drawing needs a new name. */
const ASSET_CACHE = "public, max-age=31536000, immutable";

/* The page loads only local scripts and styles, with no inline code or style
   attributes (the client sets its animation variables through CSSOM). */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self' ws: wss:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join("; ");

/* Applied to every static response, including 304 and errors. */
function securityHeaders() {
  return {
    "Content-Security-Policy": CSP,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY"
  };
}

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

function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
}

/* Size and mtime identify the bytes: any edit changes at least one of them. */
function etagOf(stat) {
  return '"' + stat.size.toString(16) + "-" + Math.floor(stat.mtimeMs).toString(16) + '"';
}

function acceptsGzip(req) {
  const header = req.headers["accept-encoding"];
  if (!header) return false;
  return header.split(",").some((part) => {
    const [coding, ...params] = part.trim().toLowerCase().split(";");
    if (coding !== "gzip") return false;
    return !params.some((param) => /^q\s*=\s*0(?:\.0*)?$/.test(param.trim()));
  });
}

/* If-None-Match wins over If-Modified-Since, as the RFC orders them. */
function notModified(req, etag, mtimeMs) {
  const noneMatch = req.headers["if-none-match"];
  if (noneMatch) {
    const tags = noneMatch.split(",").map((tag) => tag.trim());
    return tags.includes("*") || tags.includes(etag);
  }
  const since = Date.parse(req.headers["if-modified-since"] || "");
  return !Number.isNaN(since) && Math.floor(mtimeMs / 1000) * 1000 <= since;
}

function serveStatic(req, res) {
  for (const [name, value] of Object.entries(securityHeaders())) {
    res.setHeader(name, value);
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (error) {
    res.writeHead(400).end("Petición no válida");
    return;
  }
  /* A decoded %00 makes fs.stat throw synchronously and would kill the process. */
  if (pathname.includes("\0")) {
    res.writeHead(400).end("Petición no válida");
    return;
  }
  if (pathname === "/") pathname = "/index.html";
  const full = resolvePublic(pathname);
  if (!full || (!full.startsWith(ROOT + path.sep))) {
    notFound(res);
    return;
  }
  fs.stat(full, (statError, stat) => {
    if (statError || !stat.isFile()) {
      notFound(res);
      return;
    }
    const ext = path.extname(full).toLowerCase();
    const compressible = COMPRESSIBLE.has(ext);
    const etag = etagOf(stat);
    const headers = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": pathname.startsWith("/assets/") ? ASSET_CACHE : TEXT_CACHE,
      "ETag": etag,
      "Last-Modified": stat.mtime.toUTCString()
    };
    if (compressible) headers.Vary = "Accept-Encoding";
    if (notModified(req, etag, stat.mtimeMs)) {
      res.writeHead(304, headers).end();
      return;
    }
    fs.readFile(full, (readError, data) => {
      if (readError) {
        notFound(res);
        return;
      }
      const send = (body) => {
        headers["Content-Length"] = body.length;
        res.writeHead(200, headers).end(body);
      };
      if (!compressible || data.length < MIN_GZIP || !acceptsGzip(req)) {
        send(data);
        return;
      }
      zlib.gzip(data, (gzipError, body) => {
        if (gzipError) {
          send(data);
          return;
        }
        headers["Content-Encoding"] = "gzip";
        send(body);
      });
    });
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

/* One JSON line per event: stdout for info/debug, stderr for warn/error. */
function createLogger(level = process.env.LOG_LEVEL) {
  const threshold = LOG_LEVELS[String(level || "").toLowerCase()] || LOG_LEVELS.info;
  return (name, event, fields) => {
    const weight = LOG_LEVELS[name] || LOG_LEVELS.info;
    if (weight < threshold) return;
    const line = JSON.stringify(Object.assign({ at: new Date().toISOString(), level: name, event }, fields));
    (weight >= LOG_LEVELS.warn ? process.stderr : process.stdout).write(line + "\n");
  };
}

/* Sliding-window counters; the map prunes itself and is capped so a flood of
   distinct keys cannot grow it without bound. */
function createRateGuard(limits = {}, maxKeys = MAX_RATE_KEYS) {
  const config = {};
  for (const name of Object.keys(RATE_LIMITS)) {
    config[name] = Object.assign({}, RATE_LIMITS[name], limits[name]);
  }
  const hits = new Map();
  const guard = {
    allow(name, key, now = Date.now()) {
      if (hits.size > maxKeys) {
        guard.prune(now);
        for (const stale of hits.keys()) {
          if (hits.size <= maxKeys) break;
          hits.delete(stale);
        }
      }
      const entry = hits.get(key) || { name, times: [] };
      const window = config[name];
      entry.times = entry.times.filter((at) => now - at < window.windowMs);
      if (entry.times.length >= window.max) {
        hits.set(key, entry);
        return false;
      }
      entry.times.push(now);
      hits.set(key, entry);
      return true;
    },
    prune(now = Date.now()) {
      for (const [key, entry] of hits) {
        const window = config[entry.name];
        if (!entry.times.length || now - entry.times[entry.times.length - 1] >= window.windowMs) {
          hits.delete(key);
        }
      }
    }
  };
  return guard;
}

/* Origins arrive as `scheme://host[:port]`; compare them in that shape. */
function normalizeOrigin(value) {
  try {
    return new URL(String(value).trim()).origin.toLowerCase();
  } catch (error) {
    return "";
  }
}

function allowedOriginsOf(options) {
  const extra = options.allowedOrigins;
  const list = Array.isArray(extra)
    ? extra
    : String(extra == null ? process.env.ALLOWED_ORIGINS || "" : extra).split(",");
  return list.map(normalizeOrigin).filter(Boolean);
}

/* No Origin (CLI, tests), the same host, or an explicitly allowed origin. */
function originAllowed(req, allowed) {
  const origin = req.headers.origin;
  /* No header at all is a native client; an empty or invalid one is not. */
  if (origin === undefined) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowed.includes(normalized)) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch (error) {
    return false;
  }
}

function createServer(options = {}) {
  const G = options.engine || loadEngine();
  const log = options.logger || createLogger();
  const registry = options.registry || new RoomRegistry({
    G,
    afkMs: options.afkMs,
    maxRooms: options.maxRooms,
    log: (name, event, fields) => log(name, event, fields)
  });
  const allowedOrigins = allowedOriginsOf(options);
  const rate = createRateGuard(options.limits);
  const heartbeatMs = options.heartbeatMs || HEARTBEAT_MS;
  const maxPerIp = options.maxConnectionsPerIp || MAX_PER_IP;
  const perIp = new Map();
  let connections = 0;
  const server = http.createServer(serveStatic);
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: MAX_PAYLOAD,
    verifyClient: (info) => {
      if (originAllowed(info.req, allowedOrigins)) return true;
      log("warn", "ws.origin_rejected", {
        origin: info.req.headers.origin,
        host: info.req.headers.host
      });
      return false;
    }
  });

  const sweeper = setInterval(() => registry.sweep(), 60 * 1000);
  if (sweeper.unref) sweeper.unref();

  /* A half-open socket (asleep phone, NAT) never sends FIN: ping it and drop
     the ones that stop answering so the room can hand the seat to the AI. */
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch (error) {
        /* the close event will clean it up */
      }
    }
  }, heartbeatMs);
  if (heartbeat.unref) heartbeat.unref();

  wss.on("connection", (ws, req) => {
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

    const session = {
      id: ++connections,
      room: null,
      seat: null,
      ip
    };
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
      else sendJson(ws, { t: "state", view: room.viewFor(seat) });
      for (const entry of room.chat.slice(-10)) sendJson(ws, { t: "chat", message: entry });
      room.broadcastRoom();
    };

    const handle = (msg) => {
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
        const joined = registry.join({ code: msg.code, token: msg.token, nick: msg.nick, socket: link });
        if (!joined.ok) {
          fail(joined.error);
          return;
        }
        log("info", "room.join", {
          code: joined.room.code,
          seat: joined.seat,
          rejoined: !!joined.rejoined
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
        case "sit": result = room.sit(seat, Number(msg.seat)); break;
        case "ready": result = room.setReady(seat, msg.value); break;
        case "nick": result = room.setNick(seat, msg.name); break;
        case "chat":
          if (!rate.allow("chat", "socket:" + session.id)) {
            log("warn", "rate.limited", { limit: "chat", room: room.code, seat });
            fail("Vas demasiado rápido. Espera unos segundos.");
            return;
          }
          result = room.chatMessage(seat, msg.text);
          break;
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
          message: error && error.message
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
          message: error && error.message
        });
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
        server.listen(port, host, () => {
          const address = server.address();
          log("info", "server.listen", { address: address.address, port: address.port });
          resolve(address);
        });
      });
    },
    close() {
      clearInterval(sweeper);
      clearInterval(heartbeat);
      for (const room of registry.rooms.values()) {
        room.cancelTimer();
        room.clearPending();
      }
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
