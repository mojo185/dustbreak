// Spatten op de cameralens: waar ze terechtkomen, hoe ze samenlopen, wegzakken en opdrogen. Alleen getallen, zodat Node dit kan testen; tekenen doet lens.js.
// Maten zijn een deel van de korte kant van het beeld: x loopt van 0 tot W, y van 0 (onder) tot H.
import { clamp, smooth } from './noise.js';
export const MAX = 260, MUD = 0, WET = 1;
const FULL = 0.10; // zoveel van het beeld mag hooguit onder de modder zitten, zodat de baan leesbaar blijft

export class Drops {
  constructor(rnd = Math.random) { this.l = []; this.W = 1.8; this.H = 1; this.rnd = rnd; this.owe = [0, 0]; }
  size(w, h) { const u = Math.min(w, h) || 1, W = w / u, H = h / u; for (const d of this.l) { d.x *= W / this.W; d.y *= H / this.H; } this.W = W; this.H = H; }
  clear() { this.l.length = 0; this.owe.fill(0); }
  get cover() { let a = 0; for (const d of this.l) if (d.k === MUD) a += d.r * d.r * 3.14 * d.a; return a / (this.W * this.H); }
  add(k, r, x, y) {
    const { rnd, W, H } = this; if (this.l.length >= MAX) return;
    // liever naar de randen: midden in beeld ligt de baan
    if (x === undefined) for (let i = 0; i < 3; i++) { x = rnd() * W; y = rnd() * H; if (((x / W - 0.5) / 0.30) ** 2 + ((y / H - 0.48) / 0.32) ** 2 > 1) break; if (i === 2) r *= 0.55; }
    this.l.push({ k, x, y, r, s: rnd(), a: 1, len: 0, v: 0, t: 0, life: k === MUD ? 3.5 + rnd() * 4 + r * 40 : 2.5 + rnd() * 4 });
  }
  // n spatten ineens: een landing in de modder of een explosie dichtbij
  burst(k, n, size = 1) { const { rnd } = this; for (let i = 0; i < n; i++) if (k === WET || this.cover < FULL) {
      const r = (k === MUD ? 0.008 + rnd() ** 2.5 * 0.06 : 0.006 + rnd() ** 2 * 0.024) * size, l = this.l, was = l.length; this.add(k, r); const d = l[was];
      if (k === MUD && d?.r > 0.02) for (let j = 2 + rnd() * 5 | 0; j > 0; j--) { const a = rnd() * 6.28, f = d.r * (1.1 + rnd() * 1.5); this.add(k, 0.003 + rnd() * d.r * 0.22, d.x + Math.cos(a) * f, d.y + Math.sin(a) * f); } // losse spetters eromheen
    } }
  // mud en wet: spatten per seconde. level = instelling (0 tot 1), speed = snelheid van de camera, melt = sneeuw smelt en wordt water
  step(dt, { mud = 0, wet = 0, level = 1, speed = 0, melt = false }) {
    if (dt <= 0) return; const { rnd, l, W } = this, wind = smooth(8, 45, speed), wash = Math.min(1, wet / 26);
    [mud * (this.cover < FULL * level ? 1 : 0), wet].forEach((n, k) => { this.owe[k] = Math.min(6, this.owe[k] + n * level * dt); while (this.owe[k] >= 1) { this.owe[k]--; this.burst(k, 1); } });
    for (const d of l) {
      d.t += dt; const water = d.k === WET, big = d.r - (water ? 0.0125 : 0.016);
      // grote druppels zakken met horten en stoten, kleine blijven hangen. Rijwind duwt alles licht naar buiten
      const hold = 0.35 + 0.65 * smooth(-0.3, 0.5, Math.sin(d.t * (1.6 + d.s * 1.7) + d.s * 40)), want = big > 0 ? Math.min(0.32, big * (water ? 13 : 2.6)) * hold : 0; d.v += (want - d.v) * (1 - Math.exp(-dt * 5));
      const go = d.v * dt; d.y -= go; d.x += ((d.x / W - 0.5) * wind * 0.05 + Math.sin(d.y * 31 + d.s * 50) * d.v * 0.16) * dt; d.len = Math.min(0.5, Math.max(0, d.len + go - d.len * dt * (water ? 0.9 : 0.28))); d.r -= go * (water ? 0.022 : 0.07);
      if (d.t > d.life * (big > 0 && water ? 2.2 : 1)) d.a -= dt * (water ? 0.9 : melt ? 0.8 : 0.4); if (!water) d.a -= dt * wash * 1.1;
      if (water && d.v > 0.02) for (const o of l) if (o !== d && o.k === WET && o.a > 0 && o.r <= d.r && Math.abs(o.x - d.x) < d.r + o.r * 0.5 && Math.abs(o.y - d.y) < d.r + o.r * 0.5) { d.r = Math.min(0.034, Math.cbrt(d.r ** 3 + o.r ** 3)); o.a = 0; }
    }
    for (let i = l.length - 1; i >= 0; i--) { const d = l[i]; if (d.a > 0.02 && d.r > 0.002 && d.y > -d.r - d.len) continue; l[i] = l[l.length - 1]; l.pop(); if (melt && d.k === MUD && d.r > 0.02 && d.y > 0) this.add(WET, d.r * 0.6, d.x, d.y); }
  }
}

// Hoeveel modder en water de wagens in de buurt naar de camera gooien. Achter een wagen het meest, en alleen als hij vaart heeft.
export function thrown(cars, eye) {
  let mud = 0, wet = 0; for (const c of cars) {
    if (c.wrecked || !(c.inMud > 0.05 || c.inWater > 0.05)) continue; const x = eye.x - c.p[0], y = eye.y - c.p[1], z = eye.z - c.p[2], d = Math.hypot(x, y, z); if (d > 15) continue;
    const e = (1 - smooth(5, 15, d)) * smooth(7, 26, Math.abs(c.speed)) * (x * c.f[0] + z * c.f[2] < 0 ? 1 : 0.4) * (1 - smooth(2.5, 6, y)); mud += c.inMud * e * 28; wet += c.inWater * e * 34;
  } return [clamp(mud, 0, 40), clamp(wet, 0, 45)];
}
