---
title: Gold yield: state GSP shared by income
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-decisions.md, ../pipeline/build/yields.py]
---

# Gold yield: state GSP shared by income

**Decision.** Gold = **Gross State Product** (ABS Australian National Accounts: State Accounts). ABS does not
publish GDP for SA4s or urban areas, so regions and cities get a share of their state's GSP in proportion to
2021 Census **total personal income**. This is **modelled** and must be labelled ≈ in the UI and the Almanac.

**Other yields** keep usaciv's meaning (job counts by industry, counted where people live): Food = agriculture,
forestry and fishing workers, etc., now from Census industry of employment (ANZSIC) instead of ACS C24030. See
[yields](../concepts/yields.md).

**Why.** Keeps the yield bar comparable across levels without inventing data; the model is simple and stated.
