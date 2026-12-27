// Eigen muziek: woestijnrock in D, in code gecomponeerd en gespeeld door zelfgemaakte gitaren, bas en drums.
// Elk deel is een los stereoblok met een uitklinkende staart, zodat audio.js de delen vrij aan elkaar kan plakken.
import { SR, noise, filt, sweep, env, drive, fadeOut, toPeak } from './synth.js';
import { rng } from './noise.js';

const TAU = Math.PI * 2, HI = SR * 2, D2 = 73.416, hz = (n, base = D2) => base * 2 ** (n / 12);
export const BPM = 138, TAIL = 1.4, BAR = 240 / BPM;
const S16 = BAR / 16;

// Karplus-Strong: een aangeslagen snaar (op dubbele samplefrequentie)
function string(f, len, { dec = 0.996, bright = 0.5, pick = 0.17, seed = 1 }) {
  const n = Math.round(len * HI), o = new Float32Array(n), P = HI / f - 0.5, D = Math.floor(P - 0.1), fr = P - D, C = (1 - fr) / (1 + fr), d = noise(D, seed), pk = Math.max(1, Math.round(D * pick)); let z = 0;
  for (let i = 0; i < D; i++) { z += (d[i] - z) * bright; d[i] = z; } const e = d.slice(); let dc = 0; for (let i = 0; i < D; i++) { d[i] = e[i] - e[(i + pk) % D]; dc += d[i] / D; } for (let i = 0; i < D; i++) d[i] -= dc;
  let v1 = 0, a1 = 0, l = 0; for (let i = 0, k = 0; i < n; i++) { const x = d[k]; o[i] = x; const v = 0.5 * (x + l) * dec; l = x; const y = C * v + v1 - C * a1; v1 = v; a1 = y; d[k] = y; if (++k === D) k = 0; } return o;
}
const half = (b) => { filt(b, 'lp', 10500, 0.6, { sr: HI }); const o = new Float32Array(b.length >> 1); for (let i = 0; i < o.length; i++) o[i] = b[i * 2]; return o; };
// Versterker en luidsprekerkast
function amp(b, gain, { low = 110, mid = 5, cab = 4300, bias = 0.15 } = {}) { const o = { sr: HI }; filt(b, 'hp', low, 0.7, o); filt(b, 'pk', 750, 0.7, { db: mid, sr: HI }); drive(b, gain, bias); filt(b, 'hp', 60, 0.7, o); drive(b, 1.6, 0.05); filt(b, 'lp', cab, 0.8, o); filt(b, 'lp', cab * 1.3, 0.6, o); filt(b, 'pk', 125, 1, { db: 4, sr: HI }); filt(b, 'pk', 2500, 1.1, { db: 5, sr: HI }); filt(b, 'pk', 420, 1, { db: -2, sr: HI }); filt(b, 'pk', 1050, 0.8, { db: 4, sr: HI }); return half(b); }
const cache = new Map(), memo = (k, f) => { let v = cache.get(k); if (!v) cache.set(k, (v = f())); return v; };
// powerchord: grondtoon, kwint, octaaf; mute = met de handpalm gedempt
const chord = (n, mute, take) => memo(`c${n}${mute}${take}`, () => { const len = mute ? 0.26 : BAR + 0.1, o = new Float32Array(Math.round(len * HI)), dt = 1 + (take ? 0.0016 : -0.0014); [[0, 1], [7, 0.8], [12, 0.7]].forEach(([i, g], k) => { const s = string(hz(n + i) * dt, len, { dec: mute ? 0.965 : 0.9985, bright: mute ? 0.42 : 0.6, pick: 0.13 + take * 0.05, seed: 1000 + n * 10 + k + take * 77 }); for (let j = 0; j < s.length; j++) o[j] += s[j] * g; }); if (mute) for (let j = 0; j < o.length; j++) o[j] *= Math.exp(-j / (0.09 * HI)); return fadeOut(toPeak(amp(o, mute ? 9 : 11), 0.8), 0.015); });
const bass = (n, len) => memo(`b${n}${len}`, () => { const o = string(hz(n - 12), len, { dec: 0.997, bright: 0.3, pick: 0.22, seed: 40 + n }), c = o.slice(); amp1(c); const lo = half(filt(o, 'lp', 220, 0.7, { sr: HI })); toPeak(lo, 0.8); const hi = half(c); for (let i = 0; i < lo.length; i++) lo[i] = lo[i] * 0.62 + hi[i] * 0.5; return fadeOut(toPeak(lo, 0.8), 0.02); });
const amp1 = (c) => { filt(c, 'hp', 90, 0.7, { sr: HI }); toPeak(c, 1); drive(c, 7, 0.2); filt(c, 'lp', 2600, 0.7, { sr: HI }); };
// zingende sologitaar met vibrato en een lichte uithaal van onderaf
const lead = (n, len) => { const m = Math.round((len + 0.12) * HI), o = new Float32Array(m), f = hz(n + 24); let ph = 0, p2 = 0; for (let i = 0; i < m; i++) { const t = i / HI, vib = 0.0085 * Math.min(1, Math.max(0, t - 0.16) * 5) * Math.sin(TAU * 5.6 * t), b = -0.055 * Math.exp(-t / 0.028), q = f * (1 + vib + b); ph = (ph + q / HI) % 1; p2 = (p2 + (q * 1.0035) / HI) % 1; o[i] = (ph * 2 - 1 + 0.6 * (p2 < 0.42 ? 1 : -0.7)) * Math.min(1, t / 0.006) * (0.72 + 0.28 * Math.exp(-t / 0.25)) * 0.4; } filt(o, 'lp', 2600, 0.8, { sr: HI }); const r = amp(o, 3.2, { low: 200, mid: 6, cab: 3600 }); return fadeOut(toPeak(r, 0.7), 0.1); };
// schone gitaar met tremolo, voor het menu
const clean = (n, len) => memo(`t${n}${len}`, () => { const o = string(hz(n + 12), len, { dec: 0.9988, bright: 0.38, pick: 0.09, seed: 90 + n }); filt(o, 'pk', 1800, 0.8, { db: 5, sr: HI }); filt(o, 'lp', 5200, 0.7, { sr: HI }); const r = half(o); for (let i = 0; i < r.length; i++) r[i] *= 0.72 + 0.28 * Math.sin((TAU * 6.1 * i) / SR); return fadeOut(toPeak(r, 0.7), 0.3); });

