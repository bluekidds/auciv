// Tiny i18n core shared by the whole client. Languages: "en" (English) and "zh-Hant" (Traditional Chinese).
//
//   import { t, getLang, setLang, onLangChange, addStrings, dataName } from "./i18n.js";
//   t("topbar.search")                       → string in the current language (falls back to English, then the key)
//   t("panel.rank", { n: 3, total: 8 })      → "{n}" placeholders are filled from vars
//   addStrings("zh-Hant", { "x.y": "…" })   → each module may register its own strings
//   dataName(obj)                            → obj.name_zh when the language is zh-Hant and it exists, else obj.name
//
// The chosen language is kept in the URL (?lang=zh-Hant or #…&lang=) and localStorage. Changing language reloads
// the page (simplest way to re-render every string, canvas label and cached map tile consistently).

export const LANGS = [
  { id: "en", label: "English", short: "EN" },
  { id: "zh-Hant", label: "繁體中文", short: "中" },
];

const STRINGS = { en: {}, "zh-Hant": {} };
const listeners = new Set();

function detect() {
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q && STRINGS[q]) return q;
  } catch {}
  try {
    const s = localStorage.getItem("auciv.lang");
    if (s && STRINGS[s]) return s;
  } catch {}
  const nav = (typeof navigator !== "undefined" && (navigator.languages || [navigator.language])) || [];
  for (const l of nav) {
    if (/^zh-(TW|HK|MO|Hant)/i.test(l || "")) return "zh-Hant";
  }
  return "en";
}

let LANG = detect();
if (typeof document !== "undefined") document.documentElement.lang = LANG;

export const getLang = () => LANG;
export const isZh = () => LANG === "zh-Hant";

export function setLang(lang, { reload = true } = {}) {
  if (!STRINGS[lang] || lang === LANG) return;
  LANG = lang;
  try {
    localStorage.setItem("auciv.lang", lang);
  } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = lang;
  for (const fn of listeners) {
    try {
      fn(lang);
    } catch (e) {
      console.error(e);
    }
  }
  if (reload && typeof location !== "undefined") {
    const u = new URL(location.href);
    u.searchParams.set("lang", lang);
    location.replace(u.toString());
  }
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function addStrings(lang, dict) {
  if (!STRINGS[lang]) STRINGS[lang] = {};
  Object.assign(STRINGS[lang], dict);
}

export function t(key, vars) {
  let s = STRINGS[LANG]?.[key] ?? STRINGS.en[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
  return s;
}

// Data files carry English `name` and, where translated, `name_zh` (Traditional Chinese).
export function dataName(obj, key = "name") {
  if (!obj) return "";
  if (LANG === "zh-Hant") return obj[`${key}_zh`] ?? obj[key] ?? "";
  return obj[key] ?? "";
}
