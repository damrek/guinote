/* ==========================================================================
   net.js · WebSocket transport for online mode
   ==========================================================================
   It only talks to the server: it sends actions and dispatches incoming messages.
   If the server is not there (file://), `available()` is false and the lobby says so.
   ========================================================================== */
(function (G) {
  "use strict";

  const RETRY_MS = 2000;
  const MAX_RETRIES = 30;

  function socketUrl() {
    if (location.protocol !== "http:" && location.protocol !== "https:") return null;
    return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
  }

  class Net {
    constructor(handlers) {
      this.handlers = handlers || {};
      this.url = socketUrl();
      this.socket = null;
      this.closed = false;
      this.retries = 0;
      this.timer = null;
      this.seat = null;
      this.code = null;
      this.token = null;
    }

    available() {
      return !!this.url;
    }

    emit(type, payload) {
      const handler = this.handlers[type];
      if (handler) handler(payload);
    }

    open() {
      if (!this.url) return false;
      this.closed = false;
      try {
        this.socket = new WebSocket(this.url);
      } catch (error) {
        return false;
      }
      this.socket.addEventListener("open", () => {
        this.retries = 0;
        this.emit("open");
      });
      this.socket.addEventListener("message", (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch (error) {
          return;
        }
        this.emit("message", message);
      });
      this.socket.addEventListener("close", () => {
        this.emit("close");
        if (this.closed) return;
        if (this.retries >= MAX_RETRIES) {
          this.emit("giveup");
          return;
        }
        this.retries += 1;
        this.timer = setTimeout(() => this.open(), RETRY_MS);
      });
      this.socket.addEventListener("error", () => {
        /* the close event schedules the retry */
      });
      return true;
    }

    send(message) {
      if (!this.socket || this.socket.readyState !== 1) return false;
      try {
        this.socket.send(JSON.stringify(message));
        return true;
      } catch (error) {
        return false;
      }
    }

    close() {
      this.closed = true;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.socket) {
        try {
          this.socket.close();
        } catch (error) {
          /* already closed */
        }
      }
      this.socket = null;
      this.seat = null;
      this.code = null;
      this.token = null;
    }
  }

  G.Net = Net;
  G.Net.canConnect = function () {
    return !!socketUrl();
  };
})((window.Guinote = window.Guinote || {}));
