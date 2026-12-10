/* ==========================================================================
   tests/server.js · Checks for online mode
   Usage: node tests/server.js   (or npm run test:server)
   ========================================================================== */
"use strict";

const { loadEngine, ROOT } =
  require("../tools/load-engine") as typeof import("../tools/load-engine");
const { Room, RoomRegistry } = require("../server/rooms") as typeof import("../server/rooms");
const { buildView } = require("../server/view") as typeof import("../server/view");
const { createServer } = require("../server.js") as typeof import("../server");
import http = require("http");
import fs = require("fs");
import path = require("path");
import zlib = require("zlib");

const G = loadEngine();

let assertions = 0;
function assert(condition: unknown, message: string): asserts condition {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The view a room sends as a plain object (only the fields these checks read). */
interface FakeView {
  players: { hand: string[]; name: string }[];
  phase: string;
  lastHand: { points: number[] } | null;
  afk: boolean[];
  turnRemainingMs: number;
  matchTarget: number;
  played: string[];
}

/** One parsed frame in a fake socket's inbox. */
interface FakeMessage {
  t: string;
  room?: Guinote.LobbyRoom;
  view?: FakeView;
  message?: unknown;
  [key: string]: unknown;
}

/** A room whose match has started; the room itself types `game` as nullable. */
type StartedRoom = InstanceType<typeof Room> & { game: Guinote.Game };

/** A client socket returned by the ws double used in the transport checks. */
type WsClient = InstanceType<typeof import("ws").WebSocket>;

/** One structured log line captured by the transport checks. */
interface LogRow {
  level: string;
  event: string;
  [key: string]: unknown;
}

/** One parsed frame in a ws client's inbox. */
interface InboxRow {
  t: string;
  code?: string;
  token?: string;
  seat?: number;
  rejoined?: boolean;
  room?: Guinote.LobbyRoom;
  view?: FakeView;
  message?: string;
  [key: string]: unknown;
}

/** A socket double: the room only needs send() and close(). */
interface FakeSocket {
  messages: FakeMessage[];
  closed: boolean;
  send(message: unknown): void;
  close(): void;
  last(type: string): FakeMessage | null;
  count(type: string): number;
  reset(): void;
}

function fakeSocket(): FakeSocket {
  return {
    messages: [],
    closed: false,
    send(message) {
      this.messages.push(message as FakeMessage);
    },
    close() {
      this.closed = true;
    },
    last(type) {
      for (let i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i].t === type) return this.messages[i];
      }
      return null;
    },
    count(type) {
      return this.messages.filter((message) => message.t === type).length;
    },
    reset() {
      this.messages = [];
    },
  };
}

/** Every card that appears in a JSON (`oros-3`, `copas-10`...). */
function cardsIn(value: unknown): Set<string> {
  const found = new Set<string>();
  const text = JSON.stringify(value);
  const pattern = /"(oros|copas|espadas|bastos)-(\d+)"/g;
  let match = pattern.exec(text);
  while (match) {
    found.add(match[1] + "-" + match[2]);
    match = pattern.exec(text);
  }
  return found;
}

function makeRoom(options: Record<string, unknown> = {}) {
  const room = new Room({
    code: "TEST1",
    G,
    delays: { ai: 5, trick: 5, hand: 30 },
    ...options,
  });
  return room as StartedRoom;
}

function seedGame(): Guinote.Game {
  const game = new G.Game({ seed: 4242 });
  game.newMatch({});
  return game;
}

/* --------------------------------------------------------------------------
   1. The view of each seat does not leak foreign cards
   -------------------------------------------------------------------------- */
{
  const game = seedGame();
  for (let viewer = 0; viewer < 4; viewer++) {
    const view = buildView(game, viewer);
    assert(view.players.length === 4, "la vista tiene cuatro asientos");
    assert(
      view.players[0].id === 0 && view.players[0].seat === "bottom",
      "el asiento que mira ocupa el 0 (abajo)",
    );
    assert(view.players[0].team === 0, "el equipo que mira es el 0");
    assert(view.players[0].hand.length === 6, "la mano propia viaja entera");
    assert(
      view.players[1].hand.length === 0 &&
        view.players[2].hand.length === 0 &&
        view.players[3].hand.length === 0,
      "las manos ajenas no viajan",
    );
    assert(
      view.players[1].handCount === 6 && view.players[3].handCount === 6,
      "solo viaja el número de cartas ajenas",
    );
    assert(view.players[0].isHuman === true, "solo el asiento que mira es humano");
    assert(view.stockCount === game.stock.length, "el mazo solo se anuncia por tamaño");
    assert(
      typeof view.turn === "number" && view.turn >= 0 && view.turn <= 3,
      "el turno se gira al asiento que mira",
    );
    assert(view.players[0].partnerId === 2, "la pareja del asiento que mira es el 2");

    const visible = cardsIn(view);
    const allowed = new Set(game.players[viewer].hand.map((card) => card.id));
    for (const card of game.played) allowed.add(card.id);
    if (game.trumpCard) allowed.add(game.trumpCard.id);
    for (const id of visible) {
      assert(allowed.has(id), "la vista del asiento " + viewer + " no debe incluir " + id);
    }
  }
}

/* --------------------------------------------------------------------------
   2. Team and scoreboard rotated for an odd seat
   -------------------------------------------------------------------------- */
{
  const game = seedGame();
  game.stones = [3, 1];
  game.handPoints = [60, 70];
  const even = buildView(game, 0);
  const odd = buildView(game, 1);
  assert(even.stones[0] === 3 && even.stones[1] === 1, "un asiento par ve el marcador tal cual");
  assert(odd.stones[0] === 1 && odd.stones[1] === 3, "un asiento impar ve su equipo primero");
  assert(odd.handPoints[0] === 70, "los puntos de mano también se giran");
  assert(
    odd.players[2].team === 0 && odd.players[2].id === 2,
    "la pareja sigue siendo el asiento 2 y su equipo",
  );
  const back = G.Game.fromView(odd as unknown as Guinote.ViewState);
  assert(back && back.stones[0] === 1, "la vista se puede reconstruir en el cliente");
}

