// Background music extension: a synthesised chamber ensemble playing classical repertoire (engine.js, scores.js)
// with a top-bar speaker toggle, key M, on/volume remembered in localStorage (off by default).
// app.music = {play, stop, toggle, setVolume, stinger(name), setMood("explore"|"game"|"victory"), nowPlaying(),
// playing, volume}. The button's tooltip and a short toast name the piece now playing.
import { addStrings, t } from "../../i18n.js";
import { createEngine, master } from "./engine.js";

addStrings("en", {
  "music.on": "Music on (M)", "music.off": "Music off (M)", "music.label": "Music", "music.now": "Now playing: {piece}",
  "music.c.satie": "Erik Satie", "music.c.bach": "J. S. Bach", "music.c.beethoven": "Beethoven", "music.c.pachelbel": "Pachelbel",
  "music.c.mozart": "Mozart", "music.c.vivaldi": "Vivaldi", "music.c.original": "Original, after Handel",
  "music.p.gymnopedie": "Gymnopédie No. 1", "music.p.prelude": "Prelude in C major, BWV 846", "music.p.elise": "Für Elise",
  "music.p.moonlight": "Moonlight Sonata, I. Adagio sostenuto", "music.p.canon": "Canon in D",
  "music.p.nachtmusik": "Eine kleine Nachtmusik, I. Allegro", "music.p.spring": "The Four Seasons: Spring, I. Allegro",
  "music.p.ode": "Ode to Joy (Symphony No. 9)", "music.p.fanfare": "Southern Cross Fanfare",
});
addStrings("zh-Hant", {
  "music.on": "音樂開啟 (M)", "music.off": "音樂關閉 (M)", "music.label": "音樂", "music.now": "正在播放：{piece}",
  "music.c.satie": "薩提", "music.c.bach": "巴赫", "music.c.beethoven": "貝多芬", "music.c.pachelbel": "帕海貝爾",
  "music.c.mozart": "莫札特", "music.c.vivaldi": "韋瓦第", "music.c.original": "原創（仿韓德爾）",
  "music.p.gymnopedie": "第一號吉諾佩第", "music.p.prelude": "C 大調前奏曲 BWV 846", "music.p.elise": "給愛麗絲",
  "music.p.moonlight": "月光奏鳴曲 第一樂章", "music.p.canon": "D 大調卡農",
  "music.p.nachtmusik": "弦樂小夜曲 第一樂章", "music.p.spring": "四季：春 第一樂章",
  "music.p.ode": "快樂頌（第九號交響曲）", "music.p.fanfare": "南十字星號角曲",
});

const KEY = "auciv.music";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ignore */ } };

export function install(app) {
  const st = { on: false, volume: 0.5, ...load() };
  let ctx = null, m = null, eng = null, timer = null, playing = false, mood = "explore", shownId = null;
  const MOODS = ["explore", "game", "victory"];

  const ICON_ON = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  const ICON_OFF = `<svg class="icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;

  const btn = document.createElement("button");
  btn.id = "btn-music"; btn.className = "btn btn-icon"; btn.type = "button";
  const refresh = () => {
    btn.innerHTML = playing ? ICON_ON : ICON_OFF;
    btn.setAttribute("aria-pressed", String(playing));
    const s = t(playing ? "music.on" : "music.off"), np = nowPlaying();
    btn.title = np ? `${s}\n${t("music.now", { piece: np.label })}` : s; btn.setAttribute("aria-label", s);
  };

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    m = master(ctx, st.volume);
    eng = createEngine(ctx, m.input, { seed: (Date.now() & 0xffffff) | 1, mood });
    return true;
  }
  const AHEAD = 6;
  function tick() {
    if (!ctx || !playing) return;
    eng.schedule(ctx.currentTime + AHEAD);
    const np = nowPlaying(), id = np ? np.id : null;
    if (id !== shownId) {
      shownId = id; refresh();
      if (np) app.ui?.toast?.(t("music.now", { piece: np.label }));
    }
  }
  function nowPlaying() {
    const h = playing && eng ? eng.nowPlaying(ctx.currentTime) : null;
    return h ? { ...h, label: `${t(`music.c.${h.composer}`)} — ${t(`music.p.${h.id}`)}` } : null;
  }
  function setMood(md) {
    if (!MOODS.includes(md) || md === mood) return false;
    mood = md;
    if (playing && eng) { eng.setMood(md, ctx.currentTime + 0.05); tick(); }
    return true;
  }

  async function play() {
    if (!ensure()) return false;
    try { await ctx.resume(); } catch { /* ignore */ }
    if (playing) return true;
    playing = true;
    m.vol.gain.cancelScheduledValues(ctx.currentTime);
    m.vol.gain.setValueAtTime(0.0001, ctx.currentTime);
    m.vol.gain.linearRampToValueAtTime(st.volume, ctx.currentTime + 2.5);
    tick(); timer = setInterval(tick, 1000);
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
    ctx = m = eng = null; shownId = null;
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

  app.music = {
    play, stop, toggle, setVolume, stinger, setMood, nowPlaying,
    get playing() { return playing; }, get volume() { return st.volume; }, get mood() { return mood; },
  };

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
