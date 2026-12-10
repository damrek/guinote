/* ==========================================================================
   tests/ui.js · Smoke test of the table in a real headless Chrome
   Usage: npm run test:ui   (needs npm install and Chrome/Chromium)
   ==========================================================================
   The engine and server suites cannot see the browser layer. This test boots
   the real page through the DevTools protocol with a throwaway profile and
   checks the wiring that breaks silently: card buttons, the options sheet and
   its focus trap, persisted options, a played card, an AI turn and a clean
   console.

   Set CHROME_PATH when the binary is not in a known location. Chrome runs
   with its own HOME and TMPDIR so it leaves nothing in the real ones, and the
   whole sandbox is removed after the browser exits, even on failure.
   ========================================================================== */
"use strict";

const { execFileSync, spawn } = require("child_process") as typeof import("child_process");
import fs = require("fs");
import os = require("os");
import path = require("path");
import WsClient = require("ws");
const { loadEngine } = require("../tools/load-engine") as typeof import("../tools/load-engine");
const { createServer } = require("../server.js") as typeof import("../server");

const G = loadEngine();
const WAIT = 10 * 1000;
const WATCHDOG = 45 * 1000;

let assertions = 0;
function assert(condition: unknown, message: string): asserts condition {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One DevTools protocol event as buffered by the smoke test. */
interface CdpEvent {
  method: string;
  params?: {
    exceptionDetails?: { exception?: { description?: string }; text?: string };
    type?: string;
    args?: { value?: unknown; description?: string }[];
  };
}

/** The result of one DevTools command. */
interface CdpResult {
  exceptionDetails?: { exception?: { description?: string }; text?: string };
  result?: { value?: unknown };
}

/** Minimal CDP client handed to the page helpers. */
interface Cdp {
  send(method: string, params?: object): Promise<CdpResult>;
  events: CdpEvent[];
  close(): void;
}

/** One frame from the second human's real WebSocket. */
interface GuestMessage {
  t: string;
  seat?: number;
  view?: Guinote.OnlineView;
  [key: string]: unknown;
}

/** Polls `check` until it returns a truthy value or the deadline passes. */
async function waitFor(
  check: () => unknown | Promise<unknown>,
  message: string | (() => string),
  timeout: number = WAIT,
): Promise<unknown> {
  const deadline = Date.now() + timeout;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = (error as Error).message;
    }
    await wait(100);
  }
  const text = typeof message === "function" ? message() : message;
  throw new Error("Tiempo agotado: " + text + (last ? " · " + last : ""));
}

/** First Chrome/Chromium found on this machine. */
function findChrome(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "/opt/google/chrome/chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean) as string[];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      const found = execFileSync("which", [name], { encoding: "utf8" }).trim();
      if (found) return found;
    } catch (error) {
      /* not on PATH */
    }
  }
  throw new Error("No encuentro Chrome/Chromium. Define CHROME_PATH.");
}

/** Minimal DevTools client over a WebSocket. */
function connectCdp(url: string): Cdp {
  const socket = new WsClient(url);
  const pending = new Map<
    number,
    { resolve: (value: CdpResult) => void; reject: (reason?: unknown) => void }
  >();
  const events: CdpEvent[] = [];
  let nextId = 1;

  const ready = new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });

  socket.on("message", (raw) => {
    let message: CdpEvent & { id?: number; error?: { message: string }; result?: CdpResult };
    try {
      message = JSON.parse(String(raw));
    } catch (error) {
      return;
    }
    if (message.id && pending.has(message.id)) {
      const callbacks = pending.get(message.id)!;
      pending.delete(message.id);
      if (message.error) callbacks.reject(new Error(message.error.message));
      else callbacks.resolve(message.result!);
      return;
    }
    if (message.method) events.push(message);
  });

  async function send(method: string, params: object = {}): Promise<CdpResult> {
    await ready;
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  return { send, events, close: () => socket.close() };
}

