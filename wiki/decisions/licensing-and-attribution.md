---
title: Licensing and attribution
type: decision
status: accepted
updated: 2026-12-01
sources: [../LICENSE, ../README.md]
---

# Licensing and attribution

**Decision.** Keep Karpathy's MIT licence and copyright notice (code only). Credit usaciv in the README and the
in-app help. Data licences differ: ABS and Geoscience Australia data are mostly **CC BY 4.0**, which requires
attribution: the Almanac (`sources.json`, generated from each `SourceInfo`) is where that credit lives, so every
new source must fill in `publisher` and `license`. Do not copy any commercial game's names, art or music.
