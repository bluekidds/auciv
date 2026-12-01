// Hover tooltips for the map-art layers (HTML strings; every data value is escaped). Each says where the number comes
// from and the caveat that matters for it (FAF values are model estimates; bases have no published headcount; the
// trade arc is a drawing aid; curated landmarks are an editorial pick).
import { esc, compact, int, pct } from "../../format.js";
import { t, dataName, isZh } from "../../i18n.js";
import { tOr } from "../../i18n/dom.js";
import { FORT_KINDS, fortKind, WONDER_KINDS } from "../../render/art/sites.js";
import { MODE_STYLE } from "../../render/art/improvements.js";

const muted = (s) => `<span class="muted">${s}</span>`;
const num = (n, d = 1) => (n == null || !Number.isFinite(n) ? "–" : compact(n));
const sign = (x) => (x > 0 ? "+" : x < 0 ? "−" : "±");

function usd(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  const a = Math.abs(n);
  if (isZh()) return a >= 1e4 ? `$${compact(n)}` : `$${int(n)}`;
  if (a >= 1e12) return `$${(n / 1e12).toFixed(2)} trillion`;
  if (a >= 1e9) return `$${(n / 1e9).toFixed(a >= 1e10 ? 1 : 2)} billion`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)} million`;
  return `$${int(n)}`;
}

const hubName = (k) => tOr(`layer.hub.${k}`, k);
const portType = (k) => tOr(`layer.portType.${k}`, t("layer.port"));

export const tips = {
  port(p, m) {
    const yr = p.year ?? "";
    const lines = [
      `<b>${esc(dataName(p))}</b> ${muted(`${esc(portType(p.type))}, ${esc(p.state || "")}`)}`,
      t("layer.port.rank", { r: esc(p.rank), tons: `<b>${num(p.tons)}</b>`, yr: esc(yr) }),
    ];
    if (p.foreign != null || p.domestic != null) lines.push(t("layer.port.fd", { f: num(p.foreign), d: num(p.domestic) }));
    if (p.imports != null || p.exports != null) lines.push(t("layer.port.ie", { i: num(p.imports), e: num(p.exports) }));
    lines.push(muted(esc(t("layer.port.note"))));
    return lines.join("<br>");
  },
  airport(a) {
    const lines = [`<b>${esc(a.id)} · ${esc(dataName(a))}</b> ${muted(esc([a.city, a.state].filter(Boolean).join(", ")))}`];
    lines.push(a.hub ? esc(hubName(a.hub)) : esc(t("layer.air.cargo")));
    if (a.enplanements != null) {
      let ch = "";
      if (a.enplanements_prev > 0) {
        const r = a.enplanements / a.enplanements_prev - 1;
        ch = ` (${sign(r)}${Math.abs(r * 100).toFixed(1)}% ${t("layer.air.on", { y: a.year - 1 })})`;
      }
      lines.push(t("layer.air.boardings", { n: `<b>${num(a.enplanements)}</b>`, y: esc(a.year) }) + ch);
    }
    if (a.cargo_lbs != null) lines.push(t("layer.air.cargoWt", { n: num(a.cargo_lbs) }));
    lines.push(muted(esc(t("layer.air.note"))));
    return lines.join("<br>");
  },
  fort(f, m) {
    const comp = m.data.military?.components?.find((c) => c.id === f.component);
    const name = dataName(comp) || tOr(`layer.fort.${fortKind(f.component)}`, FORT_KINDS[fortKind(f.component)]?.name) || t("layer.fort.site");
    const tier = f.tier ? tOr(`layer.tier.${f.tier}`, "") : "";
    const status = f.status && f.status !== "act" ? " · " + tOr(`layer.status.${f.status}`, "") : "";
    const lines = [
      `<b>${esc(dataName(f))}</b> ${muted(esc(f.state || ""))}`,
      `${esc(name)}${f.joint ? " · " + esc(t("layer.fort.joint")) : ""} · ${esc(tier)}${esc(status)}`,
    ];
    if (f.area_km2 != null) lines.push(t("layer.fort.boundary", { n: int(f.area_km2) }));
    lines.push(muted(esc(t("layer.fort.note"))));
    return lines.join("<br>");
  },
  range(r, m) {
    const comp = m.data.military?.components?.find((c) => c.id === r.component);
    return [
      `<b>${esc(dataName(r))}</b> ${muted(esc(r.state || ""))}`,
      `${esc(t("layer.range.restricted"))} · ${esc(dataName(comp) || "")} · ${int(r.area_km2)} km²`,
      muted(esc(t("layer.range.note"))),
    ].join("<br>");
  },
  wonder(x, m) {
    const k = tOr(`layer.wonder.${x.kind}`, WONDER_KINDS[x.kind]?.name) || t("layer.wonder.default");
    const rule = m.data.wonders?.rules?.find((r) => r.id === x.rule);
    const mt = x.metrics || {};
    const lines = [`<b>${esc(dataName(x))}</b> ${muted(esc([x.state].filter(Boolean).join("")))}`];
    if (x.kind === "university") {
      lines.push(t("layer.wonder.uniRank", { k: esc(k), r: esc(x.rank) }));
      if (mt.rd_usd != null) lines.push(t("layer.wonder.rd", { v: usd(mt.rd_usd), y: esc(mt.year) }) + (mt.federal_usd != null ? t("layer.wonder.federal", { p: pct(mt.federal_usd / mt.rd_usd, 0) }) : ""));
      if (mt.enrollment != null) lines.push(t("layer.wonder.students", { n: int(mt.enrollment), y: esc(mt.enrollment_year) }));
    } else if (x.curated) {
      lines.push(t("layer.wonder.curated", { k: esc(k) }));
      if (mt.visits != null) lines.push(t("layer.wonder.visits", { n: num(mt.visits), y: esc(mt.year) }));
      if (mt.designated) lines.push(t("layer.wonder.designated", { y: esc(mt.designated) }));
    } else {
      lines.push(t("layer.wonder.visitRank", { k: esc(k), r: esc(x.rank) }) + (mt.unit_type ? " " + t(mt.unit_type === "National Park" ? "layer.wonder.amongParks" : "layer.wonder.amongOther") : ""));
      if (mt.visits != null) lines.push(t("layer.wonder.visits", { n: `<b>${num(mt.visits)}</b>`, y: esc(mt.year) }) + (mt.visits_of ? ` ${muted(`(${esc(mt.visits_of)})`)}` : ""));
      if (mt.area_km2 != null) lines.push(`${int(mt.area_km2)} km²`);
    }
    if (dataName(rule, "text")) lines.push(muted(esc(dataName(rule, "text"))));
    return lines.join("<br>");
  },
  route(rt, m) {
    const r = rt.route;
    const tr = m.data.trade || {};
    const a = rt.a?.short || rt.a?.name || r.a, b = rt.b?.short || rt.b?.name || r.b;
    const modes = Object.entries(r.modes || {}).filter(([, v]) => v >= 0.05).sort((p, q) => q[1] - p[1])
      .map(([k, v]) => `${esc(tOr(`layer.mode.${k}`, MODE_STYLE[k]?.label || k))} ${Math.round(v * 100)}%`).join(" · ");
    const com = tr.commodities?.[r.top_commodity];
    const lines = [
      `<b>${esc(a)} ⇄ ${esc(b)}</b> ${muted(esc(t("layer.route.n", { r: r.rank })))}`,
      t("layer.route.freight", { v: `<b>${usd(r.value_musd * 1e6)}</b>`, tons: num(r.tons_k * 1e3), y: esc(tr.year ?? "") }),
    ];
    if (modes) lines.push(modes);
    if (com) lines.push(t("layer.route.top", { c: esc(com) }));
    lines.push(muted(esc(t("layer.route.note"))));
    return lines.join("<br>");
  },
};
