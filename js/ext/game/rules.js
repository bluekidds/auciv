// "Founders" game rules: pure, DOM-free state transitions (see docs/GAME_DESIGN.md).
//
//   const board = buildBoard({world, cities, resources, lenses, wonders});   // once per data set
//   let s = newGame(board, {cityId, difficulty, seed});
//   claim(s, board, cell) / found(s, board, cell) / grow(s, board, k) / build(s, board, k, id) / buy(...)
//   research(s, board, id) / resolve(s, board, choice) / endTurn(s, board)
//   income(s, board) → {total: [5], bySettlement, worked}   score(s, board) → {total, parts}
//
// Every action returns {ok: true, ...} or {ok: false, why: "<reason key>"} and mutates the state only on success.
// State is plain JSON (save/load = JSON.stringify/parse). The only randomness is the seeded generator in s.rng.
// Nothing here names a real place: the board is built from whatever the data files contain.
import { makeGrid } from "../../hex.js";

export const YIELDS = ["food", "production", "gold", "science", "culture"];
const F = 0, P = 1, G = 2, S = 3, C = 4;

export const DIFFICULTIES = {
  easy: { cost: 0.85, events: 0.45, harm: 0.75, mult: 0.8, start: [25, 20, 30, 0, 12], pop: 2, rival: 0.45, rivals: 2 },
  normal: { cost: 1, events: 0.5, harm: 1, mult: 1, start: [15, 12, 20, 0, 8], pop: 1, rival: 0.65, rivals: 3 },
  hard: { cost: 1.2, events: 0.55, harm: 1.3, mult: 1.3, start: [8, 6, 10, 0, 4], pop: 1, rival: 0.85, rivals: 3 },
};

// Rival colonies: AI factions that start in other big cities and race you for the land.
export const RIVAL_COLORS = ["#e0645a", "#58a9e6", "#a77de0"];
export const PERSONAS = ["expansionist", "builder", "scholar"];
const PERSONA_CLAIMS = { expansionist: 2, builder: 1, scholar: 1 };

// A colony's charter from the state it starts in (its first listed state).
export const TRAITS = {
  NSW: { port: 2 }, // +2 Gold per coastal settlement
  VIC: { rush: 2, prod: 1 }, // mineral finds pay double, +1 Production per settlement
  QLD: { food: 2 }, // +2 Food per settlement
  WA: { iron: 1, claim: 0.85 }, // mineral and hill tiles +1 Production, claims 15% cheaper
  SA: { sci: 1.3 }, // Science ×1.3
  TAS: { haven: 0.6, cult: 1 }, // hazards 40% rarer, +1 Culture per settlement
  NT: { claim: 0.7 }, // claims 30% cheaper
  ACT: { sci1: 1, cult: 1 }, // +1 Science and +1 Culture per settlement
};
const trait = (s) => TRAITS[s.trait] || {};
export const CHARTER_TURNS = 5;

export const MAX_TURNS = 30;
export const MAX_POP = 10;
export const WORK_RADIUS = 2;
export const FOOD_PER_POP = 2;
export const MIN_SPACING = 3;
// Early victories (checked at the end of each turn) and the medal thresholds for the final score.
export const VICTORY = { frontier: 100, knowledge: null /* all advances */, heritage: 800, growth: 45 };
export const MEDALS = [["gold", 1100], ["silver", 850], ["bronze", 600]];

export const PROJECTS = [
  { id: "granary", cost: 15, add: [2, 0, 0, 0, 0] },
  { id: "workshop", cost: 18, add: [0, 2, 0, 0, 0] },
  { id: "market", cost: 22, add: [0, 0, 3, 0, 0] },
  { id: "school", cost: 24, add: [0, 0, 0, 2, 0] },
  { id: "theatre", cost: 24, add: [0, 0, 0, 0, 2] },
  { id: "brigade", cost: 16, add: [0, 0, 0, 0, 0] }, // resilience: hazards near this settlement do half harm
];
export const ADVANCES = ["irrigation", "mining", "surveying", "commerce", "firecraft", "universities", "broadcasting", "renewables"];
const ADV_COST = [20, 34, 52, 74, 100, 130, 165, 205];

export const HAZARDS = ["bushfire", "flood", "drought", "storm"];

// --- small helpers ---------------------------------------------------------------------------------------------------

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const has = (s, adv) => s.advances.includes(adv);

export function rand(s) {
  // mulberry32 on s.rng (a uint32): deterministic across save/load
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function pickWeighted(s, items, weight) {
  const ws = items.map(weight);
  const tot = ws.reduce((a, b) => a + b, 0);
  if (!(tot > 0)) return null;
  let r = rand(s) * tot;
  for (let k = 0; k < items.length; k++) if ((r -= ws[k]) < 0) return items[k];
  return items[items.length - 1];
}

function cube(grid, i) {
  const col = i % grid.cols, row = (i / grid.cols) | 0;
  const x = col - ((row - (row & 1)) >> 1);
  return [x, row, -x - row];
}
export function hexDist(grid, a, b) {
  const p = cube(grid, a), q = cube(grid, b);
  return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
}
export function neighbours(grid, i) {
  const out = [];
  for (let d = 0; d < 6; d++) {
    const j = grid.neighbour(i, d);
    if (j >= 0) out.push(j);
  }
  return out;
}
/** Cells within distance r of i (including i). */
export function ring(grid, i, r) {
  const seen = new Set([i]);
  let edge = [i];
  for (let k = 0; k < r; k++) {
    const next = [];
    for (const c of edge) for (const n of neighbours(grid, c)) if (!seen.has(n)) { seen.add(n); next.push(n); }
    edge = next;
  }
  return [...seen];
}

// --- factions and land ownership ------------------------------------------------------------------------------------
// The player is the root state (fid 0); rivals live in s.rivals with the same shape, so every rule works on either.
// Who owns each cell is a Map kept on the root as a non-enumerable property (never saved) and rebuilt when missing.

export const factions = (root) => [root, ...(root.rivals || [])];
const rootOf = (f) => f.__root || f;
const fidOf = (f) => f.fid | 0;
const hidden = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, writable: true, configurable: true });

/** Link rivals to the root (after newGame or a load) and drop the cached ownership map. */
export function attach(root) {
  for (const r of root.rivals || []) hidden(r, "__root", root);
  hidden(root, "__occ", null);
  return root;
}
export function owners(f) {
  const root = rootOf(f);
  if (!root.__occ) {
    const m = new Map();
    for (const x of factions(root)) for (const c of x.territory) m.set(c, fidOf(x));
    hidden(root, "__occ", m);
  }
  return root.__occ;
}
export const ownerOf = (f, cell) => owners(f).get(cell);
export const factionById = (root, fid) => (fid ? root.rivals?.[fid - 1] : root);
const allSettlements = (f) => factions(rootOf(f)).flatMap((x) => x.settlements);

// --- the board: per-cell yields and hazards from the real data -------------------------------------------------------

