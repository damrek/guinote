/* ==========================================================================
   ui/ui-boot.ts · Boots the interface once every UI part has loaded
   ==========================================================================
   Loaded last: the class lives in ui/ui.ts and its parts add the turn loop and
   the online bridge to the prototype. Booting after them keeps that order true
   even when the document already finished parsing.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  function boot() {
    const ui = new G.UI();
    G.app = ui;
    ui.boot();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
