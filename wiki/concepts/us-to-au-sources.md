---
title: US → Australian data sources
type: concept
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-decisions.md, ../../README.md, ../../pipeline/sources/]
---

# US → Australian data sources

How each usaciv source maps to Australia. **Status:** `chosen` = the build thread has decided it;
`candidate` = a plausible equivalent nobody has confirmed; `drop?` = may have no counterpart. Update the status
(and add a page in `sources/`) as each lands.

| usaciv source (module) | Used for | Australian equivalent | Status |
|---|---|---|---|
| Census cartographic boundaries (`census_boundaries`) | land/water, borders | ABS ASGS 2021 STE + SA4 via geo.abs.gov.au ArcGIS | chosen |
| Census gazetteer (`census_gazetteer`) | city points, areas | ASGS 2021 SUA (+ UCL) boundaries | chosen |
| CBSA delineation (`cbsa_delineation`) | metro membership | SUA ↔ SA4 overlap | chosen (method open) |
| ACS 1-yr / 5-yr (`acs`) | yields, citizens, lenses | ABS 2021 Census GCP DataPacks (STE, SA4, SUA) | chosen |
| Population estimates (`pep`) | growth | ABS Regional Population (ERP by SA2/SA4) | candidate |
| BEA GDP (`bea_gdp`) | Gold | ABS State Accounts GSP (+ income share model) | chosen |
| ETOPO (`etopo`) | relief, depth | ETOPO via CoastWatch ERDDAP | chosen |
| NLCD (`nlcd`) | land cover | GA Dynamic Land Cover / DEA Land Cover | candidate |
| Natural Earth (`natural_earth`) | neighbours, lakes, rivers, roads, rail | Natural Earth (same) | chosen |
| EIA-860M (`eia_860m`) | power plants | GA National Major Power Stations | chosen (GA) |
| EIA coal, MSHA mines (`eia_coal`, `msha_mines`) | mines | GA Australian Operating Mines | chosen (GA) |
| EIA shale plays (`eia_shale_plays`) | oil & gas | GA petroleum / gas basins | candidate |
| BLS QCEW (`bls_qcew`) | districts, city badges | Census industry by SUA (location quotients) | candidate |
| Ports, airports (`transport_hubs`) | ports, airports | BITRE port and airport traffic | candidate |
| FAF5 (`faf5`) | trade routes | BITRE freight data | candidate / drop? |
| MIRTA, DMDC, OLDCC (`mirta`, `dmdc`, `oldcc`) | military | Defence bases (public lists), Census ADF counts | candidate / drop? |
| NPS parks + visits (`nps`, `nps_visits`) | park wonders | CAPAD protected areas; World Heritage list | candidate |
| NHL landmarks (`nrhp_nhl`) | landmark wonders | National Heritage List | candidate |
| IPEDS, NSF HERD (`ipeds`, `nsf_herd`) | universities | Dept of Education higher-ed stats; ERA / HERDC | candidate |
| Religion Census (`usrc_2020`) | faith lenses | Census 2021 religious affiliation (RELP) | candidate |
| CDC PLACES (`cdc_places`) | wellbeing | Census long-term health conditions | candidate |
| OpenFEMA, NOAA billion (`openfema`, `noaa_billion`) | disasters | Disaster Assist / AIDR knowledge hub | candidate / drop? |

Endpoints and quirks belong on the per-source pages: [ABS Census 2021](../sources/abs-census-2021.md),
[ABS ASGS 2021](../sources/abs-asgs-2021.md), [Geoscience Australia](../sources/geoscience-australia.md),
[ETOPO](../sources/etopo.md), [Natural Earth](../sources/natural-earth.md).
