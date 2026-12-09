# UI and CSP

## Renderer

- `renderer.js` builds HTML strings with delegated `data-card-id` / `data-action`
  listeners; follow that pattern.

## CSP

- The security headers carry a strict CSP without `unsafe-inline`: markup must have no
  `style` attributes. Animation variables go through `element.style` (CSSOM) or static
  CSS (`nth-child`), never through generated `style="..."`.

## CSS

- CSS is split by area (`base`, `layout`, `table`, `panels`, `overlays`, `responsive`) and
  the links in `index.html` are the cascade order; `responsive.css` loads last.
- It uses `:root` variables and media queries; preserve the animation toggle and
  `prefers-reduced-motion` behavior.

## Sound

- `G.Sound` (`src/ui/sound.js`) owns every cue; new cues go there, not into the
  renderers. All cues route through a master gain scaled by the persisted
  `soundVolume` (0–100) and stay wrapped in `try/catch`; the Sonido pane slider and
  the topbar `#soundPop` popover are the same option (`ui.js#setSoundVolume`), and
  the popover's mute button is the same `sound` toggle as the pane's.

## Checks

- UI/CSS changes need `npm run test:ui` for the wiring plus a manual browser check at
  desktop and narrow widths.
