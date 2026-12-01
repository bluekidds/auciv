// Generative ambient score for auciv, synthesised entirely with the Web Audio API (no samples, no libraries).
// createEngine(ctx, dest, opts) builds the effects chain inside any BaseAudioContext (so it renders live or offline),
// and returns {schedule(until), stinger(name, when), sections}. A tiny seeded PRNG makes a render reproducible.
//
// Structure: three sections (Dawn, Outback, Coast) of 8 bars of 4 beats at 72-84 bpm (about 25-27 s each); the next
// section is drawn at random (never the same twice running), and every bar re-rolls its pad voicing, click pattern
// and bird calls, so the piece does not loop audibly. Layers: breathy formant drone with a slow pulse, warm pad
// chords, sparse wooden clicks, pentatonic bird-like calls, and wind / wave noise.

export const SECTIONS = {
  dawn:    { root: 50, bpm: 72, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 11, 16], [-3, 4, 9, 14], [-5, 2, 7, 11], [0, 7, 9, 16]], wind: 0.5, wave: 0.25, click: 0.35, bird: 0.7, pulse: 0.5, pad: 1 },
  outback: { root: 45, bpm: 78, scale: [0, 3, 5, 7, 10], chords: [[0, 7, 10, 15], [-2, 5, 10, 14], [3, 7, 12, 15], [0, 5, 10, 17]], wind: 0.8, wave: 0.0, click: 0.8, bird: 0.25, pulse: 1, pad: 0.8 },
  coast:   { root: 43, bpm: 84, scale: [0, 2, 4, 7, 9], chords: [[0, 7, 9, 14], [5, 9, 12, 16], [-2, 7, 11, 14], [0, 4, 7, 14]], wind: 0.45, wave: 1, click: 0.3, bird: 1, pulse: 0.55, pad: 1 },
};
const BARS = 8;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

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

function noiseBuffer(ctx, secs, rnd) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let b0 = 0, b1 = 0, b2 = 0; // pink-ish (Paul Kellet, cheap)
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    }
  }
  return b;
}

function impulse(ctx, secs, rnd) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (rnd() * 2 - 1) * (1 - i / n) ** 2.6;
  }
  return b;
}

