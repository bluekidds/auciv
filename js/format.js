import { isZh, t } from "./i18n.js";

// Locale for Intl / toLocaleString in the current language.
export const locale = () => (isZh() ? "zh-TW" : "en-AU");
const trim1 = (x, d) => x.toFixed(d).replace(/\.0+$/, "");

export function compact(n) {
  if (n == null || Number.isNaN(n)) return "–";
  const a = Math.abs(n);
  // Traditional Chinese counts in 萬 (10^4), 億 (10^8) and 兆 (10^12).
  if (isZh()) {
    if (a >= 1e12) return trim1(n / 1e12, a >= 1e13 ? 0 : 1) + "兆";
    if (a >= 1e8) return trim1(n / 1e8, a >= 1e10 ? 0 : 1) + "億";
    if (a >= 1e4) return trim1(n / 1e4, a >= 1e6 ? 0 : 1) + "萬";
    return String(Math.round(n));
  }
  if (a >= 1e12) return (n / 1e12).toFixed(a >= 1e13 ? 1 : 2) + "T";
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e11 ? 0 : 1) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e8 ? 0 : 1) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "K";
  return String(Math.round(n));
}

export const money = (n) => (n == null ? "–" : "$" + compact(n));
export const dollars = (n) => (n == null ? "–" : "$" + Math.round(n).toLocaleString(locale()));
export const int = (n) => (n == null ? "–" : Math.round(n).toLocaleString(locale()));
export const pct = (x, d = 1) => (x == null ? "–" : (x * 100).toFixed(d) + "%");

export function yieldValue(y, v) {
  return y.unit === "usd" ? money(v) : compact(v);
}

export function popShort(n) {
  if (isZh()) return n >= 1e8 ? trim1(n / 1e8, 1) + "億" : n >= 1e4 ? Math.round(n / 1e4) + "萬" : String(Math.round(n));
  if (n >= 1e7) return Math.round(n / 1e6) + "M";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  return Math.round(n / 1e3) + "K";
}

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Industry names live in nation.industries (English); a Traditional Chinese map may sit beside it as
// nation.industries_zh (likewise gdp_industries / gdp_industries_zh).
export function industryName(nation, k, gdp = false) {
  const pick = (map) => (isZh() ? nation?.[`${map}_zh`]?.[k] : null) ?? nation?.[map]?.[k];
  return (gdp ? pick("gdp_industries") : null) || pick("industries") || (k === "government" ? t("common.government") : k);
}
