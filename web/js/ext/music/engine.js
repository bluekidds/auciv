// Classical score for auciv: a small chamber ensemble synthesised entirely with the Web Audio API (no samples, no
// libraries) playing hand-arranged public-domain repertoire from scores.js, grouped by mood.
//
// createEngine(ctx, dest, opts) builds the ensemble inside any BaseAudioContext (so it renders live or offline) and
// returns {schedule(until), setMood(mood, when), nowPlaying(at), stinger(name, when), mood}.
//
// Voices: piano (two-stage hammered decay of slightly inharmonic partials, hammer noise, brightness that falls as
// the note decays; long notes stand in for the sustain pedal), string section (detuned saws, lowpass, slow bow,
// shared vibrato), solo violin / cello (fewer saws, quicker bow), flute (sines + breath noise, delayed vibrato),
// oboe (reedy saw through a formant), harpsichord (bright 8'+4' pluck). All share a generated concert-hall reverb.
//
// Scheduling: pieces of the current mood rotate in a shuffled order with a few seconds' silence between them; a
// mood change fades the playing piece out and starts the new mood's first piece with a fade-in (a crossfade). The
// last two bars of every piece broaden by ~20 % (ritardando), and timings/velocities are humanised a little.

import { PIECES, MOODS } from "./scores.js";

export { PIECES, MOODS };
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function whiteNoise(ctx, secs, rnd) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
  return b;
}

/** A concert-hall impulse: a few early reflections, then a diffuse tail that darkens as it decays (RT60 = secs). */
function hallImpulse(ctx, secs, rnd) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, a = 0.85 - 0.75 * (i / n); // one-pole smoothing: brighter early, darker late
      y += a * ((rnd() * 2 - 1) - y);
      d[i] = t < 0.018 ? 0 : y * Math.exp((-6.9 * t) / secs) * Math.min(1, (t - 0.018) / 0.03);
    }
    for (let k = 0; k < 7; k++) { // early reflections
      const i = Math.floor(sr * (0.011 + 0.008 * k + rnd() * 0.01 + c * 0.003));
      if (i < n) d[i] += (0.5 - k * 0.05) * (rnd() < 0.5 ? -1 : 1);
    }
  }
  return b;
}

