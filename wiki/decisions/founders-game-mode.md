---
title: Founders game mode
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../../docs/GAME_DESIGN.md, ../../web/js/ext/game/]
---

# Founders game mode

**Decision.** auciv is a game, not only a visualiser: **Founders (拓荒者)** is a turn-based settle-and-grow mode
on the real map. Full rules: `docs/GAME_DESIGN.md` (the source of truth; this page is a summary).

**Shape.** Start from one real city; 30 turns; about 10-15 minutes. Each turn: claim border hexes (Culture, or 2×
Gold), found settlements (≥ 3 hexes apart; Food + Production), grow citizens (max 10 each), build projects (silo,
workshop, market hall, school, theatre, volunteer brigade), research 8 advances with Science; then end turn
(settlements work their best hexes, every citizen eats 2 Food). From turn 3, events: real-risk hazards (bushfire,
flood, drought, storm: respond with Gold or endure) and boons (bumper season, festival, trade, new arrivals,
prospectors).

**Board from data.** Each land hex gets base yields 0-6 from land cover, relief, coast, rivers, resources and
wonders; city footprints add log₁₀(city yield ÷ median) bonuses; hazard risk per hex from cover and terrain.

**Winning.** Frontier 60 hexes, Knowledge 8 advances, Heritage 500 Culture, Growth 32 citizens, or Full term at
turn 30. Score × difficulty (Easy 0.8, Normal 1, Hard 1.3); laurels at 450 / 650 / 850.

**Code.** `web/js/ext/game/`: `rules.js` (pure, seeded, JSON state), `index.js` UI, `overlay.js` map,
`strings.js` EN / zh-Hant, `bot.js` greedy test player, `rules.test.mjs`. Saves in localStorage
`auciv.game.auto` and `auciv.game.slot`. Top-bar **Play** (flag) opens it.

**Balance.** Greedy bot on Normal wins around turns 18-30 on Australian data; the dry interior makes Food and coast
matter more. Levers: `claimCost`, `foundCost`, `growCost`, `ADV_COST`, `VICTORY`, `MEDALS` in `rules.js`.

*Earlier working name was "settler (開拓者)"; superseded by Founders / 拓荒者.*
