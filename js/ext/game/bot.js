// A simple greedy player, used by the tests (and for balancing). DOM-free.
import * as R from "./rules.js";

export function botTurn(s, board, { style = "balanced" } = {}) {
  if (s.over) return;
  if (!s.charter && s.offer?.length) R.takeCharter(s, board, 0);
  const casual = style === "casual";
  R.aiActions(s, board, { claims: casual ? 2 : 6, persona: style === "builder" ? "builder" : "balanced", annexing: style === "aggressive", gold: !casual });
  R.endTurn(s, board);
}
