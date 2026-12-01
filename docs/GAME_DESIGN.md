# Founders: game design

**Founders** (zh-Hant 拓荒者) is a turn-based settle-and-grow game played on the real map. You start from one real
city and have 30 turns to grow a network of settlements across the land around it. You spend five yields, and the
real land, its resources and its hazards shape every turn. A game takes about 20 to 30 turns, or 10 to 15 minutes. It
runs entirely in the browser and works with any data set that follows `docs/DATA_CONTRACTS.md`. Nothing in it names
a real place: the cities, counties, resources and hazards all come from `web/data`.

Code: `web/js/ext/game/`. `rules.js` holds the pure rules (no DOM, seeded randomness, JSON state). `index.js` is the
UI, `overlay.js` draws the map, `strings.js` holds the English and zh-Hant strings, `bot.js` is a greedy player used
by the tests, and `rules.test.mjs` is the test suite. Styles are in `web/css/game.css`.

## The board (built once from the data)

Every land hex (`world.owner >= 0`) can be claimed. Water and foreign land cannot. Each hex gets base yields from
0 to 6:

| Yield | Main sources |
|---|---|
| Food | cropland, pasture and grass shares, wetland, coast, river; mountains −1 |
| Production | forest share, relief (hills or mountains), developed land, barren ground; mines and energy sites |
| Gold | coast, river, developed land; mines and energy sites |
| Science | developed land |
| Culture | alpine peaks, wonder sites, big wetlands, ice |

Hexes in a city's `footprint` get a bonus for each yield. The bonus is log₁₀(the city's yield ÷ the median city's
yield), so a big science city really does give more Science. The city's own hex gets the largest bonus. Each
`resources.json` site adds yields by category: mineral sites give Production and Gold, agricultural sites give Food,
and energy sites give some of both. Claiming a site for the first time also pays a one-off discovery bonus.

Each hex also gets a **hazard risk** from 0 to 1 for four hazards:

* **bushfire**: forest, shrub and grass cover;
* **flood**: wetland, river, coast and low elevation;
* **drought**: crop, pasture and shrub cover, and desert or barren ground;
* **storm**: coast.

A hazard lens (`disasters`, or any lens in group `hazards`) scales all four risks where the data has one. Missing
optional files, such as resources or wonders, only remove those features.

## A turn

1. **Act**, as often as your treasury allows:
   * **Claim** a land hex that touches your border. It costs Culture, or twice as much Gold, and the price rises
     with the size of your territory. You can also click a selected border hex a second time to claim it.
   * **Found** a settlement on or next to your land. It must be at least 3 hexes from any other settlement. It costs
     Food and Production, and the Production cost rises steeply with each settlement.
   * **Grow** a settlement by one citizen for Food (maximum 10 citizens).
   * **Build** projects in a settlement with Production, or buy them for twice the price in Gold:

     | Project | Effect |
     |---|---|
     | Grain silo | +2 Food |
     | Workshop | +2 Production |
     | Market hall | +3 Gold |
     | School | +2 Science |
     | Theatre | +2 Culture |
     | Volunteer brigade | hazards nearby do only mild harm |

   * **Research** one of 8 advances with Science. Each advance costs more than the last. They are Irrigation
     channels, Deep mining, Land surveying, Commerce, Hazard readiness, Universities, Broadcasting and Renewable grid.
2. **End turn.**
   * Each settlement works its own hex plus its best claimed hexes within 2 steps, one hex per citizen. Bigger
     settlements choose first.
   * Each settlement adds a base of +2 Food and +1 of every other yield.
   * Every citizen eats **2 Food**. If the larder goes negative, the largest settlement starves and loses a citizen.
3. **Event.** From turn 3 there is a chance of an event each turn: 25%, 35% or 45% depending on difficulty.
   * **Hazards**: bushfire, flood, drought or storm. Each strikes a hex of your territory, picked in proportion to
     that hazard's real risk. You choose either to **respond** (pay Gold for mild harm) or to **endure** (full harm):
     * bushfire scorches hexes so they yield nothing for 2 or 3 turns, and burns Production;
     * a flood washes away Food and can cost a citizen;
     * a drought halves Food income for 1 or 3 turns;
     * a storm costs Gold and scorches a coastal hex.
   * **Boons**: bumper season (+Food), festival (+Culture), trade (+Gold, if you have coast), new arrivals
     (+1 citizen). **Prospectors** reveal a real resource site near your border, and claiming it pays double the
     discovery bonus.

## Winning

The game ends early when you reach a **victory**:

