# auciv wiki index

Read this first. One line per page. Maintained by agents: see [CLAUDE.md](CLAUDE.md) for the rules and
[log.md](log.md) for history.

## Start here
- [overview.md](overview.md): what auciv is, what changes from usaciv, current status.
- [open-questions.md](open-questions.md): undecided items with the best current answer.

## Decisions
- [geography-mapping](decisions/geography-mapping.md): states = 8 STE, counties = SA4, cities = SUA.
- [projection-and-grid](decisions/projection-and-grid.md): Australian Albers EPSG:3577, 25 km odd-r hexes.
- [gold-yield-model](decisions/gold-yield-model.md): Gold = state GSP shared by Census income (modelled ≈).
- [i18n-en-zh-hant](decisions/i18n-en-zh-hant.md): EN / 繁中 switch via `web/js/i18n.js`, `*_zh` data fields.
- [settler-game-mode](decisions/settler-game-mode.md): playable turn-based mode in `web/js/ext/game/`.
- [classical-web-audio-music](decisions/classical-web-audio-music.md): classical score synthesised with Web Audio.
- [deploy-github-pages](decisions/deploy-github-pages.md): bluekidds.github.io/auciv, URLs to replace.
- [licensing-and-attribution](decisions/licensing-and-attribution.md): MIT kept, CC BY data credited in the Almanac.

## Architecture
- [pipeline](architecture/pipeline.md): source → interim → builder → web/data → check; commands; adding a source.
- [frontend](architecture/frontend.md): Canvas ES modules, extension API, z slots, performance rules.

## Concepts
- [us-to-au-sources](concepts/us-to-au-sources.md): every usaciv source and its Australian counterpart + status.
- [yields](concepts/yields.md): Food, Production, Gold, Science, Culture and what real figure each is.
- [hex-grid](concepts/hex-grid.md): odd-r layout, map km, cell indexing, py ⇄ js sync.
- [null-not-zero](concepts/null-not-zero.md): data honesty rules (null ≠ 0, rules not opinions, caveats).

## Sources
- [abs-census-2021](sources/abs-census-2021.md): GCP DataPacks; yields, citizens, lenses.
- [abs-asgs-2021](sources/abs-asgs-2021.md): STE / SA4 / SUA boundaries via geo.abs.gov.au.
- [geoscience-australia](sources/geoscience-australia.md): power stations, mines.
- [etopo](sources/etopo.md): relief and bathymetry via ERDDAP.
- [natural-earth](sources/natural-earth.md): neighbours, rivers, lakes, roads, rail.

## Raw (immutable)
- [raw/2026-12-01-build-thread-decisions.md](raw/2026-12-01-build-thread-decisions.md): decisions captured from the build thread.
- [raw/2026-12-01-karpathy-llm-wiki.md](raw/2026-12-01-karpathy-llm-wiki.md): the LLM-wiki pattern this follows.
