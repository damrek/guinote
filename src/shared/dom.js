/* ==========================================================================
   shared/dom.js · Small helpers used by more than one interface module
   ==========================================================================
   Nothing here touches game state: they are pure functions over strings and
   the document. They load before the modules that use them.
   ========================================================================== */
(function (G) {
  "use strict";

  const byId = (id) => document.getElementById(id);

  /** Names are typed by the user: they are always escaped before painting. */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  G.byId = byId;
  G.escapeHtml = escapeHtml;
})((window.Guinote = window.Guinote || {}));
