// Klanken voor motoren, ondergrond en klappen. Alles wordt hier uitgerekend, er zijn geen geluidsbestanden.
// Geen Web Audio, zodat dit in een worker en in Node-tests draait.
import { rng, clamp, smooth } from './noise.js';

export const SR = 32000;
const TAU = Math.PI * 2;

// ---- bouwstenen (ook gebruikt door music.js) ----
export const noise = (n, seed) => { const r = rng(seed), b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = r() * 2 - 1; return b; };
// Tweedegraads filter, in place. passes = 2 laat het filter eerst een rondje inlopen: een lus sluit dan naadloos aan.
export function filt(b, type, f, q = 0.707, { db = 0, passes = 1, sr = SR } = {}) {
  const w = (TAU * Math.min(f, sr * 0.47)) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40); let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else { b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; let z1 = 0, z2 = 0;
  for (let p = passes; p--; ) for (let i = 0; i < b.length; i++) { const x = b[i], y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; if (!p) b[i] = y; }
  return b;
}
// Laagdoorlaat met verlopende frequentie f(t), voor explosies en plonzen
export function sweep(b, f, damp = 0.9, mode = 'lp') { let lo = 0, bp = 0, g = 0; for (let i = 0; i < b.length; i++) { if (!(i & 15)) g = 2 * Math.sin(Math.PI * Math.min(0.16, f(i / SR) / SR)); lo += g * bp; const hi = b[i] - lo - damp * bp; bp += g * hi; b[i] = mode === 'lp' ? lo : mode === 'bp' ? bp : hi; } return b; }
export const env = (b, f) => { for (let i = 0; i < b.length; i++) b[i] *= f(i / SR); return b; };
export const mix = (a, b, g = 1, at = 0) => { const o = Math.round(at * SR), n = Math.min(b.length, a.length - o); for (let i = 0; i < n; i++) a[i + o] += b[i] * g; return a; };
export const drive = (b, g, bias = 0) => { const z = Math.tanh(bias); for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * g + bias) - z; return b; };
export const peak = (b) => { let m = 0; for (const v of b) if (Math.abs(v) > m) m = Math.abs(v); return m; };
export const rms = (b) => { let s = 0; for (const v of b) s += v * v; return Math.sqrt(s / b.length); };
const scale = (b, g) => { for (let i = 0; i < b.length; i++) b[i] *= g; return b; };
export const toPeak = (b, p = 0.9) => scale(b, p / (peak(b) || 1));
const toRms = (b, r) => { scale(b, r / (rms(b) || 1)); const p = peak(b); return p > 0.98 ? drive(b, 1) : b; };
export const fadeOut = (b, t = 0.02) => { const n = Math.min(b.length, (t * SR) | 0); for (let i = 0; i < n; i++) b[b.length - 1 - i] *= i / n; return b; };
const buf = (t) => new Float32Array(Math.round(t * SR));
// Som van uitdovende trillingen: plaatstaal, velgen, glas
function modal(len, seed, { n = 24, lo = 180, hi = 6000, dec = 0.35, tilt = 0.6 }) {
  const r = rng(seed), o = buf(len);
  for (let k = 0; k < n; k++) { const f = lo * (hi / lo) ** r(), d = dec * (lo / f) ** 0.45 * (0.5 + r()), a = (lo / f) ** tilt * (0.4 + r()), w = (TAU * f) / SR, ph = r() * TAU, m = Math.min(o.length, (d * 7 * SR) | 0), c2 = 2 * Math.cos(w), k1 = Math.exp(-1 / (d * SR)); let s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w), e = a; for (let i = 0; i < m; i++) { const s = c2 * s1 - s2; s2 = s1; s1 = s; o[i] += s * e; e *= k1; } }
  return o;
}
const boomSine = (len, f0, f1, t, dec) => { const o = buf(len); let ph = 0; for (let i = 0; i < o.length; i++) { const s = i / SR; ph += (TAU * (f1 + (f0 - f1) * Math.exp(-s / t))) / SR; o[i] = Math.sin(ph) * Math.exp(-s / dec); } return o; };

