---
title: Land cover (modelled from rainfall)
type: source
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../docs/AU_SOURCES.md]
---

# Land cover (modelled from rainfall)

**Module:** `land_cover`. **Status:** modelled, not observed.

No keyless, standard-library-readable land-cover class raster was reachable: DEA Land Cover hosts are blocked, GA's
Dynamic Land Cover zip holds only EVI GeoTIFFs, NVIS is a 132 MB ESRI grid. So biomes are **inferred**:
CHIRPS v2.0 mean annual rainfall 2001-2023 (via CoastWatch ERDDAP, 0.1°) + latitude → biome classes; SUA
polygons → urban/suburb tiles. Terrain art and the game's hazard risks use these classes, so treat them as
plausible, not mapped. A real raster would be a good upgrade ([open questions](../open-questions.md)).
