// Background music extension: generative ambient score (engine.js) with a top-bar speaker toggle, key M, volume
// remembered in localStorage. app.music = {play, stop, toggle, setVolume, stinger, playing}.
import { addStrings, t } from "../../i18n.js";
import { createEngine, master } from "./engine.js";

addStrings("en", { "music.on": "Music on (M)", "music.off": "Music off (M)", "music.label": "Music" });
addStrings("zh-Hant", { "music.on": "音樂開啟 (M)", "music.off": "音樂關閉 (M)", "music.label": "音樂" });

const KEY = "auciv.music";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ignore */ } };

export function install(app) {
  const st = { on: false, volume: 0.5, ...load() };
  let ctx = null, m = null, eng = null, timer = null, playing = false;

  const ICON_ON = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  const ICON_OFF = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

  const btn = document.createElement("button");
  btn.id = "btn-music"; btn.className = "btn btn-icon"; btn.type = "button";
  const refresh = () => {
    btn.innerHTML = playing ? ICON_ON : ICON_OFF;
    btn.setAttribute("aria-pressed", String(playing));
    const s = t(playing ? "music.on" : "music.off");
    btn.title = s; btn.setAttribute("aria-label", s);
  };

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    m = master(ctx, st.volume);
    eng = createEngine(ctx, m.input, { seed: (Date.now() & 0xffffff) | 1 });
    return true;
  }
  const AHEAD = 12;
  function tick() { if (ctx && playing) eng.schedule(ctx.currentTime + AHEAD); }

  async function play() {
    if (!ensure()) return false;
    try { await ctx.resume(); } catch { /* ignore */ }
    if (playing) return true;
    playing = true;
    m.vol.gain.cancelScheduledValues(ctx.currentTime);
    m.vol.gain.setValueAtTime(0.0001, ctx.currentTime);
    m.vol.gain.linearRampToValueAtTime(st.volume, ctx.currentTime + 2.5);
    tick(); timer = setInterval(tick, 2000);
    st.on = true; save(st); refresh();
    return true;
  }
  function stop() {
    if (!playing) return;
    playing = false; clearInterval(timer);
    // drop the context altogether after a short fade so scheduled notes are discarded
    const c = ctx, mm = m;
    mm.vol.gain.cancelScheduledValues(c.currentTime);
    mm.vol.gain.setValueAtTime(mm.vol.gain.value, c.currentTime);
    mm.vol.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.6);
    ctx = m = eng = null;
    setTimeout(() => c.close().catch(() => {}), 800);
    st.on = false; save(st); refresh();
  }
  const toggle = () => (playing ? (stop(), false) : (play(), true));
  function setVolume(v) {
    st.volume = Math.max(0, Math.min(1, +v || 0)); save(st);
    if (m) m.vol.gain.setTargetAtTime(Math.max(0.0001, st.volume), ctx.currentTime, 0.1);
  }
  function stinger(name) {
    // stingers sound only while music is on (the toggle doubles as the sound switch)
    if (!playing || !eng) return false;
    return eng.stinger(name, ctx.currentTime + 0.02);
  }

  app.music = { play, stop, toggle, setVolume, stinger, get playing() { return playing; }, get volume() { return st.volume; } };

  btn.addEventListener("click", toggle);
  const host = document.querySelector("#topbar .tb-buttons");
  if (host) host.insertBefore(btn, host.firstChild);
  refresh();
  document.addEventListener("keydown", (e) => {
    if (e.key !== "m" && e.key !== "M") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
    toggle();
  });
  // Browsers block autoplay: if it was left on, resume at the first user gesture.
  if (st.on) {
    const go = () => { removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); play(); };
    addEventListener("pointerdown", go, true); addEventListener("keydown", go, true);
  }
}