/**
 * data: {world (world.json), cities, resources?, lenses?, wonders?}. Returns the static board shared by every game.
 *   land[i]   1 = claimable (land the map owns: world.owner >= 0)
 *   base      Int8Array(size * 5) base tile yields
 *   hazard    {bushfire, flood, drought, storm}: Float32Array risk 0..1 per cell
 *   resAt     Map cell → resources item index;  cityAt  Map cell → city (largest city whose footprint has the cell)
 */
export function buildBoard(data) {
  const world = data.world;
  const grid = makeGrid(world.grid);
  const N = grid.size;
  const own = world.owner, water = world.water || [], relief = world.relief || [], cover = world.cover || [];
  const pct = world.pct || {};
  const land = new Uint8Array(N);
  for (let i = 0; i < N; i++) land[i] = own[i] >= 0 ? 1 : 0;

  // rivers: the cells their polylines pass through
  const river = new Uint8Array(N);
  for (const r of world.rivers || []) {
    const pts = r.pts || [];
    for (let k = 0; k + 1 < pts.length; k += 2) {
      const x0 = pts[k], y0 = pts[k + 1];
      const x1 = k + 3 < pts.length ? pts[k + 2] : x0, y1 = k + 3 < pts.length ? pts[k + 3] : y0;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (grid.R * 0.5)));
      for (let j = 0; j < steps; j++) {
        const c = grid.cellAt(x0 + ((x1 - x0) * j) / steps, y0 + ((y1 - y0) * j) / steps);
        if (c >= 0) river[c] = 1;
      }
    }
  }
  const coastal = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!land[i]) continue;
    for (const n of neighbours(grid, i)) if (own[n] === -1 || (water[n] | 0) > 0) { coastal[i] = 1; break; }
  }

  // land-cover shares (0..100); fall back to the dominant cover class when the cell has no samples
  const COVER_SHARE = { 1: "forest", 2: "forest", 3: "forest", 4: "shrub", 5: "grass", 6: "pasture", 7: "crop", 8: "wetland", 9: "developed" };
  const share = (key, i) => {
    const v = pct[key]?.[i] | 0;
    if (v) return v;
    let sum = 0;
    for (const k in pct) sum += pct[k]?.[i] | 0;
    if (sum > 0) return 0;
    return COVER_SHARE[cover[i] | 0] === key ? 70 : 0;
  };

  // hazard lens (FEMA declarations today; any lens in a "hazards" group or with id "disasters" works)
  const lensList = data.lenses?.lenses || [];
  const hz = lensList.find((l) => l.id === "disasters") || lensList.find((l) => l.group === "hazards" && l.format !== "category");
  const hzMax = hz ? Math.max(1, +(hz.domain?.[1] ?? 10)) : 1;

  const resAt = new Map();
  const typeCat = new Map((data.resources?.types || []).map((t) => [t.id, t.category]));
  (data.resources?.items || []).forEach((it, k) => {
    if (it.cell != null && it.cell >= 0 && it.cell < N && land[it.cell] && !resAt.has(it.cell)) resAt.set(it.cell, k);
  });
  const wonderAt = new Set();
  for (const wd of data.wonders?.wonders || []) if (wd.cell != null && wd.cell >= 0) wonderAt.add(wd.cell);

  // cities: log-ratio of each yield to the median city's, as a 0..3 bonus factor
  const cities = data.cities || [];
  const med = YIELDS.map((k) => {
    const v = cities.map((c) => c.yields?.[k]).filter((x) => x > 0).sort((a, b) => a - b);
    return v.length ? v[v.length >> 1] : 1;
  });
  const cityFactor = (c) => YIELDS.map((k, j) => (c.yields?.[k] > 0 ? clamp(Math.log10(c.yields[k] / med[j]) + 0.6, 0, 3) : 0));
  const cityAt = new Map(), cityCentre = new Map();
  for (const c of cities) {
    if (c.cell != null && land[c.cell] && !cityCentre.has(c.cell)) cityCentre.set(c.cell, c);
    for (const cell of c.footprint || [c.cell]) if (cell != null && land[cell] && !cityAt.has(cell)) cityAt.set(cell, c);
  }

  const base = new Int8Array(N * 5);
  const hazard = { bushfire: new Float32Array(N), flood: new Float32Array(N), drought: new Float32Array(N), storm: new Float32Array(N) };
  const factors = new Map();
  for (let i = 0; i < N; i++) {
    if (!land[i]) continue;
    const crop = share("crop", i), past = share("pasture", i), grass = share("grass", i), shrub = share("shrub", i);
    const forest = share("forest", i), wet = share("wetland", i), dev = share("developed", i);
    const rel = relief[i] | 0, cv = cover[i] | 0;
    const y = [0, 0, 0, 0, 0];
    y[F] = 0.6 + crop / 25 + (past + grass) / 55 + wet / 60 + coastal[i] * 0.8 + river[i] * 0.9 - (rel >= 2 ? 1 : 0);
    y[P] = 0.3 + forest / 35 + [0, 1, 1.8, 2.2][rel] + dev / 60 + (cv === 10 ? 0.4 : 0);
    y[G] = coastal[i] * 0.9 + river[i] * 0.6 + dev / 35;
    y[S] = dev / 45;
    y[C] = (rel === 3 ? 1 : 0) + (wonderAt.has(i) ? 2 : 0) + (wet > 40 ? 0.5 : 0) + (cv === 11 ? 1 : 0);
    const ri = resAt.get(i);
    if (ri != null) {
      const cat = typeCat.get(data.resources.items[ri].type);
      if (cat === "mineral") { y[P] += 2; y[G] += 1; }
      else if (cat === "agri") y[F] += 2;
      else { y[P] += 1; y[G] += 1; }
    }
    const city = cityAt.get(i);
    if (city) {
      let f = factors.get(city);
      if (!f) factors.set(city, (f = cityFactor(city)));
      const centre = cityCentre.get(i) === city;
      for (let k = 0; k < 5; k++) y[k] += centre ? 0.5 + f[k] : f[k] / 2.2;
    }
    for (let k = 0; k < 5; k++) base[i * 5 + k] = clamp(Math.round(y[k] * 0.8), 0, 6);

    const m = 1 + (hz ? clamp(+hz.values?.[i] || 0, 0, hzMax) / hzMax : 0.3);
    hazard.bushfire[i] = clamp(((forest + shrub + grass * 0.7) / 100) * m * 0.7, 0, 1);
    hazard.flood[i] = clamp((wet / 100 + river[i] * 0.45 + coastal[i] * 0.2 + ((world.elev?.[i] ?? 500) < 60 ? 0.2 : 0)) * m * 0.6, 0, 1);
    hazard.drought[i] = clamp(((crop + past + shrub) / 100 + (cv === 4 || cv === 10 ? 0.4 : 0)) * m * 0.55, 0, 1);
    hazard.storm[i] = clamp(coastal[i] * 0.55 * m, 0, 1);
  }
  return { grid, size: N, land, river, coastal, base, hazard, resAt, cityAt, cityCentre, resources: data.resources || { types: [], items: [] }, typeCat, world, cities };
}

export function cellYields(board, i) {
  const o = i * 5, b = board.base;
  return [b[o], b[o + 1], b[o + 2], b[o + 3], b[o + 4]];
}

