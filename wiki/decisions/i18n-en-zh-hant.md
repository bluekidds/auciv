---
title: Bilingual UI: English and Traditional Chinese
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-decisions.md]
---

# Bilingual UI: English and Traditional Chinese

**Decision.** Ship English and Traditional Chinese (繁體中文) with a switch. Requested by Blue.

**Design (from the build thread).** `web/js/i18n.js`: `t(key)` for UI strings, `addStrings(lang, dict)` so
extensions register their own, `dataName(obj)` returns `obj.name_zh` in zh-Hant mode. Data files carry `*_zh`
fields for place names. **Unverified** until merged: storage of the chosen language (likely URL hash or
localStorage) and the zh-Hant place-name source.

**Rule for all new UI.** No hard-coded user-facing strings: go through `t()`, add both languages.
