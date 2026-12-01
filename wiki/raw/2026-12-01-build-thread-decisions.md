# Build thread decisions as of 2026-12-01 (captured, do not edit)

Captured by the wiki thread on 2026-12-01 ~12:15 UTC from the project thread "打造澳洲版 usaciv 遊戲並上線"
and from the project's shared memory. Paraphrased; who said it is noted.

**Blue (user), 2026-12-01 11:58 UTC, original ask:** make an Australian version of https://karpathy.ai/usaciv/
(Karpathy's usaciv, source published). Plan and execute. (1) Public repo under bluekidds on GitHub. (2) Split the
work across multiple agents by role (design, development, testing, deploy), matching the model to the job, e.g.
Haiku for low-level file work. (3) Find matching data sources and design a database and data pipeline for them.
(4) Goal: a playable Australian version online. Don't ask unless it means spending money; keep going.

**Blue, later the same hour:**
- The game must be in English and Traditional Chinese, with a language switch.
- Any action repeated more than three times becomes a reusable skill.
- Music: original, fits the game, **classical** style. Blue suggested "agy" = Google Antigravity using their
  Google AI Pro quota; it is a desktop IDE on Blue's computer and not usable from the cloud container.
- Avoid wasted work and context: no re-doing, no re-reading, tight briefs.
- Repo `bluekidds/auciv` was created by Blue at ~12:07 UTC.

**Build agent (Claude), 12:01-12:07 UTC:**
- Architecture read: Python pipeline (source → interim → builder → `web/data/*.json`) + plain Canvas front end
  that is almost entirely data-driven, so the port is mostly a data swap.
- Network access opened for ABS, Geoscience Australia, data.gov.au, Natural Earth, ETOPO hosts.
- Mapping: the 8 states/territories are "states"; SA4 regions are the "county"-level regions (lenses, region
  table); Significant Urban Areas (SUA) are cities. Data mainly from ABS 2021 Census DataPacks, ASGS boundaries,
  GA power stations / mines, etc.
- A turn-based "settler" (開拓者) game mode will be added so it is actually playable; EN / zh-Hant switch.
- Music: no agy in the container; original classical-style chamber score (piano, strings, flute) synthesised with
  Web Audio in the browser: calm andante while exploring, lively allegretto in game mode, stately passage on
  victory, switching with game state; may quote public-domain classics (Bach, Mozart, Satie). Free, no licensing.
  A hook will be left so recorded audio files can replace the synth later.
- Baseline usaciv source pushed to `bluekidds/auciv` keeping Karpathy's MIT licence. Deploy target: GitHub Pages.

**Project memory (written by the build thread):**
- Target site https://bluekidds.github.io/auciv/
- states = 8 STE (`fips` field holds ABS STE code "1".."8", `abbr` NSW..ACT); counties = SA4 (`geoid` = SA4 code);
  cities = SUA.
- Projection: Australian Albers (EPSG:3577 parameters) in `pipeline/core/geo.py`; 25 km hexes.
- Data endpoints: ABS ASGS 2021 via geo.abs.gov.au ArcGIS (layer 1 = generalised); ABS 2021 Census GCP DataPacks
  zips; ETOPO via CoastWatch ERDDAP; Natural Earth via raw.githubusercontent.
- Gold = state GSP; regions and cities get a share of state GSP by Census total personal income (modelled).
- i18n: `web/js/i18n.js` core (`t`, `addStrings`, `dataName` → `name_zh`); data files carry `*_zh` fields.
- Extras: game mode in `web/js/ext/game/`, music in `web/js/ext/music/`.
