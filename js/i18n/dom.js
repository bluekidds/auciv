// Applies translations to static markup: data-i18n="key" sets textContent; data-i18n-attr="attr:key;attr2:key2" sets
// attributes. Also sets the page title and meta description, and wires the EN / 中 switch in the top bar.
import { t, getLang, setLang, LANGS } from "../i18n.js";

export function applyStatic(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  root.querySelectorAll("[data-i18n-attr]").forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(";")) {
      const [attr, key] = pair.split(":");
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
    }
  });
  document.title = t("app.title");
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("app.description"));
}

// The language switch: shows the language you would switch to ("中" in English, "EN" in Chinese).
export function initLangSwitch() {
  const cx = document.getElementById("btn-codex");
  if (cx) cx.href = `wiki/?lang=${encodeURIComponent(getLang())}`;
  const b = document.getElementById("btn-lang");
  if (!b) return;
  const other = LANGS.find((l) => l.id !== getLang()) || LANGS[0];
  b.textContent = other.short;
  b.lang = other.id;
  b.onclick = () => setLang(other.id);
}

// t() with a fallback for data-driven keys (e.g. tOr("layer.mode.truck", "Truck")): returns the fallback when the key
// has no entry in either language.
export function tOr(key, fallback, vars) {
  const s = t(key, vars);
  return s === key ? fallback : s;
}