/* --------------------------------------------------------------------------
   2b. Stones to win: room config, host only and never below three
   -------------------------------------------------------------------------- */
{
  const registry = new RoomRegistry({ G });
  const created = registry.create({ matchTarget: 2, delays: { ai: 5, trick: 5, hand: 30 } });
  assert(created.ok && created.room.matchTarget === 3, "una sala no baja de 3 piedras");
  assert(created.room.snapshot(0).matchTarget === 3, "la sala anuncia sus piedras");

  const room = makeRoom({ matchTarget: 7 });
  assert(room.snapshot(0).matchTarget === 7, "la sala conserva las piedras elegidas");
  const a = fakeSocket();
  const b = fakeSocket();
  room.join({ nick: "Ana", socket: a });
  room.join({ nick: "Beto", socket: b });
  assert(!room.setConfig(1, 4).ok, "solo el anfitrión cambia las piedras");
  assert(room.setConfig(0, 4).ok, "el anfitrión cambia las piedras");
  assert(
    room.matchTarget === 4 && a.last("room")!.room!.matchTarget === 4,
    "el cambio llega a la sala",
  );
  room.setConfig(0, 1);
  assert((room.matchTarget as number) === 3, "el cambio no baja de 3");
  assert(room.start(0).ok, "la partida arranca con las piedras elegidas");
  assert(room.game.matchTarget === 3, "el motor juega a las piedras de la sala");
  assert(!room.setConfig(0, 5).ok, "con la partida en marcha no se cambian las piedras");
  room.cancelTimer();
}

/* --------------------------------------------------------------------------
   3. Room: seats, ready, chat, kick and start
   -------------------------------------------------------------------------- */
async function roomFlow() {
  const registry = new RoomRegistry({ G });
  const created = registry.create({ delays: { ai: 5, trick: 5, hand: 30 } });
  assert(created.ok, "se crea una sala");
  const room = created.room as StartedRoom;
  assert(/^[A-Z2-9]{5}$/.test(room.code), "el código tiene cinco caracteres seguros");

  const a = fakeSocket();
  const b = fakeSocket();
  const joinA = room.join({ nick: "Ana", socket: a });
  const joinB = room.join({ nick: "Beto", socket: b });
  assert(joinA.ok && joinA.seat === 0, "el primero entra en el asiento 0");
  assert(joinB.ok && joinB.seat === 1, "el segundo entra en el asiento 1");
  assert(room.hostSeat() === 0, "el anfitrión es el primero");

  room.broadcastRoom();
  const lobby = a.last("room")!.room!;
  assert(
    lobby.seats[0].nick === "Ana" && lobby.seats[1].nick === "Beto",
    "la sala reparte nombres por asiento",
  );
  assert(lobby.seats[2].free && lobby.seats[3].free, "los asientos libres se anuncian");
  assert(lobby.you === 0 && b.last("room")!.room!.you === 1, "cada uno sabe qué asiento ocupa");
  assert(!JSON.stringify(lobby).includes(joinA.token as string), "la sala nunca manda tokens");

  assert(!room.start(1).ok, "solo el anfitrión puede empezar");
  assert(room.chatMessage(0, "  hola   mesa ").ok, "el chat acepta un mensaje");
  const chat = b.last("chat")!.message as { text: string; nick: string };
  assert(chat.text === "hola mesa" && chat.nick === "Ana", "el chat se limpia y firma");

  assert(room.setReady(1, true).ok, "marcarse listo funciona");
  assert(b.last("room")!.room!.seats[1].ready === true, "la sala ve el listo");

  assert(!room.sit(0, 1).ok, "no se puede ocupar un asiento lleno");
  assert(room.sit(0, 3).ok && room.seats[3]!.nick === "Ana", "cambiar de asiento mueve al jugador");
  room.sit(3, 0);

  assert(room.start(0).ok, "el anfitrión arranca la partida");
  assert(room.status === "playing", "la sala pasa a jugar");
  const state = a.last("state")!.view!;
  assert(state && state.players[0].hand.length === 6, "al arrancar llega la mano propia");
  assert(state.players[1].name === "Beto", "los nombres de la sala llegan al motor");
  assert(
    (room.game.players[1] as { nick?: string }).nick === undefined &&
      room.game.players[1].name === "Beto",
    "el motor conoce el nombre del asiento",
  );
  assert(
    room.game.players[2].name && room.game.players[2].name.length > 0,
    "los asientos con IA conservan su nombre",
  );

  // Play a legal card: the first one in the leading seat's hand.
  const firstTurn = room.game.turn;
  const seat = firstTurn;
  const cardId = room.game.players[seat].hand[0].id;
  const bad = room.play((seat + 1) % 2 === 0 ? 0 : 1, cardId);
  assert(!bad.ok, "no se puede jugar fuera de turno");
  const played = room.play(seat, "oros-99");
  assert(!played.ok, "una carta que no está en la mano se rechaza");
  assert(room.play(seat, cardId).ok, "la carta legal se acepta");
  assert(a.last("state")!.view!.players[0].hand.length === 5, "la mano se actualiza");

  // The other human also has to play before the AI acts.
  const second = room.game.turn;
  assert(second === 1, "después del 0 le toca al 1");
  const secondCard = room.game.ai.choose(room.game.players[1]).id;
  assert(room.play(1, secondCard).ok, "el segundo humano juega");

  // The AI covers the free seats until the trick is closed.
  await wait(80);
  assert(room.game.tricksPlayed >= 1, "la IA juega los asientos vacíos");
  assert(room.game.history.length >= 1, "la baza se cierra sola");

  // Kick: the seat is freed and the socket receives the notice.
  assert(!room.kick(1, 0).ok, "solo el anfitrión puede expulsar");
  assert(room.kick(0, 1).ok, "el anfitrión expulsa al asiento 1");
  assert(b.last("kicked") !== null, "el expulsado recibe el aviso");
  assert(room.seats[1] === null, "el asiento queda libre para la IA");
  room.cancelTimer();
  return room;
}

/* --------------------------------------------------------------------------
   4. A full hand and the move to the next one
   -------------------------------------------------------------------------- */
