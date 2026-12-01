---
title: Deploy on GitHub Pages
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../raw/2026-12-01-build-thread-decisions.md, ../README.md]
---

# Deploy on GitHub Pages

**Decision.** Public repo `bluekidds/auciv`; static site from `web/` served on GitHub Pages at
https://bluekidds.github.io/auciv/.

**Remember (from usaciv README).** Replace the address `karpathy.ai/usaciv` in `web/index.html` (social-card tags),
`SITE_URL` in `web/js/app/share.js` and `web/dev/trailer/storyboard.js`. Built data in `web/data/` is committed,
so Pages needs no build step. **Deploy:** `scripts/deploy_pages.sh` copies `web/` minus `dev/`, adds `.nojekyll`,
and force-pushes it to the `gh-pages` branch. The wiki reader ships with it at `/wiki/`. Raw downloads (`data/raw/`, ~hundreds of MB) are not committed.
