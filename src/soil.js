// De modderlaag: een fijn raster boven op de hoogtekaart, alleen waar modder ligt. Wielen drukken er geulen in
// die de hele race blijven liggen, met opgeworpen randen ernaast. Geen three.js, zodat Node dit ook kan testen.
import { clamp, smooth, vnoise } from './noise.js';

export const TILE = 8, CELLS = 32, S = CELLS + 1, GRID = TILE / CELLS; // tegel van 8 m, monster per 25 cm; randmonsters dubbel, zodat tegels naadloos aansluiten
export const LO = -0.06, SPAN = 0.56, THICK = 0.3; // bereik van een byte in de textuur (m), dikte van verse modder (m)
const COLS = 31, FLOOR = 0.035, BERM = 0.12, SLOPE = 1.6;

export class Soil {
  constructor(world, size) {
    this.half = size / 2; this.n = Math.ceil(size / TILE); this.index = new Int16Array(this.n * this.n).fill(-1); this.tiles = [];
    for (let b = 0; b < this.n; b++) for (let a = 0; a < this.n; a++) {
      const x = a * TILE - this.half, z = b * TILE - this.half; let any = false;
      for (let q = 0; q <= 8 && !any; q++) for (let p = 0; p <= 8; p++) if (world.mudAt(x + p, z + q) > 0.12) { any = true; break; }
      if (any) { this.index[b * this.n + a] = this.tiles.length; this.tiles.push({ a, b, x, z, i0: 99, i1: -1, j0: 99, j1: -1 }); }
    }
    const n = Math.max(1, this.tiles.length); this.w = COLS * S + 1; this.hgt = Math.ceil(n / COLS) * S; // breedte 1024
    this.fresh = new Float32Array(n * S * S); this.churn = new Uint8Array(n * S * S); this.px = new Uint8Array(this.w * this.hgt * 4); this.dirty = new Set();
    this.tiles.forEach((t, k) => { for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = t.x + i * GRID, z = t.z + j * GRID, m = world.mudAt(x, z);
      this.fresh[k * S * S + j * S + i] = m <= 0 ? LO : smooth(0.2, 0.85, m) * (THICK + (vnoise(x * 0.45 + 5, z * 0.45) - 0.5) * 0.11 + (vnoise(x * 1.9, z * 1.9 + 8) - 0.5) * 0.05) - 0.055 * (1 - smooth(0.05, 0.45, m));
    } });
    this.h = this.fresh.slice(); this.tiles.forEach((t, k) => this.paint(k, 0, CELLS, 0, CELLS)); this.freshPx = this.px.slice(); this.version = 0;
  }
  // Nieuwe race: alles weer glad
  reset() { this.h.set(this.fresh); this.churn.fill(0); this.px.set(this.freshPx); for (const k of this.dirty) this.clean(k); this.dirty.clear(); this.version++; }
  clean(k) { const t = this.tiles[k]; t.i0 = t.j0 = 99; t.i1 = t.j1 = -1; }
  tileAt(x, z) { const a = Math.floor((x + this.half) / TILE), b = Math.floor((z + this.half) / TILE); return a < 0 || b < 0 || a >= this.n || b >= this.n ? -1 : this.index[b * this.n + a]; }
  // Dikte van de laag op een plek; 0 of lager = hier ligt niets
  at(x, z) {
    const k = this.tileAt(x, z); if (k < 0) return 0;
    const t = this.tiles[k], u = (x - t.x) / GRID, v = (z - t.z) / GRID, i = Math.min(CELLS - 1, u | 0), j = Math.min(CELLS - 1, v | 0), a = u - i, b = v - j, o = k * S * S + j * S + i, h = this.h;
    const p = h[o] + (h[o + 1] - h[o]) * a, q = h[o + S] + (h[o + S + 1] - h[o + S]) * a; return Math.max(0, p + (q - p) * b);
  }
  // Wat een band voelt: gemiddeld over het raakvlak, zodat kluiten en randen geen klappen geven
  under(x, z, dx, dz) { return this.tileAt(x, z) < 0 ? 0 : (this.at(x, z) * 2 + this.at(x + dx * 0.35, z + dz * 0.35) + this.at(x - dx * 0.35, z - dz * 0.35)) / 4; }
  // Een band rolt ds meter door de modder in richting (dx, dz). hw = halve bandbreedte, load = 0 licht tot 1 zwaar.
  press(x, z, dx, dz, hw, load, ds) {
    const len = 0.32 + ds / 2, R = Math.max(hw + 0.5, len), ex = ds / (2 * len), k0 = 1 - Math.exp(-ex * (0.55 + 0.75 * load)), floor = FLOOR + (1 - load) * 0.07;
    const a0 = Math.floor((x - R + this.half) / TILE), a1 = Math.floor((x + R + this.half) / TILE), b0 = Math.floor((z - R + this.half) / TILE), b1 = Math.floor((z + R + this.half) / TILE);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      if (a < 0 || b < 0 || a >= this.n || b >= this.n) continue; const k = this.index[b * this.n + a]; if (k < 0) continue; const t = this.tiles[k];
      const i0 = Math.max(0, Math.ceil((x - R - t.x) / GRID)), i1 = Math.min(CELLS, Math.floor((x + R - t.x) / GRID)), j0 = Math.max(0, Math.ceil((z - R - t.z) / GRID)), j1 = Math.min(CELLS, Math.floor((z + R - t.z) / GRID)); let hit = false;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = t.x + i * GRID - x, pz = t.z + j * GRID - z, al = Math.abs(px * dx + pz * dz); if (al > len) continue; const la = Math.abs(pz * dx - px * dz), o = k * S * S + j * S + i, h = this.h[o], f = this.fresh[o]; if (f < 0.02) continue;
        const in_ = 1 - smooth(hw * 0.75, hw + 0.16, la), out = smooth(hw + 0.02, hw + 0.2, la) * (1 - smooth(hw + 0.24, hw + 0.48, la)), fl = Math.min(f, floor);
        if (in_ > 0 && h > fl) { this.h[o] = h - (h - fl) * k0 * in_; hit = true; }
        if (out > 0) { const top = f + BERM * clamp(f / 0.2); if (h < top) this.h[o] += (top - h) * k0 * out * 0.2; hit = true; }
        const c = (in_ + out * 0.7) * k0 * 330; if (c > 0) this.churn[o] = Math.min(255, this.churn[o] + c);
      }
      if (hit) { t.i0 = Math.min(t.i0, i0); t.i1 = Math.max(t.i1, i1); t.j0 = Math.min(t.j0, j0); t.j1 = Math.max(t.j1, j1); this.dirty.add(k); }
    }
  }
  sample(t, k, i, j) { // monster (i, j), ook net buiten de tegel
    if (i >= 0 && j >= 0 && i <= CELLS && j <= CELLS) return this.h[k * S * S + j * S + i];
    const a = t.a + (i < 0 ? -1 : i > CELLS ? 1 : 0), b = t.b + (j < 0 ? -1 : j > CELLS ? 1 : 0), q = a < 0 || b < 0 || a >= this.n || b >= this.n ? -1 : this.index[b * this.n + a];
    return q < 0 ? this.h[k * S * S + clamp(j, 0, CELLS) * S + clamp(i, 0, CELLS)] : this.h[q * S * S + (j - (b - t.b) * CELLS) * S + i - (a - t.a) * CELLS];
  }
  slot(k) { return [(k % COLS) * S, ((k / COLS) | 0) * S]; }
  // Stuk van een tegel omzetten naar beeldpunten: hoogte, omgewoeld, helling x, helling z
  paint(k, i0, i1, j0, j1) {
    const t = this.tiles[k], [X, Y] = this.slot(k), c = SLOPE * 2 * GRID;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = ((Y + j) * this.w + X + i) * 4, q = k * S * S + j * S + i; this.px[o] = clamp((this.h[q] - LO) / SPAN) * 255 + 0.5; this.px[o + 1] = this.churn[q];
      this.px[o + 2] = clamp(0.5 + ((this.sample(t, k, i - 1, j) - this.sample(t, k, i + 1, j)) / c) * 0.5) * 255 + 0.5; this.px[o + 3] = clamp(0.5 + ((this.sample(t, k, i, j - 1) - this.sample(t, k, i, j + 1)) / c) * 0.5) * 255 + 0.5;
    }
  }
  // Geeft de gewijzigde rechthoeken, dichtbij eerst en hooguit max per beeld; de rest komt later aan de beurt
  changes(x, z, max, send) {
    if (!this.dirty.size) return; const d = (k) => (this.tiles[k].x + 4 - x) ** 2 + (this.tiles[k].z + 4 - z) ** 2, l = [...this.dirty]; if (l.length > max) { l.sort((a, b) => d(a) - d(b)); l.length = max; }
    for (const k of l) { const t = this.tiles[k], i0 = Math.max(0, t.i0 - 1), i1 = Math.min(CELLS, t.i1 + 1), j0 = Math.max(0, t.j0 - 1), j1 = Math.min(CELLS, t.j1 + 1), [X, Y] = this.slot(k); this.paint(k, i0, i1, j0, j1); send(X + i0, Y + j0, i1 - i0 + 1, j1 - j0 + 1); this.clean(k); this.dirty.delete(k); }
  }
}
export const SOIL_SLOPE = SLOPE;
