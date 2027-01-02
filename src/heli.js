// De filmhelikopter: op welke banen hij vliegt en hoe. Geen three.js, zodat Node dit ook kan testen. Het model staat in chopper.js.
// Hij vliegt zoals een echte: hij kantelt om te versnellen en te remmen, hangt in bochten, en kiest steeds een ander standpunt naast de baan.
// Hij blijft uit de weg: laag vliegen mag alleen ruim naast de baan, en boven de weg blijft hij hoog.
import { clamp, lerp, smooth } from './noise.js';

export const HELIS = { ravijn: 1, zout: 1, sneeuw: 1, hemel: 1 }; // geen helikopter in het oerwoud, bij een orkaan, boven een vulkaan of door het wolkendek
export const LOW = 9, OVER = 17, SIDE = 13; // laagste hoogte boven de grond, laagste hoogte recht boven de weg, en vanaf hoe ver naast de weg hij laag mag
const G = 9.8, PUSH = 11, LEAN = 0.62; // zwaartekracht, hoogste versnelling, en hoe ver hij kan kantelen
// Standpunten: ahead = meters voor de wagen uit, side = naast de rand van de baan, up = hoogte boven de baan, t = hoe lang, look = neus naar de wagen in plaats van de vliegrichting
const SHOTS = [
  { ahead: 170, side: -2, up: 20, t: 12, look: 1, hang: true }, // vooruit vliegen, boven de baanrand hangen en de wagens onder zich door laten komen
  { ahead: 62, side: 0, up: 23, t: 11, look: 0.3 }, // voor de wagens uit, schuin boven de baanrand
  { ahead: 200, side: 13, up: 12, t: 12, look: 1, hang: true }, // laag naast de baan wachten
  { ahead: 44, side: 12, up: 17, t: 10, look: 0.35 }, // meevliegen, schuin ervoor
  { ahead: 95, side: 20, up: 28, t: 10, look: 0.6 }, // wijd en hoog, voor het overzicht
];

