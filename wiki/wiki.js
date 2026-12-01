// The in-game wiki reader: renders web/wiki/pages.json (built from wiki/*.md by wiki/build_site.py).
// No dependencies. Routes: #<page id>, e.g. #decisions/geography-mapping.md

const REPO = "https://github.com/bluekidds/auciv/blob/main/";
const STR = {
  en: {
    brand: "auciv Codex", back: "Back to the map", play: "Back to the map", search: "Search the wiki…",
    pages: "Pages", loading: "Loading…", none: "No matching pages", missing: "Page not found.",
    updated: "Updated", sources: "Sources", lang: "中文",
    foot: "This wiki is written and maintained by the project's AI agents. Pages are in English; game terms carry their Chinese names.",
    sec: { start: "Start here", decisions: "Decisions", architecture: "Architecture", concepts: "Concepts",
      sources: "Data sources", history: "History", raw: "Raw records", other: "Other" },
  },
  "zh-Hant": {
    brand: "auciv 典籍", back: "回到地圖", play: "回到地圖", search: "搜尋 wiki…",
    pages: "頁面", loading: "載入中…", none: "沒有符合的頁面", missing: "找不到這一頁。",
    updated: "更新", sources: "出處", lang: "EN",
    foot: "這份 wiki 由專案的 AI 代理撰寫與維護。內文為英文，遊戲用語附有中文名稱。",
    sec: { start: "從這裡開始", decisions: "決策", architecture: "架構", concepts: "概念",
      sources: "資料來源", history: "紀錄", raw: "原始紀錄", other: "其他" },
  },
};

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const params = new URLSearchParams(location.search);
let lang = params.get("lang") || store.get("auciv.lang") ||
  (/^zh/i.test(navigator.language || "") ? "zh-Hant" : "en");
if (!STR[lang]) lang = /^zh/i.test(lang) ? "zh-Hant" : "en";

