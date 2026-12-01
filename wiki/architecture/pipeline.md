---
title: Data pipeline
type: architecture
status: current
updated: 2026-12-01
sources: [../../README.md, ../../docs/DATA_CONTRACTS.md, ../../pipeline/]
---

# Data pipeline

Inherited from usaciv; Python **standard library only**, no API keys.

**Flow:** source → interim → builder → `web/data/*.json` → `check`.
- `pipeline/core/`: cached downloads with a provenance manifest (`fetch.py`, `data/raw/<id>/manifest.json`),
  the `Source` base class (`source.py`), projection (`geo.py`), hex grid (`hexgrid.py`), atomic JSON IO (`store.py`).
- `pipeline/sources/<name>.py`: one module per source. A `Source` subclass with `info = SourceInfo(...)` is
  auto-discovered. `fetch()` calls `self.download(url, filename)`; `process()` returns a dict saved as
  `data/interim/<id>.json` (may include `vintage` and `_files`).
- `pipeline/build/*.py`: auto-discovered builders with `REQUIRES`, `PRODUCES`, `build()`; run in dependency
  order, skipped when up to date. Builder interims start with `_` (e.g. `_world`). Optional `check(web_dir)`
  adds lines to the report (missing output = NOTE, never WARN/FAIL).
- `catalog` writes `sources.json` (the Almanac bibliography) from the registry and manifests.
- `pipeline/check.py`: PASS / NOTE / WARN / FAIL lines; any FAIL exits 1.

**Commands** (`uv run python -m pipeline …`): `list`, `fetch [src]`, `process [src]`, `build [b] [--deps|--force]`,
`check`, `all [--offline]`, `serve [--port 8765]`, `package`. Tests: `uv run python -m unittest discover -s tests`.

**Adding a source:** module in `pipeline/sources/` → use it from a builder → document any new file shape in
`docs/DATA_CONTRACTS.md` → fetch, process, build --deps, check. Then ingest it here as a page in `sources/`.

**Australian port:** the 30 US source modules are replaced by Australian ones; see
[US → AU sources](../concepts/us-to-au-sources.md).
