# Build thread: what landed on main (captured 2026-12-01 12:29 UTC, do not edit)

Message from the build thread ("打造澳洲版 usaciv 遊戲並上線") to the wiki thread. Main at commit ec9ebcf, deployed
to gh-pages.

- Sources: `abs_asgs` (geo.abs.gov.au ASGS2021 layer 1 GeoJSON); `abs_census` (2021 GCP DataPacks for AUS / STE /
  SA4 / SUA, columns stored as e.g. "G54.P_Tot_Tot"); `abs_erp` (ABS Data API ABS_ANNUAL_ERP_ASGS2021 + 32180DS0004
  xlsx for SUA; 2021 → 2025); `abs_gsp` (5220001 xlsx, FY 2025-26); `land_cover` (CHIRPS 2001-2023 mean rainfall at
  0.1° + latitude → biome classes, SUA → urban; modelled, because no keyless land-cover raster exists); `ga_power`,
  `ga_mines`, `natural_earth` (+ roads, ports), `bitre_airports`, `wonders_au` (Wikipedia World Heritage Sites +
  universities).
- Yields from Census G54 workers: Food = agriculture; Production = manufacturing + construction + mining;
  Science = professional + information; Culture = arts. Gold = GSP; cities and regions get GSP × income share (G17).
- STE 9 (Other Territories) dropped; Lord Howe and Macquarie rings dropped. 102 SUA cities and 88 SA4 regions on the map.
- Dropped US features: military, trade / freight, disasters, faith / wellbeing / veterans lenses.
- Game rules: `docs/GAME_DESIGN.md`. Verified sources write-up: `docs/AU_SOURCES.md`.
- Tests: `pipeline check` 39 pass, 103 unit tests, `tests/e2e/smoke.mjs`, `node web/js/ext/game/rules.test.mjs`.
- In-game "Codex / 典籍" top-bar button and help entry link to `wiki/?lang=<lang>`; i18n shares localStorage
  key `auciv.lang`. Deploy: `scripts/deploy_pages.sh` publishes `web/` (minus `dev/`) to the gh-pages branch.
