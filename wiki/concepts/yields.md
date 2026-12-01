---
title: Yields (Food, Production, Gold, Science, Culture)
type: concept
status: current
updated: 2026-12-01
sources: [../../pipeline/build/yields.py, ../../README.md]
---

# Yields (Food, Production, Gold, Science, Culture)

Yields are **names given to real figures**, defined in `pipeline/build/yields.py`.

| Yield | usaciv | auciv |
|---|---|---|
| Food (糧食) | ACS agriculture, forestry, fishing & hunting workers | Census 2021 ANZSIC A workers (**Planned**) |
| Production (生產) | ACS industry job counts | Census industry job counts (**Planned**) |
| Gold (金錢) | BEA GDP by county | State GSP shared by income, ≈ ([decision](../decisions/gold-yield-model.md)) |
| Science (科學) | ACS industry job counts | Census industry job counts (**Planned**) |
| Culture (文化) | ACS industry job counts | Census industry job counts (**Planned**) |

Job counts are by place of **residence**, not workplace. Exact industry-to-yield mapping for ANZSIC divisions is
**open**: record it here when the build thread commits it.
