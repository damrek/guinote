/* ==========================================================================
   server.ts · Authoritative and static guiñote server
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

import http = require("http");
import fs = require("fs");
import path = require("path");
import zlib = require("zlib");
import type { AddressInfo } from "net";
import type * as Ws from "ws";

const { WebSocketServer } = require("ws") as typeof import("ws");
const { loadEngine, ROOT } = require("./tools/load-engine") as typeof import("./tools/load-engine");
const { RoomRegistry } = require("./server/rooms") as typeof import("./server/rooms");
const { attachSession } = require("./server/session") as typeof import("./server/session");

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_PAYLOAD = 8 * 1024;
const LOG_LEVELS: Record<string, number> = { debug: 10, info: 20, warn: 30, error: 40 };
/* Basic abuse limits: one socket cannot flood chat, one address cannot create
   or join rooms without bound. */
const RATE_LIMITS: Record<string, { windowMs: number; max: number }> = {
  chat: { windowMs: 10 * 1000, max: 10 },
  create: { windowMs: 60 * 1000, max: 5 },
  join: { windowMs: 60 * 1000, max: 30 },
};
const MAX_RATE_KEYS = 4096;
const HEARTBEAT_MS = 30 * 1000;
const MAX_PER_IP = 12;

const MIME: Record<string, string> = {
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
  ".woff2": "font/woff2",
};

/* Only what the game needs is published; never server/, tests/ or .git. The
   page loads the compiled tree, so dist replaces src — and only its client half
   (dist/src) is public: dist/server, dist/tools and dist/tests stay private. */
const PUBLIC_TREES = ["css", "assets", "dist/src"];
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
  "frame-ancestors 'none'",
].join("; ");

/** Structured one-line log: level, event and optional extra fields. */
type LogFn = (name: string, event: string, fields?: Record<string, unknown>) => void;

/** The registry createServer wires into every session. */
type Registry = InstanceType<typeof RoomRegistry>;

/** The heartbeat flag attachSession keeps on every client socket. */
interface HeartbeatClient extends Ws.WebSocket {
  isAlive?: boolean;
}

/** Every knob `createServer` accepts; the shipped defaults cover the rest. */
interface ServerOptions {
  engine?: typeof Guinote;
  logger?: LogFn;
  registry?: Registry;
  allowedOrigins?: unknown;
  limits?: Record<string, { windowMs?: number; max?: number }>;
  afkMs?: number;
  maxRooms?: number;
  heartbeatMs?: number;
  maxConnectionsPerIp?: number;
}

/* Applied to every static response, including 304 and errors. */
function securityHeaders() {
  return {
    "Content-Security-Policy": CSP,
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
}

function resolvePublic(pathname: string) {
  const rel = pathname.replace(/^\/+/, "");
  if (!rel) return path.join(ROOT, "index.html");
  const tree = PUBLIC_TREES.find((dir) => rel.startsWith(dir + "/"));
  if (tree) {
    const root = path.resolve(ROOT, tree);
    const full = path.resolve(ROOT, rel);
    /* Decoded `%2f` can smuggle `..` past the URL parser: stay inside the tree. */
    return full.startsWith(root + path.sep) ? full : null;
  }
  if (PUBLIC_FILES.includes(rel)) return path.resolve(ROOT, rel);
  return null;
}

function notFound(res: http.ServerResponse) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
}

/* Size and mtime identify the bytes: any edit changes at least one of them. */
function etagOf(stat: fs.Stats) {
  return '"' + stat.size.toString(16) + "-" + Math.floor(stat.mtimeMs).toString(16) + '"';
}

function acceptsGzip(req: http.IncomingMessage) {
  const header = req.headers["accept-encoding"];
  if (!header) return false;
  return header.split(",").some((part) => {
    const [coding, ...params] = part.trim().toLowerCase().split(";");
    if (coding !== "gzip") return false;
    return !params.some((param) => /^q\s*=\s*0(?:\.0*)?$/.test(param.trim()));
  });
}

