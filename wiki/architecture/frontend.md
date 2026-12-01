---
title: Front end and extension API
type: architecture
status: current
updated: 2026-12-01
sources: [../../README.md, ../../docs/DATA_CONTRACTS.md, ../../web/js/]
---

# Front end and extension API

Static site: plain ES modules + Canvas 2D, **no framework, no npm, no build step**. `web/` can be uploaded anywhere.

**Modules (web/js).** `main.js` app shell (input, state, wiring); `camera.js`; `hex.js` (mirrors
`pipeline/core/hexgrid.py`); `world.js` (`prepareWorld`, `applyLens`); `render/` map layers, banners,
`snapshot.js` off-screen renders; `render/art/` all tile art drawn in code; `ui/` DOM panels, lenses, Almanac,
minimap; `app/` app API (`api.js`), search, share, URL state; `ext/` extensions.

**Extensions** live in `web/js/ext/<name>/index.js` and export `install(app)`; `ext/index.js` loads them
(usaciv: `cityView`, `advisors`, `layers`; auciv adds `game` and `music`). API on `window.__app`:
- Data: `app.data.<name>` (core files preloaded), `app.loadData(name)` lazy-loads, emits `"data"`.
- `registerStaticLayer({id, z, draw, visible, sig, hit, tooltip, click, ...})`: cached map art. z slots: 45 terrain
  improvements, 55 roads/rail, 65 sites, 85 trade routes.
- `registerOverlay` per-frame drawing; `registerMode` + `ui.dock` for docked screens; `ui.addMapToggle`;
  `setHighlight` links views to the map.
- **Performance rule:** nothing animates continuously (idle map draws no frames); each layer under ~3 ms.

Full contract: `docs/DATA_CONTRACTS.md` sections "Browser module boundaries" and "Browser extension API".

**Dev pages:** `/dev/art.html` art gallery; `/dev/trailer.html` in-browser MP4 trailer maker with a Web Audio
score (`web/dev/trailer/score.js`), the template for [music](../decisions/classical-web-audio-music.md).
