// A simple greedy player, used by the tests (and for balancing). DOM-free.
import * as R from "./rules.js";

export function botTurn(s, board, { style = "balanced" } = {}) {
  if (s.over) return;
  if (s.pending) R.resolve(s, board, s.stock[2] >= s.pending.cost ? "respond" : "endure");
  for (const id of R.ADVANCES) if (R.research(s, board, id).ok) break;
  // found a settlement when we can afford it
  if (R.canFound(s, board, -1).why !== "why.over") {
    const cands = new Set();
    for (const t of s.territory) { cands.add(t); for (const n of R.neighbours(board.grid, t)) cands.add(n); }
    let best = -1, bv = -1;
    for (const c of cands) {
      if (!R.canFound(s, board, c).ok) continue;
      const v = R.ring(board.grid, c, 2).filter((x) => board.land[x]).reduce((a, x) => a + R.cellYields(board, x).reduce((p, q) => p + q, 0), 0);
      if (v > bv) { bv = v; best = c; }
    }
    if (best >= 0) R.found(s, board, best);
  }
  for (let k = 0; k < s.settlements.length; k++) {
    if (style !== "builder" && s.settlements[k].pop < 2 + s.turn / 6) R.grow(s, board, k);
    for (const p of R.PROJECTS) if (R.build(s, board, k, p.id).ok) break;
  }
  for (let k = 0; k < s.settlements.length; k++) R.grow(s, board, k);
  // claim the best adjacent tiles
  for (let n = 0; n < 6; n++) {
    const terr = new Set(s.territory);
    let best = -1, bv = -1;
    for (const t of s.territory) for (const c of R.neighbours(board.grid, t)) {
      if (terr.has(c) || !board.land[c]) continue;
      const v = R.cellYields(board, c).reduce((a, b) => a + b, 0) + (board.resAt.has(c) ? 3 : 0);
      if (v > bv) { bv = v; best = c; }
    }
    if (best < 0 || !R.claim(s, board, best).ok) break;
  }
  R.endTurn(s, board);
}
