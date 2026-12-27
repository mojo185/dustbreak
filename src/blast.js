// Zware explosies: licht dat op de omgeving valt, vuurballen, vonkenregens en rookpluimen die blijven staan als de race verder gaat.
import { U } from './shading.js';
import { FIRE, SPARK, SMOKE, DUST, PLUME } from './effects.js';

const PLUMES = 5, BURN = 7; // zoveel rookpluimen tegelijk, en hoe lang de grond blijft branden
const R = () => Math.random() - 0.5;

export class Blast {
  constructor() { this.lamps = []; this.fires = []; }
  clear() { this.lamps.length = this.fires.length = 0; for (const v of U.uFire.value) v.w = 0; }
  // v = snelheid van de wagen, k = grootte (1 = een gewone wagen). y0 = grond onder de knal
  boom(parts, x, y, z, v, k, rate, y0) {
    const n = (m) => Math.round(m * k * (0.45 + 0.55 * rate));
    this.lamps.push({ x, y: y + 1.6, z, vx: v[0] * 0.3, vz: v[2] * 0.3, w: 420 * k, t: 0, fade: 0.38 });
    // vuurbal: een witheet hart, daaromheen vuur dat naar buiten rolt en opstijgt
    for (let i = 0; i < n(6); i++) parts.add(FIRE, x + R(), y + 0.4 + R(), z + R(), v[0] * 0.3 + R() * 5, 2 + Math.random() * 3, v[2] * 0.3 + R() * 5, 0.42 + Math.random() * 0.3, 1.2, 4.2 * k + Math.random() * 1.6);
    for (let i = 0; i < n(24); i++) { const a = Math.random() * 6.283, f = 4 + Math.random() * 9; parts.add(FIRE, x + R(), y + Math.random(), z + R(), v[0] * 0.4 + Math.cos(a) * f, 2 + Math.random() * 10, v[2] * 0.4 + Math.sin(a) * f, 0.55 + Math.random() * 0.75, 0.6, 2.2 + Math.random() * 2.6 * k, Math.random() * 0.16); }
    for (let i = 0; i < n(20); i++) { const a = Math.random() * 6.283, f = 1 + Math.random() * 6; parts.add(PLUME, x + R() * 2, y + Math.random() * 1.5, z + R() * 2, v[0] * 0.3 + Math.cos(a) * f, 2 + Math.random() * 7, v[2] * 0.3 + Math.sin(a) * f, 2.6 + Math.random() * 2.2, 1.1, 4.5 + Math.random() * 2.5 * k, 0.10 + Math.random() * 0.45); }
    // vonkenregen: een snelle kring en een fontein die daarna neerkomt
    for (let i = 0; i < n(70); i++) parts.add(SPARK, x, y, z, v[0] * 0.5 + R() * 34, Math.random() * 15, v[2] * 0.5 + R() * 34, 0.5 + Math.random() * 0.9, 0.04, 0);
    for (let i = 0; i < n(60); i++) parts.add(SPARK, x + R(), y + 0.5, z + R(), v[0] * 0.35 + R() * 13, 9 + Math.random() * 13, v[2] * 0.35 + R() * 13, 1.3 + Math.random() * 1.3, 0.032, 0, Math.random() * 0.15);
    // drukgolf: stof schiet laag over de grond weg
    if (y - y0 < 4) for (let i = 0, m = n(22); i < m; i++) { const a = (i / m) * 6.283 + R() * 0.3, f = 15 + Math.random() * 9; parts.add(DUST, x + Math.cos(a) * 1.5, y0 + 0.35, z + Math.sin(a) * 1.5, Math.cos(a) * f, 0.4 + Math.random() * 1.4, Math.sin(a) * f, 1.4 + Math.random() * 1.4, 0.7, 3.8); }
  }
  // Een wrak dat op de grond ligt te branden. De plek brandt door als de wagen al terug op de baan staat.
  burn(c, x, y, z, k) { let f = this.fires.find((o) => o.c === c); if (!f) { f = { c, t: 0, s: 0 }; this.fires.push(f); if (this.fires.length > PLUMES) this.fires.shift(); } f.x = x; f.y = y; f.z = z; f.k = k; f.t = 0; }
  leave(c) { for (const f of this.fires) if (f.c === c) f.c = null; }
  // Elk beeld: vuur en rook aanvullen, en de sterkste lichten bij de camera doorgeven aan de shaders. sees(x, y, z) = in beeld
  update(dt, parts, cam, rate, sees) {
    const T = U.uTime.value, list = [];
    for (const f of this.fires) {
      f.t += dt; const left = 1 - f.t / BURN, d = Math.hypot(f.x - cam.x, f.z - cam.z); if (left <= 0) continue; const m = d < 260 && sees(f.x, f.y + 6, f.z) ? rate * (d < 60 ? 1 : 0.6) * f.k : 0;
      if (Math.random() < dt * 13 * m * (0.35 + 0.65 * left)) parts.add(PLUME, f.x + R() * 1.4, f.y + 0.8, f.z + R() * 1.4, R() * 1.2, 3.4 + Math.random() * 1.8, R() * 1.2, 4.2 + Math.random() * 2, 0.8, 4.6 + Math.random() * 2.2);
      if (Math.random() < dt * 30 * m * left) parts.add(FIRE, f.x + R() * 1.7, f.y + 0.2, f.z + R() * 1.7, R(), 1.2 + Math.random() * 1.6, R(), 0.4 + Math.random() * 0.35, 0.45, (0.7 + Math.random() * 0.9) * (0.4 + 0.6 * left));
      if (Math.random() < dt * 9 * m * left) parts.add(SPARK, f.x + R(), f.y + 0.5, f.z + R(), R() * 4, 4 + Math.random() * 6, R() * 4, 0.8 + Math.random() * 0.8, 0.022, 0);
      list.push([f.x, f.y + 1.1, f.z, 42 * f.k * Math.min(1, left * 1.6) * (0.78 + 0.16 * Math.sin(T * 17 + f.x) + 0.10 * Math.sin(T * 31 + f.z)), d]);
    }
    this.fires = this.fires.filter((f) => f.t < BURN);
    for (const l of this.lamps) { l.t += dt; l.x += l.vx * dt; l.z += l.vz * dt; l.y += dt * 2.5; list.push([l.x, l.y, l.z, l.w * Math.min(1, l.t / 0.03 + 0.4) * Math.exp(-l.t / l.fade), Math.hypot(l.x - cam.x, l.z - cam.z)]); }
    this.lamps = this.lamps.filter((l) => l.t < l.fade * 5);
    const best = list.filter((l) => l[3] > 0.4 && l[4] < 300).sort((a, b) => b[3] / (b[4] + 20) - a[3] / (a[4] + 20)); U.uFire.value.forEach((v, i) => (best[i] ? v.set(best[i][0], best[i][1], best[i][2], best[i][3]) : v.setW(0)));
  }
}
