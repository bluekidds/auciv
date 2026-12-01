// Game feel: floating yield numbers over the map, a pulse on changed tiles and short musical stingers.
// Pure presentation: nothing here touches the rules or the saved state.
//   const fx = createJuice(app, board)
//   fx.float(cell, text, colour, delayMs)   rising label anchored to a map cell (follows the camera while it lives)
//   fx.burst(cell, colour)                  expanding ring on a cell
//   fx.sound(name)                          a music stinger (only while the music is on)
const CSS = `
.gm-fx { position: fixed; inset: 0; pointer-events: none; z-index: 25; overflow: hidden; }
.gm-float { position: absolute; transform: translate(-50%, -50%); font: 700 14px/1 var(--sans, system-ui); white-space: nowrap;
  text-shadow: 0 1px 2px #000; background: rgba(10,14,20,.72); padding: 3px 7px; border-radius: 10px; animation: gm-rise 1.6s ease-out forwards; }
.gm-float.big { font-size: 18px; font-family: var(--serif, Georgia, serif); letter-spacing: .03em; }
@keyframes gm-rise { 0% { opacity: 0; margin-top: 6px; } 12% { opacity: 1; } 75% { opacity: 1; } 100% { opacity: 0; margin-top: -42px; } }
.gm-burst { position: absolute; width: 10px; height: 10px; border-radius: 50%; transform: translate(-50%, -50%);
  border: 3px solid currentColor; animation: gm-burst .9s ease-out forwards; }
@keyframes gm-burst { from { opacity: .95; width: 10px; height: 10px; } to { opacity: 0; width: 90px; height: 90px; } }
@media (prefers-reduced-motion: reduce) { .gm-float, .gm-burst { animation-duration: .01s; } }
`;

export function createJuice(app, board) {
  if (!document.getElementById("gm-fx-css")) {
    const st = document.createElement("style");
    st.id = "gm-fx-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const layer = document.createElement("div");
  layer.className = "gm-fx";
  document.body.appendChild(layer);
  const live = new Set(); // {el, cell, dy}
  const map = document.getElementById("map");
  let raf = 0;

  const place = (o) => {
    const g = board.grid, r = map.getBoundingClientRect();
    const [x, y] = app.cam.toScreen(g.cx(o.cell), g.cy(o.cell));
    o.el.style.left = `${r.left + x}px`;
    o.el.style.top = `${r.top + y + o.dy}px`;
  };
  const loop = () => {
    raf = 0;
    for (const o of live) place(o);
    if (live.size) raf = requestAnimationFrame(loop);
  };
  function add(cls, cell, html, colour, delay = 0, dy = 0, life = 1700) {
    if (!(cell >= 0)) return;
    setTimeout(() => {
      const el = document.createElement("div");
      el.className = cls;
      el.innerHTML = html;
      if (colour) el.style.color = colour;
      const o = { el, cell, dy };
      live.add(o);
      place(o);
      layer.appendChild(el);
      if (!raf) raf = requestAnimationFrame(loop);
      setTimeout(() => { live.delete(o); el.remove(); }, life);
    }, delay);
  }
  return {
    float(cell, text, colour = "#f3dc9c", delay = 0, { big = false, dy = -14 } = {}) {
      add(`gm-float${big ? " big" : ""}`, cell, text, colour, delay, dy);
    },
    burst(cell, colour = "#f3dc9c", delay = 0) {
      add("gm-burst", cell, "", colour, delay, 0, 950);
    },
    sound(name) {
      try { app.music?.stinger?.(name); } catch { /* ignore */ }
    },
    clear() { for (const o of live) o.el.remove(); live.clear(); },
  };
}
