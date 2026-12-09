/* ==========================================================================
   shared/dom.ts · Small helpers used by more than one interface module
   ==========================================================================
   Nothing here touches game state: they are pure functions over strings and
   the document. They load before the modules that use them.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const byId = (id: string): HTMLElement | null => document.getElementById(id);

  /** Names are typed by the user: they are always escaped before painting. */
  function escapeHtml(value: unknown): string {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  G.byId = byId;
  G.escapeHtml = escapeHtml;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
