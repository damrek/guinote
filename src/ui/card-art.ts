/* ==========================================================================
   ui/card-art.ts · HTML for cards, suit symbols and stone counters
   ==========================================================================
   Pure string builders: no game state, no DOM reads. The renderer and any
   other interface module paint the same markup through them.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  function suitIcon(suit: Guinote.Suit | null, extraClass?: string): string {
    return (
      '<svg class="' +
      (extraClass || "") +
      '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<use href="#sym-' +
      suit +
      '"></use></svg>'
    );
  }

  /* Real deck: every card is a crop of assets/cards/<suit>-<rank>.png. */
  function cardFaceHTML(card: Guinote.Card): string {
    return (
      '<div class="card-skin">' +
      '<img class="card-img" src="assets/cards/' +
      card.id +
      '.png" width="208" height="319"' +
      ' alt="" draggable="false">' +
      "</div>"
    );
  }

  function cardHTML(card: Guinote.Card, options?: Guinote.CardArtOptions): string {
    const opts = options || {};
    const classes = ["card", "suit-" + card.suit];
    if (opts.mini) classes.push("mini");
    if (opts.extraClass) classes.push(opts.extraClass);
    return (
      '<div class="' +
      classes.join(" ") +
      '"' +
      (opts.attrs ? " " + opts.attrs : "") +
      ' aria-label="' +
      card.fullName +
      '">' +
      cardFaceHTML(card) +
      "</div>"
    );
  }

  function cardBackHTML(extraClass?: string): string {
    return (
      '<div class="card card-back' +
      (extraClass ? " " + extraClass : "") +
      '" aria-hidden="true">' +
      '<img class="card-img" src="assets/cards/back.png" width="208" height="319"' +
      ' alt="" draggable="false">' +
      "</div>"
    );
  }

  function chipHTML(card: Guinote.Card): string {
    return (
      '<span class="chip suit-' +
      card.suit +
      '" title="' +
      card.fullName +
      '">' +
      card.label +
      suitIcon(card.suit) +
      "</span>"
    );
  }

  function stonesHTML(count: number, total?: number): string {
    const n = total || 5;
    let html = "";
    for (let i = 0; i < n; i++) {
      html += '<span class="stone' + (i < count ? " on" : "") + '"></span>';
    }
    return html;
  }

  /** Paints the stones and announces them: color alone does not convey the score. */
  function setStones(el: HTMLElement | null, count: number, total?: number): void {
    if (!el) return;
    const n = total || 5;
    el.innerHTML = stonesHTML(count, n);
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", count + " de " + n + " piedras");
  }

  G.CardArt = {
    suitIcon,
    cardFaceHTML,
    cardHTML,
    cardBackHTML,
    chipHTML,
    stonesHTML,
    setStones,
  };
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