// ---- motoren ----
// Per arbeidsslag een drukpuls de uitlaat in; de pijp en demper geven de klank. Elk type heeft zijn eigen ontsteking.
// whine = compressor of turbo die meezingt, diesel = traag schakelen en afblazen.
// rpm = toerentallen waarop een lus is gemaakt; tussenliggende toeren ontstaan door afspeelsnelheid en overvloeien.
export const ENGINES = {
  // tweetakt-tweecilinder: schel, elke omwenteling een slag per cilinder
  motor: { mid: 2900, rpm: [2900, 5600, 9400], idle: 1700, red: 10400, tops: [11, 19.5, 29, 39, 63], fire: [0, 1, 2, 3], amp: [1, 0.62, 0.95, 0.66], bank: [0, 1, 0, 1], pipe: [0.0029, 0.0034], fb: 0.58, tau: 0.0010, body: [[260, 1.2, 5], [840, 1.6, 7], [2000, 1.8, 7], [3900, 1.4, 4]], lp: 8200, rasp: 0.6, clat: 0.14 },
  // boxer-viercilinder met ongelijke pijpen: rauw en hoog
  buggy: { rpm: [2300, 4400, 7300], idle: 1250, red: 8000, tops: [10.5, 18.5, 27.5, 38, 62], fire: [0, 1, 2, 3], amp: [1, 0.72, 0.92, 0.62], bank: [0, 1, 1, 0], pipe: [0.0043, 0.0054], fb: 0.5, tau: 0.0016, body: [[190, 1.1, 7], [620, 1.4, 6], [1500, 1.6, 7], [3100, 1.4, 4]], lp: 7200, rasp: 0.5, clat: 0.10 },
  // V8 met kruiskruk: links-rechts-rechts-links geeft de roffel
  pickup: { rpm: [1500, 3100, 5400], idle: 820, red: 6200, tops: [12, 21, 31, 42, 64], fire: [0, 1, 2, 3, 4, 5, 6, 7], amp: [1, 0.8, 0.95, 0.72, 0.9, 1, 0.68, 0.86], bank: [0, 1, 1, 0, 1, 0, 0, 1], pipe: [0.0071, 0.0084], fb: 0.6, tau: 0.0026, body: [[95, 1.2, 7], [260, 1.3, 6], [780, 1.5, 6], [2100, 1.5, 4]], lp: 5600, rasp: 0.38, clat: 0.05 },
  // grote zescilinder diesel: laag, met harde tik per verbranding
  kolos: { diesel: true, whine: 0.12, mid: 1500, tick: 2300, air: 700, rpm: [850, 1500, 2350], idle: 560, red: 2700, tops: [7, 13, 20, 29, 58], fire: [0, 1, 2, 3, 4, 5], amp: [1, 0.86, 0.94, 0.82, 0.97, 0.88], bank: [0, 0, 0, 1, 1, 1], pipe: [0.0105, 0.0112], fb: 0.52, tau: 0.0042, body: [[72, 1.2, 8], [165, 1.3, 7], [430, 1.4, 6], [1300, 1.5, 5]], lp: 4300, rasp: 0.42, clat: 0.5 },
  // V-twin met ongelijke slagen: droog, ploffend en nijdig
  quad: { mid: 2600, rpm: [2100, 4300, 7400], idle: 1350, red: 8200, tops: [10.5, 18.5, 28, 38.5, 62], fire: [0, 0.75], amp: [1, 0.84], bank: [0, 1], pipe: [0.0047, 0.0051], fb: 0.55, tau: 0.0018, body: [[165, 1.2, 7], [540, 1.5, 7], [1350, 1.7, 7], [2900, 1.4, 4]], lp: 7000, rasp: 0.55, clat: 0.16 },
  // V8 met vlakke krukas: links en rechts om en om, dus een strakke, hoge gil
  super: { mid: 2600, rpm: [2300, 4700, 8000], idle: 1100, red: 8900, tops: [13, 22.5, 33, 45, 66], fire: [0, 1, 2, 3, 4, 5, 6, 7], amp: [1, 0.9, 0.96, 0.88, 0.98, 0.9, 0.94, 0.86], bank: [0, 1, 0, 1, 0, 1, 0, 1], pipe: [0.0037, 0.0041], fb: 0.62, tau: 0.0013, body: [[210, 1.1, 5], [700, 1.5, 7], [1750, 1.8, 8], [3500, 1.5, 5]], lp: 8000, rasp: 0.34, clat: 0.04 },
  // grote V8 met compressor en open pijpen: laag gebrul met gefluit erboven
  monster: { whine: 0.16, mid: 1900, air: 800, rpm: [1200, 2600, 4600], idle: 700, red: 5300, tops: [8.5, 16, 25, 35, 58], fire: [0, 1, 2, 3, 4, 5, 6, 7], amp: [1, 0.74, 0.96, 0.66, 0.92, 1, 0.62, 0.88], bank: [0, 1, 1, 0, 1, 0, 0, 1], pipe: [0.0062, 0.0068], fb: 0.5, tau: 0.0034, body: [[78, 1.2, 8], [205, 1.3, 7], [600, 1.4, 6], [1700, 1.5, 5]], lp: 5200, rasp: 0.62, clat: 0.08 },
};
export function engineLoop(type, rpm, load, seed = 1) {
  const E = ENGINES[type], r = rng(seed + rpm), nc = E.fire.length, cyc = (120 / rpm) * SR, K = Math.max(6, Math.round((1.5 * SR) / cyc)), n = Math.round(cyc * K), per = n / K, out = new Float32Array(n), hiss = noise(n, seed + 7), clat = new Float32Array(n);
  const tau = E.tau * (load ? 1 : 1.5) * SR, on = load ? 1 : 0.42;
  for (const bk of [0, 1]) {
    const x = new Float32Array(n), L = Math.round(tau * 7), at = Math.max(4, tau * (load ? 0.10 : 0.3));
    for (let c = 0; c < K; c++) for (let j = 0; j < nc; j++) if (E.bank[j] === bk) {
      const miss = !load && r() < 0.12 ? 0.35 : 1, a = E.amp[j] * (1 + (r() - 0.5) * (load ? 0.22 : 0.5)) * miss, s = Math.round((c + (E.fire[j] / nc)) * per + (r() - 0.5) * per * 0.006);
      for (let i = 0; i < L; i++) { const e = (1 - Math.exp(-i / at)) * Math.exp(-i / tau), p = (s + i + n) % n; x[p] += a * on * e * (1 - (0.5 * i) / tau) * (1 + E.rasp * (load ? 1.3 : 0.7) * hiss[p]); }
      if (E.clat) for (let i = 0, m = 0.004 * SR; i < m; i++) clat[(s + i + n) % n] += hiss[(s + i * 3 + n) % n] * Math.exp(-i / (0.0009 * SR)) * a;
    }
    // uitlaatpijp: golf kaatst om van het open eind, met verlies in het hoog
    const D = Math.round(E.pipe[bk] * SR), y = new Float32Array(n); let z = 0; for (let p = 0; p < 3; p++) for (let i = 0; i < n; i++) { z += (y[(i - D + n) % n] - z) * 0.55; y[i] = x[i] - E.fb * z; } mix(out, y);
  }
  let dc = 0; for (const v of out) dc += v / n; for (let i = 0; i < n; i++) out[i] -= dc;
  filt(out, 'hp', 38, 0.7, { passes: 2 }); for (const [f, q, db] of E.body) filt(out, 'pk', f, q, { db: load ? db : db * 0.6, passes: 2 }); toRms(out, 0.3); drive(out, load ? 3.0 : 1.6, load ? 0.22 : 0.10);
  filt(out, 'pk', E.mid ?? 2300, 0.6, { db: load ? 9 : 5, passes: 2 }); filt(out, 'pk', 900, 0.7, { db: load ? 4 : 2, passes: 2 }); // aanwezigheid, anders blijft er op een telefoonspeaker niets over
  filt(clat, 'bp', E.tick ?? 4200, 0.9, { passes: 2 }); mix(out, toPeak(clat, 0.9), E.clat * (load ? 0.8 : 0.55));
  // inlaatruis hoort bij gas geven
  if (load) { const s = filt(noise(n, seed + 3), 'bp', E.air ?? 1100, 0.7, { passes: 2 }); for (let i = 0; i < n; i++) s[i] *= 0.6 + 0.4 * Math.sin((TAU * i * nc) / (per * 2)); mix(out, s, 0.16); }
  filt(out, 'lp', load ? E.lp : E.lp * 0.42, 0.7, { passes: 2 }); filt(out, 'hp', 30, 0.7, { passes: 2 }); return toRms(out, 0.24);
}

