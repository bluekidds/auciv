// Tests for the game rules: node web/js/ext/game/rules.test.mjs   (no dependencies)
import assert from "node:assert/strict";
import fs from "node:fs";
import * as R from "./rules.js";
import { botTurn } from "./bot.js";

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}`);
    throw e;
  }
};

// A small synthetic world: 16 × 12 hexes, column 0 is ocean, row 11 is foreign land, everything else land.
function synthWorld() {
  const cols = 16, rows = 12, N = cols * rows, R0 = 25;
  const owner = [], water = [], relief = [], cover = [], county = [], elev = [];
  const pct = { forest: [], crop: [], pasture: [], grass: [], shrub: [], wetland: [], developed: [] };
  for (let i = 0; i < N; i++) {
    const c = i % cols, r = (i / cols) | 0;
    const sea = c === 0, foreign = r === rows - 1;
    owner.push(sea ? -1 : foreign ? -2 : c < 8 ? 0 : 1);
    water.push(sea ? 1 : 0);
    relief.push(sea ? 0 : (c * 7 + r * 3) % 4 === 0 ? 2 : (c + r) % 3 === 0 ? 1 : 0);
    cover.push(sea ? 0 : [7, 1, 5, 4, 6][(c + r) % 5]);
    county.push(sea || foreign ? -1 : (c >> 2) + 4 * (r >> 2));
    elev.push(sea ? -50 : 100 + c * 20);
    for (const k in pct) pct[k].push(0);
    if (!sea && !foreign) {
      pct.crop[i] = (c * 13) % 60;
      pct.forest[i] = (r * 17) % 70;
      pct.grass[i] = 20;
      pct.developed[i] = c === 4 && r === 4 ? 60 : 2;
    }
  }
  return {
    world: {
      grid: { radius: R0, cols, rows }, owner, water, relief, cover, county, elev, pct,
      counties: Array.from({ length: 16 }, (_, k) => ({ name: `County ${k}` })),
      tables: { cover: [], relief: [] },
      rivers: [{ name: "R", pts: [5 * 43.3, 0, 5 * 43.3, 10 * 37.5] }],
    },
    cities: [
      { id: "A", name: "Alpha", cell: 4 * cols + 4, footprint: [4 * cols + 4, 4 * cols + 5], yields: { food: 900, production: 30000, gold: 4e10, science: 9000, culture: 3000 } },
      { id: "B", name: "Beta", cell: 6 * cols + 11, footprint: [6 * cols + 11], yields: { food: 2000, production: 8000, gold: 5e9, science: 2000, culture: 900 } },
      { id: "C", name: "Gamma", cell: 2 * cols + 13, footprint: [2 * cols + 13], yields: { food: 500, production: null, gold: 1e9, science: 100, culture: 50 } },
    ],
    resources: {
      types: [{ id: "gold", category: "mineral", name: "Gold mine" }, { id: "wind", category: "energy", name: "Wind" }],
      items: [{ type: "gold", name: "Big Pit", cell: 4 * cols + 7 }, { type: "wind", name: "Breezy", cell: 7 * cols + 3 }],
    },
    lenses: { lenses: [{ id: "disasters", format: "int", domain: [0, 10], values: Array.from({ length: N }, (_, i) => i % 11) }] },
  };
}

const data = synthWorld();
const board = R.buildBoard(data);
const cols = 16;

test("board: land, yields in range, hazards in 0..1", () => {
  assert.equal(board.land[0], 0, "ocean is not land");
  assert.equal(board.land[11 * cols + 3], 0, "foreign land is not claimable");
  assert.equal(board.land[3 * cols + 3], 1);
  for (let i = 0; i < board.size; i++) {
    for (const v of R.cellYields(board, i)) assert.ok(v >= 0 && v <= 6);
    for (const h of R.HAZARDS) assert.ok(board.hazard[h][i] >= 0 && board.hazard[h][i] <= 1);
  }
  assert.ok(board.coastal[1 * cols + 1], "next to the ocean is coastal");
  assert.ok(board.river[3 * cols + 5] || board.river[3 * cols + 4], "river cells are marked");
  const centre = R.cellYields(board, 4 * cols + 4);
  assert.ok(centre[2] >= 1, "a rich city centre yields gold");
  assert.equal(board.resAt.get(4 * cols + 7), 0);
});

test("hex distance and rings", () => {
  const c = 5 * cols + 6;
  assert.equal(R.hexDist(board.grid, c, c), 0);
  for (const n of R.neighbours(board.grid, c)) assert.equal(R.hexDist(board.grid, c, n), 1);
  assert.equal(R.ring(board.grid, c, 1).length, 7);
  assert.equal(R.ring(board.grid, c, 2).length, 19);
});

test("new game: start settlement and its ring", () => {
  const s = R.newGame(board, { cityId: "A", difficulty: "normal", seed: 7 });
  assert.equal(s.settlements.length, 1);
  assert.equal(s.settlements[0].cell, 4 * cols + 4);
  assert.equal(s.territory.length, 7);
  assert.equal(s.turn, 1);
  assert.deepEqual(s.stock, R.DIFFICULTIES.normal.start);
  assert.equal(R.newGame(board, { cityId: "nope" }).start, "A", "unknown city falls back to the first candidate");
});

test("claim: adjacency, cost and culture", () => {
  const s = R.newGame(board, { cityId: "A", seed: 1 });
  const far = 9 * cols + 12;
  assert.equal(R.claim(s, board, far).why, "why.notAdjacent");
  assert.equal(R.claim(s, board, 0).why, "why.notLand");
  assert.equal(R.claim(s, board, s.territory[0]).why, "why.owned");
  const terr = new Set(s.territory);
  const target = R.ring(board.grid, s.settlements[0].cell, 2).find((c) => !terr.has(c) && board.land[c]);
  const before = s.stock[4], cost = R.claimCost(s);
  const r = R.claim(s, board, target);
  assert.ok(r.ok);
  assert.equal(s.stock[4], before - cost);
  assert.ok(s.territory.includes(target));
  s.stock[4] = 0;
  const next = R.ring(board.grid, s.settlements[0].cell, 2).find((c) => !s.territory.includes(c) && board.land[c]);
  assert.equal(R.claim(s, board, next).why, "why.culture");
  s.stock[2] = 100;
  assert.ok(R.claim(s, board, next, { withGold: true }).ok, "gold can buy land");
});

test("claiming a resource gives a discovery bonus once", () => {
  const s = R.newGame(board, { cityId: "A", seed: 1 });
  s.stock[4] = 999;
  const mine = 4 * cols + 7;
  // walk east to the mine
  for (const c of [4 * cols + 6, mine]) if (!s.territory.includes(c)) assert.ok(R.claim(s, board, c).ok);
  assert.ok(s.discovered.includes(mine));
  assert.ok(s.log.some((e) => e.k === "log.discover"));
});

test("found: spacing, costs, naming", () => {
  const s = R.newGame(board, { cityId: "A", seed: 1 });
  s.stock = [100, 100, 100, 100, 100];
  const home = s.settlements[0].cell;
  const near = R.neighbours(board.grid, home)[0];
  assert.equal(R.found(s, board, near).why, "why.tooClose");
  // claim outward until a cell at distance 3 is adjacent
  const target = R.ring(board.grid, home, 3).find((c) => board.land[c] && !board.resAt.has(c) && R.hexDist(board.grid, home, c) === 3);
  for (const c of R.ring(board.grid, home, 2)) if (board.land[c] && !s.territory.includes(c)) R.claim(s, board, c);
  const [f, p] = R.foundCost(s);
  s.stock = [100, 100, 100, 100, 100];
  const r = R.found(s, board, target);
  assert.ok(r.ok, r.why);
  assert.equal(s.settlements.length, 2);
  assert.equal(s.stock[0], 100 - f);
  assert.equal(s.stock[1], 100 - p);
  assert.ok(s.settlements[1].name.c || s.settlements[1].name.k != null || s.settlements[1].name.n);
});

test("grow, build, buy, research", () => {
  const s = R.newGame(board, { cityId: "A", seed: 1 });
  s.stock = [200, 200, 200, 200, 200];
  const pop = s.settlements[0].pop;
  assert.ok(R.grow(s, board, 0).ok);
  assert.equal(s.settlements[0].pop, pop + 1);
  assert.ok(R.build(s, board, 0, "granary").ok);
  assert.equal(R.build(s, board, 0, "granary").why, "why.built");
  const g = s.stock[2];
  assert.ok(R.build(s, board, 0, "market", { withGold: true }).ok);
  assert.equal(s.stock[2], g - 2 * R.projectCost(s, R.PROJECTS.find((p) => p.id === "market")));
  const sci = s.stock[3], cost = R.advanceCost(s);
  assert.ok(R.research(s, board, "commerce").ok);
  assert.equal(s.stock[3], sci - cost);
  assert.equal(R.research(s, board, "commerce").why, "why.known");
  assert.ok(R.advanceCost(s) > cost, "advances get dearer");
  const inc = R.income(s, board);
  assert.equal(inc.upkeep, R.FOOD_PER_POP * R.totalPop(s));
});

test("end turn: income, upkeep, turn counter, determinism", () => {
  const a = R.newGame(board, { cityId: "B", seed: 42 });
  const b = R.newGame(board, { cityId: "B", seed: 42 });
  const inc = R.income(a, board).total;
  const before = [...a.stock];
  const r = R.endTurn(a, board);
  assert.ok(r.ok);
  assert.equal(a.turn, 2);
  for (let k = 0; k < 5; k++) assert.equal(a.stock[k], k === 0 ? Math.max(0, before[k] + inc[k]) : before[k] + inc[k]); // no events before turn 3
  for (let n = 0; n < 12; n++) {
    for (const s of [a, b].slice(n ? 0 : 1)) {
      if (s.pending) R.resolve(s, board, "endure");
      R.endTurn(s, board);
    }
  }
  assert.deepEqual(JSON.parse(R.serialize(a)), JSON.parse(R.serialize(b)), "same seed, same game");
});

test("hazards: pending blocks actions; respond is milder than endure", () => {
  const mk = () => {
    const s = R.newGame(board, { cityId: "A", seed: 3 });
    s.turn = 10;
    s.stock = [100, 100, 100, 100, 100];
    s.pending = { kind: "bushfire", cell: s.settlements[0].cell, set: 0, cost: 20, resilient: false };
    return s;
  };
  const s1 = mk();
  assert.equal(R.endTurn(s1, board).why, "why.pending");
  assert.equal(R.grow(s1, board, 0).why, "why.pending");
  const r1 = R.resolve(s1, board, "respond");
  const s2 = mk();
  const r2 = R.resolve(s2, board, "endure");
  assert.ok(r1.ok && r2.ok);
  assert.equal(s1.stock[2], 80, "responding costs gold");
  assert.ok(r2.scorched > r1.scorched);
  assert.ok(s2.stock[1] < s1.stock[1]);
  assert.equal(s1.pending, null);
  assert.ok(R.isScorched(s2, s2.settlements[0].cell));
  assert.deepEqual(R.tileYields(s2, board, s2.settlements[0].cell), [0, 0, 0, 0, 0]);
  const s3 = mk();
  s3.stock[2] = 5;
  assert.equal(R.resolve(s3, board, "respond").why, "why.gold");
});

test("starvation shrinks the largest settlement", () => {
  const s = R.newGame(board, { cityId: "A", seed: 3 });
  s.settlements[0].pop = 9;
  s.stock[0] = -200; // a larder already in debt: this turn's income cannot cover it
  R.endTurn(s, board);
  assert.equal(s.stock[0], 0);
  assert.equal(s.settlements[0].pop, 8);
});

test("save / load round trip and validation", () => {
  const s = R.newGame(board, { cityId: "A", seed: 9 });
  R.endTurn(s, board);
  const back = R.deserialize(R.serialize(s), board);
  assert.deepEqual(back, s);
  assert.equal(R.deserialize("{bad json", board), null);
  assert.equal(R.deserialize(JSON.stringify({ ...s, territory: [0] }), board), null, "water in territory is rejected");
  assert.equal(R.deserialize(JSON.stringify({ ...s, v: 99 }), board), null);
});

test("full games end by turn limit or victory, with sane scores", () => {
  for (const difficulty of Object.keys(R.DIFFICULTIES)) {
    for (let seed = 1; seed <= 8; seed++) {
      const s = R.newGame(board, { cityId: ["A", "B", "C"][seed % 3], difficulty, seed });
      let n = 0;
      while (!s.over && n++ < 100) botTurn(s, board);
      assert.ok(s.over, "game ended");
      assert.ok(s.over.turn <= R.MAX_TURNS);
      const sc = R.score(s);
      assert.ok(sc.total > 0 && Number.isFinite(sc.total));
      assert.ok(s.stock.every((x) => Number.isFinite(x) && x >= 0), `stocks stay non-negative: ${s.stock}`);
      assert.equal(R.endTurn(s, board).why, "why.over");
    }
  }
});


test("rivals: separate land, no overlap, synthetic and real", () => {
  const s = R.newGame(board, { cityId: "A", seed: 5, rivals: 2 });
  const seen = new Map();
  for (const f of R.factions(s)) for (const c of f.territory) {
    assert.ok(!seen.has(c), `cell ${c} owned twice`);
    seen.set(c, f.fid | 0);
  }
  for (const r of s.rivals) assert.ok(r.color && r.persona);
  // a rival's tile cannot be claimed, only annexed (and never next to its settlement)
  if (s.rivals.length) {
    const r = s.rivals[0];
    const c = r.territory.find((x) => x !== r.settlements[0].cell);
    assert.equal(R.canClaim(s, board, c).why, "why.rival");
    assert.equal(R.canAnnex(s, board, r.settlements[0].cell).ok, false);
  }
  const copy = R.deserialize(R.serialize(s), board);
  assert.ok(copy && copy.rivals.length === s.rivals.length && R.ownerOf(copy, s.rivals[0]?.territory[0] ?? -1) === (s.rivals.length ? 1 : undefined));
});

test("choice events: both options apply, costs are checked", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = R.newGame(board, { cityId: "A", seed });
    s.turn = 8;
    s.stock = [200, 200, 200, 200, 200];
    let e = null;
    for (let k = 0; k < 60 && !(e && e.kind === "choice"); k++) { s.pending = null; e = R.rollEvent(s, board); }
    if (!e || e.kind !== "choice") continue;
    const before = s.stock.slice();
    const r = R.resolve(s, board, "a");
    assert.ok(r.ok, `option a of ${e.id}`);
    assert.equal(s.pending, null);
    const o = e.opts[0];
    for (let k = 0; k < 5; k++) assert.equal(s.stock[k], before[k] - (o.cost?.[k] || 0) + (o.gain?.[k] || 0));
    return;
  }
  assert.fail("no choice event rolled");
});

test("charters: offer, take, complete for a reward", () => {
  const s = R.newGame(board, { cityId: "A", seed: 3 });
  assert.equal(s.offer.length, 2);
  assert.ok(R.takeCharter(s, board, 0).ok);
  assert.ok(s.charter && !s.offer);
  s.charter = { id: "town", target: 1, deadline: s.turn + 5, reward: [0, 0, 7, 0, 0] };
  const g = s.stock[2];
  R.endTurn(s, board);
  assert.equal(s.charters, 1);
  assert.ok(s.stock[2] >= g + 7);
  assert.ok(s.offer?.length === 2 || s.pending, "a new offer follows");
});

// The real data, when present: games from several start cities finish in a sensible number of turns.
const dataDir = new URL("../../../data/", import.meta.url);
if (fs.existsSync(new URL("world.json", dataDir))) {
  test("real data: bot games finish within the turn limit", () => {
    const load = (n) => {
      const f = new URL(`${n}.json`, dataDir);
      return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
    };
    const real = R.buildBoard({ world: load("world"), cities: load("cities"), resources: load("resources"), lenses: load("lenses"), wonders: load("wonders") });
    const cands = R.startCandidates(real, 30);
    assert.ok(cands.length > 0);
    const turns = [];
    for (let k = 0; k < cands.length; k += 6) {
      const s = R.newGame(real, { cityId: cands[k].id, difficulty: "normal", seed: 100 + k });
      let n = 0;
      while (!s.over && n++ < 100) botTurn(s, real);
      assert.ok(s.over);
      turns.push(s.over.turn);
    }
    const avg = turns.reduce((a, b) => a + b, 0) / turns.length;
    assert.ok(avg >= 12 && avg <= R.MAX_TURNS, `average game length ${avg}`);
  });
}

console.log(`\n${passed} tests passed`);