async function fullHandFlow() {
  const room = makeRoom({ delays: { ai: 0, trick: 0, hand: 60000 } });
  const socket = fakeSocket();
  room.join({ nick: "Ana", socket });
  room.start(0);

  const deadline = Date.now() + 5000;
  while (
    (room.game.phase === "playing" || room.game.phase === "trickEnd") &&
    Date.now() < deadline
  ) {
    if (room.game.turn === 0) {
      const card = room.game.ai.choose(room.game.players[0]);
      assert(room.play(0, card.id).ok, "la jugada del humano se acepta");
    }
    await wait(4);
  }
  assert(room.game.phase === "handEnd" || room.game.phase === "matchEnd", "la mano llega al final");
  assert(room.game.handPoints[0] + room.game.handPoints[1] === 130, "la mano reparte 130 puntos");
  assert(room.game.history.length === 10, "la mano tiene diez bazas");
  const state = socket.last("state")!.view!;
  assert(state.phase === "handEnd" || state.phase === "matchEnd", "el cliente ve el cierre");
  assert(state.lastHand && state.lastHand.points.length === 2, "llega el resumen de la mano");

  const before = room.game.handNumber;
  assert(room.nextHand(0).ok, "el humano pide la mano siguiente");
  assert(room.game.handNumber === before + 1, "la mano avanza");
  assert((room.game.phase as string) === "playing", "se vuelve a jugar");
  room.cancelTimer();
}

/* --------------------------------------------------------------------------
   5. Reconnection with a token: same seat and same hand
   -------------------------------------------------------------------------- */
{
  const room = makeRoom();
  const first = fakeSocket();
  const joined = room.join({ nick: "Ana", socket: first });
  room.start(0);
  const handBefore = room.game.players[0].hand.map((card) => card.id).join(",");

  first.close();
  room.leave(0, first);
  assert(room.seats[0]!.connected === false, "la caída marca el asiento sin conexión");

  const second = fakeSocket();
  const back = room.join({ token: (joined as { token: string }).token, socket: second });
  assert(back.ok && back.seat === 0 && back.rejoined, "el token devuelve al mismo asiento");
  assert(
    room.game.players[0].hand.map((card) => card.id).join(",") === handBefore,
    "al volver se conserva la mano",
  );
  assert(
    room.seats[0]!.socket === second && room.seats[0]!.connected,
    "el asiento vuelve a estar conectado",
  );

  // Closing the old socket must not release the new one.
  room.leave(0, first);
  assert(
    room.seats[0]!.socket === second && room.seats[0]!.connected,
    "un cierre atrasado no desconecta la reconexión",
  );

  assert(!room.join({ nick: "Tarde", socket: fakeSocket() }).ok === false, "aún hay sitio");
  room.cancelTimer();
}

/* --------------------------------------------------------------------------
   6. Static delivery: validators, 304, gzip, cache policy and HEAD
   -------------------------------------------------------------------------- */
