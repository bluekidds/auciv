import { css } from "../color.js";
import { t, dataName } from "../i18n.js";
import { esc } from "../format.js";
import { isCapital } from "../world.js";
import { yieldGrid, amenities, industries, gdpRow, popLine, growthSpan, showPanel, hidePanel } from "./infoPanel.js";

/**
 * ctx: {w, nation, onClose, onPedia, onState(stateIndex)}
 */
export function openCityPanel(city, ctx) {
  const { w, nation } = ctx;
  const n = nation.nation;
  const owner = city.cell != null ? w.raw.owner[city.cell] : -1;
  const col = css(w.stateColor[owner] || [190, 190, 190]);

  // The city's states as links to their state panels.
  const states = (city.states || [])
    .map((abbr) => ({ abbr, i: w.raw.states.findIndex((s) => s.abbr === abbr) }))
    .map(({ abbr, i }) => (i >= 0 && ctx.onState
      ? `<button class="chip" data-state="${i}" title="${esc(t("panel.openState", { name: dataName(w.raw.states[i]) }))}">${esc(abbr)}</button>`
      : `<span class="chip">${esc(abbr)}</span>`))
    .join("");

  const growth = growthSpan(city, n);

  showPanel({
    kind: "city",
    stripe: col,
    title: dataName(city),
    titleHtml: `${isCapital(city) ? `<span class="cap" title="${esc(t("panel.capital"))}">★</span> ` : ""}${esc(dataName(city))}`,
    sub: `${esc(dataName(city, "full") || "")}${states ? `<div class="chips">${states}</div>` : ""}`,
    headExtra: popLine(city, growth),
    sections: [
      { title: esc(t("panel.yields")), html: `<div class="yield-grid">${yieldGrid(nation, city.yields)}</div>` },
      { title: esc(t("panel.amenities")), html: amenities(city, n) + gdpRow(city) },
      { title: esc(t("panel.districts")), html: industries(city, nation) },
    ],
    foot: `${esc(t("panel.source"))}: ${esc(nation.vintage)}${nation.gdp_vintage ? `; ${esc(t("common.gdp"))}: ${esc(nation.gdp_vintage)}` : ""}. ${esc(t("panel.cityFoot"))}`,
    onClose: ctx.onClose,
    onPedia: ctx.onPedia,
    wire(panel) {
      panel.querySelectorAll("[data-state]").forEach((b) => (b.onclick = () => ctx.onState(+b.dataset.state)));
    },
  });
}

export const closeCityPanel = hidePanel;
