/* ==========================================================================
   server/engine.js · Loads the browser engine inside Node
   ==========================================================================
   The six game modules are IIFEs hanging off window.Guinote. The
   server evaluates them in a `vm` context (same as tests/validation.js) to
   reuse exactly the same rules, AI and dealing as the client.
   ========================================================================== */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const FILES = ["cards.js", "scoring.js", "rules.js", "ai.js", "game.js", "coach.js"];

let cached = null;

/** Returns `Guinote` ready to be used on the server. */
function loadEngine() {
  if (cached) return cached;
  const ctx = { console };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of FILES) {
    const full = path.join(ROOT, "js", file);
    vm.runInContext(fs.readFileSync(full, "utf8"), ctx, { filename: file });
  }
  cached = ctx.Guinote;
  return cached;
}

module.exports = { loadEngine, ROOT };
