/* ==========================================================================
   eslint.config.js · Lint rules for the guiñote code base
   ==========================================================================
   Run with `npm run lint`. Lint only: no formatting rules, because the files
   keep hand-aligned literals and section banners.

   The globals are the architecture: every browser layer is an IIFE over
   `window.Guinote` and the engine runs inside a `vm` on the server, so each
   folder gets exactly the globals it may use. `no-undef` then fails when the
   engine reaches for `document` or `localStorage`, which the server and the
   tests do not have. `src/engine/` stays DOM-free by construction.
   ========================================================================== */
"use strict";

const js = require("@eslint/js");
const globals = require("globals");

/* Language features both the browser and Node 26 understand. */
const ES_GLOBALS = globals.es2026;

/* The `vm` context from tools/load-engine.js: ES globals plus a window. */
const ENGINE_GLOBALS = Object.assign({}, ES_GLOBALS, {
  window: "readonly",
  console: "readonly",
});

/* src/shared/, src/ui/ and src/net/ need the DOM; nothing else does. */
const BROWSER_GLOBALS = Object.assign({}, ES_GLOBALS, globals.browser);

/* server.js, server/, tools/ and tests/ run on Node with CommonJS. */
const NODE_GLOBALS = Object.assign({}, ES_GLOBALS, globals.node);

module.exports = [
  js.configs.recommended,

  /* Defaults for every JavaScript file in the project. */
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
      globals: ES_GLOBALS,
    },
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-var": "error",
      "prefer-const": "error",
      /* Catches here are deliberate: the value is ignored, the flow continues. */
      "no-unused-vars": [
        "error",
        { args: "after-used", argsIgnorePattern: "^_", caughtErrors: "none" },
      ],
    },
  },

  /* Engine: no DOM, no Node. It only knows ES and its `window` namespace. */
  {
    files: ["src/engine/**/*.js"],
    languageOptions: { globals: ENGINE_GLOBALS },
  },

  /* Browser layers: the DOM is available here. */
  {
    files: ["src/shared/**/*.js", "src/net/**/*.js", "src/ui/**/*.js"],
    languageOptions: { globals: BROWSER_GLOBALS },
  },

  /* Node: server, the engine loader, the tests and this config file. */
  {
    files: ["server.js", "server/**/*.js", "tools/**/*.js", "tests/**/*.js", "eslint.config.js"],
    languageOptions: { globals: NODE_GLOBALS },
  },
];
