// The Almanac: what every number means and exactly where it comes from.
import { resolveTables } from "../terrain.js";
import { esc, locale } from "../format.js";
import { t, dataName } from "../i18n.js";
import { parseHex, luminance } from "../color.js";
import { icon, glyph } from "./icon.js";

const COVER_ICON = { forest_deciduous: "l-forest", forest_evergreen: "l-forest", forest_mixed: "l-forest", cropland: "l-farmland", pasture: "l-farmland", urban: "l-developed" };
// Glyph colour that reads on a resource medallion (dark on light faces such as nuclear yellow or silver).
const inkOn = (hex) => {
  try { return /^#[0-9a-f]{6}$/i.test(hex || "") && luminance(parseHex(hex)) > 0.4 ? "#1c1710" : "#f8f0d8"; } catch { return "#f8f0d8"; }
};
const CATEGORY = { energy: "pedia.cat.energy", mineral: "pedia.cat.mineral", agri: "pedia.cat.agri" };

export function initPedia(data) {
  const modal = document.getElementById("pedia");
  const card = modal.querySelector(".modal-card");
  const nav = document.getElementById("pedia-nav");
  const body = document.getElementById("pedia-body");
  const srcName = (id) => dataName(data.sources?.find((s) => s.id === id), "title") || id || "";
  let restoreFocus = null;

  const h2 = (ic, fb, text) => `<h2>${icon(ic, fb, { size: 24 })}<span>${esc(text)}</span></h2>`;

  const pages = {
    "About this map": () => `
      ${h2("pedia", "📖", t("pedia.about.title"))}
      <p>${t("pedia.about.p1")}</p>
      <h4>${esc(t("pedia.about.h.built"))}</h4>
      <p>${t("pedia.about.p2", { cols: data.world.grid.cols, rows: data.world.grid.rows, km: data.world.grid.radius * 2, n: data.states?.length || data.world.states?.length || 8 })}</p>
      <p>${t("pedia.about.p3")}</p>
      <h4>${esc(t("pedia.about.h.controls"))}</h4>
      <p>${t("pedia.about.p4")}</p>
      <p>${t("pedia.about.p5")}</p>
      <h4>${esc(t("pedia.about.h.credit"))}</h4>
      <p>${t("pedia.about.credit", { link: `<a href="https://karpathy.ai/usaciv/" target="_blank" rel="noopener">usaciv</a>` })}</p>`,
    Yields: () => `
      ${h2("y-production", "⚙️", t("pedia.yields.title"))}
      <p>${t("pedia.yields.p1")}</p>
      <table>${data.nation.yields.map((y) => `<tr><td class="ic" style="color:${esc(y.color)}">${glyph(y, 26)}</td><td><b style="color:${esc(y.color)}">${esc(dataName(y, "label"))}${y.key === "gold" ? " (GDP)" : ""}</b><br>${esc(dataName(y, "description"))}</td></tr>`).join("")}</table>
      <h4>${esc(t("pedia.yields.h.amen"))}</h4>
      <p>${t("pedia.yields.p2")}</p>`,
    States: () => `
      ${h2("terrain", "🗺️", t("pedia.states.title"))}
      <p>${t("pedia.states.p1", { vintage: esc(data.nation.vintage), gdp: data.nation.gdp_vintage ? t("pedia.states.gdpFrom", { v: esc(data.nation.gdp_vintage) }) : "" })}</p>
      <p>${t("pedia.states.p2", { n: data.states?.length || data.world.states?.length || 8 })}</p>
      <p>${t("pedia.states.p3")}</p>
      ${data.states ? "" : `<p class="muted">${esc(t("pedia.states.noFile"))}</p>`}`,
    Terrain: () => {
      const tb = data.w?.tables || resolveTables(data.world.tables);
      const hasCover = Array.isArray(data.world.cover);
      const row = (x) => `<tr><td class="nm">${x.color ? `<span class="swatch" style="background:${esc(x.color)}"></span>` : ""}${
        COVER_ICON[x.key] ? icon(COVER_ICON[x.key], "", { size: 15 }) + " " : ""}<b>${esc(dataName(x))}</b></td><td>${esc(dataName(x, "rule") || "")}</td></tr>`;
      return `
      ${h2("terrain", "🗺️", t("pedia.terrain.title"))}
      <p>${t("pedia.terrain.p1")}</p>
      <h4>${icon("l-forest", "🌲", { size: 16 })} ${esc(t("pedia.terrain.h.cover"))}</h4>
      ${hasCover
        ? `<p>${t("pedia.terrain.p2")}</p>
           <table>${tb.cover.filter((x) => x.id > 0).map(row).join("")}</table>`
        : `<p class="muted">${esc(t("pedia.terrain.noCover"))}</p>`}
      <h4>${esc(t("pedia.terrain.h.relief"))}</h4>
      <table>${tb.relief.map(row).join("")}</table>
      <h4>${icon("r-hydro", "💧", { size: 16 })} ${esc(t("pedia.terrain.h.water"))}</h4>
      <table>${tb.water.filter((x) => x.id > 0).map(row).join("")}</table>
      <h4>${esc(t("pedia.terrain.h.beyond"))}</h4>
      <p class="muted">${t("pedia.terrain.beyond")}</p>`;
    },
    Lenses: () => `
      ${h2("layers", "▤", t("pedia.lenses.title"))}
      <p>${t("pedia.lenses.p1", { vintage: esc(data.lenses.vintage) })}</p>
      <p>${t("pedia.lenses.p2")}</p>
      ${(data.lenses.groups || [{ id: null, name: "" }]).map((g) => {
        const ls = data.lenses.lenses.filter((l) => !g.id || l.group === g.id);
        if (!ls.length) return "";
        return `${dataName(g) ? `<h3 class="grp">${icon(`g-${g.id}`, "", { size: 16 })} ${esc(dataName(g))}</h3>` : ""}${ls.map((l) => `
          <div class="lens-entry"><div class="le-ic">${glyph(l, 26)}</div><div>
          <h4>${esc(dataName(l))}</h4><p>${esc(dataName(l, "description"))}<br>
          <i class="le-ramp" style="background:linear-gradient(90deg, ${(l.ramp || []).map(esc).join(",")})"></i>
          <span class="muted">${esc(t("pedia.lenses.scale"))}: ${esc(l.scale)}, ${l.domain[0].toLocaleString(locale())}–${l.domain[1].toLocaleString(locale())} ${esc(dataName(l, "unit"))}${
            l.higher_is === "good" ? " · " + esc(t("lens.better")) : l.higher_is === "bad" ? " · " + esc(t("lens.worse")) : ""}${l.source ? " · " + esc(srcName(l.source)) : ""}</span></p></div></div>`).join("")}`;
      }).join("")}`,
    Resources: () => {
      const r = data.resources;
      if (!r?.types?.length) return `${h2("resources", "⛏️", t("pedia.res.title"))}<p class="muted">${esc(t("pedia.res.none"))}</p>`;
      const count = new Map();
      for (const it of r.items || []) count.set(it.type, (count.get(it.type) || 0) + 1);
      const cats = [...new Set(r.types.map((x) => x.category || "other"))];
      return `
      ${h2("resources", "⛏️", t("pedia.res.title"))}
      <p>${t("pedia.res.p1")}</p>
      ${cats.map((c) => `<h4>${esc(CATEGORY[c] ? t(CATEGORY[c]) : c)}</h4><table class="res-table">
        <tr><th></th><th>${esc(t("pedia.res.type"))}</th><th>${esc(t("pedia.res.counts"))}</th><th>${esc(t("pedia.res.sites"))}</th></tr>
        ${r.types.filter((x) => (x.category || "other") === c).map((x) => `<tr>
          <td class="ic"><span class="res-ic" style="background:${esc(x.color || "#24384f")};color:${inkOn(x.color)}">${glyph(x, 20)}</span></td>
          <td class="nm"><b>${esc(dataName(x))}</b>${x.unit ? `<br><span class="muted">${esc(t("pedia.res.valueIn", { unit: dataName(x, "unit") }))}</span>` : ""}</td>
          <td>${esc(dataName(x, "description") || "")}<br><span class="muted">${esc(t("panel.source"))}: ${esc(srcName(x.source))}</span></td>
          <td class="num">${count.get(x.id) || 0}</td></tr>`).join("")}</table>`).join("")}`;
    },
    Sources: () => `
      ${h2("pedia", "📖", t("pedia.sources.title"))}
      ${data.sources.map((s) => `
        <h4>${esc(dataName(s, "title"))}</h4>
        <p>${esc(dataName(s, "description"))}<br>
        <span class="muted">${esc(s.publisher)} · ${esc(s.license)}${s.vintage ? " · " + esc(s.vintage) : ""} ·
        <a href="${esc(s.homepage)}" target="_blank" rel="noopener">${esc(t("pedia.sources.homepage"))}</a></span></p>
        <table>${(s.files || []).map((f) => `<tr><td><code>${esc(f.url)}</code></td><td class="muted" style="white-space:nowrap">${esc((f.retrieved || "").slice(0, 10))}<br>${((f.bytes || 0) / 1e6).toFixed(1)} MB</td></tr>`).join("")}</table>`).join("")}`,
  };

  const show = (name) => {
    if (!pages[name]) name = "About this map";
    body.innerHTML = pages[name]();
    body.scrollTop = 0;
    nav.querySelectorAll("button").forEach((b) => {
      const on = b.dataset.page === name;
      b.classList.toggle("active", on);
      b.setAttribute("aria-current", on ? "page" : "false");
    });
  };
  nav.innerHTML = `<div class="hd">${esc(t("pedia.title"))}</div>` + Object.keys(pages).map((p) => `<button data-page="${esc(p)}">${esc(t("pedia.nav." + p))}</button>`).join("");
  nav.onclick = (e) => {
    const b = e.target.closest("button[data-page]");
    if (b) show(b.dataset.page);
  };
  const close = () => {
    if (modal.hidden) return;
    modal.hidden = true;
    if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus();
    restoreFocus = null;
  };
  modal.onclick = (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
  };
  // Keep Tab inside the dialog.
  modal.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = [...card.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  return {
    open(page = "About this map") {
      if (modal.hidden) restoreFocus = document.activeElement;
      show(page);
      modal.hidden = false;
      (nav.querySelector("button.active") || card.querySelector("[data-close]"))?.focus();
    },
    close,
    get isOpen() {
      return !modal.hidden;
    },
  };
}