// ---- lussen: ondergrond, wind, boost ----
// losse korrels: steentjes tegen de bodemplaat, spatten, geknetter. Loopt rond over het eind van de lus heen.
function grains(o, seed, rate, { lo, hi, dMin, dMax, pow = 3, chirp = 0, noisy = 0 }) {
  const r = rng(seed), n = o.length, N = Math.round((rate * n) / SR);
  for (let k = 0; k < N; k++) { const s = (r() * n) | 0, f = lo * (hi / lo) ** r(), d = (dMin + r() * (dMax - dMin)) * SR, a = r() ** pow, L = (d * 6) | 0; let ph = r() * TAU; for (let i = 0; i < L; i++) { ph += (TAU * f * (1 + (chirp * i) / L)) / SR; const v = Math.exp(-i / d) * Math.min(1, i / 6) * a; o[(s + i) % n] += v * (Math.sin(ph) * (1 - noisy) + (r() * 2 - 1) * noisy); } }
  return o;
}
const P2 = { passes: 2 };
const lfo = (b, parts) => { const n = b.length; for (let i = 0; i < n; i++) { let m = 1; for (const [k, a, p] of parts) m += a * Math.sin((TAU * k * i) / n + p); b[i] *= Math.max(0.05, m); } return b; };
export const LOOPS = {
  grind() { const o = grains(buf(2.7), 11, 420, { lo: 700, hi: 4200, dMin: 0.0008, dMax: 0.005, pow: 5, noisy: 0.5 }); mix(o, lfo(filt(noise(o.length, 12), 'bp', 1500, 0.5, P2), [[23, 0.3, 0], [37, 0.25, 2], [61, 0.2, 4]]), 0.35); const low = lfo(filt(noise(o.length, 13), 'lp', 130, 0.9, P2), [[17, 0.4, 1], [29, 0.4, 3]]); mix(o, low, 2.6); return toRms(o, 0.2); },
  wind() { const o = lfo(filt(noise(buf(3.4).length, 21), 'bp', 420, 0.55, P2), [[2, 0.25, 0], [5, 0.2, 1], [11, 0.15, 2]]); mix(o, lfo(filt(noise(o.length, 22), 'bp', 1700, 0.8, P2), [[3, 0.4, 2], [7, 0.3, 0]]), 0.35); mix(o, lfo(filt(noise(o.length, 23), 'lp', 90, 0.8, P2), [[41, 0.6, 0], [67, 0.4, 1]]), 1.4); return toRms(o, 0.2); },
  modder() { const o = grains(buf(2.3), 31, 130, { lo: 160, hi: 720, dMin: 0.006, dMax: 0.028, pow: 2, chirp: 1.1 }); grains(o, 32, 260, { lo: 500, hi: 1500, dMin: 0.002, dMax: 0.008, pow: 3, noisy: 0.8 }); mix(o, lfo(filt(noise(o.length, 33), 'bp', 480, 0.7, P2), [[19, 0.5, 0], [31, 0.5, 2]]), 1.1); return toRms(o, 0.2); },
  water() { const o = lfo(filt(noise(buf(2.5).length, 41), 'bp', 2600, 0.45, P2), [[9, 0.3, 0], [22, 0.3, 2]]); grains(o, 42, 240, { lo: 500, hi: 2400, dMin: 0.003, dMax: 0.012, pow: 2.5, chirp: 0.8 }); mix(o, filt(noise(o.length, 43), 'bp', 380, 0.6, P2), 0.8); return toRms(o, 0.2); },
  schuif() { const o = lfo(filt(noise(buf(1.9).length, 51), 'bp', 820, 1.1, P2), [[67, 0.35, 0], [89, 0.35, 2], [121, 0.25, 4]]); mix(o, lfo(filt(noise(o.length, 52), 'bp', 2300, 0.8, P2), [[43, 0.5, 1], [101, 0.4, 3]]), 0.6); grains(o, 53, 500, { lo: 1200, hi: 5200, dMin: 0.0007, dMax: 0.003, pow: 4, noisy: 0.6 }); return toRms(o, 0.2); },
  boost() { const o = drive(toRms(lfo(filt(noise(buf(2.1).length, 61), 'lp', 420, 1.1, P2), [[181, 0.35, 0], [197, 0.3, 1], [13, 0.12, 2]]), 0.35), 2.4); mix(o, lfo(filt(noise(o.length, 62), 'bp', 1900, 0.8, P2), [[189, 0.4, 2]]), 0.9); mix(o, filt(noise(o.length, 63), 'bp', 5200, 0.9, P2), 0.35); return toRms(o, 0.24); },
  schraap() { const o = lfo(noise(buf(1.7).length, 71), [[53, 0.6, 0], [71, 0.6, 1], [113, 0.4, 2]]), d = new Float32Array(o.length); for (const [f, g] of [[410, 1], [930, 0.9], [1470, 0.8], [2240, 0.7], [3310, 0.5], [4720, 0.35]]) mix(d, filt(o.slice(), 'bp', f, 14, P2), g * 4); mix(d, o, 0.12); return toRms(d, 0.2); },
  vuur() { const o = lfo(filt(noise(buf(2.9).length, 81), 'lp', 260, 0.7, P2), [[7, 0.4, 0], [19, 0.4, 1], [33, 0.3, 2]]); scale(o, 1.6); grains(o, 82, 34, { lo: 900, hi: 5000, dMin: 0.0006, dMax: 0.004, pow: 1.6, noisy: 0.7 }); return toRms(o, 0.17); },
  // oerwoud: krekels als zoemende hoge band, daarboven losse vogelroepen en kikkers
  oerwoud() {
    const o = lfo(filt(noise(buf(8).length, 95), 'bp', 5200, 5, P2), [[96, 0.45, 0], [120, 0.35, 2], [3, 0.25, 1]]), r = rng(96), n = o.length; toRms(o, 0.05); mix(o, toRms(lfo(filt(noise(n, 97), 'bp', 3300, 9, P2), [[232, 0.7, 1], [5, 0.5, 3]]), 0.03), 1); mix(o, toRms(filt(noise(n, 98), 'bp', 700, 0.5, P2), 0.02), 1);
    const call = (t, len, f, v) => { const s = (t * SR) | 0, m = (len * SR) | 0; let ph = 0; for (let i = 0; i < m; i++) { const k = i / m; ph += (TAU * f(k)) / SR; o[(s + i) % n] += Math.sin(ph) * Math.sin(Math.PI * k) ** 0.8 * v; } };
    for (let i = 0; i < 9; i++) { const t = r() * 8, f = 1500 + r() * 2200, c = 2 + ((r() * 4) | 0), up = r() < 0.5 ? 1 : -1, v = 0.05 + r() * 0.09; for (let k = 0; k < c; k++) call(t + k * 0.16, 0.12, (x) => f * (1 + up * 0.22 * x + 0.03 * Math.sin(x * 40)), v); }
    for (let i = 0; i < 2; i++) { const t = 1 + i * 4 + r(); call(t, 0.5, (x) => 620 + 420 * Math.sin(Math.PI * x), 0.10); call(t + 0.6, 0.35, (x) => 900 - 350 * x, 0.08); } // langgerekte roep in de verte
    for (let i = 0; i < 7; i++) { const t = r() * 8; for (let k = 0; k < 4; k++) call(t + k * 0.07, 0.05, () => 330, 0.06); }
    return toRms(o, 0.1);
  },
  // menigte: tientallen stemmen die door elkaar roepen, met af en toe een fluit
  publiek() {
    const o = buf(6), r = rng(131), n = o.length; let sum; for (let k = 0; k < 46; k++) { const s = (r() * n) | 0, len = (0.5 + r() * 1.3) * SR, f0 = (r() < 0.4 ? 210 : 125) * (0.85 + r() * 0.6), a = 0.5 + r() * 0.6, bend = 0.1 + r() * 0.25; let ph = r(); const v = new Float32Array(n); for (let i = 0; i < len; i++) { const t = i / len; ph += (f0 * (1 + bend * Math.sin(Math.PI * t) + 0.012 * Math.sin(i * 0.0011 + k))) / SR; v[(s + i) % n] = ((ph % 1) * 2 - 1) * Math.sin(Math.PI * t) ** 0.7 * a; } if (!(k % 8)) sum = new Float32Array(n); mix(sum, v); if (k % 8 === 7 || k === 45) { const g = 0.85 + r() * 0.35; for (const [f, w] of [[720 * g, 1], [1180 * g, 0.7], [2650 * g, 0.3]]) mix(o, filt(sum.slice(), 'bp', f, 5, P2), w); } }
    toRms(o, 0.14); mix(o, toRms(lfo(filt(noise(n, 132), 'bp', 1250, 0.6, P2), [[5, 0.3, 0], [13, 0.25, 2], [29, 0.2, 1]]), 0.08)); for (let k = 0; k < 4; k++) { const s = (r() * n) | 0, len = (0.25 + r() * 0.3) * SR, f = 1900 + r() * 900; let ph = 0; for (let i = 0; i < len; i++) { const t = i / len; ph += (TAU * f * (1 + 0.25 * Math.sin(Math.PI * t))) / SR; o[(s + i) % n] += Math.sin(ph) * Math.sin(Math.PI * t) * 0.09; } } return toRms(o, 0.16);
  },
  // regen: een zacht ruisend bed met losse tikken op plaatwerk en plassen
  regen() { const o = lfo(filt(noise(buf(3.7).length, 161), 'bp', 3400, 0.45, P2), [[3, 0.12, 0], [8, 0.1, 2]]); mix(o, filt(noise(o.length, 162), 'bp', 900, 0.5, P2), 0.5); grains(o, 163, 320, { lo: 900, hi: 4800, dMin: 0.0008, dMax: 0.004, pow: 3.5, chirp: 0.5, noisy: 0.3 }); return toRms(o, 0.16); },
  // branding: diep gerommel van de brekende golf met bruisend schuim erboven
  branding() { const o = lfo(filt(noise(buf(5.3).length, 171), 'bp', 620, 0.4, P2), [[2, 0.18, 0], [5, 0.12, 2]]); mix(o, lfo(filt(noise(o.length, 172), 'lp', 150, 0.7, P2), [[3, 0.3, 1], [7, 0.2, 0]]), 1.5); mix(o, lfo(filt(noise(o.length, 173), 'bp', 4200, 0.5, P2), [[4, 0.35, 1], [9, 0.25, 3]]), 0.55); return toRms(o, 0.2); },
  // rotorbladen: elke slag een doffe klap, met de turbine erboven
  rotor() { const beats = 26, o = buf(2), n = o.length, z = noise(n, 141), per = n / beats; for (let k = 0; k < beats; k++) for (let i = 0; i < per; i++) { const t = i / SR, p = (Math.round(k * per) + i) % n; o[p] += Math.sin(TAU * (62 + 90 * Math.exp(-t / 0.012)) * t) * Math.exp(-t / 0.03) + z[p] * 0.5 * Math.exp(-t / 0.018); } filt(o, 'pk', 420, 0.8, { db: 7, passes: 2 }); mix(o, toRms(filt(noise(n, 142), 'bp', 2100, 6, P2), 0.05)); filt(o, 'hp', 35, 0.7, P2); return toRms(o, 0.2); },
  // fluit van de turbo: een toon met wat lucht, de toonhoogte volgt de afspeelsnelheid
  turbo() { const n = buf(1).length, o = filt(noise(n, 91), 'bp', 3000, 9, P2); toRms(o, 0.05); for (let i = 0; i < n; i++) o[i] += 0.2 * Math.sin((TAU * 3000 * i) / SR) + 0.05 * Math.sin((TAU * 4500 * i) / SR + 0.4 * Math.sin((TAU * 7 * i) / SR)); return o; },
};

