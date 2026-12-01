---
title: auciv overview
type: overview
status: current
updated: 2026-12-01
sources: [raw/2026-12-01-build-thread-landed.md, raw/2026-12-01-build-thread-decisions.md, ../README.md, ../docs/DATA_CONTRACTS.md]
---

# auciv: Australia as a strategy map

**What it is.** A port of Andrej Karpathy's **usaciv** (MIT) to Australia: the real country drawn as a
turn-based 4X strategy map from public data, with yields, lenses, a City View and Advisors. Unlike the original,
auciv adds a **playable turn-based game, Founders (拓荒者)**, an **English / Traditional Chinese** switch and an
original **classical-style score** synthesised in the browser.

**Who and where.** Owner: Blue (`bluekidds`). Repo: https://github.com/bluekidds/auciv. Target site:
https://bluekidds.github.io/auciv/ (GitHub Pages). Original: https://karpathy.ai/usaciv/.

**How it works (inherited).** A standard-library Python pipeline turns publishers' downloads into
`web/data/*.json` (source → interim → builder → web/data), validated by `pipeline check` against
`docs/DATA_CONTRACTS.md`. A static, framework-free Canvas 2D site renders it. See
[pipeline](architecture/pipeline.md) and [front end](architecture/frontend.md).

**What changes for Australia.**
- Geography: 8 states/territories → states, SA4 → "counties", SUA → cities. [decision](decisions/geography-mapping.md)
- Projection: Australian Albers (EPSG:3577), still 25 km hexes. [decision](decisions/projection-and-grid.md)
- Data: ABS 2021 Census + ASGS 2021, Geoscience Australia, ETOPO, Natural Earth. [sources](concepts/us-to-au-sources.md)
- Gold: state GSP, shared down by income (modelled). [decision](decisions/gold-yield-model.md)
- New: [i18n](decisions/i18n-en-zh-hant.md), [Founders](decisions/founders-game-mode.md),
  [music](decisions/classical-web-audio-music.md), [deploy](decisions/deploy-github-pages.md).

**Status (2026-12-01).** Live on GitHub Pages from main (ec9ebcf): Australian pipeline (11 sources, 102 cities,
88 regions), EN / zh-Hant, Founders, Web Audio music, and this wiki at `/wiki/` (top-bar Codex / 典籍 button).
Dropped from usaciv: military, trade routes, disasters, faith / wellbeing / veterans lenses. Tests: `pipeline check`
(39 pass), 103 unit tests, `tests/e2e/smoke.mjs`, `node web/js/ext/game/rules.test.mjs`. See
[testing](architecture/testing.md) and [open questions](open-questions.md).