async function staticFlow() {
  const app = createServer({ engine: G, logger: () => {} });
  const address = await app.listen(0, "127.0.0.1");

  const request = (
    pathname: string,
    options: { method?: string; headers?: Record<string, string> } = {},
  ): Promise<{ status: number | undefined; headers: http.IncomingHttpHeaders; body: Buffer }> =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port: address.port,
          path: pathname,
          method: options.method || "GET",
          headers: options.headers || {},
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks),
            }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });

  const plain = await request("/");
  assert(plain.status === 200, "index.html se sirve con 200");
  assert(
    (plain.headers["content-type"] as string).startsWith("text/html"),
    "index.html lleva su tipo",
  );
  const indexStat = fs.statSync(ROOT + "/index.html");
  const expectedEtag =
    '"' + indexStat.size.toString(16) + "-" + Math.floor(indexStat.mtimeMs).toString(16) + '"';
  assert(plain.headers.etag === expectedEtag, "el ETag se deriva del tamaño y la fecha");
  assert(plain.headers["last-modified"], "el HTML lleva Last-Modified");
  assert(plain.headers["cache-control"] === "no-cache", "el HTML se revalida siempre");
  assert(plain.headers["x-content-type-options"] === "nosniff", "el HTML conserva nosniff");
  assert(
    /default-src 'self'/.test((plain.headers["content-security-policy"] as string) || ""),
    "el HTML lleva una CSP estricta",
  );
  assert(
    !/unsafe-inline|unsafe-eval/.test((plain.headers["content-security-policy"] as string) || ""),
    "la CSP no permite código ni estilos inline",
  );
  assert(plain.headers["x-frame-options"] === "DENY", "el HTML no se puede enmarcar");
  assert(plain.headers["referrer-policy"] === "no-referrer", "el HTML no filtra el referente");
  assert(
    /camera=\(\)/.test((plain.headers["permissions-policy"] || "") as string),
    "el HTML apaga permisos que no usa",
  );
  assert(
    plain.headers["content-length"] === String(plain.body.length),
    "el HTML lleva su longitud",
  );
  assert(plain.headers["content-encoding"] === undefined, "sin Accept-Encoding llega en claro");
  assert(plain.body.toString("utf8").includes("<html"), "el HTML llega entero");

  const icon = await request("/favicon.ico");
  assert(
    icon.status === 200 && icon.headers["content-type"] === "image/x-icon",
    "el favicon se sirve con su tipo",
  );
  assert(
    icon.body[0] === 0 && icon.body[1] === 0 && icon.body[2] === 1,
    "el favicon es un ICO de verdad",
  );
  assert(icon.headers["cache-control"] === "no-cache", "el favicon se revalida");

  const zipped = await request("/", { headers: { "Accept-Encoding": "gzip" } });
  assert(zipped.status === 200, "el HTML comprimido se sirve con 200");
  assert(zipped.headers["content-encoding"] === "gzip", "con gzip el HTML viene comprimido");
  assert(
    /accept-encoding/i.test((zipped.headers.vary || "") as string),
    "la respuesta varía por Accept-Encoding",
  );
  assert(zipped.body.length < plain.body.length, "el HTML comprimido pesa menos");
  assert(
    zipped.headers["content-length"] === String(zipped.body.length),
    "la longitud declarada es la comprimida",
  );
  assert(zlib.gunzipSync(zipped.body).equals(plain.body), "el gzip descomprime al HTML original");

  const stale = await request("/", { headers: { "If-None-Match": '"ajena"' } });
  assert(
    stale.status === 200 && stale.body.equals(plain.body),
    "un validador ajeno no ahorra la descarga",
  );

  const revalidated = await request("/", { headers: { "If-None-Match": plain.headers.etag } });
  assert(revalidated.status === 304, "If-None-Match repetido responde 304");
  assert(revalidated.body.length === 0, "el 304 no lleva cuerpo");
  assert(revalidated.headers["content-length"] === undefined, "el 304 no declara longitud");
  assert(revalidated.headers.etag === plain.headers.etag, "el 304 repite el ETag");
  assert(revalidated.headers["transfer-encoding"] === undefined, "el 304 no se trocea");
  assert(
    revalidated.headers["last-modified"] === plain.headers["last-modified"],
    "el 304 repite el Last-Modified",
  );
  assert(
    revalidated.headers["content-security-policy"] === plain.headers["content-security-policy"],
    "el 304 también lleva la CSP",
  );
  assert(
    /accept-encoding/i.test((revalidated.headers.vary || "") as string),
    "el 304 conserva el Vary",
  );

  const listed = await request("/", {
    headers: { "If-None-Match": '"ajena", ' + plain.headers.etag + ', "otra"' },
  });
  assert(listed.status === 304, "la lista de ETags encuentra el actual");
  assert(
    (await request("/", { headers: { "If-None-Match": "*" } })).status === 304,
    "If-None-Match: * también responde 304",
  );

  const since = await request("/", {
    headers: { "If-Modified-Since": plain.headers["last-modified"] },
  });
  assert(since.status === 304 && since.body.length === 0, "If-Modified-Since también responde 304");

  const older = await request("/", {
    headers: {
      "If-Modified-Since": new Date(
        Date.parse(plain.headers["last-modified"]) - 60000,
      ).toUTCString(),
    },
  });
  assert(older.status === 200, "una fecha anterior obliga a descargar");

  const mentioned = await request("/", {
    headers: { "If-None-Match": '"ajena"', "If-Modified-Since": plain.headers["last-modified"] },
  });
  assert(
    mentioned.status === 200 && mentioned.body.equals(plain.body),
    "If-None-Match manda sobre If-Modified-Since",
  );

  const css = await request("/css/base.css", { headers: { "Accept-Encoding": "gzip" } });
  assert(
    css.status === 200 && css.headers["content-encoding"] === "gzip",
    "el CSS también se comprime",
  );
  assert(css.headers["cache-control"] === "no-cache", "el CSS se revalida siempre");

  const small = await request("/dist/src/shared/dom.js", {
    headers: { "Accept-Encoding": "gzip" },
  });
  assert(small.status === 200, "los módulos pequeños se sirven");
  assert(small.headers["content-encoding"] === undefined, "lo que no llega a 1 KB no se comprime");

  const noGzip = await request("/css/base.css", { headers: { "Accept-Encoding": "identity" } });
  assert(noGzip.headers["content-encoding"] === undefined, "sin gzip el CSS llega en claro");
  const refused = await request("/css/base.css", { headers: { "Accept-Encoding": "gzip;q=0" } });
  assert(refused.headers["content-encoding"] === undefined, "gzip;q=0 no se comprime");
  const weighted = await request("/css/base.css", { headers: { "Accept-Encoding": "gzip;q=0.5" } });
  assert(
    weighted.headers["content-encoding"] === "gzip",
    "un peso menor que 1 sigue aceptando gzip",
  );

  const art = await request("/assets/cards/oros-1.png", { headers: { "Accept-Encoding": "gzip" } });
  assert(
    art.status === 200 && art.headers["content-type"] === "image/png",
    "el naipe se sirve como PNG",
  );
  assert(art.headers["content-encoding"] === undefined, "un PNG no se comprime");
  assert(
    art.headers["cache-control"] === "public, max-age=31536000, immutable",
    "el arte bajo assets/ es inmutable",
  );
  assert(
    art.body[0] === 0x89 && art.body.toString("ascii", 1, 4) === "PNG",
    "el naipe llega entero",
  );
  const artAgain = await request("/assets/cards/oros-1.png", {
    headers: { "If-None-Match": art.headers.etag as string },
  });
  assert(artAgain.status === 304 && artAgain.body.length === 0, "el naipe también responde 304");
  assert(
    artAgain.headers["cache-control"] === art.headers["cache-control"],
    "el 304 del naipe conserva la política",
  );
  assert(artAgain.headers["content-length"] === undefined, "el 304 del naipe no declara longitud");

  const artHead = await request("/assets/cards/oros-1.png", {
    method: "HEAD",
    headers: { "Accept-Encoding": "gzip" },
  });
  assert(artHead.status === 200 && artHead.body.length === 0, "HEAD del naipe no lleva cuerpo");
  assert(
    artHead.headers["content-length"] === String(art.body.length),
    "HEAD del naipe declara la longitud del PNG",
  );
  const head404 = await request("/assets/cards/no-existe.png", { method: "HEAD" });
  assert(head404.status === 404 && head404.body.length === 0, "HEAD de un 404 no lleva cuerpo");

  const head = await request("/", { method: "HEAD", headers: { "Accept-Encoding": "gzip" } });
  assert(head.status === 200, "HEAD responde 200");
  assert(head.body.length === 0, "HEAD no lleva cuerpo");
  assert(
    head.headers["content-length"] === String(zipped.body.length),
    "HEAD declara la longitud comprimida",
  );
  assert(head.headers.etag === plain.headers.etag, "HEAD anuncia el validador");

  assert((await request("/server/rooms.js")).status === 404, "el servidor no publica server/");
  assert((await request("/tests/validation.js")).status === 404, "el servidor no publica tests/");
  const absent = await request("/assets/cards/no-existe.png");
  assert(absent.status === 404, "un naipe ausente da 404");
  assert(
    /default-src 'self'/.test((absent.headers["content-security-policy"] as string) || ""),
    "el 404 también lleva la CSP",
  );

  /* Allowlist boundary: only a full segment of a published tree is public, a
     decoded escape cannot leave it, and a null byte is a 400, not a crash. */
  assert(
    (await request("/dist/src/..%2fserver.js")).status === 404,
    "una salida codificada desde dist/src/ no se sirve",
  );
  assert(
    (await request("/dist/src/%2e%2e%2fserver.js")).status === 404,
    "los puntos codificados tampoco salen de dist/src/",
  );
  assert(
    (await request("/dist/src/../../server.ts")).status === 404,
    "una salida anidada desde dist/src/ no se sirve",
  );
  assert((await request("/dist")).status === 404, "la raíz de dist/ no se publica");
  assert((await request("/dist/src")).status === 404, "el árbol publica archivos, no su raíz");
  assert((await request("/assets/..%00")).status === 400, "el byte nulo en la ruta se rechaza");
  assert(
    (await request("/assets/cards/oros-1.png%00")).status === 400,
    "el byte nulo en un naipe se rechaza",
  );
  /* A sibling prefix that shares the published name is not the published tree. */
  fs.mkdirSync(path.join(ROOT, "dist/srcX"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "dist/srcX/x.js"), "x");
  try {
    assert(
      (await request("/dist/srcX/x.js")).status === 404,
      "un prefijo hermano de dist/src/ no se publica",
    );
  } finally {
    fs.rmSync(path.join(ROOT, "dist/srcX"), { recursive: true, force: true });
  }

  await app.close();
}