export function createEngine(ctx, dest, { seed = 20260101 } = {}) {
  const rnd = prng(seed);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  // --- buses: dry + reverb -> master tone -> out
  const bus = ctx.createGain();
  const rev = ctx.createConvolver();
  rev.buffer = impulse(ctx, 3.6, rnd);
  const send = ctx.createGain(); send.gain.value = 0.42;
  const wet = ctx.createGain(); wet.gain.value = 0.7;
  bus.connect(send).connect(rev).connect(wet);
  const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 9000;
  bus.connect(tone); wet.connect(tone); tone.connect(dest);

  const noise = noiseBuffer(ctx, 6, rnd);
  const src = (loop = true) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = loop; return s; };
  const env = (g, t, a, peak, hold, r) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
  };
  const pan = (p) => { const n = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (n.pan) n.pan.value = p; return n; };

  // --- continuous wind / wave texture for a stretch [t0, t1] with a level per section
  function texture(t0, t1, S) {
    const w = src(); w.loopStart = rnd() * 3;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 500; bp.Q.value = 0.7;
    const g = ctx.createGain();
    bp.frequency.setValueAtTime(380, t0); bp.frequency.linearRampToValueAtTime(380 + rnd() * 500, (t0 + t1) / 2);
    bp.frequency.linearRampToValueAtTime(420, t1);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.05 * S.wind, t0 + 4);
    g.gain.setValueAtTime(0.05 * S.wind, t1 - 1); g.gain.linearRampToValueAtTime(0.0001, t1 + 4);
    w.connect(bp).connect(g).connect(bus); w.start(t0, 0); w.stop(t1 + 4.2);
    if (S.wave > 0) { // waves: low-passed noise swelling every ~7-9 s
      const o = src(); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
      const wg = ctx.createGain(); wg.gain.value = 0.0001;
      for (let t = t0 + rnd() * 3; t < t1; t += 7 + rnd() * 2.5) {
        wg.gain.setValueAtTime(0.0001, t);
        wg.gain.linearRampToValueAtTime(0.11 * S.wave, t + 3);
        wg.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
      }
      o.connect(lp).connect(wg).connect(bus); o.start(t0, 1.5); o.stop(t1 + 4);
    }
  }

  // --- the drone: two detuned saws through vowel-like formant filters, plus breath noise, with a slow pulse
  function drone(t0, t1, S, beat) {
    const f0 = mtof(S.root - 24 + 12 * 0), len = t1 - t0 + 6;
    const out = ctx.createGain(); out.gain.value = 0.0001;
    out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.5, t0 + 4);
    out.gain.setValueAtTime(0.5, t1); out.gain.linearRampToValueAtTime(0.0001, t1 + 5);
    const vib = ctx.createOscillator(); vib.frequency.value = 4.6;
    const vg = ctx.createGain(); vg.gain.value = 1.6; vib.connect(vg);
    const formants = [[520, 5, 1], [1150, 7, 0.55], [2500, 9, 0.25]];
    const mix = ctx.createGain(); mix.gain.value = 0.55;
    for (const [f, q, a] of formants) {
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = q;
      const g = ctx.createGain(); g.gain.value = a;
      mix.connect(bp).connect(g).connect(out);
    }
    for (const det of [-6, 5]) {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f0; o.detune.value = det;
      vg.connect(o.detune); o.connect(mix); o.start(t0); o.stop(t0 + len);
    }
    const sub = ctx.createOscillator(); sub.type = "sine"; sub.frequency.value = f0;
    const sg = ctx.createGain(); sg.gain.value = 0.25; sub.connect(sg).connect(out); sub.start(t0); sub.stop(t0 + len);
    vib.start(t0); vib.stop(t0 + len);
    const br = src(); const bb = ctx.createBiquadFilter(); bb.type = "bandpass"; bb.frequency.value = 900; bb.Q.value = 1.4;
    const bg = ctx.createGain(); bg.gain.value = 0.12; br.connect(bb).connect(bg).connect(out); br.start(t0, 0); br.stop(t0 + len);
    // slow breathing pulse: a gain stage dipping on every other beat
    const pulse = ctx.createGain(); pulse.gain.value = 1; out.connect(pulse).connect(bus);
    const depth = 0.35 + 0.35 * S.pulse;
    for (let t = t0; t < t1; t += beat * 2) {
      pulse.gain.setValueAtTime(1, t);
      pulse.gain.linearRampToValueAtTime(1 - depth, t + beat * 0.9);
      pulse.gain.linearRampToValueAtTime(1, t + beat * 2);
    }
  }

  function pad(t, dur, notes, S) {
    const g = ctx.createGain(); const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; lp.Q.value = 0.3;
    env(g, t, dur * 0.35, 0.05 * S.pad, dur * 0.25, dur * 0.45 + 1.5);
    lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(1800, t + dur * 0.6);
    notes.forEach((m, i) => {
      for (const det of [-8, 8]) {
        const o = ctx.createOscillator(); o.type = i % 2 ? "triangle" : "sawtooth"; o.frequency.value = mtof(m); o.detune.value = det;
        const p = pan((i - 1.5) * 0.35); o.connect(lp); o.start(t); o.stop(t + dur * 1.2 + 2);
      }
    });
    lp.connect(g).connect(bus);
  }

  function click(t, S, accent) {
    const f = mtof(S.root + 24 + pick([0, 3, 7, 12]) ) * (accent ? 1 : 0.8);
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(accent ? 0.2 : 0.12, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    const n = src(false); const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f * 2; bp.Q.value = 6;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    const p = pan(rnd() * 1.2 - 0.6);
    o.connect(g).connect(p); n.connect(bp).connect(ng).connect(p); p.connect(bus);
    o.start(t); o.stop(t + 0.16); n.start(t, rnd() * 4); n.stop(t + 0.05);
  }

  function bird(t, S) {
    const n = 2 + Math.floor(rnd() * 4), p = pan(rnd() * 1.6 - 0.8), base = S.root + 36 + pick([0, 12]);
    p.connect(bus);
    let tt = t; let step = Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      step = Math.max(0, Math.min(9, step + pick([-2, -1, 1, 2, 3])));
      const m = base + S.scale[step % 5] + 12 * Math.floor(step / 5) - 12, f = mtof(m), d = 0.12 + rnd() * 0.16;
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(f * 0.94, tt); o.frequency.exponentialRampToValueAtTime(f * (1.02 + rnd() * 0.05), tt + d * 0.7);
      const v = ctx.createOscillator(); v.frequency.value = 22 + rnd() * 10; const vgn = ctx.createGain(); vgn.gain.value = f * 0.012; v.connect(vgn).connect(o.frequency);
      const g = ctx.createGain(); env(g, tt, 0.015, 0.045, d * 0.4, d * 0.8);
      o.connect(g).connect(p); o.start(tt); o.stop(tt + d * 1.4 + 0.1); v.start(tt); v.stop(tt + d * 1.4 + 0.1);
      tt += d + 0.04 + rnd() * 0.1;
    }
  }

  // --- the scheduler: lays out sections bar by bar until `until`
  let cursor = 0, last = null, secIdx = -1, barsDone = 0, cur = null, beat = 60 / 72;
  function nextSection(t) {
    const names = Object.keys(SECTIONS).filter((n) => n !== last);
    last = secIdx < 0 ? "dawn" : pick(names); cur = SECTIONS[last]; secIdx++; barsDone = 0;
    beat = 60 / cur.bpm;
    const t1 = t + BARS * 4 * beat;
    texture(t, t1, cur); drone(t, t1, cur, beat);
  }
  function schedule(until) {
    while (cursor < until) {
      if (!cur || barsDone >= BARS) nextSection(cursor);
      const S = cur, bar = 4 * beat, t = cursor, ch = S.chords[barsDone % 4];
      if (barsDone % 2 === 0) pad(t, bar * 2, ch.map((x) => S.root + 12 + x), S);
      for (let b = 0; b < 4; b++) { // sparse wooden clicks on a loose off-beat grid
        for (const sub of [0, 0.5]) if (rnd() < S.click * (sub ? 0.22 : 0.3) * (b === 0 && !sub ? 1.5 : 1)) click(t + (b + sub) * beat + (rnd() - 0.5) * 0.02, S, b === 0);
      }
      if (rnd() < S.bird * 0.4 && barsDone > 0) bird(t + beat * (0.5 + rnd() * 2.5), S);
      barsDone++; cursor += bar;
    }
  }

  // --- stingers: short, tuneful, in D pentatonic
  const STING = {
    turn: [[74, 0, 0.35], [81, 0.09, 0.5]],
    found: [[78, 0, 0.3], [81, 0.1, 0.3], [86, 0.2, 0.7]],
    event: [[62, 0, 0.8], [69, 0.02, 0.8], [66, 0.35, 0.9]],
    victory: [[62, 0, 0.5], [69, 0.18, 0.5], [74, 0.36, 0.5], [78, 0.54, 0.5], [81, 0.72, 1.6], [86, 0.9, 1.8]],
  };
  function stinger(name, when) {
    const seq = STING[name]; if (!seq) return false;
    for (const [m, dt, d] of seq) {
      const t = when + dt, f = mtof(m);
      for (const [mul, a] of [[1, 0.1], [2.01, 0.03], [3, 0.012]]) {
        const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f * mul;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.05);
      }
    }
    return true;
  }
  return { schedule, stinger, bus, sections: Object.keys(SECTIONS), get section() { return last; } };
}

/** Offline render for tests: returns [left, right] Float32Arrays. */
export async function renderOffline(seconds, sr = 44100, volume = 0.5) {
  const ctx = new OfflineAudioContext(2, Math.floor(seconds * sr), sr);
  const out = master(ctx, volume);
  const e = createEngine(ctx, out.input);
  e.schedule(seconds + 1);
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
}

/** Master chain: gain -> compressor -> soft safety limiter -> destination. */
export function master(ctx, volume = 0.5) {
  const input = ctx.createGain(); input.gain.value = 1;
  const vol = ctx.createGain(); vol.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.03; comp.release.value = 0.4;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  input.connect(comp).connect(vol).connect(lim).connect(ctx.destination);
  return { input, vol };
}
