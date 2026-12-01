---
title: Tests and checks
type: architecture
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../README.md]
---

# Tests and checks

| What | Command | State on ec9ebcf |
|---|---|---|
| Data contract + quality gate | `uv run python -m pipeline check` | 39 PASS |
| Python unit tests | `uv run python -m unittest discover -s tests` | 103 tests |
| Browser smoke test | `node tests/e2e/smoke.mjs` (Playwright) | passing |
| Founders rules | `node web/js/ext/game/rules.test.mjs` | passing |
| Wiki bundle + links | `python3 wiki/build_site.py --check` | passing |

Run only what failed while fixing; the full suite before a deploy.