const $ = (s) => document.querySelector(s);
const nav = $("#nav"), page = $("#page"), q = $("#q");
let pages = [], byId = new Map();

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ---------- links: wiki pages → #route, repo files → GitHub ----------
function resolve(from, href) {
  if (/^(https?:|mailto:|#)/.test(href)) return { url: href, ext: /^https?:/.test(href) };
  const [path, frag] = href.split("#");
  const parts = from.split("/").slice(0, -1);
  for (const seg of path.split("/")) {
    if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg);
  }
  const rel = parts.join("/");
  const up = path.split("/").filter((s) => s === "..").length > from.split("/").length - 1;
  if (!up && byId.has(rel)) return { url: "#" + rel + (frag ? "::" + frag : "") };
  const repoPath = up ? parts.join("/") : "wiki/" + rel;
  return { url: REPO + repoPath, ext: true };
}

// ---------- a small Markdown renderer (headings, lists, tables, code, quotes, inline) ----------
function inline(s, from) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => (codes.push(c), `\u0000${codes.length - 1}\u0000`));
  s = esc(s);
  s = s.replace(/!?\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
    const r = resolve(from, href.replace(/&amp;/g, "&"));
    return `<a href="${esc(r.url)}"${r.ext ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
  });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+?)([.,;:]?)(?=\s|$|\))/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>$3');
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
}

function slug(t) { return t.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w一-鿿]+/g, "-").replace(/^-|-$/g, ""); }

function markdown(md, from) {
  const lines = md.replace(/\r/g, "").split("\n");
  const out = [];
  let i = 0;
  const isTable = (l) => /^\s*\|.*\|\s*$/.test(l);
  const isList = (l) => /^\s*([-*]|\d+\.)\s+/.test(l);
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) buf.push(lines[i]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
    } else if (/^#{1,4} /.test(l)) {
      const n = l.match(/^#+/)[0].length, h = inline(l.slice(n + 1), from);
      out.push(`<h${n} id="${slug(h)}">${h}</h${n}>`);
      i++;
    } else if (isTable(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const cells = (r) => r.trim().slice(1, -1).split("|").map((c) => inline(c.trim(), from));
      const head = cells(l);
      i += 2;
      const rows = [];
      while (i < lines.length && isTable(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>` +
        rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") + "</tbody></table></div>");
    } else if (isList(l)) {
      const ordered = /^\s*\d+\./.test(l), items = [];
      while (i < lines.length && (isList(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        if (isList(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ""));
        else items[items.length - 1] += " " + lines[i].trim();
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t, from)}</li>`).join("")}</${tag}>`);
    } else if (/^>\s?/.test(l)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(buf.join(" "), from)}</blockquote>`);
    } else if (!l.trim()) {
      i++;
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(```|#{1,4} |>)/.test(lines[i]) && !isList(lines[i]) && !isTable(lines[i])) buf.push(lines[i++].trim());
      if (!buf.length) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join(" "), from)}</p>`);
    }
  }
  return out.join("\n");
}

// ---------- UI ----------
const S = () => STR[lang];

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = S()[el.dataset.i18n]; });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = S()[el.dataset.i18nTitle]; });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = S()[el.dataset.i18nPh]; });
  $("#lang").textContent = S().lang;
  document.title = `${S().brand} · wiki`;
}

function current() {
  const h = decodeURIComponent(location.hash.slice(1));
  const [id, frag] = h.split("::");
  return { id: byId.has(id) ? id : "overview.md", frag };
}

function renderNav() {
  const term = q.value.trim().toLowerCase();
  const list = term ? pages.filter((p) => (p.title + "\n" + p.body).toLowerCase().includes(term)) : pages;
  const cur = current().id;
  let html = "", sec = null;
  for (const p of list) {
    if (p.section !== sec) { sec = p.section; html += `<h2>${esc(S().sec[sec] || sec)}</h2>`; }
    html += `<a href="#${esc(p.id)}" class="${p.id === cur ? "on" : ""}">${esc(p.title)}</a>`;
  }
  nav.innerHTML = html || `<div class="none">${esc(S().none)}</div>`;
}

function renderPage() {
  const { id, frag } = current();
  const p = byId.get(id);
  if (!p) { page.innerHTML = `<p>${esc(S().missing)}</p>`; return; }
  const chips = [p.type, p.status].filter(Boolean).map((c) => `<span class="chip ${esc(c)}">${esc(c)}</span>`);
  if (p.updated) chips.push(`<span class="chip">${esc(S().updated)} ${esc(p.updated)}</span>`);
  let body = markdown(p.body, p.id);
  if (!/^<h1/.test(body)) body = `<h1>${esc(p.title)}</h1>` + body;
  body = body.replace(/(<\/h1>)/, `$1<div class="meta">${chips.join("")}</div>`);
  const src = (p.sources || []).map((s) => {
    const r = resolve(p.id, s);
    return `<a href="${esc(r.url)}"${r.ext ? ' target="_blank" rel="noopener"' : ""}>${esc(s)}</a>`;
  });
  page.innerHTML = body + (src.length ? `<div class="sources">${esc(S().sources)}: ${src.join(" · ")}</div>` : "") +
    `<p class="footer">${esc(S().foot)}</p>`;
  const term = q.value.trim();
  if (term) highlight(page, term);
  const target = frag && document.getElementById(frag);
  if (target) target.scrollIntoView(); else window.scrollTo(0, 0);
  document.title = `${p.title} · ${S().brand}`;
}

function highlight(root, term) {
  const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walk.nextNode()) if (re.test(walk.currentNode.nodeValue)) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const span = document.createElement("span");
    span.innerHTML = esc(n.nodeValue).replace(re, (m) => `<mark class="hit">${m}</mark>`);
    n.replaceWith(...span.childNodes);
  }
}

function render() { renderNav(); renderPage(); document.body.classList.remove("nav-open"); $("#menu").setAttribute("aria-expanded", "false"); }

$("#lang").addEventListener("click", () => {
  lang = lang === "en" ? "zh-Hant" : "en";
  store.set("auciv.lang", lang);
  applyLang(); render();
});
$("#menu").addEventListener("click", () => {
  const open = document.body.classList.toggle("nav-open");
  $("#menu").setAttribute("aria-expanded", String(open));
});
q.addEventListener("input", () => { renderNav(); renderPage(); });
window.addEventListener("hashchange", render);
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  if (e.key === "Escape" && document.activeElement === q) { q.value = ""; renderNav(); renderPage(); q.blur(); }
});

applyLang();
fetch("pages.json").then((r) => r.json()).then((data) => {
  pages = data.pages;
  byId = new Map(pages.map((p) => [p.id, p]));
  render();
}).catch(() => { page.innerHTML = `<p>${esc(S().missing)}</p>`; });
