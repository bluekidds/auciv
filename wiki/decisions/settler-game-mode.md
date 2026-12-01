---
title: Turn-based settler game mode
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-decisions.md]
---

# Turn-based settler game mode

**Decision.** Add a playable turn-based mode, "settler" (開拓者), so auciv is a game, not only a visualiser
(usaciv says of itself: "A visualizer (not a game)"). Lives in `web/js/ext/game/` as an extension built on the
app API (`registerMode`, `registerOverlay`, `ui.dock`), so the map code stays untouched.

**Planned shape (build thread, not yet final):** found cities on real hexes, collect yields from real data, take
turns. Rules, victory conditions and balance are **open**: see [open questions](../open-questions.md).
