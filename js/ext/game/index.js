// "Founders": a turn-based settle-and-grow game mode on the real map (docs/GAME_DESIGN.md).
//
//   * A top-bar "Play" button enters the mode "game": a right-hand dock (a bottom sheet on phones) with the start
//     screen or the running game's HUD; Esc or the ✕ leaves it (the game is autosaved and resumes next time).
//   * Map clicks select tiles; a second click on a selected border tile claims it. Territory, worked tiles, the
//     frontier and settlement markers are app overlays (overlay.js).
//   * Rules live in rules.js (DOM-free, tested by rules.test.mjs); this file is only UI.
//   * Saves: localStorage "auciv.game.auto" (after every action) and "auciv.game.slot" (Save / Load buttons).
import "./strings.js";
import * as R from "./rules.js";
import { createOverlays } from "./overlay.js";
import { createJuice } from "./juice.js";
import { t, dataName, isZh } from "../../i18n.js";
import { icon } from "../../ui/icon.js";
import { esc } from "../../format.js";

const MODE = "game";
const AUTO_KEY = "auciv.game.auto";
const SLOT_KEY = "auciv.game.slot";
const CSS_HREF = new URL("../../../css/game.css", import.meta.url).href;
const FLAG_SVG = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 2.5h2v19H5z" fill="currentColor"/><path d="M7.5 3.5h11l-2.6 4 2.6 4h-11z" fill="currentColor"/></svg>`;

