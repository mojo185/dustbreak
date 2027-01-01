// Watervallen, rivier en grot als gegevens: hoe ze de hoogtekaart vormen, waar water staat, waar je onder een dak rijdt en waar nevel hangt. Geen three.js, zodat Node dit ook kan testen.
// De hoogtekaart kent maar een hoogte per plek. De grot is daarom een kloof in de kaart met een los dak erop: de wagens rijden op de kaart, cascade.js tekent het dak.
import { clamp, fbm, lerp, smooth, vnoise } from './noise.js';

export const LIP = 5.5; // zover steekt het dak bij het open raam voorbij de rand van de weg; daar valt de grote waterval naar beneden
const G = 9.8;

// Grot langs de hoofdbaan, van punt a naar punt b. open = halve lengte van het open raam achter de waterval, high = hoogte van de rots boven de weg in het midden, side = kant van het raam (-1 links, 1 rechts)
export class Cave {
  constructor(R, near, { from, to, at, open, high, side }) {
    this.R = R; this.i0 = near(R, from); this.n = (near(R, to) - this.i0 + R.n) % R.n; this.len = this.n * R.step; this.side = side; this.high = high; this.open = open; this.mid = ((near(R, at) - this.i0 + R.n) % R.n) * R.step;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k <= this.n; k++) { const i = R.at(this.i0 + k); x0 = Math.min(x0, R.x[i]); x1 = Math.max(x1, R.x[i]); z0 = Math.min(z0, R.z[i]); z1 = Math.max(z1, R.z[i]); } this.box = [x0, x1, z0, z1];
  }
  far(x, z, m) { const [a, b, c, d] = this.box; return x < a - m || x > b + m || z < c - m || z > d + m; }
  // plek ten opzichte van de grot: a = meters vanaf de ingang (onder nul of voorbij len = ervoor of erna), s = dwars, + is de kant van het raam, i = punt van de baan
  local(x, z, m = 90) {
    if (this.far(x, z, m)) return null; const { R } = this; let b = 0, bd = 1e9; for (let k = 0; k <= this.n; k += 2) { const j = R.at(this.i0 + k), d = (R.x[j] - x) ** 2 + (R.z[j] - z) ** 2; if (d < bd) { bd = d; b = k; } }
    const j = R.at(this.i0 + b), dx = x - R.x[j], dz = z - R.z[j]; return { a: b * R.step + dx * R.tx[j] + dz * R.tz[j], s: (dz * R.tx[j] - dx * R.tz[j]) * this.side, i: j };
  }
  frame(a, s) { const { R } = this, f = clamp(a / R.step, -40, this.n + 40), k = Math.floor(f), t = f - k, i = R.at(this.i0 + k), j = R.at(this.i0 + k + 1), l = (A) => lerp(A[i], A[j], t), tx = l(R.tx), tz = l(R.tz); return { x: l(R.x) - tz * s * this.side, z: l(R.z) + tx * s * this.side, y: l(R.y), w: l(R.w), tx, tz }; }
  // 1 in het open raam, 0 in de gangen ervoor en erna
  window(a) { return smooth(this.open + 7, this.open - 3, Math.abs(a - this.mid) + (vnoise(a * 0.21, 3) - 0.5) * 5); }
  // bovenkant van de rots boven de weg
  top(a) { const e = clamp(Math.min(a, this.len - a), 0, 60); return 17 + (this.high - 17) * smooth(2, 46, e) + (vnoise(a * 0.09, 8) - 0.5) * 3; }
  // plafond boven de weg, e = afstand van het midden als deel van de halve wegbreedte
  ceil(a, s, w) { const u = s / w, k = this.window(a), out = u > 0 ? k : 0; return lerp(10.6 - 3.6 * u * u, 10.4 - 0.9 * u * u, out) + (vnoise(a * 0.13, s * 0.13 + 40) - 0.5) * 2.4; }
  // hoeveel je onder het dak zit, 0 tot 1
  cover(x, z) { const q = this.local(x, z, 30); if (!q) return 0; const w = this.R.w[q.i], out = q.s > 0 ? lerp(8, LIP + 0.5, this.window(q.a)) : 8; return smooth(-2.5, 2, q.a) * smooth(this.len + 2.5, this.len - 2, q.a) * smooth(w + out + 1.5, w + out - 1.5, Math.abs(q.s)); }
  // hoeveel hemellicht er op een plek in de grot valt
  glow(x, z) { const q = this.local(x, z, 30); if (!q) return 1; const w = this.R.w[q.i], mouth = smooth(26, 0, Math.min(q.a, this.len - q.a)), gap = smooth(this.open + 16, this.open - 10, Math.abs(q.a - this.mid)) * smooth(-w - 6, w + 5, q.s); return clamp(0.26 + 0.6 * mouth + 0.8 * gap, 0, 1); }
  roof(x, z) { const q = this.local(x, z, 8); if (!q || q.a < 0 || q.a > this.len || Math.abs(q.s) > this.R.w[q.i] + LIP) return 1e9; return this.R.y[q.i] + this.ceil(q.a, q.s, this.R.w[q.i]); }
  // zit dit punt in de rots van het dak? Zo kiest de herhaling geen camera die niets ziet
  solid(x, y, z) { const r = this.roof(x, z); if (y < r || r > 1e8) return false; const q = this.local(x, z, 8); return y < this.R.y[q.i] + this.top(q.a); }
  // De kloof waar het dak op rust. h = hoogte zonder grot, edge = afstand tot de weg
  carve(h, x, z, n) {
    const q = this.local(x, z); if (!q) return h; const y = this.R.y[q.i], w = this.R.w[q.i], e = Math.abs(q.s) - w, past = Math.max(0, -q.a, q.a - this.len), a = clamp(q.a, 0, this.len); if (e < 0.3 || past > 34) return h;
    const top = y + this.top(a), rough = (n - 0.5) * 4, end = smooth(34, 3, past), rise = smooth(0.4, 6.5, e + (n - 0.5) * (past > 0 ? 2.2 : 0.7)), g = lerp(h, y + 0.4, smooth(6, 1, e));
    if (q.s < 0) return lerp(h, lerp(g, top + rough * smooth(6, 14, e), rise), end * smooth(80, 42, e)); // de berg achter de grot
    const k = this.window(q.a) * (past > 0 ? 0 : 1), wall = lerp(g, top + rough * smooth(6, 14, e), rise) , outer = lerp(wall, h, smooth(13, 25, e + rough)); // de gangen: een rotsrug tussen weg en rivier
    const ledge = y + 1.5 * smooth(0.3, 1.7, e) * (0.75 + 0.5 * n) , open = e < 4.2 ? ledge : lerp(ledge, Math.min(h, y - 3), smooth(4.2, 8, e)); // het raam: een lage rand, dan de diepte in
    return lerp(h, lerp(outer, open, k), end);
  }
}

