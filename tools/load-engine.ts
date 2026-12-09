/* ==========================================================================
   tools/load-engine.ts · Loads the browser engine inside Node
   ==========================================================================
   Every engine module is an IIFE hanging off window.Guinote. The server and
   the tests evaluate them in a `vm` context, so all three run exactly the same
   rules, deals and AI. This is the single list of files and their order: a new
   engine module is registered here, in index.html and nowhere else.
   ========================================================================== */
"use strict";

import fs = require("fs");
import path = require("path");
import vm = require("vm");

/* Compiled into dist/tools: the repo root (index.html, css, assets) is two
   levels up, and the compiled engine sits in the sibling dist/src/engine. */
const ROOT = path.join(__dirname, "..", "..");
const ENGINE_DIR = path.join(__dirname, "..", "src", "engine");

/* Dependency order: each IIFE reads its dependencies off G when it loads. */
const ENGINE_FILES = [
  "cards.js",
  "scoring.js",
  "rules.js",
  "ai.js",
  "game.js",
  "match-runner.js",
  "coach.js",
];

/*
 * The sandbox the engine scripts are evaluated in: it plays the browser's
 * `window` (each IIFE boots `window.Guinote`), so it stays an open bag of
 * globals exactly like the vm module expects.
 */
interface EngineContext {
  [key: string]: unknown;
  console: typeof console;
  window?: EngineContext;
  Guinote?: typeof Guinote;
}

let cached: typeof Guinote | null = null;

/** Fresh `window` context, for a caller that needs to load extra files. */
function createContext(): EngineContext {
  const context: EngineContext = { console };
  context.window = context;
  vm.createContext(context);
  return context;
}

/** Returns `Guinote` ready to be used on the server or in a test. */
function loadEngine(): typeof Guinote {
  if (cached) return cached;
  const context = createContext();
  for (const file of ENGINE_FILES) {
    vm.runInContext(fs.readFileSync(path.join(ENGINE_DIR, file), "utf8"), context, {
      filename: file,
    });
  }
  cached = context.Guinote as typeof Guinote;
  return cached;
}

export = { ROOT, ENGINE_DIR, ENGINE_FILES, createContext, loadEngine };
