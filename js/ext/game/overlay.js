// Map drawing for the game mode: claimed territory, its border, worked and scorched tiles, the claimable frontier,
// the selection, prospected deposits and the settlement markers. Two app overlays (nothing animates; they draw only
// when the app draws a frame).
import { neighbours } from "./rules.js";

const GOLD = "#f2cf6b";

export function createOverlays(app, view) {
  const grid = app.w.grid;
  const C = grid.corners;
  const hexPath = (ctx, i, k = 1) => {
    const x = grid.cx(i), y = grid.cy(i);
    ctx.moveTo(x + C[0][0] * k, y + C[0][1] * k);
    for (let j = 1; j < 6; j++) ctx.lineTo(x + C[j][0] * k, y + C[j][1] * k);
    ctx.closePath();
  };
  const inView = (cam, i, pad) => {
    const [sx, sy] = cam.toScreen(grid.cx(i), grid.cy(i));
    return sx > -pad && sy > -pad && sx < cam.w + pad && sy < cam.h + pad;
  };

  const land = {
    id: "game-land",
    z: 52,
    hidden: true,
    draw(ctx, cam) {
      const v = view();
      if (!v) return;
      const s = cam.scale, px = 1 / s;
      const { game, board, worked, selected, preview, frontier } = v;
      if (preview != null && preview >= 0) {
        ctx.beginPath();
        hexPath(ctx, preview, 1);
        ctx.fillStyle = "rgba(242,207,107,.35)";
        ctx.fill();
        ctx.lineWidth = 3 * px;
        ctx.strokeStyle = GOLD;
        ctx.stroke();
      }
      if (!game) return;
      const terr = new Set(game.territory);
      // rival colonies: tinted land and a border in their colour
      const hexRGBA = (hex, a) => {
        const n = parseInt(hex.slice(1), 16);
        return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
      };
      for (const r of game.rivals || []) {
        const rt = new Set(r.territory);
        ctx.beginPath();
        for (const c of r.territory) hexPath(ctx, c, 1);
        ctx.fillStyle = hexRGBA(r.color, 0.26);
        ctx.fill();
        ctx.beginPath();
        for (const c of r.territory) {
          const x = grid.cx(c), y = grid.cy(c);
          for (let d = 0; d < 6; d++) {
            const n = grid.neighbour(c, d);
            if (n >= 0 && rt.has(n)) continue;
            ctx.moveTo(x + C[d][0], y + C[d][1]);
            ctx.lineTo(x + C[(d + 1) % 6][0], y + C[(d + 1) % 6][1]);
          }
        }
        ctx.lineCap = "round";
        ctx.lineWidth = 4 * px;
        ctx.strokeStyle = "rgba(10,10,10,.55)";
        ctx.stroke();
        ctx.lineWidth = 2.2 * px;
        ctx.strokeStyle = r.color;
        ctx.stroke();
      }
      // fills
      ctx.beginPath();
      for (const c of game.territory) hexPath(ctx, c, 1);
      ctx.fillStyle = "rgba(232,180,70,.27)";
      ctx.fill();
      if (worked?.size) {
        ctx.beginPath();
        for (const c of worked.keys()) hexPath(ctx, c, 0.78);
        ctx.fillStyle = "rgba(255,236,170,.22)";
        ctx.fill();
      }
      const scorched = Object.keys(game.scorched).map(Number).filter((c) => game.scorched[c] >= game.turn);
      if (scorched.length) {
        ctx.beginPath();
        for (const c of scorched) hexPath(ctx, c, 0.95);
        ctx.fillStyle = "rgba(70,25,10,.55)";
        ctx.fill();
      }
      // claimable frontier, when zoomed in enough to read it
      if (grid.R * s >= 9 && frontier?.length) {
        ctx.beginPath();
        for (const c of frontier) hexPath(ctx, c, 0.86);
        ctx.setLineDash([4 * px, 4 * px]);
        ctx.lineWidth = 1.2 * px;
        ctx.strokeStyle = "rgba(255,240,200,.55)";
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // border: edges between claimed and unclaimed cells
      ctx.beginPath();
      for (const c of game.territory) {
        const x = grid.cx(c), y = grid.cy(c);
        for (let d = 0; d < 6; d++) {
          const n = grid.neighbour(c, d);
          if (n >= 0 && terr.has(n)) continue;
          ctx.moveTo(x + C[d][0], y + C[d][1]);
          ctx.lineTo(x + C[(d + 1) % 6][0], y + C[(d + 1) % 6][1]);
        }
      }
      ctx.lineCap = "round";
      ctx.lineWidth = 5 * px;
      ctx.strokeStyle = "rgba(20,12,4,.7)";
      ctx.stroke();
      ctx.lineWidth = 2.6 * px;
      ctx.strokeStyle = GOLD;
      ctx.stroke();
      // prospected deposits not yet claimed
      for (const c of game.revealed) {
        if (terr.has(c)) continue;
        ctx.beginPath();
        ctx.arc(grid.cx(c), grid.cy(c), grid.R * 0.62, 0, Math.PI * 2);
        ctx.lineWidth = 2.4 * px;
        ctx.strokeStyle = "#6fe0ff";
        ctx.stroke();
      }
      // the pending hazard
      if (game.pending) {
        ctx.beginPath();
        hexPath(ctx, game.pending.cell, 1);
        for (const n of neighbours(grid, game.pending.cell)) if (terr.has(n) && game.pending.kind === "bushfire") hexPath(ctx, n, 1);
        ctx.fillStyle = "rgba(220,60,30,.28)";
        ctx.fill();
        ctx.beginPath();
        hexPath(ctx, game.pending.cell, 1);
        ctx.lineWidth = 3 * px;
        ctx.strokeStyle = "#ff6a3d";
        ctx.stroke();
      }
      if (selected != null && selected >= 0 && board.land[selected] !== undefined) {
        ctx.beginPath();
        hexPath(ctx, selected, 1);
        ctx.lineWidth = 4.5 * px;
        ctx.strokeStyle = "rgba(0,0,0,.6)";
        ctx.stroke();
        ctx.lineWidth = 2.2 * px;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
    },
  };

  // Settlement markers above the city banners, in screen space.
  const marks = {
    id: "game-marks",
    z: 120,
    space: "screen",
    hidden: true,
    draw(ctx, cam) {
      const v = view();
      if (!v?.game) return;
      const { game } = v;
      const Rpx = grid.R * cam.scale;
      const r = Math.max(7, Math.min(12, Rpx * 0.42));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const rv of game.rivals || []) for (const st of rv.settlements) {
        if (!inView(cam, st.cell, 40)) continue;
        const [x, y0] = cam.toScreen(grid.cx(st.cell), grid.cy(st.cell));
        const y = y0 + Math.min(Rpx * 0.55, 22), rr = r * 0.9;
        ctx.beginPath();
        ctx.moveTo(x, y - rr - 2); ctx.lineTo(x + rr + 2, y); ctx.lineTo(x, y + rr + 2); ctx.lineTo(x - rr - 2, y); ctx.closePath();
        ctx.fillStyle = "#111";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x, y - rr); ctx.lineTo(x + rr, y); ctx.lineTo(x, y + rr); ctx.lineTo(x - rr, y); ctx.closePath();
        ctx.fillStyle = rv.color;
        ctx.fill();
        ctx.fillStyle = "#111";
        ctx.font = `bold ${Math.round(rr * 1.05)}px system-ui, sans-serif`;
        ctx.fillText(String(st.pop), x, y + 0.5);
      }
      game.settlements.forEach((st) => {
        if (!inView(cam, st.cell, 40)) return;
        const [x, y0] = cam.toScreen(grid.cx(st.cell), grid.cy(st.cell));
        const y = y0 + Math.min(Rpx * 0.55, 22);
        ctx.beginPath();
        ctx.arc(x, y, r + 2, 0, Math.PI * 2);
        ctx.fillStyle = "#1c1408";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        const g = ctx.createLinearGradient(x, y - r, x, y + r);
        g.addColorStop(0, "#fbe7a6");
        g.addColorStop(1, "#b88a33");
        ctx.fillStyle = g;
        ctx.fill();
        ctx.fillStyle = "#1c1408";
        ctx.font = `bold ${Math.round(r * 1.15)}px system-ui, sans-serif`;
        ctx.fillText(String(st.pop), x, y + 0.5);
      });
    },
  };

  app.registerOverlay(land);
  app.registerOverlay(marks);
  return {
    show(on) {
      land.hidden = marks.hidden = !on;
      app.requestDraw();
    },
  };
}
