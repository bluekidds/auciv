# Wiki log

Append-only. Newest at the bottom. `grep "^## \[" wiki/log.md | tail -5` shows the latest entries.

## [2026-12-01] init | Wiki created
- pages: all initial pages (see index.md)
- source: raw/2026-12-01-karpathy-llm-wiki.md, raw/2026-12-01-build-thread-decisions.md, usaciv baseline (commit 29d3a2e)
- note: build thread had pushed only the baseline; Australian code not yet in the repo, so code-level claims
  about the port are marked Planned / Unverified.

## [2026-12-01] schema | In-game wiki reader
- pages: CLAUDE.md (new step: rebuild pages.json; reader section)
- code: wiki/build_site.py, web/wiki/ (index.html, wiki.css, wiki.js, pages.json)
- source: Blue asked for a readable wiki page linked from the game, in the game's style

## [2026-12-01] ingest | Australian port landed on main (ec9ebcf)
- pages: overview, decisions/{geography-mapping, projection-and-grid, gold-yield-model, i18n-en-zh-hant, classical-web-audio-music, deploy-github-pages}, decisions/founders-game-mode (renamed from settler-game-mode), concepts/{us-to-au-sources, yields}, sources/{abs-census-2021, abs-asgs-2021, geoscience-australia, abs-erp-gsp*, land-cover*, bitre-and-wonders*}, architecture/testing*, open-questions, index (* = new)
- source: raw/2026-12-01-build-thread-landed.md, docs/GAME_DESIGN.md, docs/AU_SOURCES.md
- note: game name is Founders (拓荒者), superseding the working name settler (開拓者)

## 2026-12-01 · how-to-play
- Added `how-to-play.md` (EN + 繁中) and the in-game tutorial (`web/js/ext/tutorial/`): first-visit tour + Founders coach.