/** The settlement name reference for a new settlement at cell: a city whose footprint has it, else its county. */
export function nameRefAt(board, cell, n) {
  const c = board.cityAt.get(cell);
  if (c) return { c: c.id };
  const k = board.world.county?.[cell];
  if (k != null && k >= 0) return { k };
  return { n };
}

// --- a new game ------------------------------------------------------------------------------------------------------

export function startCandidates(board, n = 60) {
  return board.cities.filter((c) => c.cell != null && board.land[c.cell]).slice(0, n);
}

export const stateOf = (city) => city?.states?.[0] || null;

function newFaction(board, city, fid, diff, extra = {}) {
  const d = DIFFICULTIES[diff];
  return {
    fid, start: city.id, trait: TRAITS[stateOf(city)] ? stateOf(city) : null, turn: 1, difficulty: diff,
    stock: [...d.start], earned: [0, 0, 0, 0, 0], territory: [], settlements: [], advances: [], scorched: {}, drought: 0,
    revealed: [], discovered: [], pending: null, log: [], over: null, perks: {}, ...extra,
  };
}
function plant(f, board, city, pop) {
  f.settlements.push({ cell: city.cell, name: { c: city.id }, pop, b: [], t: 1 });
  addTerritory(f, board, city.cell);
  for (const n of neighbours(board.grid, city.cell)) if (board.land[n]) addTerritory(f, board, n, true);
}

