// Tutorial: a first-visit guided tour of the explorer, and a step-by-step coach for the first Founders game.
//
//   * Explore tour: a dimmed spotlight on one top-bar control at a time with a card (Next / Back / Skip). It starts
//     by itself on the first visit (not under automation) and from the top-bar "Tutorial" button at any time.
//   * Founders coach: while the game mode is open, a card beside the game panel names the next thing to do and moves
//     on by itself when the game state shows it is done (claimed a tile, researched, ended a turn…). A hazard event
//     interrupts it with its own tip once. "Hide tips" turns the coach off; the Tutorial button turns it back on.
//   * Progress is kept in localStorage: "auciv.tut.explore" ("done") and "auciv.tut.game" (JSON {seen:[…], off}).
//   * app.tutorial = { start(), startGame(), reset() } for tests and other modules.
import "./strings.js";
import { t } from "../../i18n.js";
import { esc } from "../../format.js";

const EXPLORE_KEY = "auciv.tut.explore";
const GAME_KEY = "auciv.tut.game";

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

const CSS = `
.tut-dim { position: fixed; inset: 0; z-index: 60; pointer-events: auto; background: transparent; }
.tut-ring { position: fixed; z-index: 61; pointer-events: none; border: 2px solid var(--gold-bright, #ecd08e);
  border-radius: 8px; box-shadow: 0 0 0 4px rgba(236,208,142,.25), 0 0 18px rgba(236,208,142,.55);
  transition: left .25s ease, top .25s ease, width .25s ease, height .25s ease; animation: tut-pulse 1.8s ease-in-out infinite; }
.tut-ring.dim { box-shadow: 0 0 0 4px rgba(236,208,142,.25), 0 0 0 9999px rgba(4,8,14,.62); }
.tut-ring.none { opacity: 0; }
@keyframes tut-pulse { 50% { border-color: rgba(236,208,142,.45); } }
.tut-card { position: fixed; z-index: 62; width: min(340px, calc(100vw - 32px)); padding: 14px 16px 12px;
  background: var(--panel, #101923); color: var(--ink, #efe4c6); border: 1px solid var(--line, rgba(201,164,92,.55));
  border-radius: 8px; box-shadow: 0 10px 32px rgba(0,0,0,.55); font: 13.5px/1.5 var(--sans, system-ui, sans-serif); }
.tut-card .tut-k { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--gold, #c9a45c); }
.tut-card h3 { margin: 2px 0 6px; font: 600 17px/1.3 var(--serif, Georgia, serif); color: var(--gold-bright, #ecd08e); }
.tut-card p { margin: 0 0 12px; color: var(--ink, #efe4c6); }
.tut-row { display: flex; align-items: center; gap: 8px; }
.tut-row .sp { flex: 1; }
.tut-card .tut-skip { background: none; border: 0; color: var(--ink-dim, #b9ab88); cursor: pointer; padding: 4px 2px; font: inherit; font-size: 12px; }
.tut-card .tut-skip:hover { color: var(--ink, #efe4c6); text-decoration: underline; }
.tut-dots { display: flex; gap: 4px; }
.tut-dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(201,164,92,.3); }
.tut-dots i.on { background: var(--gold-bright, #ecd08e); }
.tut-card.coach { border-color: var(--gold-bright, #ecd08e); }
@media (prefers-reduced-motion: reduce) { .tut-ring { animation: none; transition: none; } }
`;

// --- explore tour steps: [string key, selector or null] -------------------------------------------------------------
const EXPLORE = [
  ["welcome", null],
  ["map", "#map"],
  ["lens", "#lens-dock"],
  ["search", "#search-input"],
  ["play", "#btn-game"],
  ["codex", "#btn-codex"],
  ["lang", "#btn-lang"],
];

// --- Founders coach steps. done(g, mem) says the step is finished; `manual` steps wait for "Got it". -----------------
const COACH = [
  { id: "pick", sel: ".gm-cities", done: (g) => !!g },
  { id: "yields", sel: ".gm-yields", manual: true },
  { id: "charter", sel: ".gm-charter", done: (g) => !!g.charter || (g.charters | 0) > 0 },
  { id: "claim", sel: ".gm-acts, .gm-tile", done: (g, m) => g.territory.length > (m.territory0 ?? g.territory.length) },
  { id: "end", sel: ".gm-end", done: (g) => g.turn > 1 },
  { id: "research", sel: ".gm-advs", done: (g) => g.advances.length > 0, manual: true },
  { id: "found", sel: ".gm-sets", done: (g) => g.settlements.length > 1, manual: true },
  { id: "rivals", sel: ".gm-rivals", manual: true },
  { id: "win", sel: ".gm-prog", manual: true },
];

