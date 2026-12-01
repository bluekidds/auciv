---
title: Music: classical style, synthesised with Web Audio
type: decision
status: accepted
updated: 2026-12-01
sources: [../raw/2026-12-01-build-thread-landed.md, ../raw/2026-12-01-build-thread-decisions.md, ../web/dev/trailer/score.js]
---

# Music: classical style, synthesised with Web Audio

**Decision.** Original classical-style chamber music (piano, strings, flute), synthesised live in the browser
with the Web Audio API, in `web/js/ext/music/` (`engine.js` generative score, `index.js` top-bar speaker
toggle, key **M**, volume in localStorage `auciv.music`, API `app.music.{play, stop, toggle, setVolume, stinger}`). Calm andante while exploring, lively allegretto in game mode,
stately passage on victory; switches with game state. May quote public-domain works (Bach, Mozart, Satie).

**Why.** Blue asked for classical music that fits the game. Blue's suggested tool (Google Antigravity with the
AI Pro quota) runs on Blue's own computer and is a coding IDE, not a music generator, so it is not usable from the
cloud. Synthesis is free, licence-free and has precedent: usaciv's trailer score (`web/dev/trailer/score.js`).

**Hook.** Leave a way to swap in recorded audio files later (e.g. if Blue makes them with a Google music model).