/** Rival starts: the biggest cities far from the player and each other, preferring other states. */
export function rivalStarts(board, city, n, rnd = Math.random) {
  const all = board.cities.filter((c) => c.cell != null && board.land[c.cell] && c.id !== city.id);
  // a random order among the 14 biggest cities (a different rival line-up each game), then the rest by size
  const top = all.slice(0, 14).map((c) => [rnd(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const pool = [...top, ...all.slice(14)];
  const picked = [];
  // one close neighbour (8 to 14 hexes away) among the 40 biggest cities, so borders meet mid-game
  const near = all.slice(0, 40).filter((c) => { const d = hexDist(board.grid, city.cell, c.cell); return d >= 8 && d <= 14; })
    .map((c) => [rnd(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1])[0];
  if (near && n > 0) picked.push(near);
  const far = (c, minD) => [city, ...picked].every((x) => hexDist(board.grid, x.cell, c.cell) >= minD);
  const states = () => new Set([city, ...picked].map(stateOf));
  for (const minD of [16, 12, 9, 6]) {
    for (const c of pool) if (picked.length < n && !picked.includes(c) && far(c, minD) && !states().has(stateOf(c))) picked.push(c);
    for (const c of pool) if (picked.length < n && !picked.includes(c) && far(c, minD)) picked.push(c);
    if (picked.length >= n) break;
  }
  return picked;
}

export function newGame(board, { cityId, difficulty = "normal", seed = 1, rivals } = {}) {
  const diff = DIFFICULTIES[difficulty] ? difficulty : "normal";
  const city = board.cities.find((c) => c.id === cityId) || startCandidates(board, 1)[0];
  if (!city) throw new Error("no start city");
  const d = DIFFICULTIES[diff];
  const s = newFaction(board, city, 0, diff, {
    v: 2, seed: seed >>> 0, rng: seed >>> 0, maxTurns: MAX_TURNS, last: null, rivals: [], charters: 0, charter: null, offer: null,
  });
  attach(s);
  plant(s, board, city, d.pop);
  const n = rivals ?? d.rivals;
  const order = [0, 1, 2].sort(() => rand(s) - 0.5);
  rivalStarts(board, city, n, () => rand(s)).forEach((c, k) => {
    const r = newFaction(board, c, k + 1, diff, { color: RIVAL_COLORS[k % RIVAL_COLORS.length], persona: PERSONAS[order[k % 3]], mood: 0, truce: 0 });
    s.rivals.push(r);
    attach(s);
    plant(r, board, c, d.pop);
  });
  log(s, "log.start", { place: { c: city.id } });
  s.offer = charterOffer(s, board);
  return s;
}

function log(s, k, v = {}) {
  s.log.push({ t: s.turn, k, v });
  const cap = s.fid ? 8 : 120;
  if (s.log.length > cap) s.log.splice(0, s.log.length - cap);
}

function addTerritory(s, board, cell, quiet = false) {
  if (s.territory.includes(cell)) return false;
  const o = ownerOf(s, cell);
  if (o != null && o !== fidOf(s)) return false;
  s.territory.push(cell);
  owners(s).set(cell, fidOf(s));
  const ri = board.resAt.get(cell);
  if (ri != null && !s.discovered.includes(cell)) {
    s.discovered.push(cell);
    const cat = board.typeCat.get(board.resources.items[ri].type);
    const rich = s.revealed.includes(cell) ? 2 : 1;
    const gain = cat === "agri" ? [15, 0, 4, 0, 0] : cat === "mineral" ? [0, 12, 12, 0, 0] : [0, 10, 8, 0, 0];
    if (cat === "mineral" && trait(s).rush) for (let k = 0; k < 5; k++) gain[k] *= trait(s).rush;
    for (let k = 0; k < 5; k++) { s.stock[k] += gain[k] * rich; s.earned[k] += gain[k] * rich; }
    log(s, rich > 1 ? "log.discover.rich" : "log.discover", { res: ri, gain: gain.map((x) => x * rich) });
  }
  return true;
}
function removeTerritory(f, cell) {
  const i = f.territory.indexOf(cell);
  if (i < 0) return;
  f.territory.splice(i, 1);
  owners(f).delete(cell);
  delete f.scorched[cell];
}

// --- derived numbers -------------------------------------------------------------------------------------------------

const costMul = (s) => DIFFICULTIES[s.difficulty].cost;
export const claimCost = (s) => Math.max(2, Math.round((3 + 0.4 * s.territory.length) * costMul(s) * (has(s, "surveying") ? 0.65 : 1) * (trait(s).claim || 1)));
export const annexCost = (s) => claimCost(s) * 3;
export const foundCost = (s) => [Math.round(15 * costMul(s)), Math.round((30 + 16 * (s.settlements.length - 1) + 7 * (s.settlements.length - 1) ** 2) * costMul(s))]; // [food, production]
export const growCost = (s, st) => Math.round((12 + 10 * st.pop) * costMul(s));
export const projectCost = (s, p) => Math.round(p.cost * costMul(s));
export const advanceCost = (s) => Math.round((ADV_COST[s.advances.length] ?? 99) * costMul(s));
export const nextAdvanceCost = advanceCost;

export function isScorched(s, cell) {
  return (s.scorched[cell] | 0) >= s.turn;
}

/** A tile's yields for this player (advances, scorching). */
export function tileYields(s, board, cell) {
  const y = cellYields(board, cell);
  if (isScorched(s, cell)) return [0, 0, 0, 0, 0];
  const ri = board.resAt.get(cell);
  const cat = ri != null ? board.typeCat.get(board.resources.items[ri].type) : null;
  if (has(s, "irrigation") && (y[F] >= 2 || board.river[cell])) y[F] += 1;
  if (has(s, "mining") && (cat === "mineral" || (board.world.relief?.[cell] | 0) >= 1)) y[P] += cat === "mineral" ? 2 : 1;
  if (has(s, "renewables") && cat === "energy") { y[G] += 2; y[P] += 1; }
  if (trait(s).iron && (cat === "mineral" || (board.world.relief?.[cell] | 0) >= 1)) y[P] += 1;
  return y;
}

const tileValue = (y) => y[F] * 1.2 + y[P] * 1.1 + y[G] + y[S] * 1.1 + y[C] * 1.1;

/** Income per turn: each settlement works its centre plus its `pop` best claimed tiles within WORK_RADIUS. */
export function income(s, board) {
  const terr = new Set(s.territory);
  const taken = new Set(s.settlements.map((x) => x.cell));
  const total = [0, 0, 0, 0, 0];
  const bySettlement = [], worked = new Map(); // cell → settlement index
  // Biggest settlements pick first.
  const order = s.settlements.map((_, k) => k).sort((a, b) => s.settlements[b].pop - s.settlements[a].pop || a - b);
  for (const k of order) {
    const st = s.settlements[k];
    const out = [2, 1, 1, 1, 1];
    const cy = tileYields(s, board, st.cell);
    for (let j = 0; j < 5; j++) out[j] += cy[j];
    worked.set(st.cell, k);
    const cands = ring(board.grid, st.cell, WORK_RADIUS)
      .filter((c) => terr.has(c) && !taken.has(c) && !worked.has(c))
      .map((c) => ({ c, y: tileYields(s, board, c) }))
      .sort((a, b) => tileValue(b.y) - tileValue(a.y) || a.c - b.c);
    for (const { c, y } of cands.slice(0, st.pop)) {
      worked.set(c, k);
      for (let j = 0; j < 5; j++) out[j] += y[j];
    }
    for (const id of st.b) {
      const p = PROJECTS.find((x) => x.id === id);
      if (p) for (let j = 0; j < 5; j++) out[j] += p.add[j];
    }
    if (has(s, "renewables")) out[G] += 1;
    const tr = trait(s);
    if (tr.port && board.coastal[st.cell]) out[G] += tr.port;
    if (tr.prod) out[P] += tr.prod;
    if (tr.food) out[F] += tr.food;
    if (tr.cult) out[C] += tr.cult;
    if (tr.sci1) out[S] += tr.sci1;
    if (s.perks?.rail) out[G] += 1;
    bySettlement[k] = out;
    for (let j = 0; j < 5; j++) total[j] += out[j];
  }
  if (has(s, "commerce")) total[G] *= 1.25;
  if (has(s, "universities")) total[S] *= 1.3;
  if (has(s, "broadcasting")) total[C] *= 1.3;
  if (trait(s).sci) total[S] *= trait(s).sci;
  if (s.drought >= s.turn) total[F] *= 0.5;
  for (let j = 0; j < 5; j++) total[j] = Math.round(total[j]);
  const gross = [...total];
  const upkeep = FOOD_PER_POP * totalPop(s);
  total[F] -= upkeep;
  return { total, gross, upkeep, bySettlement, worked };
}

export function totalPop(s) {
  return s.settlements.reduce((a, x) => a + x.pop, 0);
}

export function score(s) {
  const parts = {
    land: s.territory.length * 2,
    people: totalPop(s) * 5,
    settlements: s.settlements.length * 10,
    advances: s.advances.length * 12,
    projects: s.settlements.reduce((a, x) => a + x.b.length, 0) * 4,
    culture: Math.floor(s.earned[C] / 5),
    charters: (s.charters | 0) * 15,
    treasury: Math.floor(Math.max(0, s.stock[G]) / 10),
    victory: s.over?.victory && s.over.victory !== "time" ? 100 + 5 * Math.max(0, s.maxTurns - s.over.turn) : 0,
  };
  const raw = Object.values(parts).reduce((a, b) => a + b, 0);
  const total = Math.round(raw * DIFFICULTIES[s.difficulty].mult);
  const medal = (MEDALS.find(([, v]) => total >= v) || [null])[0];
  return { total, raw, parts, medal };
}

// --- actions ---------------------------------------------------------------------------------------------------------

const fail = (why) => ({ ok: false, why });
const busy = (s) => (s.over ? fail("why.over") : s.pending ? fail("why.pending") : null);

function adjacentToTerritory(s, board, cell) {
  const terr = new Set(s.territory);
  return neighbours(board.grid, cell).some((n) => terr.has(n));
}

/** What the player can do on a cell: {claim, found} each {ok, why?, cost}. */
export function cellOptions(s, board, cell) {
  const out = { claim: canClaim(s, board, cell), found: canFound(s, board, cell) };
  out.settlement = s.settlements.findIndex((x) => x.cell === cell);
  return out;
}

export function canClaim(s, board, cell, withGold = false) {
  const b = busy(s);
  if (b) return b;
  const cost = claimCost(s);
  if (!(cell >= 0 && cell < board.size) || !board.land[cell]) return { ...fail("why.notLand"), cost };
  if (s.territory.includes(cell)) return { ...fail("why.owned"), cost };
  const o = ownerOf(s, cell);
  if (o != null && o !== fidOf(s)) return { ...fail("why.rival"), cost };
  if (!adjacentToTerritory(s, board, cell)) return { ...fail("why.notAdjacent"), cost };
  if (withGold ? s.stock[G] < cost * 2 : s.stock[C] < cost) return { ...fail(withGold ? "why.gold" : "why.culture"), cost };
  return { ok: true, cost };
}

export function claim(s, board, cell, { withGold = false } = {}) {
  const r = canClaim(s, board, cell, withGold);
  if (!r.ok) return r;
  if (withGold) s.stock[G] -= r.cost * 2;
  else s.stock[C] -= r.cost;
  addTerritory(s, board, cell);
  return r;
}

/** Take a rival's border tile with Culture (3× a claim). Never a tile next to one of their settlements. */
export function canAnnex(s, board, cell) {
  const b = busy(s);
  if (b) return b;
  const cost = annexCost(s);
  const o = ownerOf(s, cell);
  if (o == null || o === fidOf(s)) return { ...fail("why.none"), cost };
  const victim = factionById(rootOf(s), o);
  if (victim.settlements.some((x) => hexDist(board.grid, x.cell, cell) <= 1)) return { ...fail("why.guarded"), cost };
  if ((victim.truce | 0) >= s.turn || (s.truce | 0) >= s.turn) return { ...fail("why.truce"), cost };
  if (!adjacentToTerritory(s, board, cell)) return { ...fail("why.notAdjacent"), cost };
  if (s.stock[C] < cost) return { ...fail("why.culture"), cost };
  return { ok: true, cost, from: o };
}

export function annex(s, board, cell) {
  const r = canAnnex(s, board, cell);
  if (!r.ok) return r;
  s.stock[C] -= r.cost;
  const root = rootOf(s), victim = factionById(root, r.from);
  removeTerritory(victim, cell);
  addTerritory(s, board, cell);
  if (r.from === 0) log(root, "log.annexed", { fid: fidOf(s), cell });
  else if (fidOf(s) === 0) { victim.mood = (victim.mood | 0) + 1; log(root, "log.annex", { fid: r.from, cell }); }
  return r;
}

export function canFound(s, board, cell) {
  const b = busy(s);
  if (b) return b;
  const cost = foundCost(s);
  if (!(cell >= 0 && cell < board.size) || !board.land[cell]) return { ...fail("why.notLand"), cost };
  if (!s.territory.includes(cell) && !adjacentToTerritory(s, board, cell)) return { ...fail("why.notAdjacent"), cost };
  const o = ownerOf(s, cell);
  if (o != null && o !== fidOf(s)) return { ...fail("why.rival"), cost };
  if (allSettlements(s).some((x) => hexDist(board.grid, x.cell, cell) < MIN_SPACING)) return { ...fail("why.tooClose"), cost };
  if (s.stock[F] < cost[0]) return { ...fail("why.food"), cost };
  if (s.stock[P] < cost[1]) return { ...fail("why.production"), cost };
  return { ok: true, cost };
}

export function found(s, board, cell) {
  const r = canFound(s, board, cell);
  if (!r.ok) return r;
  s.stock[F] -= r.cost[0];
  s.stock[P] -= r.cost[1];
  const n = s.settlements.length + 1;
  const name = nameRefAt(board, cell, n);
  const dup = s.settlements.filter((x) => JSON.stringify(x.name) === JSON.stringify(name)).length;
  if (dup) name.d = dup + 1;
  s.settlements.push({ cell, name, pop: 1, b: [], t: s.turn });
  addTerritory(s, board, cell);
  if (fidOf(s)) log(rootOf(s), "log.rival.found", { fid: fidOf(s), name });
  else log(s, "log.found", { set: s.settlements.length - 1 });
  return r;
}

export function canGrow(s, k) {
  const b = busy(s);
  if (b) return b;
  const st = s.settlements[k];
  if (!st) return fail("why.none");
  const cost = growCost(s, st);
  if (st.pop >= MAX_POP) return { ...fail("why.maxPop"), cost };
  if (s.stock[F] < cost) return { ...fail("why.food"), cost };
  return { ok: true, cost };
}

export function grow(s, board, k) {
  const r = canGrow(s, k);
  if (!r.ok) return r;
  s.stock[F] -= r.cost;
  s.settlements[k].pop += 1;
  return r;
}

export function canBuild(s, k, id, withGold = false) {
  const b = busy(s);
  if (b) return b;
  const st = s.settlements[k], p = PROJECTS.find((x) => x.id === id);
  if (!st || !p) return fail("why.none");
  const cost = projectCost(s, p);
  if (st.b.includes(id)) return { ...fail("why.built"), cost };
  if (withGold ? s.stock[G] < cost * 2 : s.stock[P] < cost) return { ...fail(withGold ? "why.gold" : "why.production"), cost };
  return { ok: true, cost };
}

export function build(s, board, k, id, { withGold = false } = {}) {
  const r = canBuild(s, k, id, withGold);
  if (!r.ok) return r;
  if (withGold) s.stock[G] -= r.cost * 2;
  else s.stock[P] -= r.cost;
  s.settlements[k].b.push(id);
  log(s, "log.build", { set: k, proj: id });
  return r;
}

export function canResearch(s, id) {
  const b = busy(s);
  if (b) return b;
  const cost = advanceCost(s);
  if (!ADVANCES.includes(id)) return fail("why.none");
  if (has(s, id)) return { ...fail("why.known"), cost };
  if (s.stock[S] < cost) return { ...fail("why.science"), cost };
  return { ok: true, cost };
}

export function research(s, board, id) {
  const r = canResearch(s, id);
  if (!r.ok) return r;
  s.stock[S] -= r.cost;
  s.advances.push(id);
  log(s, "log.research", { adv: id });
  return r;
}

// --- events ----------------------------------------------------------------------------------------------------------

const nearestSettlement = (s, board, cell) => {
  let best = 0, bd = Infinity;
  s.settlements.forEach((x, k) => {
    const d = hexDist(board.grid, x.cell, cell);
    if (d < bd) { bd = d; best = k; }
  });
  return { k: best, d: bd };
};

function prospectTargets(s, board, r = 3) {
  const terr = new Set(s.territory), out = [];
  for (const [cell] of board.resAt) {
    if (terr.has(cell) || s.revealed.includes(cell) || ownerOf(s, cell) != null) continue;
    if (s.territory.some((t) => hexDist(board.grid, t, cell) <= r)) out.push(cell);
  }
  return out;
}

// Choice events: two options with a trade-off. Numbers grow with the turn; `when` gates an event.
// Option fields: cost/gain [5], pop (citizens at the event's settlement), claims (free best tiles), reveal (prospects),
// perk (permanent flag), seize (rival border tiles taken), truce (turns of peace with that rival).
const CHOICES = [
  { id: "goldrush", w: (s, b) => (s.territory.some((c) => b.typeCat.get(b.resources.items[b.resAt.get(c)]?.type) === "mineral") ? 1 : 0.4),
    opts: (s) => [{ id: "a", pop: 2, cost: [8 + s.turn, 0, 0, 0, 0] }, { id: "b", gain: [0, 0, 18 + 2 * s.turn, 0, 0] }] },
  { id: "harvest", w: () => 1,
    opts: (s) => [{ id: "a", gain: [12 + s.turn, 0, 0, 0, 0] }, { id: "b", gain: [0, 0, 8 + s.turn, 0, 0] }] },
  { id: "migrants", w: () => 0.9,
    opts: () => [{ id: "a", pop: 1 }, { id: "b", claims: 3 }] },
  { id: "show", w: () => 0.7,
    opts: (s) => [{ id: "a", cost: [0, 0, 10 + s.turn, 0, 0], gain: [0, 0, 0, 0, 14 + 2 * s.turn] }, { id: "b", gain: [0, 0, 0, 0, 5 + (s.turn >> 1)] }] },
  { id: "expedition", w: (s, b) => (prospectTargets(s, b, 5).length ? 0.9 : 0),
    opts: (s) => [{ id: "a", cost: [0, 0, 10 + (s.turn >> 1), 0, 0], reveal: 2, claims: 1 }, { id: "b", gain: [0, 0, 0, 4, 0] }] },
  { id: "scholars", w: (s) => (s.advances.length < ADVANCES.length ? 0.7 : 0),
    opts: (s) => [{ id: "a", cost: [0, 0, 14 + (s.turn >> 1), 0, 0], gain: [0, 0, 0, 16 + s.turn, 0] }, { id: "b", gain: [0, 0, 0, 0, 6] }] },
  { id: "railway", w: (s) => (s.turn >= 7 && s.settlements.length >= 2 && !s.perks?.rail ? 0.8 : 0),
    opts: (s) => [{ id: "a", cost: [0, 22 + s.turn, 0, 0, 0], perk: "rail" }, { id: "b", gain: [0, 0, 6, 0, 0] }] },
  { id: "envoy", w: (s, b) => (neighbourRival(s, b) ? 1.3 : 0),
    opts: (s) => [{ id: "a", gain: [0, 0, 12 + s.turn, 0, 0], truce: 6 }, { id: "b", seize: 2 }] },
];
export const CHOICE_IDS = CHOICES.map((c) => c.id);

/** A rival whose land touches ours (the one with the longest shared border), or null. */
export function neighbourRival(s, board) {
  const count = new Map();
  for (const c of s.territory) for (const n of neighbours(board.grid, c)) {
    const o = ownerOf(s, n);
    if (o) count.set(o, (count.get(o) || 0) + 1);
  }
  let best = null, bn = 0;
  for (const [o, n] of count) if (n > bn) { bn = n; best = o; }
  return best;
}

/** Roll this turn's event (after income). Hazards and choices wait for the player in s.pending. */
export function rollEvent(s, board) {
  const d = DIFFICULTIES[s.difficulty];
  if (s.turn <= 2) return null;
  if (rand(s) >= d.events) return null;
  const terr = s.territory;
  const mean = (h) => terr.reduce((a, c) => a + board.hazard[h][c], 0) / Math.max(1, terr.length);
  const hzMul = (has(s, "firecraft") ? 0.75 : 1) * (trait(s).haven || 1);
  const kinds = [
    ...HAZARDS.map((h) => ({ kind: h, w: 2.2 * mean(h) * hzMul })),
    ...CHOICES.map((c) => ({ kind: "choice", c, w: c.w(s, board) * 0.55 })),
  ];
  const pick = pickWeighted(s, kinds, (x) => x.w);
  if (!pick) return null;
  const kind = pick.kind;
  if (kind === "choice") {
    const c = pick.c;
    const big = s.settlements.reduce((a, x, k) => (x.pop < s.settlements[a].pop && x.pop < MAX_POP ? k : a), 0);
    const st = s.settlements[big];
    const e = { kind: "choice", id: c.id, set: big, cell: st.cell, opts: c.opts(s, board) };
    if (c.id === "envoy") e.fid = neighbourRival(s, board);
    s.pending = e;
    return e;
  }
  const cell = pickWeighted(s, terr, (c) => board.hazard[kind][c] + 0.001);
  const near = nearestSettlement(s, board, cell);
  const st = s.settlements[near.k];
  const resilient = st.b.includes("brigade") && near.d <= WORK_RADIUS;
  const cost = Math.round((6 + 1.5 * s.turn) * d.harm * (has(s, "firecraft") ? 0.5 : 1));
  s.pending = { kind, cell, set: near.k, cost, resilient };
  log(s, `ev.${kind}`, { set: near.k });
  return s.pending;
}

/** The best unowned land tiles touching f's territory (by total yield, resources first). */
function bestFrontier(f, board, n, near = null) {
  const terr = new Set(f.territory), seen = new Set(), out = [];
  for (const t of f.territory) for (const c of neighbours(board.grid, t)) {
    if (seen.has(c) || terr.has(c) || !board.land[c] || ownerOf(f, c) != null) continue;
    seen.add(c);
    if (near != null && hexDist(board.grid, near, c) > WORK_RADIUS + 1) continue;
    out.push({ c, v: cellYields(board, c).reduce((a, b) => a + b, 0) + (board.resAt.has(c) ? 3 : 0) + (f.revealed?.includes(c) ? 4 : 0) });
  }
  return out.sort((a, b) => b.v - a.v || a.c - b.c).slice(0, n).map((x) => x.c);
}
function freeClaims(f, board, n, near = null) {
  let got = 0;
  for (let k = 0; k < n; k++) {
    const [c] = bestFrontier(f, board, 1, near);
    if (c == null) break;
    addTerritory(f, board, c);
    got++;
  }
  return got;
}
/** Rival tiles of `victim` that `f` could take: touching f, not next to a victim settlement. */
function seizable(f, board, victim) {
  const terr = new Set(f.territory), out = [];
  for (const c of victim.territory) {
    if (victim.settlements.some((x) => hexDist(board.grid, x.cell, c) <= 1)) continue;
    if (neighbours(board.grid, c).some((n) => terr.has(n))) out.push(c);
  }
  return out;
}

function applyChoice(s, board, e, o) {
  const st = s.settlements[e.set];
  for (let k = 0; k < 5; k++) {
    s.stock[k] -= o.cost?.[k] || 0;
    s.stock[k] += o.gain?.[k] || 0;
    s.earned[k] += o.gain?.[k] || 0;
  }
  const out = { pop: 0, claims: 0, reveal: 0, seized: 0 };
  if (o.pop && st) { const n = Math.min(o.pop, MAX_POP - st.pop); st.pop += n; out.pop = n; }
  if (o.reveal) for (const c of prospectTargets(s, board, 5).slice(0, o.reveal)) { s.revealed.push(c); out.reveal++; }
  if (o.claims) out.claims = freeClaims(s, board, o.claims);
  if (o.perk) s.perks = { ...(s.perks || {}), [o.perk]: true };
  const rival = e.fid ? factionById(s, e.fid) : null;
  if (o.truce && rival) { rival.truce = s.turn + o.truce; s.truce = s.turn + o.truce; rival.mood = 0; }
  if (o.seize && rival) {
    for (const c of seizable(s, board, rival).slice(0, o.seize)) { removeTerritory(rival, c); addTerritory(s, board, c); out.seized++; }
    rival.mood = (rival.mood | 0) + 2;
  }
  return out;
}

/** Resolve a pending hazard: choice "respond" (pay s.pending.cost gold, small harm) or "endure" (full harm). */
export function resolve(s, board, choice) {
  const e = s.pending;
  if (!e) return fail("why.none");
  if (e.kind === "choice") {
    const o = e.opts.find((x) => x.id === choice);
    if (!o) return fail("why.none");
    for (let k = 0; k < 5; k++) if ((o.cost?.[k] || 0) > s.stock[k]) return fail(`why.${YIELDS[k]}`);
    const out = applyChoice(s, board, e, o);
    s.pending = null;
    log(s, "log.choice", { id: e.id, opt: o.id, set: e.set, fid: e.fid });
    return { ok: true, kind: "choice", id: e.id, opt: o.id, ...out };
  }
  const pay = choice === "respond";
  if (pay && s.stock[G] < e.cost) return fail("why.gold");
  if (pay) s.stock[G] -= e.cost;
  const mild = pay || e.resilient;
  const harm = DIFFICULTIES[s.difficulty].harm * (has(s, "firecraft") ? 0.6 : 1);
  const lose = (k, frac) => {
    const n = Math.max(0, Math.round(s.stock[k] * clamp(frac * harm, 0, 0.9)));
    s.stock[k] -= n;
    return n;
  };
  const terr = new Set(s.territory);
  const scorch = (cells, turns) => { for (const c of cells) if (terr.has(c)) s.scorched[c] = Math.max(s.scorched[c] | 0, s.turn + turns - 1); };
  const st = s.settlements[e.set];
  const out = { kind: e.kind, mild, lost: [0, 0, 0, 0, 0], scorched: 0, pop: 0, drought: 0 };
  if (e.kind === "bushfire") {
    const cells = mild ? [e.cell] : [e.cell, ...neighbours(board.grid, e.cell)];
    scorch(cells, mild ? 2 : 3);
    out.scorched = cells.filter((c) => terr.has(c)).length;
    out.lost[P] = lose(P, mild ? 0.05 : 0.25);
  } else if (e.kind === "flood") {
    out.lost[F] = lose(F, mild ? 0.1 : 0.35);
    if (!mild && st && st.pop > 1) { st.pop -= 1; out.pop = 1; }
  } else if (e.kind === "drought") {
    s.drought = Math.max(s.drought, s.turn + (mild ? 0 : 2));
    out.drought = mild ? 1 : 3;
    out.lost[F] = lose(F, mild ? 0.05 : 0.15);
  } else if (e.kind === "storm") {
    out.lost[G] = lose(G, mild ? 0.1 : 0.3);
    if (!mild) { scorch([e.cell], 2); out.scorched = 1; }
  }
  s.pending = null;
  log(s, mild ? "log.resolved.mild" : "log.resolved.full", { kind: e.kind, set: e.set, lost: out.lost, pop: out.pop, scorched: out.scorched, turns: out.drought });
  return { ok: true, ...out };
}

// --- charters: short goals with a deadline ---------------------------------------------------------------------------
// One charter is active at a time. When none is, the player is offered two and takes one (takeCharter). A charter
// is checked at the end of each turn: met → reward and +15 score; past its deadline → it lapses. Either way a new
// offer follows.

const coastCount = (s, board) => s.territory.filter((c) => board.coastal[c]).length;
const projectCount = (s) => s.settlements.reduce((a, x) => a + x.b.length, 0);
const rivalMaxLand = (s) => Math.max(0, ...(s.rivals || []).map((r) => r.territory.length));
export const CHARTERS = {
  land: { cur: (s) => s.territory.length, target: (s) => s.territory.length + 5 + Math.floor(s.turn / 5), reward: (s) => [0, 0, 14 + s.turn, 0, 6] },
  people: { cur: (s) => totalPop(s), target: (s) => totalPop(s) + 3, reward: (s) => [0, 0, 0, 0, 12 + s.turn] },
  town: { cur: (s) => s.settlements.length, target: (s) => s.settlements.length + 1, reward: (s) => [10, 15 + s.turn, 0, 0, 0] },
  learn: { cur: (s) => s.advances.length, target: (s) => s.advances.length + 1, reward: (s) => [0, 0, 16 + s.turn, 0, 0], when: (s) => s.advances.length < ADVANCES.length },
  works: { cur: projectCount, target: (s) => projectCount(s) + 2, reward: (s) => [0, 0, 0, 12 + s.turn, 0] },
  coast: { cur: coastCount, target: (s, b) => coastCount(s, b) + 3, reward: (s) => [10, 0, 18 + s.turn, 0, 0], when: (s, b) => s.territory.some((c) => b.coastal[c]) },
  lead: { cur: (s) => s.territory.length, target: (s) => rivalMaxLand(s) + 1, reward: (s) => [0, 10, 0, 0, 14 + s.turn], when: (s) => (s.rivals || []).length && rivalMaxLand(s) >= s.territory.length },
};
export const CHARTER_IDS = Object.keys(CHARTERS);

export function charterOffer(s, board) {
  if (s.turn > s.maxTurns - 2) return null;
  const ids = CHARTER_IDS.filter((id) => !CHARTERS[id].when || CHARTERS[id].when(s, board));
  const out = [];
  while (out.length < 2 && ids.length) {
    const id = ids.splice(Math.floor(rand(s) * ids.length), 1)[0];
    const c = CHARTERS[id];
    out.push({ id, target: c.target(s, board), deadline: Math.min(s.maxTurns, s.turn + CHARTER_TURNS), reward: c.reward(s) });
  }
  return out;
}
export function takeCharter(s, board, i) {
  const b = busy(s);
  if (b && !(s.pending && b.why === "why.pending")) return b;
  const c = s.offer?.[i];
  if (!c) return fail("why.none");
  s.charter = { ...c, deadline: Math.min(s.maxTurns, s.turn + CHARTER_TURNS) };
  s.offer = null;
  return { ok: true, charter: s.charter };
}
export function charterProgress(s, board) {
  const c = s.charter;
  if (!c) return null;
  const cur = CHARTERS[c.id].cur(s, board);
  return { cur, target: c.target, frac: clamp(cur / Math.max(1, c.target), 0, 1), left: c.deadline - s.turn };
}
function checkCharter(s, board) {
  const c = s.charter;
  if (!c) return null;
  const p = charterProgress(s, board);
  if (p.cur >= c.target) {
    for (let k = 0; k < 5; k++) { s.stock[k] += c.reward[k]; s.earned[k] += c.reward[k]; }
    s.charters = (s.charters | 0) + 1;
    s.charter = null;
    log(s, "log.charter.done", { id: c.id, gain: c.reward });
    return "done";
  }
  if (s.turn >= c.deadline) {
    s.charter = null;
    log(s, "log.charter.fail", { id: c.id });
    return "fail";
  }
  return null;
}

// --- rival colonies (AI) ---------------------------------------------------------------------------------------------

/** One AI turn of actions for faction f (no income, no end of turn). Used by rivals and by the test bot. */
export function aiActions(f, board, { claims = 3, persona = "builder", annexing = false, gold = true } = {}) {
  if (f.pending?.kind === "choice") { if (!resolve(f, board, "a").ok) resolve(f, board, "b"); }
  else if (f.pending) resolve(f, board, f.stock[G] >= f.pending.cost ? "respond" : "endure");
  if (persona === "scholar" || f.stock[S] >= advanceCost(f)) for (const id of ADVANCES) if (research(f, board, id).ok) break;
  // found a settlement on the best reachable site
  if (f.stock[P] >= foundCost(f)[1] && f.stock[F] >= foundCost(f)[0]) {
    const cands = new Set();
    for (const t of f.territory) { cands.add(t); for (const n of neighbours(board.grid, t)) cands.add(n); }
    let best = -1, bv = -1;
    for (const c of cands) {
      if (!canFound(f, board, c).ok) continue;
      const v = ring(board.grid, c, 2).filter((x) => board.land[x] && ownerOf(f, x) == null || f.territory.includes(x))
        .reduce((a, x) => a + cellYields(board, x).reduce((p, q) => p + q, 0), 0);
      if (v > bv) { bv = v; best = c; }
    }
    if (best >= 0) found(f, board, best);
  }
  for (let k = 0; k < f.settlements.length; k++) {
    if (persona !== "builder" && f.settlements[k].pop < 2 + f.turn / 6) grow(f, board, k);
    for (const p of PROJECTS) if (build(f, board, k, p.id).ok) break;
  }
  for (let k = 0; k < f.settlements.length; k++) grow(f, board, k);
  for (let n = 0; n < claims; n++) {
    const [c] = bestFrontier(f, board, 1);
    if (c == null || !claim(f, board, c).ok) break;
  }
  // spend surplus Gold: rush a project, then buy land, keeping a reserve for hazards
  if (gold) {
    const reserve = 10 + 2 * f.turn;
    for (let k = 0; k < f.settlements.length; k++) {
      const p = PROJECTS.find((x) => canBuild(f, k, x.id, true).ok);
      if (p && f.stock[G] - projectCost(f, p) * 2 >= reserve) build(f, board, k, p.id, { withGold: true });
    }
    for (let n = 0; n < (persona === "builder" || persona === "scholar" ? 0 : 1); n++) {
      const [c] = bestFrontier(f, board, 1);
      if (c == null || f.stock[G] - claimCost(f) * 2 < reserve || !claim(f, board, c, { withGold: true }).ok) break;
    }
  }
  if (annexing) {
    const root = rootOf(f);
    for (const victim of factions(root)) {
      if (victim === f) continue;
      const cells = seizable(f, board, victim);
      if (cells.length && annex(f, board, cells[0]).ok) break;
    }
  }
}

function rivalTurn(root, board, r) {
  r.turn = root.turn;
  r.difficulty = root.difficulty;
  const d = DIFFICULTIES[root.difficulty];
  const inc = income(r, board);
  for (let k = 0; k < 5; k++) {
    const g = Math.round((k === F ? inc.total[k] : inc.gross[k]) * (inc.total[k] > 0 || k !== F ? d.rival : 1));
    r.stock[k] += g;
    r.earned[k] += Math.max(0, g);
  }
  if (r.stock[F] < 0) {
    const k = r.settlements.reduce((a, x, j) => (x.pop > r.settlements[a].pop ? j : a), 0);
    if (r.settlements[k].pop > 1) r.settlements[k].pop -= 1;
    r.stock[F] = 0;
  }
  // Rivals start annexing once they are established, sooner when the player has angered them.
  const angry = (r.mood | 0) > 0;
  const annexing = root.turn >= (r.persona === "expansionist" ? 8 : 12) - (angry ? 4 : 0) && (r.truce | 0) < root.turn && (root.truce | 0) < root.turn || false;
  aiActions(r, board, { claims: PERSONA_CLAIMS[r.persona] || 2, persona: r.persona, annexing: annexing && (angry || rand(root) < 0.5) });
}

// --- turns -----------------------------------------------------------------------------------------------------------

const rivalWin = (r) => (r.territory.length >= VICTORY.frontier ? "frontier" : "growth");
export function victoryOf(s) {
  if (s.territory.length >= VICTORY.frontier) return "frontier";
  if (s.advances.length >= ADVANCES.length) return "knowledge";
  if (s.earned[C] >= VICTORY.heritage) return "heritage";
  if (totalPop(s) >= VICTORY.growth) return "growth";
  return null;
}

/** Progress (0..1) toward each victory, for the HUD. */
export function victoryProgress(s) {
  return {
    frontier: clamp(s.territory.length / VICTORY.frontier, 0, 1),
    knowledge: clamp(s.advances.length / ADVANCES.length, 0, 1),
    heritage: clamp(s.earned[C] / VICTORY.heritage, 0, 1),
    growth: clamp(totalPop(s) / VICTORY.growth, 0, 1),
  };
}

/** Every colony ranked by score (player fid 0 included). */
export function standings(s) {
  return factions(s).map((f) => ({ fid: fidOf(f), score: score(f).raw, land: f.territory.length, pop: totalPop(f), settlements: f.settlements.length }))
    .sort((a, b) => b.score - a.score || a.fid - b.fid);
}

/** Free border growth: every 4 turns each settlement takes its best free tile nearby. */
function growBorders(f, board) {
  let n = 0;
  for (const st of f.settlements) if ((f.turn - st.t) % 4 === 3) n += freeClaims(f, board, 1, st.cell);
  return n;
}

export function endTurn(s, board) {
  const b = busy(s);
  if (b) return b;
  const before = s.territory.length;
  const r = income(s, board), inc = r.total;
  for (let k = 0; k < 5; k++) { s.stock[k] += inc[k]; s.earned[k] += r.gross[k]; }
  s.last = inc;
  if (s.stock[F] < 0) {
    // starvation: the largest settlement shrinks and the larder is reset
    const k = s.settlements.reduce((a, x, j) => (x.pop > s.settlements[a].pop ? j : a), 0);
    if (s.settlements[k].pop > 1) s.settlements[k].pop -= 1;
    s.stock[F] = 0;
    log(s, "log.starve", { set: k });
  }
  for (const c of Object.keys(s.scorched)) if (s.scorched[c] < s.turn + 1) delete s.scorched[c];
  const grown = growBorders(s, board);
  const lostBefore = s.territory.length;
  for (const rv of s.rivals || []) { rivalTurn(s, board, rv); growBorders(rv, board); }
  const lost = Math.max(0, lostBefore - s.territory.length);
  const charter = checkCharter(s, board);
  s.turn += 1;
  if (!s.charter && !s.offer) s.offer = charterOffer(s, board);
  const v = victoryOf(s);
  // Rivals win only in ways the map shows: the land race (Frontier) or population (Growth).
  const rv = (s.rivals || []).find((x) => ["frontier", "growth"].includes(victoryOf(x)));
  if (v || rv || s.turn > s.maxTurns) {
    s.over = rv && !v ? { victory: "rival", fid: rv.fid, kind: rivalWin(rv), turn: s.turn - 1 } : { victory: v || "time", turn: Math.min(s.turn - 1, s.maxTurns) };
    const sc = score(s);
    s.over.score = sc.total;
    s.over.medal = s.over.victory === "rival" ? null : sc.medal;
    s.over.rank = standings(s).findIndex((x) => x.fid === 0) + 1;
    log(s, s.over.victory === "rival" ? "log.defeat" : v ? "log.victory" : "log.timeUp", { victory: s.over.victory, score: sc.total, fid: s.over.fid });
    return { ok: true, income: inc, over: s.over, grown, lost, charter };
  }
  const event = rollEvent(s, board);
  return { ok: true, income: inc, event, grown, lost, charter, claimed: s.territory.length - before };
}

// --- save / load -----------------------------------------------------------------------------------------------------

export function serialize(s) {
  return JSON.stringify(s);
}

/** Parse a saved game and check it fits this board (the data may have changed); null if it does not. */
export function deserialize(text, board) {
  try {
    const s = JSON.parse(text);
    if (!s || s.v !== 2 || !Array.isArray(s.territory) || !Array.isArray(s.settlements) || !s.settlements.length) return null;
    if (!DIFFICULTIES[s.difficulty] || !Array.isArray(s.rivals)) return null;
    for (const f of [s, ...s.rivals]) {
      if (f.territory.some((c) => !(c >= 0 && c < board.size) || !board.land[c])) return null;
      if (f.settlements.some((x) => !board.land[x.cell])) return null;
      if (!Array.isArray(f.stock) || f.stock.length !== 5) return null;
    }
    return attach(s);
  } catch {
    return null;
  }
}