// Waterval naast of boven de weg: valt vanaf de rand (x, z) in de richting (dx, dz). half = halve breedte, top en base = hoogte van de rand en van het water eronder
// speed = hoe ver het water vooruit schiet
export const curve = (f, t) => [f.speed * t, -0.5 * G * t * t]; // plek na t seconden vallen
export const time = (f) => Math.sqrt((2 * (f.top - f.base)) / G);
// Een klif langs de weg voor een kleinere waterval
export function cliff(f, h, x, z, n) {
  const px = x - f.x, pz = z - f.z, a = -(px * f.dx + pz * f.dz), s = Math.abs(px * f.dz - pz * f.dx), room = f.half + 11; if (a < -9 || a > 46 || s > room + 18) return h; // a = meters terug vanaf de rand
  const back = smooth(-3.2, 0.2, a + (n - 0.5) * 2.4 * smooth(f.half - 1, f.half + 4, s)), front = Math.min(h, f.base + 0.3 + Math.max(0, s - f.half) * 0.35), top = f.top - 0.5 - 0.8 * smooth(f.half + 1, f.half - 1, s) + (n - 0.5) * 3 * smooth(f.half, f.half + 5, s);
  return lerp(h, lerp(front, top, back), smooth(room + 18, room, s) * smooth(46, 24, a) * smooth(-9, -6, a));
}

// Rivier en meertjes. stream = punten [x, z, waterhoogte, halve breedte]; pools = [x, z, waterhoogte, straal, straal in z]. Geeft per plek het waterpeil en de bodem.
export class River {
  constructor({ stream = [], pools = [] }) {
    this.pts = []; for (let i = 0; i + 1 < stream.length; i++) { const p = [stream[Math.max(0, i - 1)], stream[i], stream[i + 1], stream[Math.min(stream.length - 1, i + 2)]], n = Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / 2); for (let k = 0; k < n; k++) { const t = k / n; this.pts.push([0, 1, 2, 3].map((c) => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * t + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * t * t + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * t * t * t))); } }
    if (stream.length) this.pts.push(stream.at(-1)); this.pools = pools.map(([x, z, y, rx, rz = rx]) => ({ x, z, y, rx, rz }));
  }
  // d = afstand tot de oever (onder nul = in het water), y = peil
  at(x, z) {
    let d = 99, y = 0; for (const p of this.pts) { const q = Math.hypot(p[0] - x, p[1] - z) - p[3]; if (q < d) { d = q; y = p[2]; } } const n = (vnoise(x * 0.12 + 9, z * 0.12) - 0.5) * 4 + (vnoise(x * 0.4, z * 0.4 + 5) - 0.5) * 1.2; if (d < 99) d += n;
    for (const p of this.pools) { const a = Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz), q = (a - 1) * Math.min(p.rx, p.rz) + n * 0.6; if (q < d) { d = q; y = p.y; } } return { d, y };
  }
}
// Bodem onder en oever naast het water. Op de weg is het ondiep, zodat elke wagen erdoor komt.
export function bed(h, q, edge) {
  if (q.d > 9) return h; const road = smooth(1.5, -1, edge), deep = lerp(1.25, 0.22, road), b = q.y + 0.10 - (deep + 0.10) * smooth(0.6, lerp(-3.5, -2.2, road), q.d); return q.d < 0.6 ? lerp(Math.min(h, b), b, smooth(0, -1.5, q.d)) : lerp(Math.min(h, q.y + 0.35), h, smooth(0.6, lerp(9, 2.5, road), q.d));
}
