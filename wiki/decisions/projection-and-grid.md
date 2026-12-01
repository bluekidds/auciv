---
title: Projection and hex grid
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../raw/2026-12-01-build-thread-decisions.md, ../pipeline/core/geo.py, ../pipeline/core/hexgrid.py]
---

# Projection and hex grid

**Decision.** Replace the lower-48 USGS Albers (29.5°/45.5°, lon0 -96°) in `pipeline/core/geo.py` with
**Australian Albers, EPSG:3577** parameters (standard parallels -18° and -36°, lon0 132°, lat0 0°). Keep the
**25 km** pointy-top odd-r hex grid (`pipeline/core/hexgrid.py` ⇄ `web/js/hex.js`, must stay in sync).

**Why.** Equal-area keeps hex areas honest (~1,600 km² each), and EPSG:3577 is the standard Australian equal-area
projection. Australia (~7.7 M km²) is close to the lower 48 (~8.1 M km²), so 25 km hexes give a similar map size.

**Watch.** Map km keep origin top-left, y down. Tasmania and the Torres Strait must fall inside the grid.
Verified: `Albers(lat1=-18.0, lat2=-36.0, lat0=0.0, lon0=132.0)` in `pipeline/core/geo.py` on main.
