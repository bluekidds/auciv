# auciv: Australia as a strategy game, built from real data

**Live: [bluekidds.github.io/auciv](https://bluekidds.github.io/auciv/)**

> **繁體中文摘要**：auciv 把澳洲畫成一張回合制策略地圖。它是一個視覺化工具，也內建一個遊戲模式
> **拓荒者（Founders）**：從一座真實城市出發，在 30 回合內拓展聚落。地形、城市、資源與災害風險都來自公開的澳洲資料
> （ABS、Geoscience Australia 等），沒有 API 金鑰。介面支援英文與繁體中文。本專案改寫自 Andrej Karpathy 的
> [usaciv](https://karpathy.ai/usaciv/)（MIT 授權，原始 LICENSE 保留）。

Adapted from [usaciv](https://karpathy.ai/usaciv/) by Andrej Karpathy (MIT; see [LICENSE](LICENSE)). The original
is the United States as a strategy map; this fork maps Australia.

A visualizer (not a game) that draws the **real** Australia like a turn-based strategy map. Hex terrain comes from
rainfall, elevation and latitude. Cities are Significant Urban Areas with yield banners. Resources are real power
stations and mines. Roads, railways, ports, airports and World Heritage sites sit on the tiles. Lenses, a City View
and Advisors slice the data. Every number traces back to a public source in the in-app **Almanac**.

On top of the map is **Founders** (拓荒者), a settle-and-grow game mode. It uses the same data, and nothing in it
names a real place.

It is a static site: plain ES modules and Canvas 2D, with no framework, no npm and no build step. The data is built
by a small Python pipeline that uses only the standard library, from public downloads that need no API keys.

## What's in it

- **The map.** Painted hex terrain: forest, farmland, rangelands, desert and playas, mountains, wetlands, coasts
  and suburbs. Coasts and lakes are smoothed. Rivers and state colours are drawn. Cities grow from villages into
  skylines across several hexes. All art is drawn in code.
- **States and regions.** All 8 states and territories are on the map. The regional unit is the **SA4** (Statistical
  Area Level 4) region, of which there are 89.
- **Cities.** Cities are **Significant Urban Areas** (SUA) from the ABS ASGS 2021 boundaries, with population from the **2021 Census**.
- **Yields.** The top bar and city banners show Food, Production, Gold, Science and Culture. Gold is **Gross State
  Product** from the ABS State Accounts. For cities it is **modelled**, not measured. The other yields are
  built from 2021 Census job counts. Click a yield for a report with leaderboards.
- **Population growth.** Estimated resident population (ERP) from **2021 to 2025** (ABS, at 30 June) shows growth
  for states, SA4s and SUAs.
- **Land cover.** It is **modelled from rainfall** (CHIRPS, via NOAA ERDDAP), with elevation and latitude, and
  ASGS remoteness and urban areas. It is **not a land-cover survey**.
- **Resources.** Power stations and operating mines from Geoscience Australia, drawn as sites on the tiles.
- **Infrastructure and wonders.** Roads, railways, ports, airports (BITRE traffic), and World Heritage, university and
  landmark wonders. Turn layers on and off from the **Map** menu.
- **Lenses, City View and Advisors.** Colour the map by measure, click a city for its citizens and districts, and
  open docked dashboards linked both ways with the map.
- **Founders (拓荒者).** A 30-turn game on the real map. See [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md). Claim land,
  found and grow settlements, build projects and research advances, and react to hazards. The four victories are
  Frontier, Knowledge, Heritage and Growth. Saves are kept in `localStorage`.
- **Codex.** An in-game wiki, built from the Markdown in `wiki/`.
- **Music.** A classical-style score is synthesised in the browser with the Web Audio API. Press **M** to toggle it.
- **Languages.** English and Traditional Chinese (zh-Hant). Switch in the UI, or open the site with `?lang=zh-Hant`.
- **Sharing and navigation.** Every view has a link (the URL hash holds it). Search with `/`; press `?` for help.

## Quick start

You need [uv](https://docs.astral.sh/uv/), which fetches a suitable Python for you (3.11+). Nothing else needs
installing.

```bash
uv run python -m pipeline serve        # http://127.0.0.1:8765
```

The built data (`web/data/`) is included. `web/` is a self-contained static site for any static host. To publish to GitHub Pages, run `scripts/deploy_pages.sh`. It copies `web/` (without the dev pages) and force-pushes
it to the `gh-pages` branch of `bluekidds/auciv`. It needs push access to that repository.

To rebuild the data from the original publishers:

```bash
uv run python -m pipeline all          # download (cached) → process → build web/data/*.json → check
```

The first full run downloads several hundred MB into `data/raw/`. Later runs reuse the cache.

## Tests

```bash
python3 -m unittest discover -s tests      # unit tests (stdlib only)
python3 -m pipeline check                  # validate web/data against the contracts
node tests/e2e/smoke.mjs                   # browser smoke test
```

The smoke test needs node 22 and Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`).
It starts `python3 -m pipeline serve --port 8797` itself, loads `/` and `/?lang=zh-Hant`, and fails on console errors,
a blank canvas, missing city banners, a city click that selects nothing, or an Almanac that will not open.

## How it works

```
pipeline/
  core/       shared plumbing: cached downloads with a provenance manifest (fetch.py), the Source base class,
              projection (geo.py), hex grid (hexgrid.py), atomic JSON IO (store.py)
  sources/    one module per data source: fetch() raw files, process() → data/interim/<id>.json
  build/      builders that put the sources onto the hex map → web/data/*.json
  check.py    validates web/data against docs/DATA_CONTRACTS.md and prints a data-quality report
tests/        unittest suite (standard library only), including the Australian source and builder tests
web/
  js/         app shell, camera, hex grid, render/ (map, banners, art), ui/, app/ (API, URL state),
              ext/ (City View, Advisors, map layers, Founders)
  data/       the generated JSON the browser loads
  dev/        developer pages (art gallery, trailer maker)
wiki/         the Codex source (Markdown)
scripts/      deploy_pages.sh (publish web/ to gh-pages)
docs/         DATA_CONTRACTS.md, AU_SOURCES.md (verified data URLs), GAME_DESIGN.md (Founders)
```

The flow is always **source → interim → builder → web/data**:

- **Sources** know nothing about hexes or the UI. Each one turns a publisher's files into tidy JSON. Any `Source`
  subclass with a `SourceInfo` is discovered automatically.
- **Builders** put that data onto the shared hex grid (an equal-area projection). They declare `REQUIRES` and
  `PRODUCES`, run in dependency order and are skipped when they are up to date.
- **`check`** is the gate: every line is PASS, NOTE, WARN or FAIL, and any FAIL exits 1.

The browser side has a small app API (`web/js/app/api.js`, documented in `docs/DATA_CONTRACTS.md`). The City View,
the Advisors, the map layers and Founders are all **extensions** built on it.

### Commands

```bash
uv run python -m pipeline list                        # sources and builders (in build order)
uv run python -m pipeline fetch [source …]            # download raw files (cached)
uv run python -m pipeline process [source …]          # raw → data/interim/<source>.json
uv run python -m pipeline build [builder …]           # interim → web/data; up-to-date builders are skipped
uv run python -m pipeline check                       # validate web/data + data-quality report (exit 1 on FAIL)
uv run python -m pipeline all [--offline]             # fetch + process + build + check
uv run python -m pipeline serve [--port 8765]         # serve web/
uv run python -m unittest discover -s tests           # tests
```

`--offline` never touches the network: it uses the newest complete cached release of each source.

### Adding a data source

1. Create `pipeline/sources/<name>.py` with a `Source` subclass. Give it a `SourceInfo` (title, publisher, licence,
   description), a `fetch()` that calls `self.download(url, filename)`, and a `process()` that returns a dict.
2. Use it from a builder: extend an existing one or add a module to `pipeline/build/` with `REQUIRES`, `PRODUCES`
   and `build()`. Document any new file shape in `docs/DATA_CONTRACTS.md`.
3. Run `uv run python -m pipeline fetch <name> && uv run python -m pipeline process <name> && uv run python -m pipeline build --deps <builder> && uv run python -m pipeline check`.

## Data sources

All are public and none needs an API key. The Almanac (open it from the top bar) lists the exact files, URLs,
checksums and caveats. The verified endpoints and gotchas are in [docs/AU_SOURCES.md](docs/AU_SOURCES.md).

| Source | Publisher | Used for |
|---|---|---|
| ASGS Edition 3 (2021) digital boundaries: STE, SA4, SUA | Australian Bureau of Statistics | States, SA4 regions, cities (SUA) |
| 2021 Census General Community Profile DataPacks | Australian Bureau of Statistics | City and region profiles, citizens, districts |
| Estimated Resident Population (ASGS 2021) | Australian Bureau of Statistics | Population growth, 2021 to 2025 |
| Gross State Product (State Accounts) | Australian Bureau of Statistics | Gold yield (state GDP; modelled for cities) |
| Major Power Stations (National Electricity Infrastructure) | Geoscience Australia | Power stations |
| Australian Operating Mines 2021 | Geoscience Australia | Mines |
| Modelled land cover (CHIRPS rainfall biome model) | CHIRPS rainfall, via NOAA ERDDAP | Land cover (modelled, not a survey) |
| ETOPO1 global relief model | NOAA NCEI | Relief, hill-shading, ocean depth |
| Natural Earth 1:50m (countries, lakes, rivers) | Natural Earth | Neighbouring countries, lakes, rivers |
| Natural Earth 1:10m roads and railroads | Natural Earth | Roads and railways |
| Natural Earth 1:10m ports and airports | Natural Earth | Ports and airports |
| Airport traffic data (annual passengers) | BITRE | Airport traffic |
| World Heritage properties, universities and landmarks of Australia | Wikipedia (CC BY-SA 4.0) | Wonders |

### Reading the map honestly

The map is drawn to be fun, but the numbers are real, so it is worth knowing where the game metaphor stops:

- **Yields are names given to real figures.** Gold is state Gross State Product, and the city figure is a model.
- **Land cover is modelled.** It is inferred from rainfall, elevation and latitude. It is not a land-cover survey.
- **Positions are schematic, and roads and rail are generalised.**
- **Missing data stays missing:** it is null, never 0. Selections (wonders, resources) follow published rules.

### Credits and terms

The code is MIT-licensed (see [LICENSE](LICENSE)). That licence covers the code only, not the data. The original
code is by Andrej Karpathy ([usaciv](https://karpathy.ai/usaciv/)); this fork adapts it for Australia.

Data licences:

- ABS data is CC BY 4.0, "ABS data used with permission from the Australian Bureau of Statistics" (www.abs.gov.au).
- Geoscience Australia data is CC BY 4.0.
- BITRE data is CC BY 3.0 AU.
- Natural Earth and NOAA data are public domain.
- Wikipedia content is CC BY-SA 4.0.

Please keep these credits if you reuse the data.

The look is inspired by turn-based 4X strategy games, but every glyph, icon and texture here is original and drawn
in code. This project is not affiliated with or endorsed by any game publisher, nor by any Australian government
agency.

Forks and experiments are welcome.
