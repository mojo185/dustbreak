// Hemelvlucht: van het dal met een steile schans dwars door het wolkendek naar een bergrug, en aan het eind van de rug weer omlaag. Geen three.js, zodat Node dit ook kan testen.
// up en down = de twee sprongen: rand (x, z), rijrichting (tx, tz), len = meters lucht tot de overkant, land = plek op de baan waar de overkant begint.
// Niets helpt mee in de lucht: de vorm van de schans en van de landing zorgt dat wie met vaart springt de overkant haalt. Omhoog land je op een plateau vlak bij het hoogste punt van je boog, omlaag op een helling die met je val meeloopt, zoals bij schansspringen.
import { clamp, fbm, lerp, smooth, vnoise } from './noise.js';

export class Sky {
  constructor(R, near, jump, T) {
    this.R = R; this.base = T.base; this.rise = T.rise;
    const edge = ({ at, len, h, up, drop, slope, run }) => { const i = near(R, at); jump(R, at, h, up, 7); return { i, len, x: R.x[i], z: R.z[i], tx: R.tx[i], tz: R.tz[i], y: R.y[i], w: R.w[i], land: R.at(i + Math.round(len / R.step)), top: R.y[i] + drop, slope, run }; };
    this.up = edge(T.up); this.down = edge(T.down); const { up, down } = this;
    // de landing: eerst recht met een vaste helling, daarna in een ruime boog naar de baan zoals die in tracks.js staat
    for (const f of [up, down]) for (let d = 0, y = f.top; d < f.run + 110; d += R.step) { const j = R.at(f.land + Math.round(d / R.step)); R.y[j] = lerp(y, R.y[j], smooth(f.run + 10, f.run + 100, d)); y -= R.step * f.slope * smooth(f.run + 90, f.run, d); }
    for (let d = R.step; d < down.len; d += R.step) R.y[R.at(down.i + Math.round(d / R.step))] = lerp(down.y - 1.2, down.top, smooth(0, down.len, d)); // onder de sprong omlaag ligt geen kloof, de berg valt er gewoon weg
    this.slide = R.at(down.land + Math.round(110 / R.step)); // tot hier is de afdaling nog bergkam, daarna dal
    // de wolken waar je doorheen springt: a = meters voorbij de rand, size = halve maat langs, omhoog en opzij
    this.banks = [{ f: up, a: 9, y: up.y + 4, size: [29, 19, 50] }, { f: down, a: 48, y: down.y - 6, size: [29, 17, 46] }];
    this.long = this.span(up.i, down.i) * R.step;
  }
  span(a, b) { return (b - a + this.R.n) % this.R.n; }
  // waar hoort een punt van de baan bij? 1 = in de lucht, 2 = op de rug, 0 = beneden
  part(i) { const { up, down } = this, k = this.span(up.i, i); if (k > 0 && k < this.span(up.i, up.land)) return 1; if (k > 0 && k <= this.span(up.i, down.i)) return 2; return k > 0 && k < this.span(up.i, this.slide) ? 2 : 0; }
  // Scheiding tussen onder en boven de wolken. Boven de aanloop hangt het dek hoger dan de schans, en vlak na de rand valt het steil weg: zo spring je er dwars doorheen.
  lid(x, z) { const { a, s } = this.local(this.up, x, z); return this.base + this.rise * smooth(46, 8, a) * smooth(-420, -260, a) * smooth(230, 110, Math.abs(s)); }
  // Hoe diep zit je in een wolk (0 tot 1)? Bij elke sprong hangt er een; deck = er ligt ook een dicht dek
  cloudAt(x, y, z, deck) {
    let k = deck ? smooth(6, 2.5, Math.abs(y - this.lid(x, z))) : 0;
    for (const b of this.banks) { const { a, s } = this.local(b.f, x, z), d = ((a - b.a) / b.size[0]) ** 2 + ((y - b.y) / b.size[1]) ** 2 + (s / b.size[2]) ** 2; k = Math.max(k, smooth(0.62, 0.36, d)); }
    return k;
  }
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
  // de kloof: onder de sprong omhoog ligt alles laag, zodat er niets in de vlucht hangt
  carve(h, x, z, n) {
    for (const f of [this.up]) { const { a, s } = this.local(f, x, z), b = Math.abs(s); if (a < 0 || a > f.len + 6 || b > f.w + 30) continue; const off = smooth(f.w + 3, f.w + 18, b), r = (n - 0.5) * 16 * off, k = smooth(0.7 + r, 2.2 + r + off * 6, a) * smooth(f.len + r, f.len - 1.6 + r - off * 15, a) * smooth(f.w + 29, f.w + 13, b); const was = h; h = lerp(h, Math.min(h, 9 + n * 6), k);
      if (f === this.up && a > f.len - 14 && a < f.len) { const v = vnoise(s * 0.16 + 3, a * 0.05), t = vnoise(s * 0.33 + 50, 7), y = f.top - 5 - 17 * t, on = smooth(f.len - 2.5 - 9 * v, f.len - 1.2 - 5 * v, a); h = Math.max(h, Math.min(was, lerp(h, y + (a - f.len) * 1.2, on))); } } // uitstekende blokken in de wand waar je op af vliegt
    return h;
  }
  nearest(x, z) { const d = (f) => Math.hypot(x - f.x, z - f.z); return d(this.up) < d(this.down) ? this.up : this.down; }
  over(x, z) { return [this.up, this.down].some((f) => { const { a, s } = this.local(f, x, z); return a > 1 && a < f.len && Math.abs(s) < f.w + 8; }); }
  // Van de rug of naast de overkant gevallen? Alleen wie echt valt, niet wie springt
  fell(c) {
    if (c.route !== this.R) return false; const i = c.idx, k = this.part(i), { up } = this; if (k === 2) return c.p[1] < this.R.y[i] - 11;
    return k === 1 && this.span(up.i, i) < this.span(up.i, up.land) && c.p[1] < up.y - 7;
  }
  // Waar je weer op de weg komt: nooit in de lucht of zo dicht voor een sprong dat je hem van stilstand niet haalt, maar aan de overkant
  back(i) { for (const f of [this.up, this.down]) { const k = this.span(f.i, i) * this.R.step, d = k > this.R.len / 2 ? k - this.R.len : k; if (d > -62 && d < f.len + 12) return this.R.at(f.land + Math.round(14 / this.R.step)); } return i; }
  // Houdt bij wie er aan het springen is (voor de spelregels, het geluid en het beeld). Aan de beweging verandert dit niets.
  watch(c) {
    const { p, v } = c;
    if (!c.leap) { if (c.ground || c.wrecked) return; for (const f of [this.up, this.down]) { const { a, s } = this.local(f, p[0], p[2]); if (a > 0 && a < 9 && Math.abs(s) < f.w + 5 && v[0] * f.tx + v[2] * f.tz > 12 && p[1] > f.y - 1) { c.leap = f; c.events.push({ t: 'sprong', up: f === this.up }); } } return; }
    const { a } = this.local(c.leap, p[0], p[2]); if (c.wrecked || (c.ground && a > 9) || a < -6 || a > 260) c.leap = null;
  }
}