/* --------------------------------------------------------------------------
   7. Real HTTP server + WebSocket
   -------------------------------------------------------------------------- */
async function websocketFlow() {
  const logs: LogRow[] = [];
  const app = createServer({
    engine: G,
    logger: (level, event, fields) => logs.push({ level, event, ...fields }),
  });
  const address = await app.listen(0, "127.0.0.1");
  const httpBase = "http://127.0.0.1:" + address.port;
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");

  const status = async (path: string): Promise<number> => (await fetch(httpBase + path)).status;
  assert((await status("/")) === 200, "el servidor publica index.html");
  assert(
    (await status("/dist/src/ui/ui.js")) === 200,
    "el servidor publica los módulos de dist/src/",
  );
  assert((await status("/css/base.css")) === 200, "el servidor publica las hojas de css/");
  assert((await status("/assets/cards/oros-1.png")) === 200, "el servidor publica los naipes");
  assert((await status("/server/rooms.js")) === 404, "el servidor nunca publica server/");
  assert((await status("/tests/validation.js")) === 404, "el servidor nunca publica tests/");
  assert(
    (await status("/dist/server/session.js")) === 404,
    "el servidor no publica su propio código compilado",
  );
  assert(
    (await status("/dist/tests/validation.js")) === 404,
    "el servidor no publica los tests compilados",
  );
  assert(
    (await status("/dist/tools/load-engine.js")) === 404,
    "el servidor no publica las herramientas compiladas",
  );
  assert((await status("/assets/../server.js")) === 404, "la travesía desde assets/ no sale");
  assert(
    (await status("/assets/..%2fserver.js")) === 404,
    "un %2f decodificado tampoco escapa de assets/",
  );
  assert((await status("/css/..%2f..%2fserver.js")) === 404, "ni dos saltos desde css/");
  assert((await status("/assets/..%2Fserver.js")) === 404, "el %2F en mayúscula tampoco escapa");
  assert((await status("/assets/%2e%2e%2fserver.js")) === 404, "los puntos codificados tampoco");
  assert((await status("/assets/..%5cserver.js")) === 404, "ni el separador de Windows");
  assert((await status("/assets/..%252fserver.js")) === 404, "ni el doble codificado");
  assert(
    (await status("/assets/cards/oros-1.png%00")) === 400,
    "un byte nulo se rechaza antes de tocar el disco",
  );
  assert((await status("/")) === 200, "el servidor sigue en pie tras la petición nula");

  const open = (url: string): Promise<WsClient> =>
    new Promise<WsClient>((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.once("open", () => resolve(socket));
      socket.once("error", reject);
    });

  const clientA = await open(base);
  const inboxA: InboxRow[] = [];
  clientA.on("message", (raw) => inboxA.push(JSON.parse(String(raw))));

  clientA.send(JSON.stringify({ t: "create", nick: "Ana", matchTarget: 3 }));
  await wait(120);
  const joined = inboxA.find((message) => message.t === "joined");
  assert(joined && joined.code && joined.token, "crear sala devuelve código y token");
  const lobby = inboxA.find((message) => message.t === "room");
  assert(lobby && lobby.room!.seats[0]!.nick === "Ana", "el creador recibe la sala");
  assert(lobby && lobby.room!.matchTarget === 3, "la sala anuncia las piedras pedidas");

  const clientB = await open(base);
  const inboxB: InboxRow[] = [];
  clientB.on("message", (raw) => inboxB.push(JSON.parse(String(raw))));
  clientB.send(JSON.stringify({ t: "hello", code: joined.code, nick: "Beto" }));
  await wait(120);
  const joinedB = inboxB.find((message) => message.t === "joined");
  assert(joinedB && joinedB.seat === 1, "el invitado entra en el asiento libre");
  assert(
    inboxA.some((message) => message.t === "room" && message.room!.seats[1]!.nick === "Beto"),
    "el anfitrión ve entrar al invitado",
  );
  assert(
    logs.some((entry) => entry.event === "server.listen" && entry.level === "info"),
    "el arranque deja un log estructurado",
  );
  assert(
    logs.some((entry) => entry.event === "room.create" && entry.code === joined.code),
    "crear sala deja un log estructurado",
  );

  /* A room that throws must be answered and logged without killing the socket. */
  const room = app.registry.get(joined.code) as StartedRoom;
  const originalChat = room.chatMessage;
  room.chatMessage = () => {
    throw new Error("fallo de prueba");
  };
  inboxA.length = 0;
  clientA.send(JSON.stringify({ t: "chat", text: "hola" }));
  await wait(120);
  const failure = inboxA.find((message) => message.t === "error");
  assert(
    failure && /Error interno/.test(failure.message as string),
    "un fallo interno responde con error",
  );
  assert(
    logs.some(
      (entry) =>
        entry.event === "message.failed" &&
        entry.level === "error" &&
        /fallo de prueba/.test(entry.message as string),
    ),
    "el fallo interno se registra con contexto",
  );
  assert(clientA.readyState === WebSocket.OPEN, "el socket sobrevive al fallo");
  room.chatMessage = originalChat;
  clientA.send(JSON.stringify({ t: "chat", text: "sigo" }));
  await wait(120);
  assert(
    inboxA.some(
      (message) =>
        message.t === "chat" && (message.message as unknown as { text: string }).text === "sigo",
    ),
    "el chat funciona después del fallo",
  );

  const originalCreate = app.registry.create;
  app.registry.create = () => {
    throw new Error("registro roto");
  };
  inboxA.length = 0;
  clientA.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  assert(
    inboxA.some((message) => message.t === "error"),
    "un registro que falla responde error",
  );
  assert(
    logs.some(
      (entry) => entry.event === "message.failed" && /registro roto/.test(entry.message as string),
    ),
    "el fallo del registro también se registra",
  );
  app.registry.create = originalCreate;

  clientA.send(JSON.stringify({ t: "start" }));
  await wait(150);
  const stateA = inboxA.filter((message) => message.t === "state").pop();
  const stateB = inboxB.filter((message) => message.t === "state").pop();
  assert(stateA && stateB, "los dos reciben el estado de la partida");
  assert(stateA.view!.matchTarget === 3, "el estado viaja con las piedras de la sala");
  assert(
    stateA.view!.players[0].hand.length === 6 && stateB.view!.players[0].hand.length === 6,
    "cada uno recibe su mano",
  );
  const cardsA = cardsIn(stateA.view!);
  const mineA = new Set(stateA.view!.players[0].hand);
  for (const id of cardsA) {
    const inB = stateB.view!.players[0].hand.includes(id);
    if (inB) assert(mineA.has(id) || stateB.view!.played.includes(id), "A no ve la mano de B");
  }

  clientA.close();
  clientB.close();
  await app.close();
}