function injectCss() {
  if (document.getElementById("game-css")) return Promise.resolve();
  const l = document.createElement("link");
  l.id = "game-css";
  l.rel = "stylesheet";
  l.href = CSS_HREF;
  const done = new Promise((resolve) => {
    l.onload = l.onerror = () => resolve();
    setTimeout(resolve, 1500);
  });
  document.head.appendChild(l);
  return done;
}

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export async function install(app) {
  await injectCss();
  const cityById = app.cityById || new Map(app.data.cities.map((c) => [c.id, c]));
  const yieldMeta = new Map((app.data.nation?.yields || []).map((y) => [y.key, y]));

  let board = null;
  const ui = {
    game: null, selected: -1, preview: null, filter: "", difficulty: "normal", dock: null, modal: null, worked: null, frontier: [],
  };

  const getBoard = () => {
    if (!board) {
      board = R.buildBoard({
        world: app.data.world, cities: app.data.cities, resources: app.data.resources, lenses: app.data.lenses,
        wonders: app.data.wonders || null,
      });
    }
    return board;
  };

  const overlays = createOverlays(app, () => (app.mode === MODE ? { ...ui, board } : null));
  let fx = null;
  const juice = () => (fx ||= createJuice(app, getBoard()));

  // --- names and formatting --------------------------------------------------------------------------------------
  const yIcon = (k, size = 15) => {
    const m = yieldMeta.get(k);
    return `<span class="gm-yi" style="--yc:${esc(m?.color || "#ccc")}">${icon(m?.icon || "", m?.emoji || "•", { size })}</span>`;
  };
  const yName = (k) => t(`game.y.${k}`);
  function nameOf(ref) {
    if (!ref) return "";
    let n = "";
    if (ref.c != null) n = dataName(cityById.get(ref.c)) || ref.c;
    else if (ref.k != null) n = dataName(app.data.world.counties?.[ref.k]) || t("game.settlementN", { n: ref.k });
    else n = t("game.settlementN", { n: ref.n ?? 1 });
    return ref.d ? t("game.ordinal", { name: n, n: ref.d }) : n;
  }
  const setName = (k) => nameOf(ui.game?.settlements[k]?.name);
  const rivalOf = (fid) => (fid ? ui.game?.rivals?.[fid - 1] : null);
  const rivalName = (fid) => {
    const r = rivalOf(fid);
    return r ? t("game.rival.name", { city: dataName(cityById.get(r.start)) || r.start }) : t("game.you");
  };
  const rivalColor = (fid) => rivalOf(fid)?.color || "#f2cf6b";
  const traitText = (abbr) => (abbr && R.TRAITS[abbr] ? `${t(`game.trait.${abbr}`)} · ${t(`game.trait.${abbr}.d`)}` : "");
  const resItem = (ri) => board?.resources.items[ri];
  const resType = (it) => board?.resources.types.find((x) => x.id === it?.type);
  function resName(ri) {
    const it = resItem(ri);
    if (!it) return "";
    const ty = resType(it);
    const tn = dataName(ty);
    const nm = dataName(it);
    return nm && tn ? `${tn} (${nm})` : nm || tn;
  }
  const yieldList = (arr, sign = "+") => arr.map((n, k) => (n ? `${sign}${n} ${yName(R.YIELDS[k])}` : "")).filter(Boolean).join(isZh() ? "、" : ", ");

  function fmtLog(e) {
    const v = {};
    for (const [k, x] of Object.entries(e.v || {})) {
      if (k === "place") v[k] = nameOf(x);
      else if (k === "set") v[k] = setName(x);
      else if (k === "res") v[k] = resName(x);
      else if (k === "proj") v[k] = t(`game.proj.${x}`);
      else if (k === "adv") v[k] = t(`game.adv.${x}`);
      else if (k === "kind") v[k] = t(`game.hz.${x}`);
      else if (k === "victory") v[k] = t(`game.vic.${x}`);
      else if (k === "gain") v[k] = yieldList(x);
      else if (k === "fid") v[k] = rivalName(x);
      else if (k === "name") v[k] = nameOf(x);
      else if (k === "id") v[k] = t(e.k === "log.choice" ? `game.ch.${x}` : `game.cht.${x}`);
      else if (k === "opt") v[k] = t(`game.ch.${e.v.id}.${x}`, { set: setName(e.v.set), rival: rivalName(e.v.fid) });
      else v[k] = x;
    }
    if (e.k.startsWith("log.resolved")) {
      const parts = [];
      const lost = e.v.lost || [];
      if (lost.some((n) => n > 0)) parts.push(t("loss.lost", { list: yieldList(lost, "") }));
      if (e.v.pop) parts.push(t("loss.pop"));
      if (e.v.scorched) parts.push(t("loss.scorched", { n: e.v.scorched }));
      if (e.v.turns) parts.push(t("loss.drought", { n: e.v.turns }));
      v.loss = parts.join(" ") || t("loss.none");
    }
    return t(e.k, v);
  }
  const why = (r) => t(r.why, { n: R.MIN_SPACING });

  // --- persistence -----------------------------------------------------------------------------------------------
  const autosave = () => ui.game && store.set(AUTO_KEY, R.serialize(ui.game));
  const loadKey = (k) => {
    const txt = store.get(k);
    return txt ? R.deserialize(txt, getBoard()) : null;
  };

  // --- derived view state ----------------------------------------------------------------------------------------
  function refresh() {
    const g = ui.game;
    if (!g) {
      ui.worked = null;
      ui.frontier = [];
    } else {
      ui.worked = R.income(g, board).worked;
      const terr = new Set(g.territory), fr = new Set();
      for (const c of g.territory) for (const n of R.neighbours(board.grid, c)) if (!terr.has(n) && board.land[n] && R.ownerOf(g, n) == null) fr.add(n);
      ui.frontier = [...fr];
    }
    app.requestDraw();
    render();
  }

  // --- the dock --------------------------------------------------------------------------------------------------
  const dockWidth = () => (innerWidth >= 1400 ? 400 : innerWidth >= 1000 ? 370 : Math.max(320, Math.round(innerWidth * 0.4)));
  function openDock() {
    ui.dock = app.ui.dock("right", { width: dockWidth(), label: t("game.title") });
    ui.dock.classList.add("gm-dock");
    if (!ui.dock.dataset.gmWired) {
      ui.dock.dataset.gmWired = "1";
      ui.dock.addEventListener("click", onDockClick);
      ui.dock.addEventListener("input", onDockInput);
      ui.dock.addEventListener("change", onDockInput);
    }
  }

  function render() {
    if (app.mode !== MODE || !ui.dock) return;
    const top = ui.dock.scrollTop;
    ui.dock.innerHTML = ui.game ? hudHtml() : startHtml();
    ui.dock.scrollTop = top;
    if (!ui.game) renderCityList();
  }

  // start screen
  function startHtml() {
    const saved = loadKey(AUTO_KEY);
    const cont = saved && !saved.over
      ? `<button type="button" class="gm-btn gm-primary gm-wide" data-act="continue">${esc(t("game.continue"))}
           <small>${esc(t("game.continueInfo", { turn: saved.turn, place: nameOf(saved.settlements[0].name) }))}</small></button>`
      : "";
    const pc = ui.preview != null ? cityById.get(ui.previewId) : null;
    const diffs = Object.keys(R.DIFFICULTIES).map((d) => `
      <label class="gm-diff${ui.difficulty === d ? " on" : ""}"><input type="radio" name="gm-diff" value="${d}" ${ui.difficulty === d ? "checked" : ""}>
        <b>${esc(t(`game.diff.${d}`))}</b><small>${esc(t(`game.diff.${d}.d`))}</small></label>`).join("");
    return `
      <div class="gm-start">
        <div class="gm-head"><div class="gm-kicker">${FLAG_SVG}</div><h2>${esc(t("game.title"))}</h2>
          <button type="button" class="btn btn-icon gm-x" data-act="quit" aria-label="${esc(t("game.close"))}">✕</button></div>
        <p class="gm-tag">${esc(t("game.tagline", { n: R.MAX_TURNS }))}</p>
        ${cont}
        <h3>${esc(t("game.chooseStart"))}</h3>
        <input type="search" class="gm-filter" placeholder="${esc(t("game.searchCity"))}" value="${esc(ui.filter)}" aria-label="${esc(t("game.searchCity"))}">
        <div class="gm-cities" role="listbox"></div>
        <p class="gm-hint">${esc(t("game.pickHint"))}</p>
        ${pc && R.TRAITS[R.stateOf(pc)] ? `<p class="gm-trait-d"><b>${esc(t(`game.trait.${R.stateOf(pc)}`))}</b> · ${esc(t(`game.trait.${R.stateOf(pc)}.d`))}</p>` : ""}
        <p class="gm-hint">${esc(t("game.rivalsIntro", { n: R.DIFFICULTIES[ui.difficulty].rivals }))}</p>
        <h3>${esc(t("game.difficulty"))}</h3>
        <div class="gm-diffs">${diffs}</div>
        <button type="button" class="gm-btn gm-primary gm-wide" data-act="begin" ${pc ? "" : "disabled"}>${esc(t("game.begin", { place: pc ? dataName(pc) : "…" }))}</button>
        <details class="gm-how"><summary>${esc(t("game.howTo"))}</summary><p>${esc(t("game.howToText", { n: R.FOOD_PER_POP }))}</p>${victoryLegend()}</details>
      </div>`;
  }
  function victoryLegend() {
    const n = { frontier: R.VICTORY.frontier, knowledge: R.ADVANCES.length, heritage: R.VICTORY.heritage, growth: R.VICTORY.growth };
    return `<ul class="gm-vlist">${Object.keys(n).map((k) => `<li><b>${esc(t(`game.vic.${k}`))}</b> · ${esc(t(`game.vic.${k}.d`, { n: n[k] }))}</li>`).join("")}</ul>`;
  }
  function renderCityList() {
    const host = ui.dock?.querySelector(".gm-cities");
    if (!host) return;
    const q = ui.filter.trim().toLowerCase();
    const all = R.startCandidates(getBoard(), q ? 2000 : 40);
    const list = (q ? all.filter((c) => `${c.name} ${dataName(c)}`.toLowerCase().includes(q)) : all).slice(0, 40);
    host.innerHTML = list.map((c) => {
      const b = R.cellYields(board, c.cell);
      return `<button type="button" role="option" class="gm-city${ui.previewId === c.id ? " on" : ""}" data-act="pick" data-id="${esc(c.id)}" aria-selected="${ui.previewId === c.id}">
        <span class="gm-cn">${esc(dataName(c))}</span>
        <span class="gm-cy">${R.YIELDS.map((k, j) => `${yIcon(k, 12)}${b[j]}`).join(" ")}</span></button>`;
    }).join("") || `<p class="gm-hint">—</p>`;
  }

  // HUD
  function hudHtml() {
    const g = ui.game;
    const inc = R.income(g, board);
    const sc = R.score(g);
    const yields = R.YIELDS.map((k, j) => {
      const d = inc.total[j];
      return `<div class="gm-y" title="${esc(yName(k))}${j === 0 ? ` · ${esc(t("game.upkeep", { n: inc.upkeep }))}` : ""}">${yIcon(k)}<b>${g.stock[j]}</b>
        <small class="${d < 0 ? "neg" : ""}">${d >= 0 ? "+" : ""}${d}</small></div>`;
    }).join("");
    return `
      <div class="gm-hud">
        <div class="gm-head"><div class="gm-kicker">${FLAG_SVG}</div>
          <div class="gm-titles"><h2>${esc(t("game.title"))}</h2>
            <div class="gm-sub">${esc(t("game.turn", { turn: Math.min(g.turn, g.maxTurns), max: g.maxTurns }))} · ${esc(t(`game.diff.${g.difficulty}`))} · <b>${esc(t("game.score", { n: sc.total }))}</b></div>
            ${g.trait ? `<div class="gm-trait" title="${esc(traitText(g.trait))}">${esc(t(`game.trait.${g.trait}`))}</div>` : ""}</div>
          <button type="button" class="btn btn-icon gm-x" data-act="quit" aria-label="${esc(t("game.close"))}">✕</button></div>
        <div class="gm-yields">${yields}</div>
        ${g.pending ? eventHtml(g.pending) : ""}
        ${charterHtml()}
        ${tileHtml()}
        ${settlementsHtml(inc)}
        ${advancesHtml()}
        ${rivalsHtml()}
        ${progressHtml()}
        ${logHtml()}
        <div class="gm-foot">
          <div class="gm-menu">
            <button type="button" class="gm-btn" data-act="save">${esc(t("game.menu.save"))}</button>
            <button type="button" class="gm-btn" data-act="load">${esc(t("game.menu.load"))}</button>
            <button type="button" class="gm-btn" data-act="new">${esc(t("game.menu.new"))}</button>
          </div>
          <button type="button" class="gm-btn gm-primary gm-end" data-act="end" ${g.pending || g.over ? "disabled" : ""}>
            ${esc(g.pending ? t("game.endTurnBusy") : t("game.endTurn"))}</button>
        </div>
      </div>`;
  }

  function choiceHtml(e) {
    const g = ui.game;
    const fx = (o) => {
      const parts = [];
      if (o.cost?.some(Boolean)) parts.push(yieldList(o.cost, "−"));
      if (o.gain?.some(Boolean)) parts.push(yieldList(o.gain));
      if (o.pop) parts.push(t("game.fx.pop", { n: o.pop }));
      if (o.claims) parts.push(t("game.fx.claims", { n: o.claims }));
      if (o.reveal) parts.push(t("game.fx.reveal", { n: o.reveal }));
      if (o.perk) parts.push(t(`game.fx.perk.${o.perk}`));
      if (o.truce) parts.push(t("game.fx.truce", { n: o.truce }));
      if (o.seize) parts.push(t("game.fx.seize", { n: o.seize }));
      return parts.join(isZh() ? "；" : "; ");
    };
    const v = { set: setName(e.set), rival: e.fid ? rivalName(e.fid) : "" };
    return `<section class="gm-event gm-ev-choice gm-ch-${esc(e.id)}" aria-live="polite">
      <div class="gm-ev-art" aria-hidden="true">${t(`game.ch.${e.id}.icon`)}</div>
      <h3>${esc(t(`game.ch.${e.id}`))}</h3>
      <p>${esc(t(`game.ch.${e.id}.d`, v))}</p>
      <div class="gm-choices">${e.opts.map((o) => {
        const ok = (o.cost || []).every((n, k) => !n || g.stock[k] >= n);
        return `<button type="button" class="gm-btn gm-choice${o.id === "a" ? " gm-primary" : ""}" data-act="choose" data-id="${o.id}" ${ok ? "" : "disabled"}>
          <b>${esc(t(`game.ch.${e.id}.${o.id}`, v))}</b><small>${esc(fx(o))}${ok ? "" : ` · ${esc(t("game.cantAfford"))}`}</small></button>`;
      }).join("")}</div></section>`;
  }

  function charterHtml() {
    const g = ui.game;
    if (g.over) return "";
    if (g.charter) {
      const p = R.charterProgress(g, board);
      const c = g.charter;
      return `<section class="gm-sec gm-charter"><h3>${esc(t("game.charter"))}</h3>
        <div class="gm-cht"><b>${esc(t(`game.cht.${c.id}`))}</b><span class="gm-due${p.left <= 1 ? " soon" : ""}">${esc(t("game.charter.due", { n: Math.max(0, p.left) + 1 }))}</span></div>
        <p class="gm-hint">${esc(t(`game.cht.${c.id}.d`, { n: c.target, rival: rivalName(leadRival()) }))}</p>
        <div class="gm-pv"><span>${p.cur} / ${c.target}</span><i><b style="width:${Math.round(p.frac * 100)}%"></b></i><small>${Math.round(p.frac * 100)}%</small></div>
        <p class="gm-reward">${esc(t("game.charter.reward", { list: yieldList(c.reward) }))}</p></section>`;
    }
    if (!g.offer?.length) return "";
    return `<section class="gm-sec gm-charter gm-offer"><h3>${esc(t("game.charter.offer"))}</h3>
      <p class="gm-hint">${esc(t("game.charter.offerD", { n: R.CHARTER_TURNS }))}</p>
      <div class="gm-choices">${g.offer.map((c, i) => `<button type="button" class="gm-btn gm-choice" data-act="charter" data-k="${i}">
        <b>${esc(t(`game.cht.${c.id}`))}</b><small>${esc(t(`game.cht.${c.id}.d`, { n: c.target, rival: rivalName(leadRival()) }))}</small>
        <small class="gm-reward">${esc(t("game.charter.reward", { list: yieldList(c.reward) }))}</small></button>`).join("")}</div></section>`;
  }
  const leadRival = () => {
    const rs = ui.game?.rivals || [];
    return rs.length ? rs.reduce((a, r) => (r.territory.length > a.territory.length ? r : a)).fid : 0;
  };

  function rivalsHtml() {
    const g = ui.game;
    if (!g.rivals?.length) return "";
    const st = R.standings(g);
    const top = Math.max(...st.map((x) => x.score), 1);
    return `<section class="gm-sec gm-rivals"><h3>${esc(t("game.rivals"))}</h3><ol class="gm-stand">
      ${st.map((x, i) => {
        const r = rivalOf(x.fid), me = x.fid === 0;
        const danger = !me && (x.land >= R.VICTORY.frontier * 0.75 || x.pop >= R.VICTORY.growth * 0.75);
        const goto = me ? g.settlements[0].cell : r.settlements[0]?.cell;
        return `<li class="${me ? "me" : ""}${danger ? " danger" : ""}"><button type="button" class="gm-rv" data-act="goto" data-cell="${goto}">
          <span class="gm-rk">${i + 1}</span><span class="gm-dot" style="background:${esc(rivalColor(x.fid))}"></span>
          <span class="gm-rn">${esc(me ? t("game.you") : rivalName(x.fid))}${!me && r?.mood > 0 ? ` <em title="${esc(t("game.hostile"))}">⚔</em>` : ""}${!me && (r?.truce | 0) >= g.turn ? ` <em title="${esc(t("game.truce"))}">🕊</em>` : ""}</span>
          <span class="gm-rs">${esc(t("game.rv.stats", { land: x.land, pop: x.pop }))}</span>
          <i><b style="width:${Math.round((x.score / top) * 100)}%;background:${esc(rivalColor(x.fid))}"></b></i></button>
          ${danger ? `<small class="gm-warn">${esc(t("game.rv.danger", { n: x.land >= R.VICTORY.frontier * 0.75 ? `${x.land}/${R.VICTORY.frontier}` : `${x.pop}/${R.VICTORY.growth}` }))}</small>` : ""}</li>`;
      }).join("")}</ol></section>`;
  }

  function eventHtml(e) {
    if (e.kind === "choice") return choiceHtml(e);
    const ok = ui.game.stock[2] >= e.cost;
    return `<section class="gm-event gm-ev-${esc(e.kind)}" aria-live="polite">
      <h3>${esc(t(`game.hz.${e.kind}`))}</h3>
      <p>${esc(fmtLog({ k: `ev.${e.kind}`, v: { set: e.set } }))}</p>
      ${e.resilient ? `<p class="gm-hint">${esc(t("game.ev.resilient"))}</p>` : ""}
      <div class="gm-row">
        <button type="button" class="gm-btn gm-primary" data-act="respond" ${ok ? "" : "disabled"}>${esc(t("game.ev.respond", { n: e.cost }))}<small>${esc(t("game.ev.respondD"))}</small></button>
        <button type="button" class="gm-btn" data-act="endure">${esc(t("game.ev.endure"))}<small>${esc(t(e.resilient ? "game.ev.respondD" : "game.ev.endureD"))}</small></button>
      </div></section>`;
  }

  function hazardLevel(v) {
    return v >= 0.5 ? "high" : v >= 0.22 ? "mid" : "low";
  }

  function tileHtml() {
    const g = ui.game, c = ui.selected;
    if (!(c >= 0)) return `<section class="gm-sec"><h3>${esc(t("game.tile"))}</h3><p class="gm-hint">${esc(t("game.tileNone"))}</p><p class="gm-hint">${esc(t("game.clickAgain"))}</p></section>`;
    const w = app.data.world;
    const sIdx = g.settlements.findIndex((x) => x.cell === c);
    if (sIdx >= 0) return settlementHtml(sIdx);
    const landCell = !!board.land[c];
    const coverRow = w.tables?.cover?.find((r) => r.id === (w.cover?.[c] | 0));
    const reliefRow = w.tables?.relief?.find((r) => r.id === (w.relief?.[c] | 0));
    const city = board.cityAt.get(c);
    const county = w.county?.[c] >= 0 ? w.counties?.[w.county[c]] : null;
    const title = city ? dataName(city) : county ? dataName(county) : landCell ? (dataName(coverRow) || "") : t("game.water");
    const tags = [];
    if (landCell && coverRow && coverRow.id) tags.push(dataName(coverRow));
    if (landCell && reliefRow) tags.push(dataName(reliefRow));
    if (board.river[c]) tags.push(t("game.river"));
    if (board.coastal[c]) tags.push(t("game.coast"));
    let body = "";
    if (!landCell) {
      body = `<p class="gm-hint">${esc(t("game.foreign"))}</p>`;
    } else {
      const y = R.tileYields(g, board, c);
      const mine = g.territory.includes(c);
      const owner = R.ownerOf(g, c);
      const wk = ui.worked?.get(c);
      const ri = board.resAt.get(c);
      const hz = R.HAZARDS.map((h) => {
        const lvl = hazardLevel(board.hazard[h][c]);
        return `<span class="gm-hz gm-hz-${lvl}">${esc(t(`game.hz.${h}`))}: ${esc(t(`game.hz.${lvl}`))}</span>`;
      }).join("");
      body = `
        <div class="gm-ty">${R.YIELDS.map((k, j) => `<span>${yIcon(k, 14)}${y[j]}</span>`).join("")}</div>
        ${ri != null ? `<p class="gm-res">${esc(t("game.resource", { name: resName(ri) }))}${g.revealed.includes(c) && !g.discovered.includes(c) ? ` · <b>${esc(t("game.rich"))}</b>` : ""}</p>` : ""}
        ${R.isScorched(g, c) ? `<p class="gm-warn">${esc(t("game.scorchedUntil", { n: g.scorched[c] + 1 }))}</p>` : ""}
        ${mine ? `<p class="gm-own">${esc(t("game.yours"))} · ${esc(wk != null ? t("game.worked", { set: setName(wk) }) : t("game.unworked"))}</p>` : ""}
        ${owner ? `<p class="gm-own" style="color:${esc(rivalColor(owner))}">${esc(t("game.ownedBy", { rival: rivalName(owner) }))}</p>` : ""}
        <div class="gm-hzs" title="${esc(t("game.hazards"))}">${hz}</div>
        ${actionsHtml(c, mine)}`;
    }
    return `<section class="gm-sec gm-tile"><h3>${esc(t("game.tile"))}</h3><div class="gm-tname">${esc(title)}</div>
      ${tags.length ? `<div class="gm-tags">${tags.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""}${body}</section>`;
  }

  function actionsHtml(c, mine) {
    const g = ui.game, out = [];
    const owner = R.ownerOf(g, c);
    if (owner) {
      const a = R.canAnnex(g, board, c);
      return `<div class="gm-acts">${btn("annex", t("game.annex", { n: a.cost ?? R.annexCost(g) }), a)}<p class="gm-hint">${esc(t("game.annexHint"))}</p></div>`;
    }
    if (!mine) {
      const a = R.canClaim(g, board, c), b = R.canClaim(g, board, c, true);
      out.push(btn("claim", t("game.claim", { n: a.cost ?? R.claimCost(g) }), a));
      out.push(btn("claimGold", t("game.claimGold", { n: (b.cost ?? R.claimCost(g)) * 2 }), b));
    }
    const f = R.canFound(g, board, c);
    const fc = f.cost || R.foundCost(g);
    out.push(btn("found", t("game.found", { f: fc[0], p: fc[1] }), f));
    return `<div class="gm-acts">${out.join("")}</div>`;
  }
  function btn(act, label, r, extra = "", cls = "") {
    return `<button type="button" class="gm-btn ${cls}" data-act="${act}" ${extra} ${r.ok ? "" : `disabled title="${esc(why(r))}"`}>${esc(label)}${r.ok ? "" : `<small>${esc(why(r))}</small>`}</button>`;
  }

  function settlementHtml(k) {
    const g = ui.game, st = g.settlements[k];
    const inc = R.income(g, board).bySettlement[k] || [0, 0, 0, 0, 0];
    const gr = R.canGrow(g, k);
    const projects = R.PROJECTS.map((p) => {
      const built = st.b.includes(p.id);
      const a = R.canBuild(g, k, p.id), b = R.canBuild(g, k, p.id, true);
      const cost = R.projectCost(g, p);
      return `<li class="gm-proj${built ? " built" : ""}"><div><b>${esc(t(`game.proj.${p.id}`))}</b><small>${esc(t(`game.proj.${p.id}.d`))}</small></div>
        ${built ? `<span class="gm-done">${esc(t("game.built"))}</span>` : `<span class="gm-pb">
          ${btn("build", t("game.build", { n: `${cost} ${yName("production")}` }), a, `data-k="${k}" data-id="${p.id}"`, "gm-sm")}
          ${btn("buy", t("game.buy", { n: `${cost * 2} ${yName("gold")}` }), b, `data-k="${k}" data-id="${p.id}"`, "gm-sm")}</span>`}</li>`;
    }).join("");
    return `<section class="gm-sec gm-tile"><h3>${esc(t("game.settlement"))}</h3>
      <div class="gm-tname">${esc(setName(k))} <span class="gm-pop">${esc(t("game.pop", { n: st.pop }))}</span></div>
      <div class="gm-ty" title="${esc(t("game.output"))}">${R.YIELDS.map((y, j) => `<span>${yIcon(y, 14)}${inc[j]}</span>`).join("")}</div>
      <div class="gm-acts">${btn("grow", t("game.grow", { n: gr.cost ?? R.growCost(g, st) }), gr, `data-k="${k}"`)}</div>
      <h4>${esc(t("game.projects"))}</h4><ul class="gm-projs">${projects}</ul></section>`;
  }

  function settlementsHtml(inc) {
    const g = ui.game;
    return `<section class="gm-sec"><h3>${esc(t("game.settlements"))} · ${g.settlements.length}</h3><div class="gm-sets">
      ${g.settlements.map((st, k) => `<button type="button" class="gm-set${ui.selected === st.cell ? " on" : ""}" data-act="goto" data-cell="${st.cell}">
        <span class="gm-sp">${st.pop}</span><span class="gm-sn">${esc(setName(k))}</span>
        <span class="gm-so">${R.YIELDS.map((y, j) => `${yIcon(y, 11)}${inc.bySettlement[k]?.[j] ?? 0}`).join(" ")}</span></button>`).join("")}</div></section>`;
  }

  function advancesHtml() {
    const g = ui.game;
    const cost = R.advanceCost(g);
    return `<section class="gm-sec"><h3>${esc(t("game.advances"))} · ${g.advances.length}/${R.ADVANCES.length}</h3><ul class="gm-advs">
      ${R.ADVANCES.map((id) => {
        const known = g.advances.includes(id);
        const r = R.canResearch(g, id);
        return `<li class="${known ? "known" : ""}"><div><b>${esc(t(`game.adv.${id}`))}</b><small>${esc(t(`game.adv.${id}.d`))}</small></div>
          ${known ? `<span class="gm-done">${esc(t("game.known"))}</span>` : btn("research", t("game.research", { n: cost }), r, `data-id="${id}"`, "gm-sm")}</li>`;
      }).join("")}</ul></section>`;
  }

  function progressHtml() {
    const p = R.victoryProgress(ui.game);
    const n = { frontier: R.VICTORY.frontier, knowledge: R.ADVANCES.length, heritage: R.VICTORY.heritage, growth: R.VICTORY.growth };
    return `<section class="gm-sec"><h3>${esc(t("game.victories"))}</h3><div class="gm-prog">
      ${Object.keys(p).map((k) => `<div class="gm-pv" title="${esc(t(`game.vic.${k}.d`, { n: n[k] }))}"><span>${esc(t(`game.vic.${k}`))}</span>
        <i><b style="width:${Math.round(p[k] * 100)}%"></b></i><small>${Math.round(p[k] * 100)}%</small></div>`).join("")}</div></section>`;
  }

  function logHtml() {
    const items = ui.game.log.slice(-14).reverse();
    return `<section class="gm-sec"><h3>${esc(t("game.log"))}</h3><ol class="gm-log">
      ${items.map((e) => `<li><span class="gm-lt">${e.t}</span>${esc(fmtLog(e))}</li>`).join("")}</ol></section>`;
  }

  // --- end screen ------------------------------------------------------------------------------------------------
  function showEnd() {
    closeEnd();
    const g = ui.game;
    if (!g?.over) return;
    const sc = R.score(g);
    const v = g.over.victory;
    if (v && v !== "time") app.music?.setMood?.("victory");
    if (v === "rival") juice().sound("loss");
    const title = v === "time" ? t("game.end.title.time") : v === "rival" ? t("game.end.title.rival", { rival: rivalName(g.over.fid), victory: t(`game.vic.${g.over.kind}`) }) : t("game.end.title.win", { victory: t(`game.vic.${v}`) });
    const standRows = (g.rivals?.length ? R.standings(g) : []).map((x, i) =>
      `<tr class="${x.fid ? "" : "me"}"><td><span class="gm-dot" style="background:${esc(rivalColor(x.fid))}"></span>${i + 1}. ${esc(x.fid ? rivalName(x.fid) : t("game.you"))}</td><td>${esc(t("game.rv.stats", { land: x.land, pop: x.pop }))}</td></tr>`).join("");
    const counts = {
      land: g.territory.length, people: R.totalPop(g), settlements: g.settlements.length, advances: g.advances.length,
      projects: g.settlements.reduce((a, x) => a + x.b.length, 0), charters: g.charters | 0,
    };
    const rows = Object.entries(sc.parts).filter(([, n]) => n).map(([k, n]) =>
      `<tr><td>${esc(t(`game.part.${k}`, { n: counts[k] ?? "" }))}</td><td>${n}</td></tr>`).join("");
    const mult = R.DIFFICULTIES[g.difficulty].mult;
    const el = document.createElement("div");
    el.className = "gm-modal";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `<div class="gm-card gm-medal-${sc.medal || "none"}">
      <div class="gm-laurel" aria-hidden="true">${sc.medal ? "★" : "☆"}</div>
      <h2>${esc(title)}</h2>
      <p class="gm-sub">${esc(nameOf(g.settlements[0].name))} · ${esc(t("game.end.turn", { n: g.over.turn }))} · ${esc(t(`game.diff.${g.difficulty}`))}</p>
      <div class="gm-final"><small>${esc(t("game.end.score"))}</small><b>${sc.total}</b><span>${esc(t(`game.end.medal.${sc.medal || "none"}`))}</span></div>
      ${standRows ? `<h3 class="gm-endh">${esc(t("game.end.rank", { n: g.over.rank, total: g.rivals.length + 1 }))}</h3><table class="gm-parts gm-standings">${standRows}</table>` : ""}
      <table class="gm-parts">${rows}${mult !== 1 ? `<tr><td>${esc(t("game.part.mult", { n: mult }))}</td><td>${sc.raw} → ${sc.total}</td></tr>` : ""}</table>
      <div class="gm-row"><button type="button" class="gm-btn gm-primary" data-end="again">${esc(t("game.end.again"))}</button>
        <button type="button" class="gm-btn" data-end="look">${esc(t("game.end.look"))}</button></div></div>`;
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-end]");
      if (!b && e.target !== el) return;
      closeEnd();
      if (b?.dataset.end === "again") { newGame(); app.music?.setMood?.("game"); }
    });
    document.body.appendChild(el);
    ui.modal = el;
    el.querySelector("[data-end=again]")?.focus();
  }
  function closeEnd() {
    if (!ui.modal) return false;
    ui.modal.remove();
    ui.modal = null;
    return true;
  }

  // --- actions ---------------------------------------------------------------------------------------------------
  function after(r) {
    if (!r.ok) {
      app.ui.toast?.(why(r));
      return false;
    }
    autosave();
    refresh();
    return true;
  }
  function flyToCell(c, minR = 18) {
    const g = board.grid;
    const scale = Math.max(app.cam.scale, minR / g.R);
    app.flyTo(g.cx(c), g.cy(c), scale);
  }
  function newGame() {
    store.del(AUTO_KEY);
    ui.game = null;
    ui.selected = -1;
    ui.preview = null;
    ui.previewId = null;
    refresh();
  }
  function begin() {
    const city = cityById.get(ui.previewId);
    if (!city) return;
    const seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    ui.game = R.newGame(getBoard(), { cityId: city.id, difficulty: ui.difficulty, seed });
    ui.selected = city.cell;
    ui.preview = null;
    autosave();
    juice().sound("found");
    flyToCell(city.cell, 20);
    refresh();
  }
  function pickCity(city) {
    if (!city || !(city.cell >= 0) || !getBoard().land[city.cell]) return;
    ui.previewId = city.id;
    ui.preview = city.cell;
    flyToCell(city.cell, 12);
    render();
  }
  function endTurn() {
    const g = ui.game;
    const logLen = g.log.length;
    const inc = R.income(g, board);
    const r = R.endTurn(g, board);
    if (!r.ok) return after(r);
    autosave();
    refresh();
    // floating income over each settlement, one yield after another
    const fxj = juice();
    g.settlements.forEach((st, k) => {
      const out = inc.bySettlement[k];
      if (!out) return;
      const html = R.YIELDS.map((y, j) => (out[j] > 0 ? `<span style="color:${esc(yieldMeta.get(y)?.color || "#f3dc9c")}">+${out[j]}</span>` : "")).filter(Boolean).join(" ");
      if (html) fxj.float(st.cell, html, null, 90 * k, { dy: -18 });
    });
    // what happened this turn, in the log: charters, rival moves against us
    const fresh = g.log.slice(logLen);
    for (const e of fresh) {
      if (e.k === "log.charter.done") { fxj.sound("charter"); fxj.float(g.settlements[0].cell, `📜 ${t("game.fx.charter")}`, "#fff2c0", 700, { big: true }); app.ui.toast?.(fmtLog(e)); }
      else if (e.k === "log.charter.fail") app.ui.toast?.(fmtLog(e));
      else if (e.k === "log.annexed") { fxj.burst(e.v.cell, rivalColor(e.v.fid), 400); fxj.float(e.v.cell, t("game.fx.lost"), rivalColor(e.v.fid), 400); fxj.sound("loss"); app.ui.toast?.(fmtLog(e)); }
    }
    if (r.over) showEnd();
    else if (g.pending) {
      ui.dock.scrollTop = 0;
      flyToCell(g.pending.cell);
      fxj.sound(g.pending.kind === "choice" ? "choice" : "event");
    } else fxj.sound("turn");
  }

  function selectCell(cell) {
    const g = ui.game;
    if (!(cell >= 0)) return;
    if (g && cell === ui.selected && !g.territory.includes(cell) && R.canClaim(g, board, cell).ok) {
      if (after(R.claim(g, board, cell))) { juice().burst(cell); juice().sound("claim"); }
      return;
    }
    ui.selected = cell;
    refresh();
  }

  function onDockClick(e) {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const g = ui.game, act = b.dataset.act, k = +b.dataset.k, id = b.dataset.id;
    switch (act) {
      case "quit": app.setMode(null); break;
      case "continue": {
        const s = loadKey(AUTO_KEY);
        if (s) { ui.game = s; ui.selected = s.settlements[0].cell; flyToCell(ui.selected, 20); refresh(); }
        break;
      }
      case "pick": pickCity(cityById.get(id)); break;
      case "begin": begin(); break;
      case "claim": if (after(R.claim(g, board, ui.selected))) { juice().burst(ui.selected); juice().sound("claim"); } break;
      case "annex": {
        const c = ui.selected;
        if (after(R.annex(g, board, c))) { juice().burst(c, "#ff8a5c"); juice().float(c, t("game.fx.annexed"), "#ffb08a"); juice().sound("claim"); }
        break;
      }
      case "choose": {
        const r = R.resolve(g, board, id);
        if (after(r)) { app.ui.toast?.(fmtLog(g.log[g.log.length - 1])); juice().sound("choice"); }
        break;
      }
      case "charter": if (after(R.takeCharter(g, board, k))) juice().sound("claim"); break;
      case "claimGold": after(R.claim(g, board, ui.selected, { withGold: true })); break;
      case "found": if (after(R.found(g, board, ui.selected))) { juice().burst(ui.selected, "#fff2c0"); juice().float(ui.selected, t("game.fx.founded"), "#fff2c0", 0, { big: true }); juice().sound("found"); } break;
      case "grow": after(R.grow(g, board, k)); break;
      case "build": after(R.build(g, board, k, id)); break;
      case "buy": after(R.build(g, board, k, id, { withGold: true })); break;
      case "research": if (after(R.research(g, board, id))) { juice().float(g.settlements[0].cell, `🔬 ${t(`game.adv.${id}`)}`, "#8fd3ff", 0, { big: true }); juice().sound("research"); } break;
      case "respond": case "endure": {
        const r = R.resolve(g, board, act);
        if (after(r)) app.ui.toast?.(fmtLog(g.log[g.log.length - 1]));
        break;
      }
      case "goto": ui.selected = +b.dataset.cell; flyToCell(ui.selected); refresh(); break;
      case "end": endTurn(); break;
      case "save":
        if (g && store.set(SLOT_KEY, R.serialize(g))) app.ui.toast?.(t("game.saved"));
        break;
      case "load": {
        const s = loadKey(SLOT_KEY);
        if (!s) { app.ui.toast?.(t("game.noSave")); break; }
        ui.game = s;
        ui.selected = s.settlements[0].cell;
        closeEnd();
        autosave();
        refresh();
        app.ui.toast?.(t("game.loaded"));
        if (s.over) showEnd();
        break;
      }
      case "new":
        if (!g || g.over || confirm(t("game.confirmNew"))) newGame();
        break;
    }
  }
  function onDockInput(e) {
    if (e.target.classList.contains("gm-filter")) {
      if (e.type !== "input" || e.target.value === ui.filter) return; // "change" on blur would rebuild the list mid-click
      ui.filter = e.target.value;
      renderCityList();
    } else if (e.target.name === "gm-diff") {
      ui.difficulty = e.target.value;
      for (const l of ui.dock.querySelectorAll(".gm-diff")) l.classList.toggle("on", l.querySelector("input").checked);
    }
  }

  // --- wiring ----------------------------------------------------------------------------------------------------
  const topBtn = app.ui.addTopButton({
    id: "btn-game", icon: "", label: t("game.play"), title: t("game.playTitle"),
    onClick: () => app.setMode(app.mode === MODE ? null : MODE),
  });
  if (topBtn) {
    topBtn.innerHTML = `${FLAG_SVG}<span class="lbl">${esc(t("game.play"))}</span>`;
    topBtn.setAttribute("aria-pressed", "false");
  }
  app.on("mode", ({ name }) => topBtn?.setAttribute("aria-pressed", String(name === MODE)));

  app.registerMode(MODE, {
    enter() {
      getBoard();
      if (!ui.game) {
        const s = loadKey(AUTO_KEY);
        if (s && !s.over) ui.game = s;
      }
      if (ui.game && !(ui.selected >= 0)) ui.selected = ui.game.settlements[0].cell;
      app.panels.close?.();
      openDock();
      app.music?.setMood?.("game");
      overlays.show(true);
      refresh();
      if (ui.game) flyToCell(ui.selected, 14);
    },
    exit() {
      closeEnd();
      fx?.clear();
      overlays.show(false);
      app.ui.undock("right");
      ui.dock = null;
      app.music?.setMood?.("explore");
    },
    onEscape() {
      return closeEnd();
    },
  });

  app.on("mapclick", (ev) => {
    if (app.mode !== MODE) return false;
    const cell = ev.cell >= 0 ? ev.cell : ev.city?.cell ?? -1;
    if (!ui.game) {
      const city = ev.city || (cell >= 0 ? app.w.cityByCell.get(cell) || board?.cityAt.get(cell) : null);
      if (city) pickCity(city);
      return true;
    }
    selectCell(cell);
    return true;
  });
  app.on("resize", () => {
    if (app.mode === MODE && ui.dock && !app.isMobile()) app.ui.dock("right", { width: dockWidth(), label: t("game.title") });
  });

  // debugging / tests
  app.game = {
    get state() { return ui.game; },
    get board() { return getBoard(); },
    rules: R,
    select: selectCell,
    refresh,
    showEnd,
  };
}
