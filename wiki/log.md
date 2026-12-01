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
