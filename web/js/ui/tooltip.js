import { esc, int, popShort, compact } from "../format.js";
import { formatLensValue } from "./lenses.js";
import { glyph } from "./icon.js";
import { FOREIGN } from "../world.js";
import { t, dataName } from "../i18n.js";

const el = () => document.getElementById("tooltip");

const nameOf = (table, id) => dataName(table.find((x) => x.id === id));

export function showCellTooltip(mx, my, w, i, lens, showResources = true) {
  const raw = w.raw;
  const lines = [];
  const city = w.cityByCell.get(i);
  if (city) lines.push(`<b>${esc(dataName(city))}</b> <span class="muted">· ${esc(t("tip.people", { n: popShort(city.population) }))}</span>`);

  const wt = w.water[i];
  if (wt) {
    const depth = raw.elev[i] < 0 ? ` <span class="muted">· ${esc(t("tip.deep", { n: int(-raw.elev[i]) }))}</span>` : "";
    lines.push(`<b>${esc(nameOf(w.tables.water, wt) || t("tip.water"))}</b>${depth}`);
  } else {
    const cover = w.cover[i] > 0 ? nameOf(w.tables.cover, w.cover[i]) : null;
    const relief = w.relief[i] > 0 ? nameOf(w.tables.relief, w.relief[i]) : null;
    const terrain = [cover, relief].filter(Boolean).join(" · ") || (relief ?? t("tip.land"));
    lines.push(`<b>${esc(terrain)}</b> <span class="muted">· ${int(raw.elev[i])} m</span>`);
  }
  const o = raw.owner[i];
  if (o >= 0) {
    const county = raw.county[i] >= 0 ? dataName(raw.counties[raw.county[i]]) + ", " : "";
    lines.push(`${esc(county)}${esc(dataName(raw.states[o]))}`);
    if (lens) lines.push(`${glyph(lens, 13)} ${esc(dataName(lens))}: <b>${formatLensValue(lens, lens.values[i])}</b>`);
  } else if (o === FOREIGN) {
    lines.push(`<span class="muted">${esc(t("tip.beyond"))}</span>`);
  }
  const res = showResources && w.resources?.byCell.get(i);
  if (res) {
    for (const it of res.slice(0, 4)) {
      const rt = w.resources.typeById.get(it.type);
      const num = it.value == null ? "" : Math.abs(it.value) < 1e6 ? int(it.value) : compact(it.value);
      const val = num ? ` · ${num}${rt.unit ? " " + esc(rt.unit) : ""}` : "";
      const kind = it.name && it.name !== rt.name ? ` <span class="muted">· ${esc(dataName(rt))}${val}</span>` : `<span class="muted">${val}</span>`;
      lines.push(`<span style="color:${esc(rt.color || "#efe4c6")}">${glyph(rt, 13)}</span> ${esc(dataName(it) || dataName(rt))}${kind}`);
    }
    if (res.length > 4) lines.push(`<span class="muted">${esc(t("tip.more", { n: res.length - 4 }))}</span>`);
  }
  if (city) lines.push(`<span class="muted">${esc(t("tip.openCity"))}</span>`);
  else if (o >= 0) lines.push(`<span class="muted">${esc(t("tip.openState", { name: dataName(raw.states[o]) }))}</span>`);
  show(mx, my, lines.join("<br>"));
}

/**
 * A tooltip with ready-made content: a string is HTML (escape any data yourself with format.js esc), {text} is
 * plain text. Used for registered static layers' tooltip(item).
 */
export function showHtmlTooltip(mx, my, content) {
  if (content == null || content === "") return hideTooltip();
  const html = typeof content === "string" ? content : esc(content.text ?? "");
  show(mx, my, html);
}

export function showCityTooltip(mx, my, city) {
  show(mx, my, `<b>${esc(dataName(city, "full") || dataName(city))}</b><br><span class="muted">${esc(t("tip.openCity"))}</span>`);
}

function show(mx, my, html) {
  const t = el();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.max(4, Math.min(window.innerWidth - r.width - 8, mx + 16)) + "px";
  t.style.top = Math.max(4, Math.min(window.innerHeight - r.height - 8, my + 16)) + "px";
}

export function hideTooltip() {
  el().hidden = true;
}
