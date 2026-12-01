# Karpathy "LLM wiki" idea file (summary, captured 2026-12-01)

Source: https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f (linked by Blue as the model for this wiki).

- Instead of RAG over raw documents, an LLM incrementally builds and maintains a persistent, compounding wiki of
  markdown files that sits between you and the raw sources.
- Three layers: raw sources (immutable, read-only to the LLM); the wiki (LLM-generated pages: summaries, entities,
  concepts, comparisons, overview, synthesis; the LLM owns it); the schema (CLAUDE.md / AGENTS.md: structure,
  conventions, workflows).
- `index.md`: catalogue, a link + one-line summary per page, grouped by category; read first on every query.
- `log.md`: append-only chronology; consistent prefix like `## [2026-04-02] ingest | Title` so it greps.
- Ingest: read source, discuss takeaways, write summary page, update index, update related pages (often 10-15),
  append to log. Query: search pages, answer with citations, file good answers back as pages. Lint: contradictions,
  stale claims, orphans, missing pages and cross-links, data gaps.
- "The wiki is just a git repo of markdown files." Everything is optional and modular.