/* --------------------------------------------------------------------------
   8. Origin check on the WebSocket upgrade
   -------------------------------------------------------------------------- */
async function originFlow() {
  const logs: LogRow[] = [];
  const app = createServer({
    engine: G,
    allowedOrigins: ["http://mesa.example"],
    logger: (level, event, fields) => logs.push({ level, event, ...fields }),
  });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");

  const attempt = (
    origin: string | string[] | undefined,
  ): Promise<{ open: boolean; status?: number }> =>
    new Promise<{ open: boolean; status?: number }>((resolve) => {
      const socket = new WebSocket(
        base,
        origin === undefined ? {} : { headers: { Origin: origin } },
      );
      socket.once("open", () => {
        socket.close();
        resolve({ open: true });
      });
      socket.once("unexpected-response", (request, response) => {
        response.resume();
        resolve({ open: false, status: response.statusCode });
      });
      socket.once("error", () => {
        /* the unexpected-response carries the reason */
      });
    });

  const same = await attempt("http://127.0.0.1:" + address.port);
  assert(same.open, "el mismo origen puede conectarse");
  const listed = await attempt("http://mesa.example");
  assert(listed.open, "un origen de ALLOWED_ORIGINS puede conectarse");
  const foreign = await attempt("http://evil.example");
  assert(!foreign.open && foreign.status === 401, "un origen ajeno recibe 401");
  const opaque = await attempt("null");
  assert(!opaque.open, "un origen opaco se rechaza");
  const empty = await attempt("");
  assert(!empty.open, "un origen vacío se rechaza");
  const wrongPort = await attempt("http://127.0.0.1:1");
  assert(!wrongPort.open, "otro puerto no es el mismo origen");
  /* Behind a TLS proxy the app sees http, so the scheme is relaxed for the same host. */
  const otherScheme = await attempt("https://127.0.0.1:" + address.port);
  assert(otherScheme.open, "el mismo host con otro esquema conecta (proxy TLS)");
  const duplicated = await attempt(["http://mesa.example", "http://evil.example"]);
  assert(!duplicated.open, "dos cabeceras Origin se rechazan");
  assert(
    logs.some(
      (entry) =>
        entry.event === "ws.origin_rejected" &&
        entry.level === "warn" &&
        entry.origin === "http://evil.example",
    ),
    "el rechazo deja un aviso en el log",
  );
  await app.close();
}

/* --------------------------------------------------------------------------
   9. Rate limits: chat per socket and rooms per address
   -------------------------------------------------------------------------- */
async function rateFlow() {
  const logs: LogRow[] = [];
  const app = createServer({
    engine: G,
    logger: (level, event, fields) => logs.push({ level, event, ...fields }),
    limits: {
      chat: { windowMs: 60000, max: 3 },
      create: { windowMs: 60000, max: 2 },
      join: { windowMs: 60000, max: 2 },
    },
  });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");
  const inbox: InboxRow[] = [];
  const socket = await new Promise<WsClient>((resolve, reject) => {
    const client = new WebSocket(base);
    client.once("open", () => resolve(client));
    client.once("error", reject);
  });
  socket.on("message", (raw) => inbox.push(JSON.parse(String(raw))));

  socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  assert(
    inbox.some((message) => message.t === "joined"),
    "la primera sala se crea",
  );

  for (let index = 0; index < 3; index++) {
    socket.send(JSON.stringify({ t: "chat", text: "m" + index }));
  }
  await wait(150);
  assert(inbox.filter((message) => message.t === "chat").length === 3, "el chat admite su cupo");
  inbox.length = 0;
  socket.send(JSON.stringify({ t: "chat", text: "una más" }));
  await wait(120);
  const chatLimit = inbox.find((message) => message.t === "error");
  assert(
    chatLimit && /demasiado rápido/i.test(chatLimit.message as string),
    "el chat corta al pasarse",
  );
  assert(
    logs.some((entry) => entry.event === "rate.limited" && entry.limit === "chat"),
    "el límite de chat se registra",
  );

  socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  assert(
    inbox.filter((message) => message.t === "joined").length === 1,
    "la segunda sala aún se crea",
  );
  inbox.length = 0;
  socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  const createLimit = inbox.find((message) => message.t === "error");
  assert(
    createLimit && /Demasiadas salas/.test(createLimit.message as string),
    "crear salas también se corta",
  );
  assert(
    logs.some((entry) => entry.event === "rate.limited" && entry.limit === "create"),
    "el límite de salas se registra",
  );

  inbox.length = 0;
  for (let index = 0; index < 3; index++) {
    socket.send(JSON.stringify({ t: "hello", code: "NOPEX", nick: "X" }));
  }
  await wait(150);
  assert(
    inbox.some(
      (message) => message.t === "error" && /intentos de entrada/i.test(message.message as string),
    ),
    "entrar en salas también se corta",
  );
  assert(
    logs.some((entry) => entry.event === "rate.limited" && entry.limit === "join"),
    "el límite de entradas se registra",
  );

  socket.close();
  await app.close();
}

/* --------------------------------------------------------------------------
   10. Default limits, as shipped
   -------------------------------------------------------------------------- */
async function defaultLimitsFlow() {
  const app = createServer({ engine: G, logger: () => {} });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");
  const inbox: InboxRow[] = [];
  const socket = await new Promise<WsClient>((resolve, reject) => {
    const client = new WebSocket(base);
    client.once("open", () => resolve(client));
    client.once("error", reject);
  });
  socket.on("message", (raw) => inbox.push(JSON.parse(String(raw))));

  socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  assert(
    inbox.some((message) => message.t === "joined"),
    "se entra en la primera sala",
  );

  for (let index = 0; index < 10; index++) {
    socket.send(JSON.stringify({ t: "chat", text: "c" + index }));
  }
  await wait(200);
  assert(
    inbox.filter((message) => message.t === "chat").length === 10,
    "diez mensajes de chat caben en el cupo por defecto",
  );
  socket.send(JSON.stringify({ t: "chat", text: "once" }));
  await wait(120);
  assert(
    inbox.some((message) => message.t === "error"),
    "el undécimo mensaje se corta",
  );

  for (let index = 0; index < 4; index++) {
    socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
    await wait(60);
  }
  await wait(120);
  assert(
    inbox.filter((message) => message.t === "joined").length === 5,
    "cinco salas por minuto caben en el cupo por defecto",
  );
  inbox.length = 0;
  socket.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  assert(
    inbox.some((message) => message.t === "error"),
    "la sexta sala del minuto se corta",
  );

  socket.close();
  await app.close();
}

