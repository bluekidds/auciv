---
title: ABS population (ERP) and Gross State Product
type: source
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../docs/AU_SOURCES.md]
---

# ABS population (ERP) and Gross State Product

**Publisher:** Australian Bureau of Statistics. **Licence:** CC BY 4.0.

- **`abs_erp`**: Estimated Resident Population via the ABS Data API, dataflow `ABS_ANNUAL_ERP_ASGS2021` (STE, SA4),
  plus the 3218.0 xlsx (32180DS0004) for SUAs. Years 2021 → 2025. Used for growth.
- **`abs_gsp`**: Australian National Accounts: State Accounts, cat. 5220.0 Table 1 xlsx (5220001), current prices,
  FY 2025-26. No API for states. Used for [Gold](../decisions/gold-yield-model.md).