// ---- drums ----
const tone = (len, f0, f1, t, dec) => { const o = new Float32Array(Math.round(len * SR)); let ph = 0; for (let i = 0; i < o.length; i++) { const s = i / SR; ph += (TAU * (f1 + (f0 - f1) * Math.exp(-s / t))) / SR; o[i] = Math.sin(ph) * Math.exp(-s / dec); } return o; };
const hiss = (len, seed, type, f, q, dec) => env(filt(noise(Math.round(len * SR), seed), type, f, q), (t) => Math.exp(-t / dec));
const sum = (...l) => { const o = new Float32Array(Math.max(...l.map((x) => x[0].length))); for (const [b, g] of l) for (let i = 0; i < b.length; i++) o[i] += b[i] * g; return o; };
const KIT = {
  k: () => toPeak(drive(sum([tone(0.42, 210, 50, 0.028, 0.11), 1.05], [hiss(0.05, 1, 'bp', 3300, 0.6, 0.006), 1.1]), 1.8), 0.95),
  s: () => toPeak(drive(sum([tone(0.3, 270, 178, 0.02, 0.075), 0.8], [hiss(0.34, 2, 'bp', 2300, 0.35, 0.085), 1.5], [hiss(0.06, 3, 'hp', 4200, 0.7, 0.01), 0.9]), 1.7), 0.9),
  g: () => toPeak(hiss(0.09, 4, 'bp', 2500, 0.5, 0.022), 0.25),
  h: () => toPeak(hiss(0.09, 5, 'hp', 8200, 0.9, 0.018), 0.4), o: () => toPeak(hiss(0.4, 6, 'hp', 6800, 0.8, 0.11), 0.42),
  x: () => toPeak(sum([hiss(1.9, 7, 'hp', 4200, 0.6, 0.48), 1], [hiss(1.9, 8, 'bp', 7600, 2, 0.35), 0.9], [hiss(0.3, 9, 'bp', 2700, 0.8, 0.06), 0.8]), 0.62),
  r: () => toPeak(sum([hiss(0.5, 10, 'bp', 7000, 3, 0.13), 1], [tone(0.4, 5230, 5230, 1, 0.12), 0.12], [tone(0.4, 3910, 3910, 1, 0.1), 0.1]), 0.34),
  1: () => tom(150, 82), 2: () => tom(118, 62), 3: () => tom(92, 47), m: () => toPeak(hiss(0.11, 14, 'bp', 6200, 0.8, 0.03), 0.3),
};
const tom = (a, b) => toPeak(drive(sum([tone(0.65, a * 1.7, b, 0.045, 0.2), 1.2], [hiss(0.1, a, 'bp', 1300, 0.5, 0.013), 0.9]), 1.5), 0.9), hit = (k) => memo('d' + k, KIT[k]), PANS = { h: 0.35, o: 0.35, r: -0.4, x: -0.3, 1: 0.35, 2: 0, 3: -0.35, m: -0.5 };

