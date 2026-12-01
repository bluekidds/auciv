# auciv wiki: schema and maintenance rules

This folder is the project's **LLM-maintained knowledge base**, following Andrej Karpathy's "LLM wiki" pattern
(gist `karpathy/442a6bf555914893e9891c11519de94f`). Agents write and maintain it; people read it. It sits between
the raw sources (code, data publishers, thread decisions) and anyone who needs to know *why* the project is the way
it is. Read this file before you touch `wiki/`. (`AGENTS.md` points here for non-Claude agents.)

The game itself is **auciv**: Australia as a 4X-style strategy map, ported from Karpathy's `usaciv` (MIT).

## The three layers

| Layer | Where | Who edits | Rule |
|---|---|---|---|
| Raw sources | `wiki/raw/` (captured notes, decisions as stated, external facts), plus the repo code itself and publishers' sites | append only | **Never rewrite** a raw file. Correct it with a new raw file that supersedes it. |
| Wiki pages | `wiki/*.md`, `wiki/decisions/`, `wiki/architecture/`, `wiki/sources/`, `wiki/concepts/` | agents | Synthesis. Keep current; rewrite freely when facts change. |
| Schema | this file | agents, with care | Change it when a convention changes, and log why. |

## Page types and folders

- `overview.md`: one-page summary of the whole project. Update whenever a big piece lands.
- `decisions/`: one page per decision (ADR style). Status `proposed | accepted | superseded`. Never delete a
  superseded decision: mark it and link the replacement.
- `architecture/`: how the code works (pipeline, front end, extensions, i18n, game mode, music, deploy).
- `sources/`: one page per data publisher or dataset (what, URL, licence, vintage, quirks, which builder uses it).
- `concepts/`: ideas that cut across files (yields, hex grid, lenses, null-not-zero, US→AU mapping).
- `open-questions.md`: things not decided yet, with the best current answer.
- `index.md`: the catalogue. Every page appears here once with a one-line summary.
- `log.md`: append-only history of what changed in the wiki.

## Page format

Every page starts with YAML frontmatter:

```yaml
---
title: Short title
type: overview | decision | architecture | source | concept | questions
status: current | proposed | accepted | superseded | stub
updated: YYYY-MM-DD
sources: [raw/2026-12-01-build-thread-decisions.md, pipeline/core/geo.py]
---
```

- Write in **English** (code-adjacent, greppable). Put the Traditional Chinese term in brackets the first time a
  game term appears, e.g. "settler (開拓者)", so the i18n work can reuse it.
- Link with normal relative Markdown links (from `decisions/`: `../concepts/hex-grid.md`) so pages render on GitHub.
- Cite: every non-obvious claim names its source (a raw file, a repo path like `pipeline/build/cities.py`, or a URL).
- Mark uncertainty honestly: `**Planned:**`, `**Candidate:**`, `**Unverified:**`. Never state a plan as done.
- Keep pages short (under ~150 lines). Split rather than grow.

## Operations

### Ingest (after you learn something worth keeping)
Triggers: a decision is made, a data source is wired up or rejected, a feature lands, a bug teaches a lesson,
the user states a requirement.
1. If the fact came from a conversation or an external page, save it as `raw/YYYY-MM-DD-<slug>.md` (short, quoted
   or paraphrased, with who/where it came from). Code in the repo is already a source: cite the path instead.
2. Update or create the affected pages (usually 2-6: a decision, a source page, `overview.md`, `open-questions.md`).
3. Add any new page to `index.md`.
4. Append one entry to `log.md`.
5. Rebuild the in-game reader: `python3 wiki/build_site.py` (writes `web/wiki/pages.json`; `--check` fails on a
   stale bundle or a broken link). Commit `pages.json` with the pages.
6. Commit with the code change it describes when possible (same PR), message prefix `wiki:` when wiki-only.

### Query (when someone asks a question about the project)
1. Read `index.md` first, then only the pages it points to. Do not re-read the whole repo if the wiki answers it.
2. Answer with links to pages.
3. If the answer took real work and will be asked again, file it back as a page (and log it).

### Lint (every ~10 log entries, or when asked)
Check for: contradictions between pages, `updated` dates older than the code they describe, decisions still
`proposed` that the code has settled, pages missing from `index.md`, orphan pages, broken links, `open-questions`
that are now answered. Fix them and log `lint`.

## The in-game reader

`web/wiki/` (`index.html`, `wiki.css`, `wiki.js`) is a static, game-styled reader served with the site at
`/wiki/` and linked from the game. It renders `pages.json`, built from these files by `wiki/build_site.py`.
`CLAUDE.md`, `AGENTS.md` and `README.md` at the wiki root are not shown. It understands headings, lists, tables,
code, quotes, links, bold and italics: keep pages to that Markdown subset. Links to wiki pages become in-reader
routes; links to repo files open on GitHub.

## Log format

`log.md` is append-only, newest at the bottom, one heading per entry so `grep "^## \[" wiki/log.md | tail -5` works:

```
## [2026-12-01] ingest | Short title
- pages: decisions/geography-mapping.md, overview.md
- source: raw/2026-12-01-build-thread-decisions.md
```

Kinds: `init`, `ingest`, `query`, `lint`, `schema`.

## Working with other threads

Several agents work in this repo at once. Keep wiki edits inside `wiki/`, pull before you push, and never rewrite
someone else's raw file. If two pages disagree, the newer raw source wins; record the conflict in the log.
