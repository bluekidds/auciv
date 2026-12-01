---
title: Yields (Food, Production, Gold, Science, Culture)
type: concept
status: current
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../pipeline/build/yields.py]
---

# Yields (Food, Production, Gold, Science, Culture)

Yields are **names given to real figures**. In auciv the job yields are 2021 Census workers by industry (table
G54, place of usual residence); Gold is money.

| Yield | usaciv | auciv |
|---|---|---|
| Food (糧食) | ACS agriculture workers | G54 agriculture, forestry & fishing workers |
| Production (生產) | ACS industry jobs | G54 manufacturing + construction + mining |
| Gold (金錢) | BEA GDP | State GSP; cities and regions get GSP × income share (G17), ≈ ([decision](../decisions/gold-yield-model.md)) |
| Science (科學) | ACS industry jobs | G54 professional, scientific & technical + information media & telecoms |
| Culture (文化) | ACS industry jobs | G54 arts & recreation |

In the [Founders game](../decisions/founders-game-mode.md) the same five yields are a currency, with per-hex base
yields derived from terrain plus city bonuses.