/* If-None-Match wins over If-Modified-Since, as the RFC orders them. */
function notModified(req: http.IncomingMessage, etag: string, mtimeMs: number) {
  const noneMatch = req.headers["if-none-match"];
  if (noneMatch) {
    const tags = noneMatch.split(",").map((tag) => tag.trim());
    return tags.includes("*") || tags.includes(etag);
  }
  const since = Date.parse(req.headers["if-modified-since"] || "");
  return !Number.isNaN(since) && Math.floor(mtimeMs / 1000) * 1000 <= since;
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  for (const [name, value] of Object.entries(securityHeaders())) {
    res.setHeader(name, value);
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url!, "http://localhost").pathname);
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
  if (!full || !full.startsWith(ROOT + path.sep)) {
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
    const headers: Record<string, string | number> = {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": pathname.startsWith("/assets/") ? ASSET_CACHE : TEXT_CACHE,
      ETag: etag,
      "Last-Modified": stat.mtime.toUTCString(),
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
      const send = (body: Buffer) => {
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

/* One JSON line per event: stdout for info/debug, stderr for warn/error. */
function createLogger(level = process.env.LOG_LEVEL) {
  const threshold = LOG_LEVELS[String(level || "").toLowerCase()] || LOG_LEVELS.info;
  return (name: string, event: string, fields?: Record<string, unknown>) => {
    const weight = LOG_LEVELS[name] || LOG_LEVELS.info;
    if (weight < threshold) return;
    const line = JSON.stringify(
      Object.assign({ at: new Date().toISOString(), level: name, event }, fields),
    );
    (weight >= LOG_LEVELS.warn ? process.stderr : process.stdout).write(line + "\n");
  };
}

/* Sliding-window counters; the map prunes itself and is capped so a flood of
   distinct keys cannot grow it without bound. */
function createRateGuard(
  limits: Record<string, { windowMs?: number; max?: number }> = {},
  maxKeys = MAX_RATE_KEYS,
) {
  const config: Record<string, { windowMs: number; max: number }> = {};
  for (const name of Object.keys(RATE_LIMITS)) {
    config[name] = Object.assign({}, RATE_LIMITS[name], limits[name]);
  }
  const hits = new Map<string, { name: string; times: number[] }>();
  const guard = {
    allow(name: string, key: string, now = Date.now()) {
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
    },
  };
  return guard;
}

/* Origins arrive as `scheme://host[:port]`; compare them in that shape. */
function normalizeOrigin(value: unknown) {
  try {
    return new URL(String(value).trim()).origin.toLowerCase();
  } catch (error) {
    return "";
  }
}

function allowedOriginsOf(options: ServerOptions) {
  const extra = options.allowedOrigins;
  const list = Array.isArray(extra)
    ? extra
    : String(extra == null ? process.env.ALLOWED_ORIGINS || "" : extra).split(",");
  return list.map(normalizeOrigin).filter(Boolean);
}

/* No Origin (CLI, tests), the same host, or an explicitly allowed origin. */
function originAllowed(req: http.IncomingMessage, allowed: string[]) {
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

function createServer(options: ServerOptions = {}) {
  const G = options.engine || loadEngine();
  const log = options.logger || createLogger();
  const registry =
    options.registry ||
    new RoomRegistry({
      G,
      afkMs: options.afkMs,
      maxRooms: options.maxRooms,
      log: (name, event, fields) => log(name, event, fields),
    });
  const allowedOrigins = allowedOriginsOf(options);
  const rate = createRateGuard(options.limits);
  const heartbeatMs = options.heartbeatMs || HEARTBEAT_MS;
  const maxPerIp = options.maxConnectionsPerIp || MAX_PER_IP;
  const perIp = new Map<string, number>();
  let connections = 0;
  const server = http.createServer(serveStatic);
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: MAX_PAYLOAD,
    verifyClient: (info: { origin: string; secure: boolean; req: http.IncomingMessage }) => {
      if (originAllowed(info.req, allowedOrigins)) return true;
      log("warn", "ws.origin_rejected", {
        origin: info.req.headers.origin,
        host: info.req.headers.host,
      });
      return false;
    },
  });

  const sweeper = setInterval(() => registry.sweep(), 60 * 1000);
  if (sweeper.unref) sweeper.unref();

  /* A half-open socket (asleep phone, NAT) never sends FIN: ping it and drop
     the ones that stop answering so the room can hand the seat to the AI. */
  const heartbeat = setInterval(() => {
    for (const client of wss.clients as Set<HeartbeatClient>) {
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
    attachSession({
      ws,
      req,
      registry,
      rate,
      log,
      perIp,
      maxPerIp,
      nextId: () => ++connections,
    });
  });

  return {
    server,
    wss,
    registry,
    listen(port = PORT, host = HOST) {
      return new Promise<AddressInfo>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          const address = server.address() as AddressInfo;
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
      return new Promise<void>((resolve) => {
        wss.close(() => server.close(() => resolve()));
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch (error) {
            /* nothing */
          }
        }
      });
    },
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

export = { createServer };
