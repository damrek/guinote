/* ==========================================================================
   tests/layout.js · Static checks for the page shell
   Usage: npm test   (runs first; compiled into dist/tests)
   ==========================================================================
   Markup and stylesheet invariants that no engine test can see: the cascade
   order of css/, the absence of @import and the two score blocks (top bar and
   drawer) never sharing a class.
   ========================================================================== */
"use strict";

import fs = require("fs");
import path = require("path");

/* Compiled into dist/tests: the repo root this suite reads (index.html, css,
   src/ui) is two levels up from the built file. */
const ROOT = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

let assertions = 0;
function assert(condition: unknown, message: string): asserts condition {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

const CSS_ORDER = [
  "css/base.css",
  "css/layout.css",
  "css/table.css",
  "css/panels.css",
  "css/overlays.css",
  "css/responsive.css",
];

const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
assert(links.join(",") === CSS_ORDER.join(","), "las hojas se cargan en orden de cascada");
assert(links[links.length - 1] === "css/responsive.css", "los puntos de ruptura van al final");

for (const link of links) {
  const file = path.join(ROOT, link);
  assert(fs.existsSync(file), "existe " + link);
  const css = fs.readFileSync(file, "utf8");
  assert(!/@import/.test(css), "sin @import en " + link);
  /* S1: labels never drop below 9px, decorative micro-labels included. */
  for (const size of css.matchAll(/font-size:calc\(\s*([\d.]+)px/g)) {
    assert(Number(size[1]) >= 9, link + " no baja de 9px: " + size[0]);
  }
}

/** Classes of the first element that matches the opening tag pattern. */
function classesOf(pattern: RegExp): string[] {
  const match = html.match(pattern);
  return match ? match[1].split(/\s+/).filter(Boolean) : [];
}

const header = classesOf(/<div class="([^"]*)"[^>]*aria-label="Marcador/);
const drawer = classesOf(/<div class="([^"]*)" id="scoreboard"/);

assert(header.length > 0, "el marcador de la cabecera existe");
assert(drawer.length > 0, "el marcador del cajón existe");
assert(drawer.includes("hand-score"), "el marcador del cajón usa su propia clase");
assert(!header.includes("hand-score"), "la cabecera no usa la clase del cajón");
assert(
  header.every((name) => !drawer.includes(name)),
  "cabecera y cajón no comparten clases: " + header.join(" ") + " / " + drawer.join(" "),
);

/* The hero of each header row is the live hand score: five stones, then the
   quiet piedras count, then the hand points. The foot only carries the target,
   so the hand points are never duplicated below the rows. */
function row(className: string): string {
  const match = html.match(
    new RegExp('<div class="score-row ' + className + '">([\\s\\S]*?)</div>'),
  );
  return match ? match[1] : "";
}
function ordered(source: string, ids: string[]): boolean {
  const positions = ids.map((id) => source.indexOf('id="' + id + '"'));
  return positions.every(
    (position, index) => position >= 0 && (index === 0 || positions[index - 1] < position),
  );
}
const usRow = row("us");
const themRow = row("them");
assert(
  ordered(usRow, ["stonesUs", "matchUs", "handUs"]),
  "la fila de «Nosotros» ordena piedras, contador y puntos de mano",
);
assert(
  ordered(themRow, ["stonesThem", "matchThem", "handThem"]),
  "la fila de «Rivales» ordena piedras, contador y puntos de mano",
);

const footMatch = html.match(/<div class="score-foot">([\s\S]*?)<\/div>/);
const foot = footMatch ? footMatch[1] : "";
assert(foot.includes('id="stonesTarget"'), "el objetivo de piedras vive en el pie del marcador");
assert(
  !foot.includes('id="handUs"') && !foot.includes('id="handThem"'),
  "los puntos de mano no se repiten en el pie del marcador",
);

/* The strict CSP forbids inline styles: markup must not carry style attributes
   (runtime animation variables are set through CSSOM, which CSP allows). */
assert(!/\bstyle\s*=\s*["']/i.test(html), "index.html no usa atributos style inline");
for (const name of fs
  .readdirSync(path.join(ROOT, "src/ui"))
  .filter((file) => file.endsWith(".ts"))) {
  const source = fs.readFileSync(path.join(ROOT, "src/ui", name), "utf8");
  assert(!/\bstyle\s*=\s*["']/i.test(source), "sin atributos style inline en src/ui/" + name);
}

/* The browser files are classic scripts loaded by <script src>: one `import`
   would make tsc emit CommonJS, and the page would die on `exports is not
   defined`. Only the real page would notice, so the rule is pinned here. */
const MODULE_SYNTAX = /^\s*(?:import|export)\b/m;
for (const dir of ["src/engine", "src/shared", "src/net", "src/ui"]) {
  for (const name of fs.readdirSync(path.join(ROOT, dir)).filter((file) => file.endsWith(".ts"))) {
    const source = fs.readFileSync(path.join(ROOT, dir, name), "utf8");
    assert(!MODULE_SYNTAX.test(source), "sin módulos ES en " + dir + "/" + name);
  }
}

/* The sources are `.ts`; only compiled paths under dist/ keep `.js`. The docs
   are part of the contract here, so a stale name fails like any invariant. */
const STALE_SOURCE_JS =
  /(?<!dist\/)(?:tests\/[\w-]+|tools\/load-engine|server\/[\w-]+|src\/[\w/-]+|ui\/[\w-]+)\.js\b/;
for (const doc of [
  "docs/agents/architecture.md",
  "docs/agents/engine-contracts.md",
  "docs/deploy.md",
  "MEMORY.md",
]) {
  const offending = fs
    .readFileSync(path.join(ROOT, doc), "utf8")
    .split("\n")
    .find((line) => STALE_SOURCE_JS.test(line));
  assert(
    !offending,
    "sin .js de fuentes .ts en " + doc + (offending ? ": " + offending.trim() : ""),
  );
}

console.log("OK · " + assertions + " comprobaciones de maquetación");
