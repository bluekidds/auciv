// Phrase translation for the long tail of UI text (City View, advisors). tx("English text") returns the text in the
// current language. English is the key. A phrase may contain "{}" wildcards, which match any text and are copied, in
// order, into the "{}" slots of the translation:
//
//   addPhrases("zh-Hant", { "Jobs": "工作", "{} of the urban area": "佔都會區的 {}" });
//   tx(`${pct(0.12)} of the urban area`)  →  "佔都會區的 12.0%"
//
// Whitespace in the input is collapsed before matching, so a phrase may span source lines. An untranslated phrase is
// returned unchanged (English), so a missing entry never breaks the page. For namespaced keys with {name} variables
// use t() from ../i18n.js instead.
import { getLang } from "../i18n.js";

const DICT = {}; // lang -> Map(exact phrase -> translation)
const PATS = {}; // lang -> [{re, out, weight}]
const CACHE = new Map();

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

export function addPhrases(lang, dict) {
  const m = (DICT[lang] ||= new Map());
  const p = (PATS[lang] ||= []);
  for (const [k0, v] of Object.entries(dict)) {
    const k = norm(k0);
    if (k.includes("{}")) {
      const parts = k.split("{}");
      p.push({ re: new RegExp("^" + parts.map(esc).join("(.*?)") + "$"), out: v, weight: k.length - 2 * (parts.length - 1) });
    } else m.set(k, v);
  }
  for (const l of Object.keys(PATS)) PATS[l].sort((a, b) => b.weight - a.weight);
  CACHE.clear();
}

function lookup(lang, s) {
  const exact = DICT[lang]?.get(s);
  if (exact != null) return exact;
  for (const { re, out } of PATS[lang] || []) {
    const m = re.exec(s);
    if (!m) continue;
    let i = 0;
    // "{}" takes the next capture, "{2}" the second one (for languages that reorder)
    return out.replace(/\{(\d*)\}/g, (_, n) => {
      const cap = (n ? m[+n] : m[++i]) ?? "";
      return DICT[lang]?.get(cap) ?? cap; // a captured word may itself be a known phrase ("Population")
    });
  }
  return null;
}

// English wording fixes applied to every English phrase (the code base grew out of a US version): US terms become
// Australian ones. Per-phrase overrides can be registered with addPhrases("en", {...}).
const EN_FIX = [
  [/\bof the U\.S\./g, "of Australia"], [/\bin the U\.S\./g, "nationally"],
  [/\bthe U\.S\. (share|mix|GDP|average)/g, "the national $1"], [/\bU\.S\. (share|mix|GDP|average)/g, "national $1"],
  [/\bU\.S\.:/g, "Australia:"], [/\bU\.S\./g, "national"], [/×US\b/g, "×AU"], [/\bUS\b/g, "AU"],
  [/\bUnited States\b/g, "Australia"], [/Lower-48 average/g, "National average"], [/\b[Tt]he lower 48\b/g, "Australia"],
  [/\bLower 48\b/g, "Australia"], [/\bAmericans\b/g, "Australians"],
  [/\bmetro and micro areas\b/g, "urban areas"], [/\bMetros & micros\b/g, "Urban areas"], [/\bMetros\b/g, "Urban areas"],
  [/\bmetros\b/g, "urban areas"], [/\bMetro\b/g, "Urban area"], [/\bmetro('s)?\b/g, "urban area$1"],
  [/\bCounties\b/g, "Regions"], [/\bcounties\b/g, "regions"], [/\bCounty\b/g, "Region"], [/\bcounty\b/g, "region"],
  [/\bBLS QCEW\b/g, "Census industry of employment"], [/\bQCEW\b/g, "industry-of-employment"],
  [/\bBEA GDP by county\b/g, "ABS State Accounts (GSP)"], [/\bBEA\b/g, "ABS State Accounts (GSP)"],
  [/\bNLCD( 2021)?\b/g, "modelled land cover"], [/\bCensus population estimates\b/g, "ABS Estimated Resident Population"],
  [/\bPEP\b/g, "ABS Estimated Resident Population"], [/\bACS (?:1|5)-year\b/g, "2021 Census"], [/\bACS\b/g, "2021 Census"],
  [/\bFAA\b/g, "airport"], [/\bUSACE\b/g, "port"], [/\bMIRTA\b/g, "defence"], [/\bDoD\b/g, "Defence"],
];

export function tx(text) {
  const lang = getLang();
  if (text == null) return text;
  if (lang === "en") {
    const s0 = norm(text);
    if (!s0) return text;
    let r0 = CACHE.get("en\u0000" + s0);
    if (r0 === undefined) {
      r0 = lookup("en", s0);
      if (r0 == null) { r0 = s0; for (const [re, to] of EN_FIX) r0 = r0.replace(re, to); }
      CACHE.set("en\u0000" + s0, r0);
    }
    return r0 === s0 ? text : (/^\s/.test(text) ? " " : "") + r0 + (/\s$/.test(text) ? " " : "");
  }
  const s = norm(text);
  if (!s) return text;
  const key = lang + "\u0000" + s;
  let r = CACHE.get(key);
  if (r === undefined) {
    r = lookup(lang, s) ?? null;
    CACHE.set(key, r);
  }
  if (r == null) return text;
  // keep the original's surrounding whitespace so inline spacing survives
  return (/^\s/.test(text) ? " " : "") + r + (/\s$/.test(text) ? " " : "");
}