// ---- losse klanken ----
const hitNoise = (len, seed, f, q, dec) => env(filt(noise(buf(len).length, seed), 'bp', f, q), (t) => Math.exp(-t / dec));
const metal = (s, len, big) => { const r = rng(s * 7 + 1), o = buf(len); for (let k = 0, t = 0; k < 2 + big * 4; k++) { mix(o, modal(len - t, s * 31 + k, { n: 20, lo: big ? 130 : 260, hi: 5600, dec: 0.10 + big * 0.12, tilt: 0.45 }), (0.9 - k * 0.09) * 0.25, t); mix(o, hitNoise(0.25, s * 17 + k, 1700 + r() * 1500, 0.5, 0.03 + big * 0.03), 1.4 - k * 0.12, t); t += 0.012 + r() * 0.07 * (1 + big); } mix(o, boomSine(Math.min(len, 0.5), 150 - big * 40, 48, 0.04, 0.07 + big * 0.07), 0.9 + big * 0.5); return fadeOut(toPeak(drive(o, 1.5), 0.92), 0.06); };
const explosion = (s, len, size) => { const o = noise(buf(len).length, 200 + s), r = rng(s); sweep(o, (t) => 55 + 5200 * Math.exp(-t / (0.10 * size)) + 500 * Math.exp(-t / (0.55 * size)), 0.8); env(o, (t) => Math.min(1, t / 0.002) * (Math.exp(-t / (0.22 * size)) * 1.3 + 0.55 * Math.exp(-t / (0.75 * size)))); toPeak(o, 1.5); mix(o, boomSine(len, 96, 36, 0.12, 0.28 * size), 0.9);
  // apart vervormd middengebied: dat hoor je ook zonder subwoofer
  const mid = sweep(noise(o.length, 250 + s), (t) => 420 + 2600 * Math.exp(-t / (0.16 * size)), 0.7, 'bp'); env(mid, (t) => Math.min(1, t / 0.003) * (Math.exp(-t / (0.16 * size)) + 0.3 * Math.exp(-t / (0.6 * size)))); drive(toPeak(mid, 2.2), 1.5); drive(o, 1.6); mix(o, mid, 0.75); mix(o, hitNoise(0.12, 300 + s, 3400, 0.4, 0.012), 2.2); drive(o, 0.9);
  const cr = buf(len); for (let k = 0; k < 60 * size; k++) { const t = 0.12 + r() ** 1.6 * (len - 0.5); mix(cr, hitNoise(0.05, 400 + s * 90 + k, 900 + r() * 3800, 1.5, 0.004 + r() * 0.008), (1 - t / len) * 0.7 * r(), t); } mix(o, cr, 0.7); return fadeOut(toPeak(o, 0.95), 0.3); };