/* --------------------------------------------------------------------------
   11. Full room and protocol errors
   -------------------------------------------------------------------------- */
{
  const registry = new RoomRegistry({ G });
  const room = (registry.create({}) as { room: StartedRoom }).room;
  assert(room.join({ nick: "A", socket: fakeSocket() }).ok, "entra el primero");
  assert(room.join({ nick: "B", socket: fakeSocket() }).ok, "entra el segundo");
  assert(room.join({ nick: "C", socket: fakeSocket() }).ok, "entra el tercero");
  assert(room.join({ nick: "D", socket: fakeSocket() }).ok, "entra el cuarto");
  const fifth = room.join({ nick: "E", socket: fakeSocket() });
  assert(!fifth.ok && /llena/.test(fifth.error), "la quinta persona no entra");
  assert(
    !registry.join({ code: "NOPEX" } as unknown as { code: string; socket: FakeSocket }).ok,
    "un código inexistente se rechaza",
  );
  assert(
    registry.get(room.code) === room,
    "la sala se encuentra por código en minúsculas o mayúsculas",
  );
}

/* --------------------------------------------------------------------------
   12. Classic online: cante, seven and pass travel through the room
   -------------------------------------------------------------------------- */
async function classicFlow() {
  const room = makeRoom({ variant: "clasico", delays: { ai: 2, trick: 2, hand: 60000 } });
  const socket = fakeSocket();
  room.join({ nick: "Ana", socket });
  room.start(0);
  room.cancelTimer();
  const game = room.game;

  game.phase = "canteEnd";
  game.lastTrickTeam = 0;
  game.lastTrickWinner = 0;
  game.trumpSuit = "espadas";
  game.canteTaken = false;
  game.players[0].hand = [
    "oros-12",
    "oros-10",
    "copas-4",
    "bastos-5",
    "espadas-2",
    "espadas-4",
  ].map((id) => G.Deck.cardById(id) as Guinote.Card);
  assert(room.declare(0, 20, "oros").ok, "el humano canta online");
  room.cancelTimer();
  const canteView = buildView(game, 0);
  assert(canteView.cantePoints[0] === 20, "la vista suma el cante");
  assert(canteView.sungCanteSuits[0][0] === "oros", "la vista lleva el palo del cante");

  game.phase = "trickEnd";
  game.lastTrickTeam = 0;
  game.trickWinner = { playerId: 0 } as Guinote.Play;
  game.trumpCard = G.Deck.cardById("espadas-12");
  game.trumpCardDrawn = false;
  game.exchangeDone = false;
  game.players[0].hand = [
    "espadas-7",
    "oros-2",
    "copas-4",
    "bastos-5",
    "espadas-2",
    "espadas-4",
  ].map((id) => G.Deck.cardById(id) as Guinote.Card);
  assert(room.exchange(0).ok, "el humano cambia el siete online");
  room.cancelTimer();
  assert(game.trumpCard!.id === "espadas-7", "el siete queda descubierto");
  const exchangeView = buildView(game, 0);
  assert(exchangeView.trumpCard === "espadas-7", "la vista lleva el siete descubierto");
  assert(exchangeView.exchangeDone, "la vista cierra el cambio");

  game.phase = "canteEnd";
  game.lastTrickTeam = 0;
  game.lastTrickWinner = 0;
  game.canteTaken = false;
  game.players[0].hand = [
    "oros-12",
    "oros-10",
    "copas-4",
    "bastos-5",
    "espadas-2",
    "espadas-4",
  ].map((id) => G.Deck.cardById(id) as Guinote.Card);
  assert(room.passCante(0).ok, "el humano pasa el cante online");
  room.cancelTimer();
  assert(game.canteTaken === false, "pasar cierra la ventana online");
  room.cancelTimer();
}

/* --------------------------------------------------------------------------
   13. AFK: the table warns, waits and then the AI plays for the absent seat
   -------------------------------------------------------------------------- */
async function afkFlow() {
  const logs: LogRow[] = [];
  const room = makeRoom({
    afkMs: 40,
    delays: { ai: 4, trick: 4, hand: 60000 },
    log: (level: string, event: string, fields: Record<string, unknown>) =>
      logs.push({ level, event, ...fields }),
  });
  const socket = fakeSocket();
  room.join({ nick: "Ana", socket });
  room.start(0);
  await wait(20);

  const waiting = socket.last("state")!.view!;
  assert(room.pending && room.pending.seat === 0, "la mesa espera al humano");
  assert(
    typeof waiting.turnRemainingMs === "number" && waiting.turnRemainingMs <= 40,
    "la vista anuncia cuánto queda antes de que juegue la IA",
  );

  await wait(250);
  assert(room.seats[0]!.afk === true, "el asiento que no responde queda ausente");
  assert(socket.last("state")!.view!.afk[0] === true, "la vista marca el asiento ausente");
  assert(room.game.players[0].hand.length < 6, "la IA juega por el asiento ausente");
  assert(
    logs.some((entry) => entry.event === "room.afk" && entry.seat === 0),
    "el traspaso a la IA se registra",
  );

  const back = fakeSocket();
  const rejoin = room.join({ token: room.seats[0]!.token, socket: back });
  assert(rejoin.ok && rejoin.rejoined, "el token devuelve al asiento ausente");
  assert((room.seats[0]!.afk as boolean) === false, "volver quita la ausencia");

  /* A late human takes the free seat with their own name, not the AI's. */
  const late = room.join({ nick: "Beto", socket: fakeSocket() });
  assert(late.ok && late.seat === 1, "un humano entra con la partida en marcha");
  assert(
    room.game.players[1].name === "Beto" && room.game.players[1].initial === "B",
    "el motor adopta el nombre del recién llegado",
  );
  assert(room.game.players[1].isHuman === true, "el asiento ocupado pasa a ser humano");

  room.halted = true;
  room.cancelTimer();
  room.clearPending();
}

