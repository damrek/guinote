/* ==========================================================================
   ui/sheet.ts · Windows with a side rail (rules, options and room)
   ==========================================================================
   On desktop the rail switches panes; on narrow screens the panes fold as an
   accordion, so the same state serves both. A sheet always shows exactly one
   pane and clicking the open section never collapses it.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const SHEET_MOBILE = "(max-width: 760px)";

  function sheetMobile(): boolean {
    return window.matchMedia(SHEET_MOBILE).matches;
  }

  function defaultSheetPane(root: HTMLElement): string | null | undefined {
    const item = root.querySelector<HTMLElement>(".sheet-nav-item");
    return item ? item.dataset.pane : null;
  }

  function currentSheetPane(root: HTMLElement): string | null | undefined {
    const open = root.querySelector<HTMLElement>(".sheet-pane.is-open");
    return open ? open.dataset.pane : null;
  }

  function selectSheetPane(
    root: HTMLElement | null,
    name: string | null | undefined,
  ): string | null | undefined {
    if (!root) return null;
    const mobile = sheetMobile();
    const target = name || defaultSheetPane(root);
    root.querySelectorAll<HTMLElement>(".sheet-nav-item").forEach((item) => {
      const active = item.dataset.pane === target;
      item.setAttribute("aria-expanded", String(active));
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });
    root.querySelectorAll<HTMLElement>(".sheet-pane").forEach((pane) => {
      pane.classList.toggle("is-open", pane.dataset.pane === target);
    });
    const body = root.querySelector(".sheet-body");
    if (body && !mobile) body.scrollTop = 0;
    return target;
  }

  function initSheet(root: HTMLElement | null): void {
    if (!root) return;
    selectSheetPane(root, currentSheetPane(root) || defaultSheetPane(root));
    root.addEventListener("click", (event) => {
      const item = (event.target as HTMLElement).closest<HTMLElement>(".sheet-nav-item");
      if (!item) return;
      selectSheetPane(root, item.dataset.pane);
    });
    const mq = window.matchMedia(SHEET_MOBILE);
    const onChange = () => {
      selectSheetPane(root, currentSheetPane(root) || defaultSheetPane(root));
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  G.SheetUI = {
    init: initSheet,
    select: selectSheetPane,
    current: currentSheetPane,
    default: defaultSheetPane,
  };
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
