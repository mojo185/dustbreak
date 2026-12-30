// Hemelvlucht: van het dal met een steile schans dwars door het wolkendek naar een bergrug, en aan het eind van de rug weer omlaag. Geen three.js, zodat Node dit ook kan testen.
// lo en hi = onderkant en (gemiddelde) bovenkant van het wolkendek. up en down = de twee sprongen: rand (x, z), rijrichting (tx, tz), len = meters lucht tot de overkant, land = plek op de baan waar de overkant begint.
// In de lucht helpt de wind mee: stijgwind tilt iedereen die met vaart springt tot op de rug, en op de terugweg remt hij de val. Zo haalt elk voertuig de overkant, van motor tot monstertruck.
import { clamp, fbm, lerp, smooth, vnoise } from './noise.js';
import { G } from './vehicle.js';

export const FLY = { min: 15, tail: 34, head: 40, fall: 23 }; // zo hard moet je minstens gaan, zo hard duwt de rugwind je minstens vooruit, vanaf hier remt de tegenwind, en zo hard val je hooguit
export class Sky {
  constructor(R, near, jump, T) {
    this.R = R; this.lo = T.lid[0]; this.hi = T.lid[1]; const edge = ({ at, len, h, up }) => { const i = near(R, at); jump(R, at, h, up, 7); return { i, len, x: R.x[i], z: R.z[i], tx: R.tx[i], tz: R.tz[i], y: R.y[i], w: R.w[i], land: R.at(i + Math.round(len / R.step)) }; };
    this.up = edge(T.up); this.down = edge(T.down); const { up, down } = this;
    // de rug begint vlak en ook de overkant van de tweede sprong ligt meteen goed, zonder de slinger van de vloeiende lijn ertussen
    for (const [f, y] of [[up, T.up.y], [down, T.down.y]]) { f.top = y; for (let d = 0; d < 66; d += R.step) { const j = R.at(f.land + Math.round(d / R.step)); R.y[j] = lerp(y - (f === down ? d * T.down.slope : 0), R.y[j], smooth(36, 64, d)); } }
    this.long = this.span(up.i, down.i) * R.step;
  }
  span(a, b) { return (b - a + this.R.n) % this.R.n; }
  // waar hoort een punt van de baan bij? 1 = in de lucht, 2 = op de rug, 0 = beneden
  part(i) { const { up, down } = this, k = this.span(up.i, i); if (k > 0 && k < this.span(up.i, up.land)) return 1; if (k > 0 && k <= this.span(up.i, down.i)) return 2; return k > 0 && k < this.span(up.i, down.land) ? 1 : 0; }
  local(f, x, z) { return { a: (x - f.x) * f.tx + (z - f.z) * f.tz, s: (x - f.x) * f.tz - (z - f.z) * f.tx }; }
  // meters tot de eerstvolgende grote sprong, onder nul = erover
  ahead(R, i) { if (R !== this.R) return 1e9; let m = 1e9; for (const f of [this.up, this.down]) { const k = this.span(i, f.i) * R.step, d = k > R.len / 2 ? k - R.len : k; if (Math.abs(d) < Math.abs(m)) m = d; } return m; }
  // Hoogte van de grond: e = afstand tot de rand van de weg op de rug, y = hoogte van die weg, h = het dal eronder
  shape(h, x, z, e, y, n2, n3) {
    if (e < 90) {
      const d = e - 1.0 - 2.6 * smooth(0.42, 0.72, vnoise(x * 0.028 + 5, z * 0.028)) - (n2 - 0.5) * 4; let top = y - clamp(e - 1, 0, 8) * 0.1 + 0.7 * smooth(0.52, 0.66, vnoise(x * 0.05 + 40, z * 0.05)) * smooth(1, 3, e) * smooth(1, -1.5, d) * (0.4 + n3);
      if (d > 0) { const rib = fbm(x * 0.03 + 9, z * 0.03 + 3, 3) - 0.5, drop = d * lerp(1.3, 2.3, smooth(1, 9, d)) - 1.35 * Math.max(0, d - 20) + rib * 26 * smooth(5, 26, d), s = 12, t = (drop + (n2 - 0.5) * 7) / s, f = Math.floor(t); top = y - lerp(drop, (f + smooth(0.42, 0.95, t - f) * 0.86 + (t - f) * 0.14) * s, 0.6 * smooth(3, 9, d)) + (n2 - 0.5) * 6 * smooth(2, 10, d); }
      if (e < 0) return top + (1 - smooth(-1, 3, e)) * ((vnoise(x * 0.22 + 7, z * 0.22) - 0.5) * 0.24 + (n3 - 0.5) * 0.07); const k = clamp((top - h) / 8 * 0.5 + 0.5); h = lerp(h, top, k) + 2 * k * (1 - k) * 2;
    }
    return h;
  }
  // de twee kloven: onder de sprongen ligt alles laag, zodat er niets in de vlucht hangt
  carve(h, x, z, n) {
    for (const f of [this.up, this.down]) { const { a, s } = this.local(f, x, z), b = Math.abs(s); if (a < 0 || a > f.len + 6 || b > f.w + 30) continue; const off = smooth(f.w + 3, f.w + 18, b), r = (n - 0.5) * 16 * off, k = smooth(0.7 + r, 2.2 + r + off * 6, a) * smooth(f.len + r, f.len - 1.6 + r - off * 15, a) * smooth(f.w + 29, f.w + 13, b); const was = h; h = lerp(h, Math.min(h, 9 + n * 6), k);
      if (f === this.up && a > f.len - 14 && a < f.len) { const v = vnoise(s * 0.16 + 3, a * 0.05), t = vnoise(s * 0.33 + 50, 7), y = f.top - 5 - 17 * t, on = smooth(f.len - 2.5 - 9 * v, f.len - 1.2 - 5 * v, a); h = Math.max(h, Math.min(was, lerp(h, y + (a - f.len) * 1.2, on))); } } // uitstekende blokken in de wand waar je op af vliegt
    return h;
  }
  over(x, z) { return [this.up, this.down].some((f) => { const { a, s } = this.local(f, x, z); return a > 1 && a < f.len && Math.abs(s) < f.w + 8; }); }
  // Van de rug of naast de overkant gevallen? Alleen wie echt valt, niet wie springt
  fell(c) {
    if (c.route !== this.R) return false; const i = c.idx, k = this.part(i), { up, down } = this; if (k === 2) return c.p[1] < this.R.y[i] - 11; if (k === 1 && this.span(up.i, i) < this.span(up.i, up.land)) return c.p[1] < up.y - 6 && !c.leap; return k === 1 && !c.leap && c.p[1] < down.y - 22;
  }
  // Waar je weer op de weg komt: nooit in de lucht of zo dicht voor een sprong dat je hem van stilstand niet haalt, maar aan de overkant
  back(i) { for (const f of [this.up, this.down]) { const k = this.span(f.i, i) * this.R.step, d = k > this.R.len / 2 ? k - this.R.len : k; if (d > -45 && d < f.len + 12) return this.R.at(f.land + Math.round(14 / this.R.step)); } return i; }
  // De wind tijdens een sprong. Geeft terug of de wagen nog vliegt.
  blow(c, dt, still) {
    const { p, v, w, f: nose, u } = c;
    if (!c.leap) { if (c.ground || c.wrecked) return false; for (const f of [this.up, this.down]) { const { a, s } = this.local(f, p[0], p[2]), go = v[0] * f.tx + v[2] * f.tz; if (a > 0 && a < 9 && Math.abs(s) < f.w + 5 && go > FLY.min && p[1] > f.y - 1) { c.leap = f; c.events.push({ t: 'sprong', up: f === this.up }); } } if (!c.leap) return false; }
    const f = c.leap, { a, s } = this.local(f, p[0], p[2]); if (c.wrecked || (c.ground && a > 5) || a < -6 || a > f.len + 190) { c.leap = null; return false; }
    const go = v[0] * f.tx + v[2] * f.tz, lx = f.tz, lz = -f.tx; { const k = go < FLY.tail && a < f.len ? Math.min(FLY.tail - go, 15 * dt) : -Math.min(Math.max(0, go - FLY.head + (f === this.down ? 4 : 0)), 22 * dt); v[0] += f.tx * k; v[2] += f.tz * k; }
    { const side = v[0] * lx + v[2] * lz, out = Math.max(0, Math.abs(s) - f.w + 4.5), k = -side * 0.7 * dt - Math.sign(s) * Math.min(out, 5) * 9 * dt; v[0] += lx * k; v[2] += lz * k; } // blijf boven de weg
    if (f === this.up) { const T = (f.len - 5 - a) / Math.max(12, go); if (T > 0.12) v[1] += clamp(2 * (f.top + still + 2.6 - p[1]) / T - 2.5 - v[1], -30 * dt, 75 * dt); else if (v[1] > 3) v[1] -= Math.min(v[1] - 3, 60 * dt); } // net boven de rand van de rug op het hoogste punt
    else { // de val remt af, en vlak boven de helling nog wat meer
      const T = (f.len + 5 - a) / Math.max(12, go); if (T > 0.1) v[1] += clamp((f.top + still + 2 - p[1]) / T - v[1], 0, 40 * dt); if (v[1] < -FLY.fall) v[1] += Math.min(-FLY.fall - v[1], 40 * dt); const h = p[1] - c.world.height(p[0], p[2]) - still; if (h < 14 && a > f.len) { const n = c.world.normal(p[0], p[2], N3), shut = -(n[0] * v[0] + n[2] * v[2]) / n[1] - v[1], most = 5 + Math.max(0, h) * 1.5; if (shut > most) v[1] += Math.min(shut - most, 85 * dt); }
    }
    // de neus volgt de vlucht en de wagen blijft recht liggen
    const l = Math.hypot(go, v[1]) || 1, up = clamp(v[1] / l, -0.42, 0.5), h = Math.sqrt(1 - up * up), fl = Math.hypot(nose[0], nose[2]) || 1, dx = nose[0] / fl * h, dz = nose[2] / fl * h, roll = u[0] * nose[2] - u[2] * nose[0], K = 13 * dt, D = Math.exp(-dt * 3.2);
    w[0] = w[0] * D + ((nose[1] * dz - nose[2] * up) + nose[0] * roll) * K; w[1] = w[1] * D + ((nose[2] * dx - nose[0] * dz) + nose[1] * roll) * K; w[2] = w[2] * D + ((nose[0] * up - nose[1] * dx) + nose[2] * roll) * K; return true;
  }
}
const N3 = [0, 1, 0];
