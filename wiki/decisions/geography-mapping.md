---
title: Geography mapping: STE, SA4, SUA
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../raw/2026-12-01-build-thread-decisions.md]
---

# Geography mapping: STE, SA4, SUA

**Decision.** Keep usaciv's three levels and fill them with ABS ASGS 2021 units:

| usaciv level | auciv unit | Count | Id field in data |
|---|---|---|---|
| state | State/Territory (STE) | 8 (NSW, VIC, QLD, SA, WA, TAS, NT, ACT) | `fips` = STE code "1".."8", `abbr` |
| county | Statistical Area Level 4 (SA4) | 88 on the map (107 in ASGS 2021) | `geoid` = SA4 code |
| city / metro (CBSA) | Significant Urban Area (SUA) | 102 on the map (111 in the DataPacks) | city id |

**Why.** Field names stay the same so the front end and `docs/DATA_CONTRACTS.md` barely change. SA4 is the
smallest ABS region with good labour-market and Census coverage at a size close to a US county cluster; SUA is
the closest ABS analogue of a metro area (urban centres of 10,000+).

**Consequences.** "County" lenses become SA4 lenses (far fewer polygons than 3,100 US counties, so each is
bigger). **STE 9 (Other Territories: Jervis Bay, Christmas, Cocos, Norfolk) is dropped**, and so are the Lord Howe and
Macquarie island rings, which fall far outside the grid. SA4s and SUAs that are too small for a 25 km hex or lie
outside it do not appear, hence 88 and 102. UI labels say region / 區域, not county.