/* --------------------------------------------------------------------------
   14. A throwing timer halts the room instead of killing the process
   -------------------------------------------------------------------------- */
async function crashFlow() {
  const logs: LogRow[] = [];
  const room = makeRoom({
    delays: { ai: 4, trick: 4, hand: 60000 },
    log: (level: string, event: string, fields: Record<string, unknown>) =>
      logs.push({ level, event, ...fields }),
  });
  const first = fakeSocket();
  const second = fakeSocket();
  room.join({ nick: "Ana", socket: first });
  room.join({ nick: "Beto", socket: second });
  room.start(0);
  room.leave(0, first);
  room.game.ai.choose = () => {
    throw new Error("motor roto");
  };

  await wait(40);
  assert(room.halted === true, "la sala se detiene en vez de tumbar el proceso");
  const warning = second.last("error")!;
  assert(
    warning && /error interno/i.test(warning.message as string),
    "los clientes conectados reciben el aviso",
  );
  assert(
    logs.some(
      (entry) => entry.event === "room.halted" && /motor roto/.test(entry.message as string),
    ),
    "el fallo del timer se registra con su causa",
  );
  room.cancelTimer();
  room.clearPending();
}

/* --------------------------------------------------------------------------
   15. Heartbeat: a silent socket is dropped, a live one stays
   -------------------------------------------------------------------------- */
async function heartbeatFlow() {
  const app = createServer({ engine: G, logger: () => {}, heartbeatMs: 40 });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");

  const silent = await new Promise<WsClient>((resolve, reject) => {
    const client = new WebSocket(base, { autoPong: false });
    client.once("open", () => resolve(client));
    client.once("error", reject);
  });
  const closed = new Promise((resolve) => silent.once("close", resolve));
  const outcome = await Promise.race([closed, wait(700).then(() => "timeout")]);
  assert(outcome !== "timeout", "un socket que no contesta al ping se cierra solo");

  const alive = await new Promise<WsClient>((resolve, reject) => {
    const client = new WebSocket(base);
    client.once("open", () => resolve(client));
    client.once("error", reject);
  });
  await wait(150);
  assert(alive.readyState === WebSocket.OPEN, "un cliente que responde sigue conectado");

  alive.close();
  silent.terminate();
  await app.close();
}

/* --------------------------------------------------------------------------
   16. Per-IP connection cap
   -------------------------------------------------------------------------- */
async function connectionCapFlow() {
  const logs: LogRow[] = [];
  const app = createServer({
    engine: G,
    logger: (level, event, fields) => logs.push({ level, event, ...fields }),
    maxConnectionsPerIp: 2,
  });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");

  const open = (): Promise<WsClient> =>
    new Promise<WsClient>((resolve, reject) => {
      const client = new WebSocket(base);
      client.once("open", () => resolve(client));
      client.once("error", reject);
    });

  const first = await open();
  const second = await open();
  const third = new WebSocket(base);
  const closed = new Promise((resolve) => third.once("close", resolve));
  await new Promise((resolve, reject) => {
    third.once("open", resolve);
    third.once("error", reject);
  });
  const code = await Promise.race([closed, wait(600).then(() => "timeout")]);
  assert(code === 1013, "la conexión que pasa el tope se cierra con 1013");
  assert(
    logs.some((entry) => entry.event === "ws.too_many"),
    "el exceso de conexiones se registra",
  );

  first.close();
  second.close();
  third.terminate();
  await app.close();
}

/* --------------------------------------------------------------------------
   17. Rejoining with the token while the countdown runs must re-arm it
   -------------------------------------------------------------------------- */
async function rejoinCountdownFlow() {
  const registry = new RoomRegistry({ G, afkMs: 200 });
  const app = createServer({ engine: G, registry, logger: () => {} });
  const address = await app.listen(0, "127.0.0.1");
  const base = "ws://127.0.0.1:" + address.port + "/ws";
  const WebSocket = require("ws") as typeof import("ws");

  const open = (): Promise<WsClient> =>
    new Promise<WsClient>((resolve, reject) => {
      const client = new WebSocket(base);
      client.once("open", () => resolve(client));
      client.once("error", reject);
    });

  const first = await open();
  const inboxA: InboxRow[] = [];
  first.on("message", (raw) => inboxA.push(JSON.parse(String(raw))));
  first.send(JSON.stringify({ t: "create", nick: "Ana" }));
  await wait(120);
  const joined = inboxA.find((message) => message.t === "joined");
  assert(joined && joined.token, "la sala entrega un token al crear");
  const room = registry.get(joined.code) as StartedRoom;
  room.delays.ai = 4;
  room.delays.trick = 4;

  first.send(JSON.stringify({ t: "start" }));
  await wait(120);
  assert(room.pending && room.pending.seat === 0, "el humano tiene una cuenta atrás al empezar");

  /* A reload or a second tab takes the seat while the countdown is active. */
  const second = await open();
  const inboxB: InboxRow[] = [];
  second.on("message", (raw) => inboxB.push(JSON.parse(String(raw))));
  second.send(JSON.stringify({ t: "hello", code: joined.code, token: joined.token, nick: "Ana" }));
  await wait(40);
  assert(
    inboxB[0] && inboxB[0].t === "joined" && inboxB[0].rejoined,
    "el token devuelve al asiento antes de cualquier estado",
  );
  assert(room.pending && room.pending.seat === 0, "el reencuentro rearma la cuenta atrás");
  assert(room.pending.deadline > Date.now(), "el plazo de la cuenta atrás sigue futuro");

  /* If the returning client never acts, the AI still takes over. */
  await wait(400);
  assert(room.seats[0]!.afk === true, "el asiento que no responde queda ausente");
  assert(room.game.players[0].hand.length < 6, "la IA juega por el asiento ausente");

  first.close();
  second.close();
  await app.close();
}

roomFlow()
  .then(fullHandFlow)
  .then(classicFlow)
  .then(afkFlow)
  .then(crashFlow)
  .then(heartbeatFlow)
  .then(connectionCapFlow)
  .then(rejoinCountdownFlow)
  .then(staticFlow)
  .then(websocketFlow)
  .then(originFlow)
  .then(rateFlow)
  .then(defaultLimitsFlow)
  .then(
    () => {
      console.log("OK · " + assertions + " comprobaciones del servidor online");
      process.exit(0);
    },
    (error) => {
      console.error(error);
      process.exit(1);
    },
  );
