---
title: ABS 2021 Census DataPacks
type: source
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../raw/2026-12-01-build-thread-decisions.md]
---

# ABS 2021 Census DataPacks

**Publisher:** Australian Bureau of Statistics. **Licence:** CC BY 4.0 (credit ABS).
**What:** General Community Profile (GCP) DataPacks, CSV zips per geography (STE, SA4, SUA, …), Census night 10 Aug 2021.
**Used for:** yields (industry of employment), citizens rows (occupation, age, commute, education, birthplace),
lenses (income, education, housing, etc.), the share key for [Gold](../decisions/gold-yield-model.md).
**Quirks:** cells are randomly perturbed for confidentiality, so small counts do not add up exactly; table ids are
G01…G62 with long column names; place-of-usual-residence counts. Module `abs_census` reads the AUS, STE, SA4 and SUA packs;
columns are stored as `"<table>.<column>"`, e.g. `G54.P_Tot_Tot`. URLs and layouts: `docs/AU_SOURCES.md` §2.
