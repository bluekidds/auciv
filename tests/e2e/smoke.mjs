// Browser smoke test: node tests/e2e/smoke.mjs   (needs node 22 and Playwright: npm i -g playwright)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = createRequire(path.join(process.env.NODE_PATH?.split(path.delimiter)[0] || "/", "x"))("playwright"));
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8797, BASE = `http://127.0.0.1:${PORT}`;
const failures = [];
const fail = (m) => { failures.push(m); console.error("FAIL", m); };
const ok = (m) => console.log("PASS", m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn("python3", ["-m", "pipeline", "serve", "--port", String(PORT)], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] });
let browser;
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(BASE + "/")).ok) break; } catch {}
    if (i > 50) throw new Error("server did not start");
    await sleep(200);
  }
  browser = await chromium.launch();
  for (const url of ["/", "/?lang=zh-Hant"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const missing = new Set(); // URLs that answered 404 (optional data files)
    const errors = [];
    page.on("response", (r) => { if (r.status() === 404) missing.add(r.url()); });
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const loc = m.location()?.url || "";
      if (/404|Not Found/i.test(m.text()) && (missing.has(loc) || /\/data\//.test(loc))) return;
      errors.push("console: " + m.text());
    });
    await page.goto(BASE + url);
    await page.waitForFunction(() => window.__app && !document.getElementById("loading"), null, { timeout: 30000 });
    await sleep(1500);
    // canvas drawn: not a single flat colour
    const drawn = await page.evaluate(() => {
      const c = document.getElementById("map");
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      const seen = new Set();
      for (let i = 0; i < d.length && seen.size < 20; i += 4 * 997) seen.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]);
      return { w: c.width, h: c.height, colours: seen.size };
    });
    drawn.colours >= 8 ? ok(`${url}: canvas drawn ${drawn.w}x${drawn.h}`) : fail(`${url}: canvas looks blank ${JSON.stringify(drawn)}`);
    // banners: find screen points that hit a city banner
    const hit = await page.evaluate(() => {
      const app = window.__app, rect = document.getElementById("map").getBoundingClientRect();
      let n = 0, first = null;
      for (const c of app.data.cities) {
        const [sx, sy] = app.cam.toScreen(c.x, c.y);
        for (const dy of [-6, -12, -18, -24, 0, 6]) {
          if (app.hitCity(sx, sy + dy)?.id === c.id) { n++; first ||= { id: c.id, name: c.name, x: rect.left + sx, y: rect.top + sy + dy }; break; }
        }
      }
      return { n, total: app.data.cities.length, first };
    });
    hit.n > 0 ? ok(`${url}: ${hit.n} of ${hit.total} city banners hittable`) : fail(`${url}: no city banners found`);
    if (hit.first) {
      await page.mouse.click(hit.first.x, hit.first.y);
      try {
        await page.waitForFunction((id) => window.__app.state.selectedCity?.id === id, hit.first.id, { timeout: 5000 });
        ok(`${url}: clicked ${hit.first.name}, city selected (mode ${await page.evaluate(() => window.__app.mode)})`);
      } catch { fail(`${url}: clicking ${hit.first.name} did not select the city`); }
    }
    await page.click("#btn-pedia");
    try {
      await page.waitForSelector("#pedia:not([hidden]) #pedia-body *", { timeout: 5000 });
      ok(`${url}: Almanac opened`);
    } catch { fail(`${url}: Almanac did not open`); }
    errors.length ? errors.forEach((e) => fail(`${url}: ${e}`)) : ok(`${url}: no console errors`);
    await page.close();
  }
} catch (e) {
  fail(String(e?.stack || e));
} finally {
  await browser?.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} failure(s)` : "\nsmoke OK");
process.exit(failures.length ? 1 : 0);