// ---- mengtafel ----
class Mix {
  constructor(len) { this.n = Math.round(len * SR); this.t = Math.round((len + TAIL) * SR); const b = () => [new Float32Array(this.t), new Float32Array(this.t)]; this.dry = b(); this.gtr = b(); this.room = b(); this.echo = b(); this.kicks = []; }
  put(bus, s, t, g = 1, pan = 0, len = 1e9) { const at = Math.max(0, Math.round(t * SR)), m = Math.min(s.length, this.t - at, Math.round(len * SR)), a = ((pan + 1) * Math.PI) / 4, gl = Math.cos(a) * g * 1.414, gr = Math.sin(a) * g * 1.414, F = 320, [L, R] = bus, cut = m < s.length; for (let i = 0; i < m; i++) { const v = cut && m - i < F ? (s[i] * (m - i)) / F : s[i]; L[at + i] += v * gl; R[at + i] += v * gr; } }
  drums(pat, bars, g = 1, seed = 1) { const r = rng(seed); for (const [k, rows] of Object.entries(pat)) for (let b = 0; b < bars; b++) { const row = rows[b % rows.length]; for (let i = 0; i < 16; i++) { const c = row[i]; if (!c || c === '.') continue; const v = (c === 'x' ? 1 : c === 'o' ? 0.62 : 0.36) * g * (0.93 + r() * 0.12), t = (b * 16 + i) * this.s16 + (r() - 0.5) * 0.004; this.put(this.dry, hit(k), t, v * 0.62, PANS[k] || 0); if (k !== 'k') this.put(this.room, hit(k), t, v * ('sg123'.includes(k) ? 0.5 : 0.12), PANS[k] || 0); else this.kicks.push(Math.max(0, Math.round(t * SR))); } } }
  // galm: vier kammen met twee alpasfilters, kort en donker
  reverb(src, size, fb, g) { src.forEach((b, ch) => { const o = new Float32Array(this.t); for (const d of [1116, 1277, 1422, 1617]) { const D = Math.round(d * size) + ch * 23, l = new Float32Array(D); let z = 0; for (let i = 0, k = 0; i < this.t; i++) { const y = l[k]; z += (y - z) * 0.55; l[k] = b[i] + z * fb; o[i] += y; if (++k === D) k = 0; } } for (const D of [225, 556]) { const l = new Float32Array(D); for (let i = 0, k = 0; i < this.t; i++) { const y = l[k], x = o[i]; o[i] = y - x * 0.5; l[k] = x + y * 0.5; if (++k === D) k = 0; } } const out = this.dry[ch]; for (let i = 0; i < this.t; i++) out[i] += o[i] * g; }); }
  delay(time, fb, g) { const D = Math.round(time * SR), [L, R] = this.echo; for (let i = D; i < this.t; i++) { L[i] += R[i - D] * fb; R[i] += L[i - D] * fb; } for (const c of [0, 1]) { filt(this.echo[c], 'lp', 3400); const o = this.dry[c], e = this.echo[c]; for (let i = 0; i < this.t; i++) o[i] += e[i] * g; } }
  done(gain, duck = 0.35) {
    const G = new Float32Array(this.t).fill(1), dn = Math.round(0.13 * SR); for (const k of this.kicks) for (let i = 0; i < dn && k + i < this.t; i++) G[k + i] = Math.min(G[k + i], 1 - duck * (1 - i / dn)); // de kick duwt gitaren en bas even weg
    return this.dry.map((d, c) => { const g = this.gtr[c]; for (let i = 0; i < this.t; i++) d[i] += g[i] * G[i]; filt(d, 'hp', 28); for (let i = 0; i < this.t; i++) d[i] = Math.tanh(d[i] * gain) * 0.92; return fadeOut(d, 0.35); });
  }
}

