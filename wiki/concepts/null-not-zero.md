---
title: Data honesty rules
type: concept
status: current
updated: 2026-12-01
sources: [../../docs/DATA_CONTRACTS.md, ../../README.md]
---

# Data honesty rules

Inherited from usaciv and kept for auciv:
- **null means no data; never write 0 for unknown.** Suppressed figures are null or marked ≈.
- **Selections are rules, not opinions:** wonders, forts, trade routes are picked by rules published in the data.
- **Every lens states its caveat.**
- **Modelled numbers are labelled** (auciv's Gold below state level is modelled).
- **Provenance is automatic:** every download is in a manifest; `sources.json` cites only files actually used.
- ABS perturbs small Census cells (random adjustment), so small-area counts are approximate: say so in lenses.
