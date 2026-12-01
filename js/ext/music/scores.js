// Repertoire for the classical score: public-domain works (composers who died more than 100 years ago), arranged
// by hand for a small synthesised chamber ensemble, plus one original piece in a Handelian style.
//
// Each piece: { id, composer, mood, bpm, meter, gain, build() -> events }. An event is {b, d, m, i, v}: start beat,
// length in beats, MIDI note, instrument (piano | strings | violin | cello | flute | oboe | harpsi) and velocity 0..1.
//
// Note strings: tokens separated by spaces; "|" is a bar line (ignored). A token is PITCH[+PITCH...][:beats][!vel]
// such as "C#5:.5", "G2+D3:3", "r:1" (rest) or "E5!1.2" (accent). The duration carries over to the next token.

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(s) {
  const m = /^([A-G])([#b]*)(-?\d)$/.exec(s);
  if (!m) throw new Error(`bad note ${s}`);
  let n = (+m[3] + 1) * 12 + STEP[m[1]];
  for (const c of m[2]) n += c === "#" ? 1 : -1;
  return n;
}

/** Parse a note string into events. o: {at, oct, ped, pedAt} — ped holds each note to the next multiple of ped beats. */
export function seq(str, i, v = 0.7, o = {}) {
  const out = [];
  let b = o.at || 0, d = 1;
  for (const tok of str.split(/\s+/)) {
    if (!tok || tok === "|") continue;
    const m = /^([^:!]+)(?::([\d.]+))?(?:!([\d.]+))?$/.exec(tok);
    if (!m) throw new Error(`bad token ${tok}`);
    if (m[2]) d = +m[2];
    if (m[1] !== "r") {
      let len = d;
      if (o.ped) { const p0 = o.pedAt || 0; len = Math.max(d, p0 + Math.ceil((b - p0 + 1e-6) / o.ped) * o.ped - b); }
      for (const p of m[1].split("+")) out.push({ b, d: len, m: midi(p) + (o.oct || 0), i, v: v * (m[3] ? +m[3] : 1) });
    }
    b += d;
  }
  return out;
}
export const beatsOf = (str) => { let d = 1, n = 0; for (const tok of str.split(/\s+/)) { if (!tok || tok === "|") continue; const m = /:([\d.]+)/.exec(tok); if (m) d = +m[1]; n += d; } return n; };

/** Walk a chord-progression string ("D:2 A:2 | r:1 ...") and let fn(name, beat, dur) produce events. */
function chords(str, fn, at = 0) {
  const out = [];
  let b = at, d = 1;
  for (const tok of str.split(/\s+/)) {
    if (!tok || tok === "|") continue;
    const [name, dur] = tok.split(":");
    if (dur) d = +dur;
    if (name !== "r") out.push(...fn(name, b, d));
    b += d;
  }
  return out;
}
const notes = (s) => s.split(/\s+/).filter(Boolean).map(midi);
const voicing = (map) => Object.fromEntries(Object.entries(map).map(([k, [bass, pad]]) => [k, { bass: midi(bass), pad: notes(pad) }]));

// accompaniment figures over a chord map
const pad = (map, i, v, o = {}) => (name, b, d) => map[name].pad.map((m) => ({ b, d, m: m + (o.oct || 0), i, v }));
const bassHold = (map, i, v, oct = 0) => (name, b, d) => [{ b, d, m: map[name].bass + oct, i, v }];
const bassPulse = (map, i, v, step = 0.5, oct = 0) => (name, b, d) => {
  const out = [];
  for (let x = 0; x < d - 1e-6; x += step) out.push({ b: b + x, d: step * 0.8, m: map[name].bass + oct + (Math.round(x / step) % 2 ? 12 : 0), i, v: v * (x % 1 ? 0.8 : 1) });
  return out;
};
const block = (map, i, v, step = 1) => (name, b, d) => {
  const out = [];
  for (let x = 0; x < d - 1e-6; x += step) map[name].pad.forEach((m, k) => out.push({ b: b + x + k * 0.012, d: step * 0.9, m: m + 12, i, v: v * (x % 2 ? 0.8 : 1) }));
  return out;
};
const alberti = (map, i, v) => (name, b, d) => {
  const p = map[name].pad, fig = [p[0], p[2], p[1], p[2]], out = [];
  for (let x = 0, k = 0; x < d - 1e-6; x += 0.5, k++) out.push({ b: b + x, d: 0.5, m: fig[k % 4] + 12, i, v: v * (k % 4 ? 0.75 : 1) });
  return out;
};

// ------------------------------------------------------------------------------------------------------------
// EXPLORE — calm

// Erik Satie (1866–1925): Gymnopédie No. 1 (1888). 3/4, D major, "Lent et douloureux".
function gymnopedie() {
  const G = ["G2", "B3+D4+F#4"], D = ["D2", "A3+C#4+F#4"];
  const bars = [];
  for (let k = 0; k < 20; k++) bars.push(k % 2 ? D : G);
  bars.push(["A2", "C4+E4+G4"], ["E2", "B3+D4+G4"], ["A2", "C4+E4+G4"], ["D2", "A3+C4+F#4"], ["G2", "B3+D4+F#4"]);
  bars.push(G, D, G, D, G, ["A2", "C#4+E4+G4"], ["D2", "A3+D4+F#4"]);
  let lh = "";
  for (const [bass, ch] of bars) lh += `${bass}:1 ${ch}:2 | `;
  const ev = seq(lh, "piano", 0.42, { ped: 3 }).map((e) => (e.m < 50 ? { ...e, d: 3, v: 0.5 } : e));
  const mel = "r:12 | r:1 F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | F#4:12 | r:1 F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | C#5:3 | F#5:3 | E5:6 | A4:1 B4 C5 | E5 D5 B4 | D5 C5 B4 | D5:6 | r:1 F#5 A5 | G5 F#5 C#5 | B4 C#5 D5 | A4:3 | F#4:3 | E4:3 | D4:3";
  const strings = seq("r:12 | " + "G2+D3:3 D2+A2:3 ".repeat(8) + "A2:3 E2:3 A2:3 D2:3 G2:3 G2:3 D2:3 G2:3 D2:3 G2:3 A2:3 D2:3", "cello", 0.2);
  return [...ev, ...seq(mel, "piano", 0.66), ...strings];
}

// J. S. Bach (1685–1750): Prelude in C major, BWV 846 (Well-Tempered Clavier I). Each bar: a b c d e c d e, twice.
function bachPrelude() {
  const H = [
    "C4 E4 G4 C5 E5", "C4 D4 A4 D5 F5", "B3 D4 G4 D5 F5", "C4 E4 G4 C5 E5", "C4 E4 A4 E5 A5", "C4 D4 F#4 A4 D5",
    "B3 D4 G4 D5 G5", "B3 C4 E4 G4 C5", "A3 C4 E4 G4 C5", "D3 A3 D4 F#4 C5", "G3 B3 D4 G4 B4", "G3 Bb3 E4 G4 C#5",
    "F3 A3 D4 A4 D5", "F3 Ab3 D4 F4 B4", "E3 G3 C4 G4 C5", "E3 F3 A3 C4 F4", "D3 F3 A3 C4 F4", "G2 D3 G3 B3 F4",
    "C3 E3 G3 C4 E4", "C3 G3 Bb3 C4 E4", "F2 F3 A3 C4 E4", "F#2 C3 A3 C4 Eb4", "Ab2 F3 B3 C4 D4", "G2 F3 G3 B3 D4",
    "G2 E3 G3 C4 E4", "G2 D3 G3 C4 F4", "G2 D3 G3 B3 F4", "G2 Eb3 A3 C4 F#4", "G2 E3 G3 C4 G4", "G2 D3 G3 C4 F4",
    "G2 D3 G3 B3 F4", "C2 C3 G3 Bb3 E4",
  ].map(notes);
  const ev = [];
  H.forEach(([a, b, c, d, e], bar) => {
    for (let h = 0; h < 2; h++) {
      const b0 = bar * 4 + h * 2;
      ev.push({ b: b0, d: 2, m: a, i: "piano", v: 0.5 }, { b: b0 + 0.25, d: 1.75, m: b, i: "piano", v: 0.42 });
      [c, d, e, c, d, e].forEach((m, j) => ev.push({ b: b0 + 0.5 + j * 0.25, d: 1.5 - j * 0.25, m, i: "piano", v: j % 3 === 2 ? 0.46 : 0.4 }));
    }
  });
  const end = 32 * 4;
  ev.push(...seq("C2+C3:4", "piano", 0.5, { at: end }), ...seq("r:.5 F3:.25 A3 C4 F4 C4 A3 C4 A3 F3 A3 F3 D3 F3 D3", "piano", 0.4, { at: end, ped: 2 }));
  ev.push(...seq("C2+B2:4", "piano", 0.5, { at: end + 4 }), ...seq("r:.5 G4:.25 B4 D5 F5 D5 B4 D5 B4 G4 B4 D4 F4 E4 D4", "piano", 0.4, { at: end + 4, ped: 2 }));
  ev.push(...seq("C2+C3+E4+G4+C5:6", "piano", 0.48, { at: end + 8 }));
  ev.push(...seq("r:64 C3:16 G2:16 G2:16 C2:16", "cello", 0.13));
  return ev;
}

// Ludwig van Beethoven (1770–1827): Für Elise, WoO 59 — the A section and the C-major episode. 3/8 counted in eighths.
function furElise() {
  const A1 = "E5 D#5 E5 B4 D5 C5 | A4:1 r:.5 C4 E4 A4 | B4:1 r:.5 E4 G#4 B4 | C5:1 r:.5 E4 E5 D#5 | E5 D#5 E5 B4 D5 C5 | A4:1 r:.5 C4 E4 A4 | B4:1 r:.5 E4 C5 B4 |";
  const rh = `E5:.5 D#5 | ${A1} A4:1 r:.5 B4 C5 D5 | E5:1.5 G4:.5 F5 E5 | D5:1.5 F4:.5 E5 D5 | C5:1.5 E4:.5 D5 C5 | B4:1 r:.5 E4 E5 r | r:.5 E5 E6 r r D#5 | E5 r r D#5 E5 D#5 | ${A1} A4:3`;
  const Am = "A2:.5 E3 A3 r:1.5 |", E = "E2:.5 E3 G#3 r:1.5 |", R = "r:3 |";
  const lh = `r:1 | ${R} ${Am} ${E} ${Am} ${R} ${Am} ${E} ${Am} C3:.5 G3 C4 r:1.5 | G2:.5 G3 B3 r:1.5 | ${Am} E2:.5 E3 E4 r:1.5 | ${R} ${R} ${R} ${Am} ${E} ${Am} ${R} ${Am} ${E} A2:.5 E3 A3:2`;
  return [...seq(rh, "piano", 0.6), ...seq(lh, "piano", 0.42, { ped: 3, pedAt: 1 })];
}

// Beethoven: Piano Sonata No. 14 "Moonlight", Op. 27 No. 2, I. Adagio sostenuto — opening, triplets over octave bass.
function moonlight() {
  const B = [
    ["C#2+C#3:4", "G#3 C#4 E4*4"], ["B1+B2:4", "G#3 C#4 E4*4"], ["A1+A2:2 F#1+F#2:2", "A3 C#4 E4*2, A3 D4 F#4*2"],
    ["G#1+G#2:4", "G#3 B#3 F#4, G#3 C#4 E4, G#3 C#4 D#4, F#3 B#3 D#4"], ["C#2+C#3:4", "G#3 C#4 E4*4"],
    ["C#2+C#3:4", "G#3 C#4 E4*2, A3 C#4 F#4*2"], ["A1+A2:2 F#1+F#2:2", "A3 C#4 F#4*2, A3 D4 F#4*2"],
    ["G#1+G#2:4", "G#3 C#4 E4*2, G#3 B#3 D#4*2"], ["C#2+C#3:4", "G#3 C#4 E4*4"], ["E2+E3:4", "G#3 B3 E4*4"],
    ["D#2+D#3:4", "F#3 A3 D#4*4"], ["E2+E3:2 C#2+C#3:2", "G#3 B3 E4*2, A3 C#4 E4*2"], ["B1+B2:4", "F#3 A3 D#4*4"],
    ["E2+E3:4", "G#3 B3 E4*4"], ["F#1+F#2:2 G#1+G#2:2", "A3 C#4 F#4*2, G#3 B#3 F#4*2"], ["C#2+C#3:4", "G#3 C#4 E4*4"],
    ["C#2+C#3+G#3+C#4+E4:5", ""],
  ];
  const ev = [];
  B.forEach(([bass, trip], bar) => {
    ev.push(...seq(bass, "piano", 0.5, { at: bar * 4 }));
    let q = bar * 4;
    for (const g of trip.split(",").map((s) => s.trim()).filter(Boolean)) {
      const [ns, n] = g.split("*"); const tri = notes(ns);
      for (let k = 0; k < (+n || 1); k++, q++) tri.forEach((m, j) => ev.push({ b: q + j / 3, d: 1 - j / 3, m, i: "piano", v: j ? 0.3 : 0.34 }));
    }
  });
  const mel = "r:16 | r:3 G#4:.75 G#4:.25 | G#4:3 G#4:.75 G#4:.25 | G#4:2 A4:2 | G#4:2 F#4:2 | E4:3 r:1 | r:3 B4:.75 B4:.25 | B4:3 B4:.75 B4:.25 | B4:2 C#5:2 | B4:2 A4:2 | G#4:4 | A4:2 G#4:2 | G#4:2 E4:2 | r:4";
  ev.push(...seq(mel, "piano", 0.62));
  ev.push(...seq("C#3:4 B2:4 A2:2 F#2:2 G#2:4 C#3:8 A2:2 F#2:2 G#2:4 C#3:4 E3:4 D#3:4 E3:2 C#3:2 B2:4 E3:4 F#2:2 G#2:2 C#3:4 C#3:5", "cello", 0.12));
  return ev;
}

// ------------------------------------------------------------------------------------------------------------
// GAME — brighter, livelier

// Johann Pachelbel (1653–1706): Canon in D — ground bass with the familiar variations in canon (flute leads, violins follow).
function canon() {
  const ground = "D3 A2 B2 F#2 G2 D2 G2 A2 ";
  const V = [
    "F#5:1 E5 D5 C#5 B4 A4 B4 C#5",
    "D5:1 C#5 B4 A4 G4 F#4 G4 E4",
    "D4:.5 F#4 A4 G4 F#4 D4 F#4 E4 D4 B3 D4 A4 G4 B4 A4 G4",
    "F#4:.5 D4 E4 C#5 D5 F#5 A5 A4 B4 G4 A4 F#4 D4 D5 D5:1",
    "D5:.5 C#5 D5 D4 C#4 A4 E4 F#4 D4 D5 C#5 B4 C#5 F#5 A5 B5",
    "G5:.5 F#5 E5 G5 F#5 E5 D5 C#5 B4 A4 G4 F#4 E4 G4 F#4 E4",
    "D4:.25 E4 F#4 G4 A4 E4 A4 G4 F#4 B4 A4 G4 A4 G4 F#4 E4 D4 B3 B4 C#5 D5 C#5 B4 A4 G4 F#4 E4 B4 A4 B4 A4 G4",
  ];
  const map = voicing({ D: ["D3", "F#3 A3 D4"], A: ["A2", "E3 A3 C#4"], Bm: ["B2", "F#3 B3 D4"], Fm: ["F#2", "F#3 A3 C#4"], G: ["G2", "G3 B3 D4"] });
  const prog = "D:1 A Bm Fm G D G A ";
  const N = 9, ev = [];
  ev.push(...seq(ground.repeat(N) + "D2:4", "cello", 0.45));
  ev.push(...chords(prog.repeat(N - 1) + "D:4", block(map, "harpsi", 0.3), 8));
  ev.push(...chords(prog.repeat(N - 3) + "D:4", pad(map, "strings", 0.12, { oct: 12 }), 24));
  const flute = [0, 1, 2, 3, 4, 5, 6, 0].map((k) => V[k]).join(" | ") + " | D5:4";
  ev.push(...seq(flute, "flute", 0.5, { at: 8 }));
  const vln = [0, 1, 2, 3, 4, 5].map((k) => V[k]).join(" | ") + " | " + V[1] + " | A4:4";
  ev.push(...seq(vln, "violin", 0.36, { at: 16 }));
  return ev;
}

// W. A. Mozart (1756–1791): Eine kleine Nachtmusik, K. 525, I. Allegro — opening theme, played twice as in the exposition.
function nachtmusik() {
  const theme = "G4:1 r:.5 D4:.5 G4:1 r:.5 D4:.5 | G4:.5 D4 G4 B4 D5:1 r:1 | C5:1 r:.5 A4:.5 C5:1 r:.5 A4:.5 | C5:.5 A4 F#4 A4 D4:1 r:1 |";
  const ph = "G4:1 r:.5 G4:.5 B4:.25 A4 G4:.5 G4 F#4 | F#4:1 r:.5 A4:.5 C5:.25 F#4 A4:.5 G4 r |";
  const mel = `${theme} ${ph} ${ph} B4:.5 D5 G5:1 F#5:.5 E5 D5 C5 | B4:1 A4 G4:2 |`;
  const map = voicing({ G: ["G2", "B3 D4 G4"], D7: ["D2", "A3 C4 F#4"], C: ["C3", "C4 E4 G4"], D: ["D2", "A3 D4 F#4"] });
  const prog = "r:16 | G:4 | D7:4 | G:4 | D7:4 | G:2 C:1 D:1 | G:1 D:1 G:2 |";
  const ev = [];
  for (const at of [0, 40]) {
    ev.push(...seq(mel, "violin", 0.55, { at }));
    ev.push(...seq(theme, "cello", 0.5, { at, oct: -12 }), ...seq(theme, "cello", 0.3, { at, oct: -24 }));
    ev.push(...chords(prog, bassPulse(map, "cello", 0.36, 0.5), at));
    ev.push(...chords(prog, pad(map, "strings", 0.12), at));
    if (at) ev.push(...seq(mel, "flute", 0.3, { at, oct: 12 }));
  }
  ev.push(...seq("G2+D3+B3+G4:3", "strings", 0.3, { at: 80 }), ...seq("G2:3", "cello", 0.5, { at: 80 }), ...seq("G5:3", "violin", 0.45, { at: 80 }));
  return ev;
}

// Antonio Vivaldi (1678–1741): The Four Seasons, "Spring" RV 269, I. Allegro — ritornello, echo, birdsong, close.
function spring() {
  const rit = "G#5:1 G#5 G#5 F#5:.5 E5 | B5:3 B5:.5 A5 | G#5:1 G#5 G#5 F#5:.5 E5 | B5:3 B5:.5 A5 | G#5:1 A5:.5 B5 A5:1 G#5 |";
  const birds = "B5:.25 C#6 B5 C#6 B5 C#6 B5 C#6 B5:1 r:1 | E6:.25 D#6 E6 D#6 E6 D#6 E6 D#6 E6:1 r:1 | G#5:.25 A5 G#5 A5 G#5 A5 G#5 A5 B5:.5 G#5 E5:1 | B5:.25 C#6 B5 C#6 B5 C#6 B5 C#6 B5:2 |";
  const tail = "G#5:1 A5:.5 B5 A5:1 G#5 | F#5:2 E5:2";
  const map = voicing({ E: ["E2", "G#3 B3 E4"], B7: ["B1", "F#3 A3 D#4"], A: ["A2", "A3 C#4 E4"] });
  const progA = "E:4 | E:4 | E:4 | E:4 | E:2 A:1 E:1 | B7:3 E:1 |";
  const ev = [];
  ev.push(...seq(`E5:1 | ${rit} F#5:3 E5:1`, "oboe", 0.5), ...seq(`${rit} F#5:3 r:1`, "oboe", 0.3, { at: 25 }), ...seq(`r:1 | ${rit} F#5:3 r:1`, "violin", 0.32, { at: 0 }));
  ev.push(...chords(`r:1 ${progA}`, bassPulse(map, "cello", 0.36, 0.5)), ...chords(`r:1 ${progA}`, block(map, "harpsi", 0.28)));
  ev.push(...chords(`r:25 ${progA}`, block(map, "harpsi", 0.16)), ...chords(`r:25 ${progA}`, bassHold(map, "cello", 0.25)));
  ev.push(...seq(birds, "flute", 0.42, { at: 49 }), ...chords("E:4 E:4 E:4 B7:4", pad(map, "strings", 0.12), 49));
  ev.push(...seq(tail, "oboe", 0.5, { at: 65 }), ...seq(tail, "violin", 0.32, { at: 65 }));
  ev.push(...chords("E:2 A:1 E:1 | B7:2 E:4", bassPulse(map, "cello", 0.36, 0.5), 65), ...chords("E:2 A:1 E:1 | B7:2 E:4", block(map, "harpsi", 0.26), 65));
  ev.push(...seq("E2+B2+G#3+E4:3", "strings", 0.2, { at: 71 }));
  return ev;
}

// ------------------------------------------------------------------------------------------------------------
// VICTORY — stately

const D_MAP = voicing({ D: ["D2", "F#3 A3 D4"], A: ["A1", "E3 A3 C#4"], A7: ["A1", "E3 G3 C#4"], G: ["G1", "G3 B3 D4"], Bm: ["B1", "F#3 B3 D4"], E: ["E2", "G#3 B3 E4"] });

// Beethoven: Symphony No. 9, IV — the "Ode to Joy" theme, strings then tutti.
function ode() {
  const mel = "F#4:1 F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4 | F#4:1.5 E4:.5 E4:2 | F#4:1 F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4 | E4:1.5 D4:.5 D4:2 |"
    + " E4:1 E4 F#4 D4 | E4:1 F#4:.5 G4 F#4:1 D4 | E4:1 F#4:.5 G4 F#4:1 E4 | D4:1 E4 A3:2 | F#4:1 F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4 | E4:1.5 D4:.5 D4:2 | D4:4";
  const prog1 = "D:4 | D:2 A:2 | D:4 | A:4 | D:4 | D:2 A:2 | D:4 | A:2 D:2 |";
  const prog2 = "A:2 D:2 | A:2 D:2 | A:2 Bm:1 A:1 | Bm:1 E:1 A:2 | D:4 | D:2 A:2 | D:2 G:2 | A:2 D:2 | D:4";
  const ev = [];
  ev.push(...seq(mel, "violin", 0.5, { oct: 12 }), ...seq("r:32 " + mel.split("|").slice(8).join("|"), "flute", 0.42, { oct: 12 }));
  ev.push(...chords(prog1, alberti(D_MAP, "piano", 0.3)), ...chords(prog1, bassHold(D_MAP, "cello", 0.3, 12)));
  ev.push(...chords(prog2, pad(D_MAP, "strings", 0.16, { oct: 12 }), 32), ...chords(prog2, bassPulse(D_MAP, "cello", 0.42, 1, 12), 32));
  ev.push(...chords(prog2, block(D_MAP, "harpsi", 0.2), 32), ...seq("D2+A2+D3+F#3+A3+D4:4", "piano", 0.45, { at: 64 }));
  return ev;
}

// Original: "Southern Cross Fanfare", a Handelian processional in D (dotted rhythms, walking bass, continuo).
function fanfare() {
  const mel = "D5:1.5 D5:.5 A4:1 D5 | F#5:1.5 F#5:.5 D5:1 F#5 | A5:2 G5:1 F#5 | E5:3 r:1 | E5:1.5 E5:.5 C#5:1 E5 | G5:1.5 G5:.5 E5:1 G5 | F#5:1 E5 D5 C#5 | D5:3 r:1 |"
    + " B4:1 D5 G5:2 | A4:1 D5 F#5:2 | G5:1 F#5 E5:1.5 D5:.5 | D5:4";
  const prog = "D:4 | D:4 | D:2 G:1 D:1 | A:4 | A:4 | A7:4 | D:1 A:1 Bm:1 A:1 | D:4 | G:4 | D:4 | G:1 D:1 A:2 | D:4";
  const ev = [];
  ev.push(...seq(mel, "oboe", 0.48), ...seq(mel, "violin", 0.4), ...seq(mel, "flute", 0.16, { oct: 12 }));
  ev.push(...chords(prog, bassPulse(D_MAP, "cello", 0.45, 1, 12)), ...chords(prog, block(D_MAP, "harpsi", 0.28)), ...chords(prog, pad(D_MAP, "strings", 0.13, { oct: 12 })));
  ev.push(...seq("r:44 D2+D3:4", "piano", 0.5));
  return ev;
}

export const PIECES = [
  { id: "gymnopedie", composer: "satie", mood: "explore", bpm: 72, meter: 3, gain: 1, build: gymnopedie },
  { id: "prelude", composer: "bach", mood: "explore", bpm: 66, meter: 4, gain: 0.95, build: bachPrelude },
  { id: "elise", composer: "beethoven", mood: "explore", bpm: 132, meter: 3, gain: 1, build: furElise },
  { id: "moonlight", composer: "beethoven", mood: "explore", bpm: 56, meter: 4, gain: 1, build: moonlight },
  { id: "canon", composer: "pachelbel", mood: "game", bpm: 66, meter: 4, gain: 1, build: canon },
  { id: "nachtmusik", composer: "mozart", mood: "game", bpm: 128, meter: 4, gain: 1, build: nachtmusik },
  { id: "spring", composer: "vivaldi", mood: "game", bpm: 104, meter: 4, gain: 1, build: spring },
  { id: "ode", composer: "beethoven", mood: "victory", bpm: 96, meter: 4, gain: 1, build: ode },
  { id: "fanfare", composer: "original", mood: "victory", bpm: 92, meter: 4, gain: 1, build: fanfare },
];
export const MOODS = ["explore", "game", "victory"];