| Victory | Condition |
|---|---|
| Frontier | 60 hexes |
| Knowledge | all 8 advances |
| Heritage | 500 Culture earned |
| Growth | 32 citizens |

Otherwise it ends after turn 30 ("Full term").

**Score** adds up these parts:

| Part | Points |
|---|---|
| each hex | 2 |
| each citizen | 5 |
| each settlement | 10 |
| each advance | 12 |
| each project | 4 |
| Culture earned | 1 per 5 |
| Gold in the treasury | 1 per 10 |
| victory | 100, plus 5 per turn left |

The total is then multiplied by the difficulty: Easy ×0.8, Normal ×1, Hard ×1.3. Laurels are awarded at
450 (bronze), 650 (silver) and 850 (gold).

**Difficulty** sets the starting treasury, the cost multiplier (0.85, 1 or 1.2), how often events happen, how much
harm they do, and the score multiplier.

## Balance notes

The greedy test bot was run on both the US and the Australian data:

* On **Normal**, it wins in about turns 18 to 25 on US data and 18 to 30 on Australian data.
* The Australian interior is dry, so Food and the coast matter more there, and island starts are boxed in.
* A human player who spends less efficiently should reach a victory near the turn limit, or finish the full term
  with a bronze or silver laurel.

The levers for rebalancing are the cost formulas in `rules.js` (`claimCost`, `foundCost`, `growCost`, `ADV_COST`)
and the `VICTORY` and `MEDALS` constants.

## UI

* The top-bar **Play** button (flag icon) opens the `game` mode. It uses the right-hand dock, which becomes a bottom
  sheet on phones.
* **Start screen**: continue the autosaved game, pick a start city (filter the list or click the map), and pick a
  difficulty.
* **HUD**: turn, difficulty and score; the five yields with this turn's net change; the pending event card; the
  selected hex (yields, terrain, resource, hazard levels, and claim or found buttons); the settlement panel (grow and
  projects); the settlements list (click one to fly to it); advances; progress toward each victory; the chronicle (the
  event log); Save, Load and New game; and **End turn**.
* **Map**: claimed land is tinted with a gold border, and worked hexes are brighter. Scorched hexes are dark. When
  zoomed in, the claimable frontier is dashed. The pending hazard is red, and prospected deposits are ringed in cyan.
  Settlement markers show their number of citizens.
* **End screen**: the victory (or Full term), the final score and laurel, the score breakdown, and Play again.
* **Saving**: `localStorage` keeps `auciv.game.auto`, written after every action, and `auciv.game.slot` for Save and
  Load. A save that no longer fits the map data is ignored.
* **Language**: all strings go through `t()`, in English and zh-Hant. Place names use `dataName()`.
* **Esc** closes the end screen, then leaves the mode. The game stays saved and **Play** resumes it.

## Founders 2 (2026-12-01): rivals, charters, choices

A playtest found v1 dull: no opposition, the same result for every seed, Gold piling up unused, and no goal shorter
than the four 30-turn victories. Version 2 (save format `v: 2`) adds:

* **Rival colonies** (`s.rivals`, same shape as the player state): 2 on Easy, 3 otherwise. One starts 8 to 14 hexes
  away so borders meet mid-game; the others come from a random order of the 14 biggest cities. Personas
  (expansionist, builder, scholar) set how many tiles they claim. They earn income × `DIFFICULTIES[d].rival`
  (0.45 / 0.65 / 0.85), spend Gold on projects and land, and annex border tiles once established (sooner when hostile).
  A rival wins at 100 tiles or 45 citizens, and then the player loses.
* **Ownership**: a cell belongs to one colony. `annex` takes a rival border tile for 3× the claim cost (not next to
  their settlement), which makes them hostile.
* **State traits** from the start city's first state (`TRAITS`).
* **Choice events** (`CHOICES`): two options with a trade-off instead of automatic boons.
* **Charters**: pick one of two short goals; meet it within 5 turns for a reward and +15 score.
* **Free border growth**: each settlement takes its best free nearby tile every 4 turns.
* Victory thresholds rose (frontier 100, heritage 800, growth 45) and advances cost more, so games last 25 to 30 turns.

Balance check, 32 bot games per row (8 start cities × 4 seeds): with a greedy player on Normal, the average game
lasts 25.8 turns, the player wins 59% early, and rivals win 22%. With a casual player (2 claims a turn, no Gold
spending), rivals win 31%. Big starts (Sydney, Canberra) win by turn 17 to 23; remote starts (Alice Springs, Darwin)
are the hard games.
