/* ==========================================================================
   server/engine.js · Carga el motor del navegador dentro de Node
   ==========================================================================
   Los seis módulos del juego son IIFE que cuelgan de window.Guinote. El
   servidor los evalúa en un contexto `vm` (igual que tests/validation.js) para
   reutilizar exactamente las mismas reglas, la IA y el reparto que el cliente.
   ========================================================================== */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const FILES = ["cards.js", "scoring.js", "rules.js", "ai.js", "game.js", "coach.js"];

let cached = null;

/** Devuelve `Guinote` listo para usarse en el servidor. */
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