// ---- compositie ----
// kleine letter = gedempte aanslag, hoofdletter = open akkoord dat doorklinkt, '-' = stilte
const ROOT = { c: -2, d: 0, e: 1, f: 3, g: 5, a: 6, h: 7, b: 8, o: 10, x: 12 };
const R1 = ['d.ddF..dd.ddG...', 'd.ddF..dE...D...', 'd.ddF..dd.ddG...', 'd.ddF..dA..G.F.E'], R2 = ['D..dD..dD.F.G.F.', 'D..dD..dA...G.E.', 'D..dD..dD.F.G.F.', 'C..cC..cE..eE.E.'];
const CH = ['D..D..D.D..D..D.', 'F..F..F.F..F..F.', 'C..C..C.C..C..C.', 'G..G..G.G..GE...'], CH2 = ['D..D..D.D..D..D.', 'F..F..F.F..F..F.', 'A..A..A.A..A..A.', 'G..G..G.E..E..E.'];
const FIN = ['DdddDdddFfffFfff', 'CcccCcccGgggGgEE', 'DdddDdddFfffFfff', 'AaaaAaaaGgggEeee'], OPEN = ['D...............', 'F.......E.......', 'D...............', 'C.......E.......'];
const MEL = [[7, 6], [5, 2], [3, 4], [0, 4], [3, 6], [5, 2], [7, 8], [10, 6], [7, 2], [5, 4], [3, 4], [5, 12], [1, 4], [7, 6], [10, 2], [12, 8], [15, 6], [12, 2], [10, 4], [7, 4], [6, 8], [10, 8], [8, 8], [5, 8]];
const DR = {
  a: { k: ['x..x..x.x.x..x..'], s: ['....x.......x..o', '....x..g....x...'], h: ['x.o.x.o.x.o.x.o.'], x: ['x...............', '................', '................', '................'] },
  b: { k: ['x..x..x.x..x..x.', 'x..x..x.x.x.x...'], s: ['....x.......x...', '....x.......x.oo'], r: ['x.x.x.x.x.x.x.x.'], x: ['x...............', '................'] },
  c: { 3: ['x..x..x.....x...', 'x..x..x...x.....'], 2: ['..........x.....', '........x.....x.'], 1: ['..............xo', '............x.oo'], k: ['x.......x.......'], m: ['..x...x...x...x.'] },
  f: { k: ['x..xx..xx..xx..x', 'x..xx..xx.x.x.x.'], s: ['..x...x...x...x.', '..x...x...x.x.xx'], o: ['x...x...x...x...'], x: ['x...............', 'x...............'] },
};
const FILL = { s: ['x.oox.oo........'], 1: ['........xo......'], 2: ['..........xo....'], 3: ['............x.x.'], k: ['x...x...x...x...'] };
function riff(M, rows, bars, g, { bassOnly = false, gb = 0.5 } = {}) {
  for (let b = 0; b < bars; b++) { const row = rows[b % rows.length]; for (let i = 0; i < 16; i++) { const c = row[i]; if (c === '.' || c === '-') continue; const n = ROOT[c.toLowerCase()], open = c !== c.toLowerCase(), t = (b * 16 + i) * M.s16; let l = 1; while (i + l < 16 && row[i + l] === '.') l++; const len = l * M.s16; if (!bassOnly) for (const k of [0, 1]) M.put(M.gtr, chord(n, open ? 0 : 1, k), t + (k ? 0.007 : 0), g, k ? 0.82 : -0.82, open ? len - 0.012 : 0.26); M.put(M.gtr, bass(n, BAR), t, gb * (open ? 1 : 0.85), 0, Math.min(len, open ? 9 : 0.15)); } }
}
function melody(M, notes, g, up = 0, start = 0) { let i = start; for (const [n, l] of notes) { if (n !== null) { const s = lead(n + up, l * M.s16 * 0.96), t = i * M.s16; M.put(M.dry, s, t, g, 0.12); M.put(M.echo, s, t, g * 0.5, -0.4); M.put(M.room, s, t, g * 0.25, 0); } i += l; } }
const riser = (M, t, len, g) => { const o = noise(Math.round(len * SR), 77); sweep(o, (s) => 300 + 4200 * (s / len) ** 2, 0.5, 'bp'); env(o, (s) => (s / len) ** 2); M.put(M.dry, toPeak(o, 0.7), t, g); };
const song = (bars, bpm = BPM) => { const M = new Mix((bars * 240) / bpm); M.s16 = 15 / bpm; return M; };

