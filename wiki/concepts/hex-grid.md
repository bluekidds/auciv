---
title: Hex grid and map km
type: concept
status: current
updated: 2026-12-01
sources: [../../pipeline/core/hexgrid.py, ../../docs/DATA_CONTRACTS.md]
---

# Hex grid and map km

- Pointy-top hexes, **odd-r** offset layout (odd rows shifted right). Centre of (col,row):
  x = W·(col + 0.5·(row&1)), y = H·row, W = √3·r, H = 1.5·r.
- 25 km hexes (~1,600 km² each). Coordinates are **map km**: equal-area projection, origin top-left, y down.
- Per-cell arrays have length `cols*rows`, index `row*cols + col`.
- `pipeline/core/hexgrid.py` and `web/js/hex.js` must stay identical; `tests/fixtures/hex_cases.json` pins them.
- Land test in builders: `owner[cell] >= 0`. `WATER = -1`, `FOREIGN = -2` in `world.js`.
- Projection: see [projection decision](../decisions/projection-and-grid.md).