/** Runs an expression in the page and returns its JSON value. */
async function evaluate<T = unknown>(cdp: Cdp, expression: string): Promise<T> {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    const details = result.exceptionDetails;
    throw new Error(
      "Error en la página: " +
        ((details.exception && details.exception.description) || details.text),
    );
  }
  return result.result!.value as T;
}

/** Sends one real key press to the page. */
async function pressKey(
  cdp: Cdp,
  key: string,
  code: string,
  keyCode: number,
  modifiers = 0,
): Promise<void> {
  const base = {
    key,
    code,
    windowsVirtualKeyCode: keyCode,
    nativeVirtualKeyCode: keyCode,
    modifiers,
  };
  await cdp.send("Input.dispatchKeyEvent", { ...base, type: "keyDown" });
  await cdp.send("Input.dispatchKeyEvent", { ...base, type: "keyUp" });
}

/** A second human for the online flow: a real WebSocket, not a browser tab. */
function playerSocket(url: string) {
  const socket = new WsClient(url);
  const messages: GuestMessage[] = [];
  socket.on("message", (raw) => {
    try {
      messages.push(JSON.parse(String(raw)));
    } catch (error) {
      /* ignore malformed frames */
    }
  });
  const ready = new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  return {
    messages,
    ready,
    send: (message: GuestMessage) => socket.send(JSON.stringify(message)),
    close: () => socket.close(),
  };
}

/** Kills Chrome and waits for it to exit before the profile is removed. */
function stopChrome(chrome: import("child_process").ChildProcess | null): Promise<void> {
  return new Promise<void>((resolve) => {
    if (!chrome || chrome.exitCode !== null) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 2000);
    chrome.once("exit", finish);
    try {
      chrome.kill("SIGKILL");
    } catch (error) {
      finish();
    }
  });
}

/** One page target published by Chrome's DevTools endpoint. */
interface TargetInfo {
  type: string;
  webSocketDebuggerUrl: string;
}

