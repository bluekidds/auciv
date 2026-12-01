---
title: US → Australian data sources
type: concept
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../docs/AU_SOURCES.md, ../../pipeline/sources/]
---

# US → Australian data sources

What replaced each usaciv source, as built on main (ec9ebcf). The verified endpoint write-up, with blocked hosts
and file layouts, is `docs/AU_SOURCES.md`.

| usaciv source | Used for | auciv module | Status |
|---|---|---|---|
| Census boundaries, gazetteer, CBSA | borders, regions, cities | `abs_asgs` (ASGS 2021 STE / SA4 / SUA) | built |
| ACS 1-yr / 5-yr | yields, citizens, lenses | `abs_census` (2021 GCP DataPacks) | built |
| Population estimates (PEP) | growth | `abs_erp` (ERP 2021 → 2025) | built |
| BEA GDP | Gold | `abs_gsp` (5220.0 Table 1) + income share | built (modelled below state) |
| ETOPO | relief, depth | `etopo` | built |
| NLCD | land cover | `land_cover` (CHIRPS rainfall + latitude, SUA = urban) | built (modelled) |
| Natural Earth | neighbours, rivers, lakes, roads, rail, ports | `natural_earth` | built |
| EIA-860M | power plants | `ga_power` | built |
| EIA coal, MSHA | mines | `ga_mines` | built |
| EIA shale plays | oil & gas | none (no keyless GeoJSON) | dropped |
| FAA airports | airports | `bitre_airports` | built |
| USACE ports | ports | Natural Earth ports | built |
| NPS parks, NHL, IPEDS, HERD | wonders, universities | `wonders_au` (Wikipedia WHS + universities) | built |
| BLS QCEW | districts, city badges | Census industry (G54) | built |
| FAF5 | trade routes | none | dropped |
| MIRTA, DMDC, OLDCC | military | none | dropped |
| OpenFEMA, NOAA billion | disasters | none (game hazards are modelled from cover) | dropped |
| Religion Census, CDC PLACES, ACS veterans | faith, wellbeing, veterans lenses | none | dropped |

Per-source pages: [ABS ASGS](../sources/abs-asgs-2021.md), [ABS Census](../sources/abs-census-2021.md),
[ABS ERP and GSP](../sources/abs-erp-gsp.md), [land cover](../sources/land-cover.md),
[Geoscience Australia](../sources/geoscience-australia.md), [ETOPO](../sources/etopo.md),
[Natural Earth](../sources/natural-earth.md), [airports and wonders](../sources/bitre-and-wonders.md).