export class Heli {
  constructor(w, k = 0) { this.w = w; this.k = k; this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.a = [0, 0, 0]; this.yaw = this.turn = this.pitch = this.roll = 0; this.t = 0; this.n = k; this.left = 0; this.s = 1; this.new = true; this.at = this.lat = this.pace = 0; this.hold = null; this.soft = this.calm(); this.marks = [w.arch, w.belt, w.ruin, w.log, w.lift, w.pier].filter(Boolean); }
  // Hoogste grond onder hem, vlak voor hem uit, en verderop langs zijn weg naast de baan
  ground(x, z) { const { w, v } = this, tree = w.trees.length ? 7 : 0; let g = -1e9; for (const q of [0, 0.4, 0.8]) g = Math.max(g, w.height(x + v[0] * q, z + v[2] * q) + tree - q * 2); for (const q of [0.6, 1.2, 1.9, 2.6]) { const r = this.rail(this.at + this.pace * q, this.lat); g = Math.max(g, w.height(r[0], r[2]) + tree - q * 2); } return g; }
  // Zo laag mag hij hier zijn zonder iemand te hinderen
  floor(x, z) { const e = this.w.edgeAt(x, z), h = this.w.height(x, z); let y = Math.max(this.ground(x, z) + LOW, h + lerp(OVER, LOW, smooth(2, SIDE, e))); for (const o of this.marks) { const d = Math.hypot(o.x - x, o.z - z); if (d < 80) y = Math.max(y, lerp(o.y + 30, y, smooth(34, 80, d))); } const g = this.w.main, d = Math.hypot(g.x[0] - x, g.z[0] - z); return d < 42 ? Math.max(y, lerp(g.y[0] + 19, y, smooth(14, 42, d))) : y; }
  // De hoofdbaan zonder scherpe bochten: zo snel als de wagens kan hij die niet volgen, dus snijdt hij ze af
  calm() { const R = this.w.main, n = R.n, k = Math.max(1, Math.round(26 / R.step)); let a = [R.x, R.y, R.z]; for (let pass = 0; pass < 2; pass++) a = a.map((l) => { const o = new Float32Array(n); let sum = 0; for (let j = -k; j <= k; j++) sum += l[(j + n) % n]; for (let i = 0; i < n; i++) { o[i] = sum / (2 * k + 1); sum += l[(i + k + 1) % n] - l[(i - k + n) % n]; } return o; }); return a; }
  // Een punt langs die lijn: zoveel meter verder dan de start, en zoveel naast het midden
  rail(at, lat) { const R = this.w.main, [X, Y, Z] = this.soft, q = (((at / R.step) % R.n) + R.n) % R.n, i = Math.floor(q) % R.n, j = (i + 1) % R.n, f = q - Math.floor(q), dx = X[j] - X[i], dz = Z[j] - Z[i], l = Math.hypot(dx, dz) || 1; return [lerp(X[i], X[j], f) - (dz / l) * lat, lerp(Y[i], Y[j], f), lerp(Z[i], Z[j], f) + (dx / l) * lat, dx / l, dz / l]; }
  clear(a, b) { for (let k = 1; k < 24; k++) { const f = k / 24; if (this.w.height(lerp(a[0], b[0], f), lerp(a[2], b[2], f)) > lerp(a[1], b[1], f)) return false; } return true; }
  // Achterop geraakt en uit beeld: hij duikt verderop weer op, op een plek die de speler nu niet kan zien en straks juist wel
  ahead(c, car) {
    const eye = [c.p[0], c.p[1] + 3, c.p[2]]; let best = 2, got = null;
    for (let d = 240; d <= 440; d += 20) for (const s of [1, -1]) for (const S of [SHOTS[0], SHOTS[2]]) {
      const at = car + d, lat = this.wide(at, S) * s, r = this.rail(at, lat), p = [r[0], Math.max(r[1] + S.up, this.floor(r[0], r[2])), r[2]]; if (this.clear(eye, p)) continue;
      let n = 0; for (let q = 50; q <= 170; q += 20) { const e = this.rail(at - q, 0), h = (p[1] - e[1]) / q; if (h < 0.34 && this.clear([e[0], e[1] + 3, e[2]], p)) n++; } if (n > best) { best = n; got = { at, lat, s, S, p }; }
    }
    if (!got) return false; this.shot = got.S; this.n = SHOTS.indexOf(got.S); this.s = got.s; this.hold = this.at = got.at; this.lat = got.lat; this.pace = 0; this.left = 18; this.p = got.p; this.v = [0, 0, 0]; this.a = [0, 0, 0]; this.turn = this.pitch = this.roll = 0; this.yaw = Math.atan2(c.p[0] - this.p[0], c.p[2] - this.p[2]); return true;
  }
  wide(at, S) { const R = this.w.main; return R.w[R.at(Math.round(at / R.step))] + S.side; }
  // Kies het volgende standpunt, aan de kant waar het minst bergwand staat
  choose(from) { this.n = (this.n + 1 + (this.t * 7.3 % 2 | 0)) % SHOTS.length; const S = (this.shot = SHOTS[this.n]); this.left = S.t + (S.hang ? 6 : 0); let best = 1e9; const was = this.s; for (const s of [was, -was]) { let h = s === was ? -6 : 0; for (const q of [0, 60, 120]) { const at = from + S.ahead + q, r = this.rail(at, this.wide(at, S) * s); h = Math.max(h, this.w.height(r[0], r[2]) - r[1]); } if (h < best) { best = h; this.s = s; } } this.hold = S.hang ? from + S.ahead : null; }
  fly(dt, race) {
    if (!(dt > 0)) return; const { p, v, a } = this, c = race.player; this.t += dt; this.left -= dt;
    // Hij volgt de baan: 'at' is hoe ver hij langs de baan is, en schuift met een echte vaart naar zijn standpunt. Zo snijdt hij nooit dwars over een berg.
    const R = this.w.main, len = R.n * R.step, turn = (q) => ((((q + len / 2) % len) + len) % len) - len / 2, car = c.prog * len, v0 = Math.max(0, c.speed);
    if (this.new) { this.choose(car); this.at = car + this.shot.ahead; this.lat = this.wide(this.at, this.shot) * this.s; this.pace = v0; }
    if (this.left <= 0 || Math.abs(turn(this.at - car)) > 420) this.choose(car); const S = this.shot;
    if (this.hold !== null && turn(this.hold - car) < -18) this.left = Math.min(this.left, 0.1); // voorbij: er weer achteraan
    if ((this.look = (this.look ?? 0) - dt) < 0) { this.look = 0.5; const dx = p[0] - c.p[0], dz = p[2] - c.p[2]; if (!this.new && turn(this.at - car) < 20 && dx * c.f[0] + dz * c.f[2] < -75 && this.ahead(c, car)) return; }
    const gap = this.hold !== null ? turn(this.hold - this.at) : turn(car + S.ahead + v0 * 0.9 - this.at), go = clamp((this.hold !== null ? 0 : v0) + clamp(gap * 0.55, -Math.sqrt(16 * Math.abs(gap)), Math.sqrt(16 * Math.abs(gap))), 0, 66);
    this.pace += clamp((go - this.pace) * 1.6, -PUSH, PUSH) * dt; this.at += this.pace * dt; this.lat += (this.wide(this.at, S) * this.s - this.lat) * (1 - Math.exp(-dt * 0.7));
    const r = this.rail(this.at, this.lat), T = [r[0], r[1] + S.up, r[2]], along = [r[3] * this.pace, r[4] * this.pace]; T[0] += 2.5 * Math.sin(this.t * 0.37); T[2] += 2.5 * Math.sin(this.t * 0.29 + 2); T[1] = Math.max(T[1], this.floor(T[0], T[2])) + 1.2 * Math.sin(this.t * 0.45);
    if (this.new) { this.new = false; this.p = [...T]; this.v = [0, 0, 0]; this.a = [0, 0, 0]; this.yaw = Math.atan2(c.p[0] - T[0], c.p[2] - T[2]); this.turn = this.pitch = this.roll = 0; return; }
    // sturen: snelheid naar het doel, begrensd door wat een helikopter kan; de versnelling zelf verandert ook geleidelijk
    const dx = T[0] - p[0], dz = T[2] - p[2], far = Math.hypot(dx, dz), C = along, run = Math.min(66, Math.sqrt(2 * PUSH * 0.55 * far), far * 1.1), want = [C[0] + (dx / (far || 1)) * run, C[1] + (dz / (far || 1)) * run], over = Math.min(1, 72 / (Math.hypot(...want) || 1)), need = [(want[0] * over - v[0]) * 1.5, (want[1] * over - v[2]) * 1.5], m = Math.hypot(...need), lim = m > PUSH ? PUSH / m : 1, ease = 1 - Math.exp(-dt * 3.2);
    a[0] += (need[0] * lim - a[0]) * ease; a[2] += (need[1] * lim - a[2]) * ease; const low = this.floor(p[0], p[2]), goal = Math.max(T[1], low), up = clamp((goal - p[1]) * 1.1, -7, 17); a[1] += (clamp((up - v[1]) * 2.2, -6, p[1] < low + 2 ? 26 : 12) - a[1]) * (1 - Math.exp(-dt * 6));
    for (let i = 0; i < 3; i++) { v[i] += a[i] * dt; p[i] += v[i] * dt; } const hard = this.w.height(p[0], p[2]) + LOW * 0.72; if (p[1] < hard) { p[1] = hard; v[1] = Math.max(v[1], 2); }
    // de neus: naar de wagen als hij hangt, met de vliegrichting mee als hij hard gaat; draaien gaat met een zachte aanloop
    const sp = Math.hypot(v[0], v[2]), way = Math.atan2(v[0], v[2]), see = Math.atan2(c.p[0] - p[0], c.p[2] - p[2]), wrap = (q) => Math.atan2(Math.sin(q), Math.cos(q)), aim = way + wrap(see - way) * (sp < 6 ? 1 : S.look * (1 - 0.75 * smooth(14, 42, sp)));
    const spin = clamp(wrap(aim - this.yaw) * 1.3, -1.1, 1.1); this.turn += (spin - this.turn) * (1 - Math.exp(-dt * 2.4)); this.yaw += this.turn * dt;
    // de romp hangt onder de rotor: hij helt precies zoveel als de versnelling (en de luchtweerstand) vraagt
    const s = Math.sin(this.yaw), q = Math.cos(this.yaw), af = a[0] * s + a[2] * q + (v[0] * s + v[2] * q) * 0.045, al = a[0] * q - a[2] * s + (v[0] * q - v[2] * s) * 0.04, k = 1 - Math.exp(-dt * 5), t = this.t;
    this.pitch += (clamp(Math.atan(af / G) * 0.8, -0.4, LEAN) + 0.012 * Math.sin(t * 1.9) - this.pitch) * k; this.roll += (clamp(-Math.atan(al / G) * 0.9, -LEAN, LEAN) + 0.016 * Math.sin(t * 1.3 + 1) - this.roll) * k;
  }
}
