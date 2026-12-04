/* ==========================================================================
   tests/layout.js · Static checks for the page shell
   Usage: node tests/layout.js   (also runs first in `npm test`)
   ==========================================================================
   Markup and stylesheet invariants that no engine test can see: the cascade
   order of css/, the absence of @import and the two score blocks (top bar and
   drawer) never sharing a class.
   ========================================================================== */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

let assertions = 0;
function assert(condition, message) {
  assertions += 1;
  if (!condition) throw new Error("FALLO: " + message);
}

const CSS_ORDER = [
  "css/base.css",
  "css/layout.css",
  "css/table.css",
  "css/panels.css",
  "css/overlays.css",
  "css/responsive.css"
];

const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
assert(links.join(",") === CSS_ORDER.join(","), "las hojas se cargan en orden de cascada");
assert(links[links.length - 1] === "css/responsive.css", "los puntos de ruptura van al final");

for (const link of links) {
  const file = path.join(ROOT, link);
  assert(fs.existsSync(file), "existe " + link);
  const css = fs.readFileSync(file, "utf8");
  assert(!/@import/.test(css), "sin @import en " + link);
}

/** Classes of the first element that matches the opening tag pattern. */
function classesOf(pattern) {
  const match = html.match(pattern);
  return match ? match[1].split(/\s+/).filter(Boolean) : [];
}

const header = classesOf(/<div class="([^"]*)"[^>]*aria-label="Marcador/);
const drawer = classesOf(/<div class="([^"]*)" id="scoreboard"/);

assert(header.length > 0, "el marcador de la cabecera existe");
assert(drawer.length > 0, "el marcador del cajón existe");
assert(drawer.includes("hand-score"), "el marcador del cajón usa su propia clase");
assert(!header.includes("hand-score"), "la cabecera no usa la clase del cajón");
assert(header.every((name) => !drawer.includes(name)),
  "cabecera y cajón no comparten clases: " + header.join(" ") + " / " + drawer.join(" "));

/* The strict CSP forbids inline styles: markup must not carry style attributes
   (runtime animation variables are set through CSSOM, which CSP allows). */
assert(!/\bstyle\s*=\s*["']/i.test(html), "index.html no usa atributos style inline");
for (const name of fs.readdirSync(path.join(ROOT, "src/ui")).filter((file) => file.endsWith(".js"))) {
  const source = fs.readFileSync(path.join(ROOT, "src/ui", name), "utf8");
  assert(!/\bstyle\s*=\s*["']/i.test(source), "sin atributos style inline en src/ui/" + name);
}

console.log("OK · " + assertions + " comprobaciones de maquetación");