export function createEngine(ctx, dest, { seed = 20260101, mood = "explore" } = {}) {
  const rnd = prng(seed);
  const pan = (p) => { if (!ctx.createStereoPanner) return ctx.createGain(); const n = ctx.createStereoPanner(); n.pan.value = p; return n; };

  // --- buses: everything -> bus -> (dry + hall reverb) -> gentle tone -> dest
  const bus = ctx.createGain();
  const dry = ctx.createGain(); dry.gain.value = 0.8;
  const rev = ctx.createConvolver(); rev.buffer = hallImpulse(ctx, 2.6, rnd);
  const send = ctx.createGain(); send.gain.value = 0.38;
  const wet = ctx.createGain(); wet.gain.value = 1;
  const tone = ctx.createBiquadFilter(); tone.type = "highshelf"; tone.frequency.value = 6000; tone.gain.value = -3;
  const low = ctx.createBiquadFilter(); low.type = "highpass"; low.frequency.value = 35;
  bus.connect(dry).connect(tone); bus.connect(send).connect(rev).connect(wet).connect(tone);
  tone.connect(low).connect(dest);

  const noise = whiteNoise(ctx, 2, rnd);
  const noiseSrc = (t, len) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.start(t, rnd() * 1.5); s.stop(t + len); return s; };
  // shared vibrato for the bowed strings (in cents, via detune)
  const vib = ctx.createOscillator(); vib.frequency.value = 5.3;
  const vibCents = ctx.createGain(); vibCents.gain.value = 7; vib.connect(vibCents); vib.start(0);

  // --- voices ------------------------------------------------------------------------------------------------
  function piano(t, len, m, v, out) {
    const f = mtof(m), rel = t + len;
    const tau0 = clamp(2.2 * (261.6 / f) ** 0.6, 0.35, 5.5); // lower notes ring longer
    const env = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = "lowpass"; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(Math.min(15000, f * (3 + 12 * v)), t);
    lp.frequency.setTargetAtTime(Math.min(9000, f * 2.2 + 400), t + 0.01, 0.5);
    const pk = 0.3 * v;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(pk, t + 0.004);
    env.gain.setTargetAtTime(pk * 0.5, t + 0.005, 0.3); // prompt sound, then the slower aftersound
    env.gain.setTargetAtTime(0, rel, 0.09); // damper
    const stop = Math.min(rel + 0.6, t + tau0 * 5 + 0.1);
    const B = 0.00035 * (f / 261.6) ** 0.5, amps = [1, 0.5, 0.3, 0.18, 0.11, 0.07, 0.04];
    amps.forEach((a, k) => {
      const n = k + 1, fn = f * n * Math.sqrt(1 + B * n * n);
      if (fn > 14000) return;
      for (const det of n === 1 ? [-1.2, 1.2] : [0]) {
        const o = ctx.createOscillator(); o.frequency.value = fn; o.detune.value = det;
        const g = ctx.createGain(); const aa = n === 1 ? a * 0.6 : a * (0.6 + 0.6 * v);
        g.gain.setValueAtTime(aa, t); g.gain.setTargetAtTime(0, t + 0.004, tau0 / (1 + 0.45 * k));
        o.connect(g).connect(lp); o.start(t); o.stop(stop);
      }
    });
    lp.connect(env).connect(out);
    // hammer thump
    const h = noiseSrc(t, 0.05), hb = ctx.createBiquadFilter(), hg = ctx.createGain();
    hb.type = "bandpass"; hb.frequency.value = Math.min(6000, f * 3 + 800); hb.Q.value = 1.2;
    hg.gain.setValueAtTime(0.05 * v, t); hg.gain.setTargetAtTime(0, t + 0.002, 0.007);
    h.connect(hb).connect(hg).connect(out);
  }

  const BOW = {
    strings: { dets: [-10, -3, 4, 11], lvl: 0.11, cut: 3.5, max: 3000, att: 0.4, rel: 0.6 },
    violin: { dets: [-4, 5], lvl: 0.17, cut: 6, max: 6500, att: 0.06, rel: 0.25 },
    cello: { dets: [-5, 5], lvl: 0.24, cut: 6, max: 1800, att: 0.05, rel: 0.3 },
  };
  function bowed(kind, t, len, m, v, out) {
    const c = BOW[kind], f = mtof(m);
    const att = clamp(len * 0.35, 0.012, c.att), rel = t + Math.max(len, att + 0.02);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 0.7;
    lp.frequency.setValueAtTime(Math.min(c.max, f * c.cut) * 0.6, t);
    lp.frequency.linearRampToValueAtTime(Math.min(c.max, f * c.cut), t + att * 1.5);
    const body = ctx.createBiquadFilter(); body.type = "peaking"; body.frequency.value = 900; body.Q.value = 1.2; body.gain.value = 3;
    const env = ctx.createGain(), pk = c.lvl * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(pk, t + att);
    env.gain.setTargetAtTime(pk * 0.85, t + att, Math.max(0.05, len * 0.5)); // bow pressure eases
    env.gain.setTargetAtTime(0, rel, c.rel / 3);
    for (const det of c.dets) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det + (rnd() - 0.5) * 3;
      vibCents.connect(o.detune); o.onended = () => { try { vibCents.disconnect(o.detune); } catch { /* gone */ } };
      o.connect(lp); o.start(t); o.stop(rel + c.rel + 0.1);
    }
    lp.connect(body).connect(env).connect(out);
  }

  function windVoice(kind, t, len, m, v, out) {
    const f = mtof(m), att = clamp(len * 0.3, 0.02, kind === "flute" ? 0.07 : 0.04), rel = t + Math.max(len, att + 0.02);
    const env = ctx.createGain(), pk = (kind === "flute" ? 0.32 : 0.2) * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(pk, t + att);
    env.gain.setTargetAtTime(pk * 0.9, t + att, 0.3); env.gain.setTargetAtTime(0, rel, 0.04);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 4.8 + rnd() * 0.6;
    const vd = ctx.createGain(); vd.gain.setValueAtTime(0, t); vd.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.45, len * 0.8));
    lfo.connect(vd); lfo.start(t); lfo.stop(rel + 0.25);
    if (kind === "flute") {
      for (const [mul, a] of [[1, 1], [2, 0.16], [3, 0.05]]) {
        const o = ctx.createOscillator(); o.frequency.value = f * mul;
        const vm = ctx.createGain(); vm.gain.value = mul; vd.connect(vm).connect(o.frequency);
        const g = ctx.createGain(); g.gain.value = a; o.connect(g).connect(env); o.start(t); o.stop(rel + 0.25);
      }
      const n = noiseSrc(t, rel - t + 0.2), bp = ctx.createBiquadFilter(), ng = ctx.createGain();
      bp.type = "bandpass"; bp.frequency.value = Math.min(9000, f * 2); bp.Q.value = 1.5;
      ng.gain.setValueAtTime(0.5, t); ng.gain.setTargetAtTime(0.12, t + att, 0.05);
      n.connect(bp).connect(ng).connect(env);
    } else {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; vd.connect(o.frequency);
      const f1 = ctx.createBiquadFilter(); f1.type = "peaking"; f1.frequency.value = 1150; f1.Q.value = 2; f1.gain.value = 10;
      const f2 = ctx.createBiquadFilter(); f2.type = "lowpass"; f2.frequency.value = 3800; f2.Q.value = 0.6;
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 500;
      o.connect(hp).connect(f1).connect(f2).connect(env); o.start(t); o.stop(rel + 0.25);
    }
    env.connect(out);
  }

  function harpsi(t, len, m, v, out) {
    const f = mtof(m), tau = clamp(0.9 * (261.6 / f) ** 0.5, 0.22, 1.6), rel = t + len;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 150;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 1.5;
    lp.frequency.setValueAtTime(Math.min(13000, f * 14), t); lp.frequency.setTargetAtTime(Math.min(8000, f * 4), t + 0.002, 0.12);
    const env = ctx.createGain(), pk = 0.18 * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(pk, t + 0.002);
    env.gain.setTargetAtTime(0, t + 0.003, tau); env.gain.setTargetAtTime(0, rel, 0.05);
    const stop = Math.min(rel + 0.35, t + tau * 5);
    for (const [mul, det, type, a] of [[1, -3, "sawtooth", 1], [1, 4, "sawtooth", 0.7], [2, 2, "square", 0.25]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mul; o.detune.value = det;
      const g = ctx.createGain(); g.gain.value = a; o.connect(g).connect(hp); o.start(t); o.stop(stop);
    }
    hp.connect(lp).connect(env).connect(out);
  }

  const PAN = { piano: 0, strings: 0, violin: -0.35, cello: 0.3, flute: 0.3, oboe: 0.22, harpsi: -0.2 };
  function play(i, t, len, m, v, out) {
    if (i === "piano") piano(t, len, m, v, out);
    else if (i === "harpsi") harpsi(t, len, m, v, out);
    else if (i === "flute" || i === "oboe") windVoice(i, t, len, m, v, out);
    else bowed(i, t, len, m, v, out);
  }

  // --- the scheduler -----------------------------------------------------------------------------------------
  const built = new Map();
  function eventsOf(p) {
    if (!built.has(p.id)) {
      const ev = p.build().sort((a, b) => a.b - b.b);
      built.set(p.id, { ev, len: Math.max(...ev.map((e) => e.b + e.d)) });
    }
    return built.get(p.id);
  }
  const order = {};
  let lastId = null;
  function nextPiece(md) {
    let o = order[md];
    if (!o || o.k >= o.list.length) {
      const list = PIECES.filter((p) => p.mood === md);
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      if (list.length > 1 && list[0].id === lastId) list.push(list.shift());
      o = order[md] = { list, k: 0 };
    }
    const p = o.list[o.k++]; lastId = p.id; return p;
  }

  let cur = null, cursor = 0, fadeNext = false;
  const history = [];
  if (!MOODS.includes(mood)) mood = "explore";

  function start(p, t0, fade) {
    const { ev, len } = eventsOf(p);
    const spb = 60 / p.bpm, R = 2 * p.meter, from = len - R;
    const sec = (b) => { const x = Math.max(0, b - from); return spb * (b + (0.4 * x * x) / (2 * R)); };
    const g = ctx.createGain();
    if (fade) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(p.gain, t0 + 2.5); } else g.gain.value = p.gain;
    g.connect(bus);
    const outs = {};
    const out = (i) => outs[i] || (outs[i] = (() => { const n = pan(PAN[i] || 0); n.connect(g); return n; })());
    const end = t0 + sec(len);
    cur = { p, ev, k: 0, t0, sec, g, out, end };
    history.push({ when: t0, end: end + 1, id: p.id, composer: p.composer, mood: p.mood });
    if (history.length > 24) history.shift();
  }

  function schedule(until) {
    for (let guard = 0; guard < 64; guard++) {
      if (!cur) {
        if (cursor >= until) return;
        start(nextPiece(mood), Math.max(cursor, ctx.currentTime + 0.05), fadeNext);
        fadeNext = false;
      }
      const c = cur;
      while (c.k < c.ev.length) {
        const e = c.ev[c.k], t = c.t0 + c.sec(e.b) + (rnd() - 0.5) * 0.012;
        if (t >= until) return;
        c.k++;
        if (t < ctx.currentTime) continue; // fell behind (e.g. a throttled tab): drop rather than pile up
        const len = c.sec(e.b + e.d) - c.sec(e.b);
        play(e.i, t, len, e.m, e.v * (0.94 + rnd() * 0.12), c.out(e.i));
      }
      cursor = c.end + 2.5 + rnd() * 2.5;
      cur = null;
    }
  }

  /** Switch mood: fade the current piece out and begin the new mood's music ~1.5 s later, fading in. */
  function setMood(m, when = ctx.currentTime) {
    if (!MOODS.includes(m) || m === mood) return false;
    mood = m;
    if (cur) {
      const g = cur.g.gain;
      g.cancelScheduledValues(when); g.setTargetAtTime(0, when, 0.7);
      const h = history[history.length - 1]; if (h && h.id === cur.p.id) h.end = when + 1.5;
      cur = null;
    }
    cursor = when + 1.5; fadeNext = true;
    return true;
  }

  function nowPlaying(at = ctx.currentTime) {
    for (let k = history.length - 1; k >= 0; k--) {
      const h = history[k];
      if (h.when <= at + 0.01) return at < h.end ? h : null;
    }
    return null;
  }

  // --- stingers: short classical cadences / arpeggios in D major ----------------------------------------------
  const STING = {
    turn: [["piano", 0, 0.5, [69], 0.38], ["piano", 0.14, 1.1, [74], 0.42]],
    found: [["harpsi", 0, 0.2, [62], 0.5], ["harpsi", 0.07, 0.2, [66], 0.5], ["harpsi", 0.14, 0.2, [69], 0.5], ["harpsi", 0.21, 0.9, [74, 78], 0.55]],
    claim: [["harpsi", 0, 0.16, [74], 0.38], ["harpsi", 0.07, 0.45, [81], 0.4]],
    research: [["piano", 0, 0.3, [74], 0.4], ["piano", 0.09, 0.3, [78], 0.4], ["piano", 0.18, 0.3, [81], 0.42], ["piano", 0.27, 1.2, [86, 90], 0.45]],
    charter: [["harpsi", 0, 0.2, [69], 0.5], ["harpsi", 0.1, 0.2, [74], 0.5], ["strings", 0.2, 1.3, [62, 66, 69, 74], 0.6], ["piano", 0.2, 1.3, [78, 86], 0.45]],
    loss: [["strings", 0, 0.7, [62, 65, 69], 0.55], ["cello", 0, 1.6, [38], 0.45], ["strings", 0.6, 1.2, [61, 64, 67], 0.55]],
    choice: [["violin", 0, 0.35, [69], 0.4], ["violin", 0.3, 0.9, [71], 0.4], ["piano", 0, 1.2, [57, 62, 66], 0.35]],
    event: [["strings", 0, 0.75, [55, 62, 67, 69], 0.6], ["strings", 0.7, 1.2, [54, 62, 66, 69], 0.6], ["cello", 0, 1.9, [38], 0.45]],
    victory: [
      ["piano", 0, 0.5, [62], 0.45], ["piano", 0.12, 0.5, [66], 0.45], ["piano", 0.24, 0.5, [69], 0.45], ["piano", 0.36, 0.7, [74], 0.5],
      ["strings", 0.5, 0.55, [57, 61, 67, 76], 0.6], ["cello", 0.5, 0.55, [45], 0.5],
      ["strings", 1.05, 1.8, [57, 62, 66, 74], 0.7], ["cello", 1.05, 1.8, [38], 0.55], ["piano", 1.05, 1.8, [50, 62, 66, 69, 74], 0.5], ["violin", 1.05, 1.6, [78], 0.45],
    ],
  };
  const stingBus = ctx.createGain(); stingBus.gain.value = 1.1; stingBus.connect(bus);
  function stinger(name, when) {
    const seq = STING[name]; if (!seq) return false;
    for (const [i, dt, len, ms, v] of seq) for (const m of ms) play(i, when + dt, len, m, v, stingBus);
    return true;
  }

  return { schedule, setMood, nowPlaying, stinger, bus, get mood() { return mood; } };
}

/** Offline render for tests: returns [left, right] Float32Arrays. */
export async function renderOffline(seconds, sr = 44100, volume = 0.5, mood = "explore", seed = 20260101) {
  const ctx = new OfflineAudioContext(2, Math.floor(seconds * sr), sr);
  const out = master(ctx, volume);
  const e = createEngine(ctx, out.input, { seed, mood });
  e.schedule(seconds + 1);
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1), e.nowPlaying(1)];
}

/** Master chain: gain -> compressor -> soft safety limiter -> destination. */
export function master(ctx, volume = 0.5) {
  const input = ctx.createGain(); input.gain.value = 1;
  const vol = ctx.createGain(); vol.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.02; comp.release.value = 0.3;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  input.connect(comp).connect(vol).connect(lim).connect(ctx.destination);
  return { input, vol };
}