export async function install(app) {
  if (!document.getElementById("tut-css")) {
    const s = document.createElement("style");
    s.id = "tut-css";
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  const ring = document.createElement("div");
  ring.className = "tut-ring none";
  const card = document.createElement("div");
  card.className = "tut-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-live", "polite");
  const dim = document.createElement("div");
  dim.className = "tut-dim";
  let shown = false;

  function show(dimmed) {
    if (!shown) document.body.append(...(dimmed ? [dim] : []), ring, card);
    else if (dimmed && !dim.isConnected) document.body.prepend(dim);
    else if (!dimmed) dim.remove();
    shown = true;
  }
  function hide() {
    dim.remove(); ring.remove(); card.remove();
    shown = false;
  }

  const visible = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth ? r : null;
  };
  const find = (sel) => {
    if (!sel) return null;
    for (const s of sel.split(",")) {
      const el = document.querySelector(s.trim());
      if (visible(el)) return el;
    }
    return null;
  };

  // Place the ring around `el` and the card beside it (or centred when there is no target / it covers the screen).
  function place(el, dimmed) {
    const r = visible(el);
    const W = innerWidth, H = innerHeight, pad = 6, gap = 12, m = 16;
    ring.classList.toggle("dim", !!dimmed);
    const big = r && r.width * r.height > W * H * 0.5;
    if (!r || big) {
      ring.classList.add("none");
      if (dimmed && !big) { // still dim the page: a zero-size ring in the middle carries the shadow
        ring.classList.remove("none");
        Object.assign(ring.style, { left: `${W / 2}px`, top: `${H / 2}px`, width: "0px", height: "0px", borderWidth: "0" });
      }
    } else {
      ring.classList.remove("none");
      ring.style.borderWidth = "";
      Object.assign(ring.style, {
        left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px`,
      });
    }
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let x, y;
    if (!r || big) {
      x = (W - cw) / 2;
      y = big && !dimmed ? H - ch - 24 : (H - ch) / 2;
      if (big && !dimmed) x = Math.min(x, 24);
    } else if (r.bottom + gap + ch + m < H) { // below
      x = r.left + r.width / 2 - cw / 2;
      y = r.bottom + pad + gap;
    } else if (r.left - gap - cw > m) { // left of
      x = r.left - pad - gap - cw;
      y = r.top + r.height / 2 - ch / 2;
    } else if (r.top - gap - ch > m) { // above
      x = r.left + r.width / 2 - cw / 2;
      y = r.top - pad - gap - ch;
    } else { // right of
      x = r.right + pad + gap;
      y = r.top + r.height / 2 - ch / 2;
    }
    card.style.left = `${Math.max(m, Math.min(W - cw - m, x))}px`;
    card.style.top = `${Math.max(m, Math.min(H - ch - m, y))}px`;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Explore tour
  let tour = null; // { i }

  function renderTour() {
    const [key, sel] = EXPLORE[tour.i];
    const last = tour.i === EXPLORE.length - 1;
    card.className = "tut-card";
    card.innerHTML = `
      <div class="tut-k">${esc(t("tut.step", { n: tour.i + 1, total: EXPLORE.length }))}</div>
      <h3>${esc(t(`tut.x.${key}.h`))}</h3>
      <p>${esc(t(`tut.x.${key}.b`))}</p>
      <div class="tut-row">
        <button type="button" class="tut-skip" data-t="skip">${esc(t("tut.skip"))}</button>
        <span class="sp"></span>
        ${tour.i > 0 ? `<button type="button" class="btn" data-t="back">${esc(t("tut.back"))}</button>` : ""}
        <button type="button" class="btn gm-primary" data-t="next">${esc(last ? t("tut.done") : t("tut.next"))}</button>
      </div>`;
    show(true);
    place(find(sel), true);
    card.querySelector('[data-t="next"]').focus({ preventScroll: true });
  }
  function startTour() {
    stopCoach();
    if (app.mode) app.setMode(null);
    tour = { i: 0 };
    renderTour();
  }
  function endTour() {
    tour = null;
    store.set(EXPLORE_KEY, "done");
    hide();
  }

  card.addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    const a = b.dataset.t;
    if (tour) {
      if (a === "skip") endTour();
      else if (a === "back") { tour.i = Math.max(0, tour.i - 1); renderTour(); }
      else if (a === "next") { if (tour.i >= EXPLORE.length - 1) endTour(); else { tour.i++; renderTour(); } }
    } else if (coach) {
      if (a === "hide") { mem.off = true; saveMem(); stopCoach(); }
      else if (a === "ok") { if (!mem.seen.includes(coach.step)) mem.seen.push(coach.step); saveMem(); coachTick(true); }
    }
  });
  dim.addEventListener("click", () => card.querySelector('[data-t="next"]')?.focus());
  document.addEventListener("keydown", (e) => {
    if (!tour) return;
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); endTour(); }
    else if (e.key === "ArrowRight" || e.key === "Enter") { e.preventDefault(); card.querySelector('[data-t="next"]')?.click(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); card.querySelector('[data-t="back"]')?.click(); }
  }, true);

  // ---------------------------------------------------------------------------------------------------------------
  // Founders coach
  let mem = { seen: [], off: false };
  try { mem = { ...mem, ...JSON.parse(store.get(GAME_KEY) || "{}") }; } catch {}
  const saveMem = () => store.set(GAME_KEY, JSON.stringify(mem));
  let coach = null; // { step, timer }

  function currentStep(g) {
    if (g?.pending?.kind === "choice" && !mem.seen.includes("choice")) return { id: "choice", sel: ".gm-event", manual: true };
    if (g?.pending && g.pending.kind !== "choice" && !mem.seen.includes("event")) return { id: "event", sel: ".gm-event", manual: true };
    if (!g) return mem.seen.includes("pick") && mem.seen.length >= COACH.length ? null : COACH[0];
    if (mem.territory0 == null) { mem.territory0 = g.territory.length; saveMem(); }
    // Steps can be done in any order: mark every finished one first, then show the first left.
    for (const s of COACH) {
      if (!mem.seen.includes(s.id) && s.done?.(g, mem)) { mem.seen.push(s.id); saveMem(); }
    }
    return COACH.find((s) => !mem.seen.includes(s.id)) || null;
  }

  function coachTick(force = false) {
    if (!coach) return;
    if (app.mode !== "game") return stopCoach();
    const g = app.game?.state || null;
    if (g?.over || document.querySelector(".gm-modal")) { if (card.isConnected) hide(); coach.step = null; return; }
    const s = currentStep(g);
    if (!s) { stopCoach(); return; }
    const target = find(s.sel);
    if (force || coach.step !== s.id || !card.isConnected) {
      coach.step = s.id;
      const n = COACH.findIndex((c) => c.id === s.id);
      card.className = "tut-card coach";
      card.innerHTML = `
        <div class="tut-k">${esc(t("tut.coach"))}</div>
        <h3>${esc(t(`tut.g.${s.id}.h`))}</h3>
        <p>${esc(t(`tut.g.${s.id}.b`))}</p>
        <div class="tut-row">
          <button type="button" class="tut-skip" data-t="hide">${esc(t("tut.hide"))}</button>
          <span class="sp"></span>
          ${n >= 0 ? `<span class="tut-dots">${COACH.map((c, j) => `<i class="${j <= n ? "on" : ""}"></i>`).join("")}</span>` : ""}
          ${s.manual ? `<button type="button" class="btn gm-primary" data-t="ok">${esc(t("tut.later"))}</button>` : ""}
        </div>`;
      show(false);
      target?.scrollIntoView?.({ block: "nearest" }); // only when the step changes, so the player can scroll freely
    }
    place(target, false);
    // Beside the right-hand game dock the card goes to its left; on phones the dock is a bottom sheet, card on top.
    const dock = document.querySelector(".app-dock");
    const dr = visible(dock);
    if (dr && !app.isMobile?.()) {
      const cr = card.getBoundingClientRect();
      if (cr.right > dr.left - 8) card.style.left = `${Math.max(16, dr.left - cr.width - 16)}px`;
    } else if (dr && app.isMobile?.()) {
      card.style.top = "56px";
    }
  }
  function startCoach(fromButton = false) {
    if (tour) return;
    if (fromButton) { mem = { seen: [], off: false }; saveMem(); }
    if (mem.off) return;
    if (!coach) coach = { step: null, timer: setInterval(() => coachTick(), 500) };
    coachTick(true);
  }
  function stopCoach() {
    if (!coach) return;
    clearInterval(coach.timer);
    coach = null;
    hide();
  }
  app.on("mode", ({ name }) => {
    if (name === "game") setTimeout(() => startCoach(), 300);
    else stopCoach();
  });
  addEventListener("resize", () => {
    if (tour) renderTour();
    else if (coach) coachTick(true);
  });

  // ---------------------------------------------------------------------------------------------------------------
  const btn = app.ui.addTopButton({
    id: "btn-tutorial", icon: "", label: t("tut.btn"), title: t("tut.btnTitle"),
    onClick: () => (app.mode === "game" ? startCoach(true) : startTour()),
  });
  if (btn) btn.innerHTML = `<span aria-hidden="true">🎓</span><span class="lbl">${esc(t("tut.btn"))}</span>`;

  app.tutorial = {
    start: startTour,
    startGame: () => startCoach(true),
    reset() { store.del(EXPLORE_KEY); store.del(GAME_KEY); mem = { seen: [], off: false }; },
    get state() { return { tour: tour?.i ?? null, coach: coach?.step ?? null }; },
  };

  // First visit: start the tour once the map has settled. Skipped under automation and in embeds.
  const auto = !navigator.webdriver && !/[?&](embed|notour)\b/.test(location.search) && store.get(EXPLORE_KEY) !== "done";
  if (auto) setTimeout(() => { if (!tour && !app.mode && store.get(EXPLORE_KEY) !== "done") startTour(); }, 1200);
}