// Deel -> { bars, make }. De volgorde kiest audio.js tijdens de race.
export const PARTS = {
  menu: { len: (8 * 240) / 92, make() { // rustig en dreigend: tremologitaar, trommels in de verte
    const M = song(8, 92), arp = [[0, 7, 12, 15], [0, 7, 12, 13], [3, 10, 15, 19], [-2, 5, 10, 13]];
    for (let b = 0; b < 8; b++) { const c = arp[b % 4], ord = b & 1 ? [0, 2, 1, 3, 2, 1] : [0, 1, 2, 3, 2, 1]; ord.forEach((k, i) => { const s = clean(c[k], 2.6), t = (b * 16 + [0, 3, 6, 8, 11, 14][i]) * M.s16; M.put(M.dry, s, t, 0.34 - i * 0.02, k % 2 ? 0.4 : -0.35); M.put(M.room, s, t, 0.2); M.put(M.echo, s, t, 0.12, 0.3); }); M.put(M.gtr, bass(Math.min(3, c[0]), BAR * 1.52), b * 16 * M.s16, 0.42); if (b % 4 === 3) M.put(M.gtr, bass(1, BAR), (b * 16 + 10) * M.s16, 0.32); }
    M.drums({ 3: ['x.....x.........', 'x.....x...o.....'], 2: ['................', '............o.o.'], m: ['....o.......o...'] }, 8, 0.55, 5); melody(M, [[null, 64], [12, 10], [10, 2], [7, 4], [8, 6], [7, 10], [3, 6], [5, 2], [7, 8], [1, 16]], 0.15); M.delay(M.s16 * 3, 0.42, 0.8); M.reverb(M.room, 1.5, 0.84, 0.16); return M.done(1.15, 0); } },
  // precies zo lang als het aftellen: de eerste tel van het couplet valt op "Gaan"
  opbouw: { len: 2 * BAR, make() { const M = song(2); riff(M, R1, 2, 0, { bassOnly: true, gb: 0.6 }); riff(M, ['D...............', 'F.......G...E...'], 2, 0.3, { gb: 0 }); M.drums({ k: ['x...x...x...x...'], h: ['..x...x...x...x.'], s: ['................', 'x.x.x.x.xxxxxxxx'] }, 2, 0.8); riser(M, 0.1, 2 * BAR - 0.1, 0.45); return end(M, 1.1); } },
  couplet: { len: 8 * BAR, make() { const M = song(8); riff(M, R1, 8, 0.46); body(M, DR.a, 8); return end(M, 1.15); } },
  couplet2: { len: 8 * BAR, make() { const M = song(8); riff(M, R2, 8, 0.46); body(M, DR.b, 8); for (const b of [3, 7]) melody(M, [[12, 3], [13, 3], [12, 2], [7, 8]], 0.16, 0, b * 16); return end(M, 1.15); } },
  refrein: { len: 8 * BAR, make() { const M = song(8); riff(M, [...CH, ...CH2], 8, 0.42); body(M, DR.b, 8); melody(M, MEL, 0.27); return end(M, 1.15); } },
  tussen: { len: 8 * BAR, make() { const M = song(8); riff(M, R1, 8, 0, { bassOnly: true, gb: 0.62 }); riff(M, OPEN, 8, 0.27, { gb: 0 }); M.drums(DR.c, 8, 0.95); melody(M, [[null, 8], [12, 2], [13, 2], [12, 4], [null, 8], [7, 8], [null, 8], [12, 2], [15, 2], [13, 4], [12, 24], [null, 8], [12, 2], [13, 2], [12, 4], [10, 8], [7, 8], [6, 8], [5, 8], [1, 8], [0, 8]], 0.2); riser(M, 6 * BAR, 2 * BAR, 0.45); return end(M, 1.15); } },
  // laatste ronde: dubbel tempo in de drums, solo een octaaf hoger
  finale: { len: 8 * BAR, make() { const M = song(8); riff(M, FIN, 8, 0.45); body(M, DR.f, 8); melody(M, MEL, 0.22, 12); return end(M, 1.2); } },
  winst: { len: 3.2, make() { const M = song(2); riff(M, ['D.D.F.F.G.G.h.h.', 'X...............'], 2, 0.36); M.drums({ k: ['x.x.x.x.x.x.x.x.', 'x...............'], s: ['....x...x.x.xxxx', 'x...............'], x: ['x...............', 'x...............'] }, 2); melody(M, [[7, 4], [10, 4], [12, 4], [16, 4], [19, 14]], 0.26); return end(M, 1.15); } },
  verlies: { len: 3.2, make() { const M = song(2); riff(M, ['D...C...', 'E.......D.......'].map((r) => r.padEnd(16, '.')), 2, 0.34); M.drums({ k: ['x.......x.......', 'x.......x.......'], 3: ['x...x...x...x...', 'x.....x.x.......'], x: ['x...............', '........x.......'] }, 2); return end(M, 1.1); } },
};
function body(M, pat, bars) { M.drums(pat, bars - 1); const o = {}; for (const [k, v] of Object.entries(FILL)) o[k] = [...Array(bars - 1).fill('................'), v[0]]; M.drums(o, bars, 0.95, 9); }
function end(M, g) { M.delay(S16 * 3, 0.36, 0.7); M.reverb(M.room, 0.8, 0.7, 0.13); return M.done(g); }
export const clearCache = () => cache.clear();