async function main() {
  const chromePath = findChrome();
  const app = createServer({ engine: G, logger: () => {} });
  let cdp: Cdp | null = null;
  let chrome: import("child_process").ChildProcess | null = null;
  let chromeFd: number | null = null;
  let sandbox: string | null = null;
  let watchdog: NodeJS.Timeout | null = null;

  /* One private root holds the profile, HOME and TMPDIR. It is removed only
     after Chrome exits, so a surviving child cannot recreate the skeleton. */
  const cleanup = async () => {
    if (watchdog) clearTimeout(watchdog);
    if (cdp) cdp.close();
    if (chrome) {
      await stopChrome(chrome);
      await wait(300);
      chrome = null;
    }
    if (chromeFd !== null) {
      try {
        fs.closeSync(chromeFd);
      } catch (error) {
        /* already closed */
      }
      chromeFd = null;
    }
    if (sandbox && fs.existsSync(sandbox)) {
      fs.rmSync(sandbox, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      if (fs.existsSync(sandbox)) {
        console.error("FALLO: el perfil de Chrome no se eliminó");
        process.exitCode = 1;
      }
    }
    await app.close().catch(() => {});
  };

  try {
    const address = await app.listen(0, "127.0.0.1");
    const url = "http://127.0.0.1:" + address.port + "/";

    sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "guinote-ui-"));
    const profile = path.join(sandbox, "profile");
    const home = path.join(sandbox, "home");
    const tmp = path.join(sandbox, "tmp");
    for (const dir of [profile, home, tmp]) fs.mkdirSync(dir, { recursive: true });

    let chromeVersion = "desconocida";
    try {
      chromeVersion = execFileSync(chromePath, ["--version"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    } catch (error) {
      /* some wrappers do not answer --version; the path still goes in the error */
    }
    const chromeLog = path.join(sandbox, "chrome.log");
    chromeFd = fs.openSync(chromeLog, "w");
    const chromeInfo = () => {
      let output = "";
      try {
        output = fs.readFileSync(chromeLog, "utf8").trim().split("\n").slice(-8).join(" | ");
      } catch (error) {
        /* no output yet */
      }
      return chromePath + " (" + chromeVersion + ")" + (output ? " · salida: " + output : "");
    };

    chrome = spawn(
      chromePath,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--remote-debugging-port=0",
        "--user-data-dir=" + profile,
        ...(process.env.CI ? ["--no-sandbox", "--disable-dev-shm-usage"] : []),
        "about:blank",
      ],
      {
        stdio: ["ignore", chromeFd, chromeFd],
        env: {
          ...process.env,
          HOME: home,
          TMPDIR: tmp,
          XDG_CONFIG_HOME: path.join(home, ".config"),
          XDG_CACHE_HOME: path.join(home, ".cache"),
        },
      },
    );

    watchdog = setTimeout(() => {
      console.error("FALLO: la prueba de interfaz superó " + WATCHDOG / 1000 + " s.");
      cleanup()
        .catch(() => {})
        .finally(() => process.exit(1));
    }, WATCHDOG);

    /* Chrome publishes the chosen debugging port in the profile. */
    const portFile = path.join(profile, "DevToolsActivePort");
    const port = await waitFor(
      () => {
        if (chrome!.exitCode !== null || chrome!.signalCode !== null) {
          throw new Error("Chrome terminó antes de publicar el puerto: " + chromeInfo());
        }
        if (!fs.existsSync(portFile)) return false;
        const lines = fs.readFileSync(portFile, "utf8").split("\n");
        return lines.length > 1 && Number(lines[0]) > 0 ? Number(lines[0]) : false;
      },
      () => "Chrome no publica DevToolsActivePort · " + chromeInfo(),
    );

    let page: TargetInfo | null | undefined = null;
    await waitFor(async () => {
      const targets: TargetInfo[] = await (
        await fetch("http://127.0.0.1:" + port + "/json/list")
      ).json();
      page = targets.find((target) => target.type === "page");
      return !!page;
    }, "Chrome no abre una pestaña");

    cdp = connectCdp(page!.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    const loads = () =>
      cdp!.events.filter((event) => event.method === "Page.loadEventFired").length;
    let loaded = loads();
    await cdp.send("Page.navigate", { url });
    await waitFor(() => loads() > loaded, "la página no carga");

    const booted = "document.readyState === 'complete' && !!(window.Guinote && window.Guinote.app)";
    await waitFor(() => evaluate(cdp!, booted), "la página no arranca");

    /* Boot: a real hand of six keyboard-reachable cards. */
    const hand = await evaluate(
      cdp!,
      "document.querySelectorAll('#humanHand button[data-card-id]').length",
    );
    assert(hand === 6, "la mano arranca con 6 cartas");
    const labelled = await evaluate(
      cdp!,
      "Array.from(document.querySelectorAll('#humanHand button[data-card-id]')).every((b) => b.getAttribute('aria-label'))",
    );
    assert(labelled, "cada carta tiene aria-label");
    const phase = await evaluate(cdp!, "window.Guinote.app.game.phase");
    assert(phase === "playing", "la partida arranca en fase playing");
    const cardRadius = await evaluate(
      cdp!,
      "getComputedStyle(document.querySelector('#humanHand .card')).borderRadius",
    );
    assert(cardRadius && cardRadius !== "0px", "la hoja de estilos se aplica bajo la CSP estricta");

    /* The header counts piedras; the hand points live in their own chip. */
    const score = await evaluate<{
      matchUs: string;
      matchThem: string;
      handUs: string;
      handThem: string;
      target: string;
    }>(
      cdp!,
      "(() => { const app = window.Guinote.app; const g = app.game;" +
        " const before = { stones: g.stones, points: g.handPoints };" +
        " g.stones = [2, 1]; g.handPoints = [18, 7]; app.renderer.renderScore(g);" +
        " const out = {" +
        " matchUs: document.getElementById('matchUs').textContent," +
        " matchThem: document.getElementById('matchThem').textContent," +
        " handUs: document.getElementById('handUs').textContent," +
        " handThem: document.getElementById('handThem').textContent," +
        " target: document.getElementById('stonesTarget').textContent };" +
        " g.stones = before.stones; g.handPoints = before.points; app.renderer.renderScore(g);" +
        " return out; })()",
    );
    assert(
      score.matchUs === "2" && score.matchThem === "1",
      "el marcador de la cabecera cuenta piedras",
    );
    assert(score.handUs === "18" && score.handThem === "7", "los puntos de la mano van aparte");
    assert(score.target.includes("5"), "el objetivo de piedras se pinta");

    /* Options overlay: opens, moves focus in, changes the text size. */
    await evaluate(
      cdp!,
      "document.getElementById('btnOptions').focus(); document.getElementById('btnOptions').click()",
    );
    await waitFor(
      () => evaluate(cdp!, "document.getElementById('overlayOptions').classList.contains('open')"),
      "no se abre el diálogo de opciones",
    );
    await waitFor(
      () =>
        evaluate(cdp!, "document.getElementById('optionsModal').contains(document.activeElement)"),
      "el foco no entra en el diálogo de opciones",
      2000,
    );
    const focusInside = await evaluate(
      cdp!,
      "document.getElementById('optionsModal').contains(document.activeElement)",
    );
    assert(focusInside, "el foco entra en el diálogo de opciones");
    await evaluate(
      cdp!,
      "document.querySelector('#fontSizeOptions [data-size=\"grande\"]').click()",
    );
    const font = await evaluate(cdp!, "document.documentElement.dataset.fontSize");
    assert(font === "grande", "el tamaño de texto se aplica al documento");

    /* Sound preferences: the pane gains a volume slider and a test button. */
    const hasVolume = await evaluate(cdp!, "!!document.getElementById('optVolume')");
    assert(hasVolume, "las opciones tienen un control de volumen");
    const defaultVolume = await evaluate(cdp!, "document.getElementById('optVolume').value");
    assert(defaultVolume === "70", "el volumen por defecto es 70");
    await evaluate(
      cdp!,
      "(() => { const s = document.getElementById('optVolume');" +
        " s.value = '42';" +
        " s.dispatchEvent(new Event('input', { bubbles: true }));" +
        " s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()",
    );
    const volumeLabel = await evaluate(
      cdp!,
      "document.getElementById('optVolumeLabel').textContent.trim()",
    );
    assert(volumeLabel === "42 %", "la etiqueta del volumen sigue al control");
    const storedVolume = await evaluate(
      cdp!,
      "(JSON.parse(window.localStorage.getItem('guinote.options') || '{}').soundVolume)",
    );
    assert(storedVolume === 42, "el volumen se guarda en guinote.options");
    assert(
      await evaluate(cdp!, "!!document.getElementById('btnOptionsProbar')"),
      "existe el botón «Probar sonido»",
    );

    /* Focus trap: Tab from the last control wraps to the first, Shift+Tab back. */
    const focusables =
      "Array.from(document.querySelectorAll(" +
      "'#optionsModal button:not([disabled]), #optionsModal a[href], #optionsModal input, " +
      '#optionsModal select, #optionsModal textarea, #optionsModal [tabindex]:not([tabindex="-1"])\'' +
      ")).filter((el) => el.getClientRects().length > 0)";
    const total = await evaluate<number>(cdp!, "(" + focusables + ").length");
    assert(total > 2, "el diálogo tiene varios controles enfocables");
    await evaluate(cdp!, "(" + focusables + ")[" + (total - 1) + "].focus()");
    await pressKey(cdp, "Tab", "Tab", 9);
    const wrapped = await evaluate(cdp!, "(" + focusables + ")[0] === document.activeElement");
    assert(wrapped, "Tab en el último control vuelve al primero");
    await evaluate(cdp!, "(" + focusables + ")[0].focus()");
    await pressKey(cdp, "Tab", "Tab", 9, 8);
    const reversed = await evaluate(
      cdp!,
      "(" + focusables + ")[" + (total - 1) + "] === document.activeElement",
    );
    assert(reversed, "Shift+Tab en el primer control vuelve al último");

    /* Escape closes the sheet and returns focus to the button that opened it. */
    await pressKey(cdp, "Escape", "Escape", 27);
    await waitFor(
      () => evaluate(cdp!, "!document.getElementById('overlayOptions').classList.contains('open')"),
      "Escape no cierra las opciones",
    );
    const returned = await evaluate(cdp!, "document.activeElement.id");
    assert(returned === "btnOptions", "el foco vuelve al botón de opciones");

    /* Reload: the option survives and the table boots again. */
    loaded = loads();
    await cdp.send("Page.reload", { ignoreCache: false });
    await waitFor(() => loads() > loaded, "la página no recarga");
    await waitFor(() => evaluate(cdp!, booted), "la página no rearranca tras recargar");
    const persisted = await evaluate(cdp!, "document.documentElement.dataset.fontSize");
    assert(persisted === "grande", "el tamaño de texto persiste al recargar");
    const reloadedHand = await evaluate(
      cdp!,
      "document.querySelectorAll('#humanHand button[data-card-id]').length",
    );
    assert(reloadedHand === 6, "la mano vuelve con 6 cartas tras recargar");
    const persistedVolume = await evaluate(cdp!, "document.getElementById('optVolume').value");
    assert(persistedVolume === "42", "el volumen persiste al recargar");

    /* Quick volume from the top bar: the popover shares the pane's volume. */
    assert(
      await evaluate(cdp!, "!!document.getElementById('btnTopSound')"),
      "la barra superior tiene botón de sonido",
    );
    await evaluate(cdp!, "document.getElementById('btnTopSound').click()");
    await waitFor(
      () => evaluate(cdp!, "document.getElementById('soundPop').classList.contains('open')"),
      "no se abre el control de volumen de la barra",
    );
    await evaluate(
      cdp!,
      "(() => { const s = document.getElementById('popVolume');" +
        " s.value = '10';" +
        " s.dispatchEvent(new Event('input', { bubbles: true }));" +
        " s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()",
    );
    const paneSynced = await evaluate(cdp!, "document.getElementById('optVolume').value");
    assert(paneSynced === "10", "el popover y el panel comparten el volumen");
    const storedAgain = await evaluate(
      cdp!,
      "(JSON.parse(window.localStorage.getItem('guinote.options') || '{}').soundVolume)",
    );
    assert(storedAgain === 10, "el volumen del popover se guarda");
    /* Sound starts off (frozen default), so the toggle begins as «Activar». */
    const initialMuteLabel = await evaluate(
      cdp!,
      "document.getElementById('popMuteLabel').textContent.trim()",
    );
    assert(initialMuteLabel === "Activar", "el control arranca en «Activar» con el sonido apagado");
    await evaluate(cdp!, "document.getElementById('popMute').click()");
    const activated = await evaluate(
      cdp!,
      "(JSON.parse(window.localStorage.getItem('guinote.options') || '{}').sound)",
    );
    assert(activated === true, "pulsar «Activar» enciende el sonido y se guarda");
    const labelAfterOn = await evaluate(
      cdp!,
      "document.getElementById('popMuteLabel').textContent.trim()",
    );
    assert(labelAfterOn === "Silenciar", "el botón pasa a «Silenciar»");
    await evaluate(cdp!, "document.getElementById('popMute').click()");
    const muted = await evaluate(
      cdp!,
      "(JSON.parse(window.localStorage.getItem('guinote.options') || '{}').sound)",
    );
    assert(muted === false, "silenciar apaga el sonido y se guarda");
    const muteLabel = await evaluate(
      cdp!,
      "document.getElementById('popMuteLabel').textContent.trim()",
    );
    assert(muteLabel === "Activar", "el botón de silencio ofrece reactivar");
    await evaluate(cdp!, "document.getElementById('popMute').click()");
    const unmuted = await evaluate(
      cdp!,
      "(JSON.parse(window.localStorage.getItem('guinote.options') || '{}').sound)",
    );
    assert(unmuted === true, "volver a pulsar reactiva el sonido");
    await evaluate(cdp!, "document.getElementById('btnTopSound').click()");
    await waitFor(
      () => evaluate(cdp!, "!document.getElementById('soundPop').classList.contains('open')"),
      "no se cierra el control de volumen",
    );

    /* Play the first card: it is visible, leaves the hand and reaches the trick. */
    const clickable = await evaluate(
      cdp!,
      "(() => { const b = document.querySelector('#humanHand button[data-card-id]');" +
        " return !!b && b.getClientRects().length > 0 && getComputedStyle(b).pointerEvents !== 'none'; })()",
    );
    assert(clickable, "la carta de la mano es visible y pulsable");
    const cardId = await evaluate(
      cdp!,
      "document.querySelector('#humanHand button[data-card-id]').dataset.cardId",
    );
    await evaluate(cdp!, "document.querySelector('#humanHand button[data-card-id]').click()");
    await waitFor(
      () =>
        evaluate(cdp!, "document.querySelectorAll('#humanHand button[data-card-id]').length === 5"),
      "la carta jugada no sale de la mano",
    );
    const inTrick = await evaluate(
      cdp!,
      "!!document.querySelector('#trickArea [data-card-id=\"" + cardId + "\"]')",
    );
    assert(inTrick, "la carta jugada aparece en la baza");

    /* Let the first AI turn run before checking the console. The slot count is
       one per played card; the card inside it repeats the same data-card-id. */
    await waitFor(
      () => evaluate(cdp!, "document.querySelectorAll('#trickArea .trick-slot').length >= 2"),
      "la IA no juega tras la carta humana",
      5000,
    );

    /* Online: create a room, a second human joins, both play, reload rejoins. */
    await evaluate(cdp!, "document.getElementById('btnOnline').click()");
    await waitFor(
      () => evaluate(cdp!, "document.getElementById('overlayLobby').classList.contains('open')"),
      "no se abre la sala de espera",
    );
    await evaluate(cdp!, "document.getElementById('lobbyCreate').click()");
    await waitFor(
      () => evaluate(cdp!, "!!(window.Guinote.app.lobby && window.Guinote.app.lobby.code)"),
      "no se crea la sala",
    );
    const roomCode = await evaluate<string>(cdp!, "window.Guinote.app.lobby.code");
    assert(/^[A-Z2-9]{5}$/.test(roomCode), "la sala tiene un código de cinco caracteres");
    const urlKeepsRoom = await evaluate(
      cdp!,
      "location.search.indexOf('sala=' + window.Guinote.app.lobby.code) >= 0",
    );
    assert(urlKeepsRoom, "la URL recuerda la sala para poder recargar");

    const guest = playerSocket("ws://127.0.0.1:" + address.port + "/ws");
    await guest.ready;
    guest.send({ t: "hello", code: roomCode, nick: "Beto" });
    await waitFor(
      () => guest.messages.some((message) => message.t === "joined" && message.seat === 1),
      "el segundo humano no entra",
    );

    await evaluate(cdp!, "document.getElementById('lobbyStartBtn').click()");
    await waitFor(
      () =>
        evaluate(
          cdp!,
          "window.Guinote.app.mode === 'online' && window.Guinote.app.game.phase === 'playing'",
        ),
      "la partida online no arranca",
      8000,
    );
    await waitFor(
      () =>
        evaluate(cdp!, "document.querySelectorAll('#humanHand button[data-card-id]').length === 6"),
      "la mesa online no reparte seis cartas",
    );

    const foreignHand = await evaluate(
      cdp!,
      "window.Guinote.app.game.players[1].hand.every((card) => card === null)",
    );
    assert(foreignHand, "el navegador no recibe la mano del invitado");
    const guestName = await evaluate(cdp!, "window.Guinote.app.game.players[1].name");
    assert(guestName === "Beto", "el invitado conserva su nombre en la mesa");

    await waitFor(
      () => evaluate(cdp!, "window.Guinote.app.game.turn === 0"),
      "el anfitrión no recibe su turno",
      8000,
    );
    await evaluate(cdp!, "document.querySelector('#humanHand button[data-card-id]').click()");
    await waitFor(
      () => evaluate(cdp!, "window.Guinote.app.game.players[0].hand.length === 5"),
      "la jugada del anfitrión no llega al servidor",
    );

    const guestTurn = await waitFor(
      () => {
        const state = guest.messages.filter((message) => message.t === "state").pop();
        return state && state.view!.turn === 0 ? state.view : false;
      },
      "el invitado no recibe su turno",
      8000,
    );
    const guestGame = G.Game.fromView(guestTurn as Guinote.ViewState)!;
    const guestCard = G.Rules.legalCards(guestGame, guestGame.players[0])[0];
    guest.send({ t: "play", card: guestCard.id });
    await waitFor(
      () =>
        evaluate(
          cdp!,
          "window.Guinote.app.game.players[1].hand.length === 5 || window.Guinote.app.game.trick.length >= 2",
        ),
      "la jugada del invitado no llega al navegador",
      8000,
    );

    loaded = loads();
    await cdp.send("Page.reload", { ignoreCache: false });
    await waitFor(() => loads() > loaded, "la página no recarga en online");
    await waitFor(() => evaluate(cdp!, booted), "la página no rearranca en online");
    await waitFor(
      () => evaluate(cdp!, "window.Guinote.app.mode === 'online'"),
      "la recarga no vuelve a la mesa online",
      8000,
    );
    const sameSeat = await evaluate(cdp!, "window.Guinote.app.lobby.seat === 0");
    assert(sameSeat, "la recarga recupera el mismo asiento");
    const keptRoom = await evaluate(
      cdp!,
      "location.search.indexOf('sala=' + window.Guinote.app.lobby.code) >= 0",
    );
    assert(keptRoom, "la URL sigue llevando la sala tras recargar");
    guest.close();

    /* Retry exhaustion: reopening Online must still be able to create a room. */
    const previousCode = await evaluate(cdp!, "window.Guinote.app.lobby.code");
    await evaluate(
      cdp!,
      `(function () {
      const net = window.Guinote.app.lobby.net;
      net.retries = 30;
      net.socket.close();
      return true;
    })()`,
    );
    await waitFor(
      () => evaluate(cdp!, "window.Guinote.app.lobby.net === null"),
      "el agotamiento de reintentos no reinicia el transporte",
    );
    await evaluate(cdp!, "document.getElementById('btnOnline').click()");
    await evaluate(cdp!, "document.getElementById('lobbyCreate').click()");
    await waitFor(
      () =>
        evaluate(
          cdp!,
          "window.Guinote.app.lobby.code && window.Guinote.app.lobby.code !== '" +
            previousCode +
            "'",
        ),
      "no se puede crear sala tras agotar reintentos",
    );
    await waitFor(
      () =>
        evaluate(
          cdp!,
          "!!(window.Guinote.app.lobby.net && window.Guinote.app.lobby.net.socket && window.Guinote.app.lobby.net.socket.readyState === 1)",
        ),
      "la sala no vuelve a conectar tras agotar reintentos",
    );

    /* No uncaught exception or console.error in the whole run. */
    const exceptions = cdp.events.filter((event) => event.method === "Runtime.exceptionThrown");
    const firstException = exceptions[0] && exceptions[0].params!.exceptionDetails;
    const exceptionText = firstException
      ? (firstException.exception && firstException.exception.description) ||
        firstException.text ||
        ""
      : "";
    assert(
      exceptions.length === 0,
      "sin excepciones en la página" + (exceptionText ? ": " + exceptionText.split("\n")[0] : ""),
    );
    const consoleErrors = cdp.events.filter(
      (event) => event.method === "Runtime.consoleAPICalled" && event.params!.type === "error",
    );
    const firstConsole = consoleErrors[0] && consoleErrors[0].params!.args;
    const consoleText =
      firstConsole && firstConsole[0]
        ? firstConsole[0].value || firstConsole[0].description || ""
        : "";
    assert(
      consoleErrors.length === 0,
      "sin console.error en la página" +
        (consoleText ? ": " + String(consoleText).split("\n")[0] : ""),
    );

    console.log("OK · " + assertions + " comprobaciones de interfaz");
  } finally {
    await cleanup();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