export const SHOTS = {
  knal0: () => explosion(1, 2.6, 1.15), knal1: () => explosion(2, 2.8, 1.3), knalklein: () => explosion(5, 1.8, 0.7),
  klap0: () => metal(1, 1.0, 1), klap1: () => metal(2, 1.1, 1), klap2: () => metal(3, 1.0, 1), tik0: () => metal(4, 0.4, 0), tik1: () => metal(5, 0.42, 0), tik2: () => metal(6, 0.4, 0),
  // plaatwerk en wielen die nog neerkletteren
  kletter0: () => clatter(1), kletter1: () => clatter(2), kletter2: () => clatter(3),
  glas: () => { const o = buf(0.9), r = rng(77); for (let k = 0; k < 26; k++) { const t = r() ** 2 * 0.5; mix(o, modal(0.3, 700 + k, { n: 4, lo: 2600, hi: 11000, dec: 0.03, tilt: 0.1 }), 0.25 * (1 - t), t); } mix(o, hitNoise(0.2, 78, 5200, 0.5, 0.03), 0.9); return fadeOut(toPeak(o, 0.8)); },
  // vallend gesteente: lang gerommel, een zware klap van een blok, en brekend hout
  rommel: () => { const o = buf(3.2), r = rng(151), low = env(filt(noise(o.length, 152), 'lp', 150, 0.9), (t) => Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 1.2) / 0.7)); mix(o, toPeak(low, 0.8)); for (let k = 0; k < 46; k++) { const t = 0.1 + r() * 2.5; mix(o, hitNoise(0.18, 153 + k, 260 + r() * 1300, 0.7, 0.012 + r() * 0.03), (0.4 + r()) * (1 - t / 3.2), t); } return fadeOut(toPeak(drive(o, 1.4), 0.92), 0.4); },
  steen0: () => boulder(1), steen1: () => boulder(2), hout0: () => timber(1), hout1: () => timber(2),
  donder0: () => thunder(1), donder1: () => thunder(2),
  land0: () => landing(1), land1: () => landing(2),
  wolk: () => { const o = noise(buf(1.9).length, 611); sweep(o, (t) => 260 + 1900 * Math.exp(-(((t - 0.42) / 0.36) ** 2)), 0.7); env(o, (t) => smooth(0, 0.34, t) * Math.exp(-Math.max(0, t - 0.42) / 0.42) * smooth(1.9, 1.5, t)); return toPeak(o, 0.8); }, // door een wolk: een zachte, brede zucht
  plons: () => { const o = noise(buf(1.2).length, 501); sweep(o, (t) => 700 + 4200 * Math.exp(-Math.abs(t - 0.07) / 0.16), 0.9); env(o, (t) => Math.min(1, t / 0.025) * Math.exp(-t / 0.26)); toPeak(o, 0.9); grains(o.subarray(0, (0.9 * SR) | 0), 502, 90, { lo: 500, hi: 2200, dMin: 0.004, dMax: 0.016, pow: 2, chirp: 1 }); mix(o, boomSine(0.4, 130, 50, 0.05, 0.09), 0.7); return fadeOut(toPeak(o, 0.9), 0.3); },
  plof0: () => backfire(1), plof1: () => backfire(2), plof2: () => backfire(3),
  schakel: () => { const o = modal(0.16, 601, { n: 9, lo: 240, hi: 2600, dec: 0.022, tilt: 0.5 }); scale(o, 0.3); mix(o, boomSine(0.12, 120, 60, 0.02, 0.025), 0.8); mix(o, hitNoise(0.08, 602, 1800, 0.6, 0.008), 0.5); return fadeOut(toPeak(o, 0.8)); },
  // overdrukklep van de turbo
  blaas: () => { const o = noise(buf(0.6).length, 611); sweep(o, (t) => 1500 + 3600 * Math.exp(-t / 0.12), 0.35, 'bp'); env(o, (t) => Math.min(1, t / 0.012) * Math.exp(-t / 0.13) * (1 + 0.35 * Math.sin(TAU * 24 * t))); return fadeOut(toPeak(o, 0.8), 0.1); },
  ontsteek: () => { const o = noise(buf(0.9).length, 621); sweep(o, (t) => 250 + 3600 * Math.exp(-t / 0.10), 0.7); env(o, (t) => Math.min(1, t / 0.006) * Math.exp(-t / 0.2)); toPeak(o, 1); mix(o, boomSine(0.5, 120, 44, 0.06, 0.13), 1); return fadeOut(toPeak(drive(o, 1.8), 0.9), 0.2); },
  // de tijd vertraagt: alles zakt weg
  zak: () => { const o = boomSine(1.8, 170, 24, 0.42, 0.7), w = noise(o.length, 631); sweep(w, (t) => 90 + 1600 * Math.exp(-t / 0.3), 0.6); mix(o, env(w, (t) => Math.min(1, t / 0.05) * Math.exp(-t / 0.5)), 0.8); return fadeOut(toPeak(drive(o, 1.6), 0.85), 0.3); },
  start: () => horn(1), aftel: () => horn(0), klik: () => fadeOut(toPeak(mix(hitNoise(0.1, 641, 2400, 1.2, 0.012), boomSine(0.1, 330, 190, 0.02, 0.025), 0.6), 0.6)),
};
function clatter(s) { const o = buf(1.3), r = rng(s * 5); let t = 0, g = 0.4 + r() * 0.12, a = 0.9; for (let k = 0; k < 6 && t < 1; k++) { mix(o, modal(0.4, s * 100 + (k % 3), { n: 13, lo: 420, hi: 5200, dec: 0.07, tilt: 0.35 }), a * 0.3, t); mix(o, hitNoise(0.06, s * 60 + k, 2600, 0.7, 0.007), a * 0.8, t); t += g; g *= 0.62; a *= 0.72; } return fadeOut(toPeak(o, 0.85), 0.1); }
// donder: een paar krakende slagen en dan lang rollen. Het middengebied is hoorbaar op een telefoon, het lage deel op een koptelefoon
function thunder(s) {
  const len = 5.5, r = rng(s * 171), o = filt(noise(buf(len).length, 170 + s), 'lp', 110, 0.8), mid = filt(noise(o.length, 172 + s), 'bp', 330, 0.6), roll = Array.from({ length: 9 }, () => [0.2 + r() * 3.6, 0.25 + r() * 0.5, 0.4 + r() * 0.6]);
  const shape = (t) => Math.min(1, t / 0.03) * Math.exp(-t / 1.5) + roll.reduce((a, [at, w, g]) => a + g * Math.exp(-(((t - at) / w) ** 2)) * Math.exp(-at / 2.2), 0) * 0.7; env(o, shape); env(mid, shape); toPeak(o, 1); mix(o, toPeak(mid, 0.6));
  for (let k = 0; k < 7; k++) { const t = r() ** 2 * 0.5; mix(o, hitNoise(0.3, s * 180 + k, 700 + r() * 1500, 0.5, 0.03 + r() * 0.05), 1.1 * (1 - t), t); } return fadeOut(toPeak(filt(drive(o, 1.5), 'hp', 28, 0.7), 0.92), 1.2);
}
function boulder(s) { const o = boomSine(0.8, 105 + s * 12, 38, 0.05, 0.14), r = rng(s * 11); mix(o, hitNoise(0.4, s + 160, 480, 0.6, 0.045), 2.4); for (let k = 0; k < 9; k++) { const t = 0.02 + r() * 0.4; mix(o, hitNoise(0.1, s * 20 + k + 170, 900 + r() * 1800, 1.1, 0.008 + r() * 0.01), 0.9 * (1 - t * 1.8), t); } return fadeOut(toPeak(drive(o, 1.6), 0.92), 0.12); }
function timber(s) { const o = buf(1.0), r = rng(s * 23); for (let k = 0, t = 0; k < 9 && t < 0.7; k++) { mix(o, modal(0.25, s * 50 + k, { n: 9, lo: 230, hi: 2400, dec: 0.022, tilt: 0.35 }), 0.32 * (1 - t), t); mix(o, hitNoise(0.08, s * 70 + k, 1300 + r() * 1700, 0.7, 0.007), 1.3 * (1 - t), t); t += 0.02 + r() * 0.11; } mix(o, boomSine(0.3, 170, 70, 0.02, 0.05), 0.7); return fadeOut(toPeak(drive(o, 1.5), 0.92), 0.1); }
function landing(s) { const o = boomSine(0.7, 125, 41, 0.05, 0.13); mix(o, hitNoise(0.3, s * 9 + 800, 340, 0.6, 0.05), 2.6); mix(o, modal(0.5, s * 13 + 810, { n: 12, lo: 190, hi: 1900, dec: 0.05, tilt: 0.6 }), 0.16, 0.012); mix(o, hitNoise(0.5, s + 820, 1900, 0.5, 0.11), 0.5, 0.03); drive(o, 1.7); return fadeOut(toPeak(o, 0.9), 0.1); }
function backfire(s) { const o = buf(0.4), r = rng(s * 3); for (let k = 0, t = 0; k < s; k++) { mix(o, hitNoise(0.2, s * 40 + k + 900, 700 + r() * 500, 0.5, 0.018), 2.6, t); mix(o, boomSine(0.2, 210, 70, 0.012, 0.03), 0.9, t); t += 0.045 + r() * 0.05; } return fadeOut(toPeak(drive(o, 2.6), 0.9), 0.05); }
// luchthoorn: aftellen laag, start hoog
function horn(hi) { const len = hi ? 0.95 : 0.3, o = buf(len); for (const [f, a] of hi ? [[370, 1], [466, 0.8], [554, 0.6]] : [[277, 1], [349, 0.7]]) { let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR; ph += (f * (1 - 0.05 * Math.exp(-t / 0.02))) / SR; const x = ph % 1; o[i] += a * (x < 0.32 ? 1 : -0.47) * Math.min(1, t / 0.008); } } filt(o, 'lp', 3400); filt(o, 'pk', 1100, 1.2, { db: 8 }); drive(o, 0.9); filt(o, 'hp', 60); env(o, (t) => clamp((len - t) / 0.09)); return toPeak(o, 0.8); }
