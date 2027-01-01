// Oerwoud en sparrenbos als gegevens: waar bomen staan en welke schaduw hun kruinen geven. Geen three.js, zodat Node dit ook kan testen.
import { rng, vnoise, lerp, smooth } from './noise.js';

// Per soort: hoogte van het midden van de kruin, straal van de kruin en dikte van de stam, bij schaal 1
export const TREES = [
  { name: 'woudreus', top: 15.5, crown: 7.4, trunk: 0.66, room: 6.2 },
  { name: 'loofboom', top: 8.2, crown: 4.8, trunk: 0.32, room: 3.6 },
  { name: 'palm', top: 8.0, crown: 3.4, trunk: 0.24, room: 2.8 },
  { name: 'spar', top: 7.4, crown: 3.0, trunk: 0.34, room: 4.0 },
  { name: 'jonge spar', top: 3.6, crown: 1.9, trunk: 0.2, room: 2.7 },
];

// Plek voor een waterval: de hoogste, steilste oever naast een van de plassen
export function findFalls(fords, height) {
  let best = null; for (const f of fords) for (const s of [-1, 1]) for (const v of [-8, -4, 0, 4, 8]) { const x = f.x + f.tx * v, z = f.z + f.tz * v; let hi = 0, far = 0; for (let u = 12; u < 44; u++) { const h = height(x - f.tz * u * s, z + f.tx * u * s) - f.y; if (h > hi) { hi = h; far = u; } } const c = hi - far * 0.15; if (!best || c > best.c) best = { c, x, z, s, far, f, hi }; }
  return best;
}
// Ligt een plek in de strook van de waterval? half = halve breedte
export function inFalls(q, x, z, half) { if (!q) return false; const dx = x - q.x, dz = z - q.z, u = (dz * q.f.tx - dx * q.f.tz) * q.s; return u > 0 && u < q.far + 5 && Math.abs(dx * q.f.tx + dz * q.f.tz) < half; }

export function plantTrees({ routes, edgeAt, height, normal, rocks, spots, fords, falls, lake, wood, bare }, max) {
  const r = rng(909), out = [], grid = new Map(), nn = [0, 1, 0], key = (a, b) => a * 4096 + b, cell = 8;
  const near = (x, z, d) => { const a = Math.floor(x / cell), b = Math.floor(z / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(key(a + i, b + j)) || []) if (Math.hypot(o.x - x, o.z - z) < (o.room + d) * 0.5) return true; return false; };
  for (let t = 0; t < max * 14 && out.length < max; t++) {
    const R = routes[r() < 0.86 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 3 + Math.pow(r(), 1.8) * 62), x = R.x[i] - R.tz[i] * side + (r() - 0.5) * 3, z = R.z[i] + R.tx[i] * side + (r() - 0.5) * 3, e = edgeAt(x, z);
    if (e < 3.2 || Math.abs(x) > 480 || Math.abs(z) > 480) continue; if ((lake && lake.at(x, z) < 1.12) || (bare && bare(x, z, 2))) continue; const q = r(), k = wood === 'spar' ? (q < (e < 6 ? 0.3 : 0.68) ? 3 : 4) : q < (e < 6 ? 0.10 : 0.34) ? 0 : q < 0.72 ? 1 : 2, T = TREES[k], s = (0.72 + r() * 0.55) * (e < 6 ? 0.9 : 1);
    if (e < 3.2 + T.trunk * 2 || normal(x, z, nn)[1] < (k === 2 ? 0.8 : 0.66)) continue; // niet tegen een steile wand
    if (near(x, z, T.room * s) || inFalls(falls, x, z, 9) || spots.some((o) => Math.hypot(o.x - x, o.z - z) < o.half + 5) || fords.some((f) => Math.hypot(f.x - x, f.z - z) < f.w - 6) || rocks.some((o) => o.r > 1 && Math.hypot(o.x - x, o.z - z) < o.r + 1)) continue;
    const o = { x, z, y: height(x, z), k, s, rot: r() * 6.283, tilt: r() * 0.09, trunk: T.trunk * s, room: T.room * s }, g = key(Math.floor(x / cell), Math.floor(z / cell)); out.push(o); (grid.get(g) || grid.set(g, []).get(g)).push(o);
  }
  return out;
}

// Kokospalmen aan zee: in groepjes op het droge deel van het strand en in de duinen. Zelfde velden als bij plantTrees, dus canopyShade werkt ook hiervoor
export function plantPalms({ routes, edgeAt, height, normal, rocks, coast, life, mudAt, jumps }, max) {
  const r = rng(2027), out = [], nn = [0, 1, 0], off = (l, x, z, d) => l.every((o) => Math.hypot(o.x - x, o.z - z) > d);
  for (let t = 0; t < max * 60 && out.length < max; t++) {
    const R = routes[r() < 0.9 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 4 + r() ** 1.6 * 46), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side, e = edgeAt(x, z), d = coast.d(x, z), s = 0.86 + r() * 0.5, rot = r() * 6.283;
    if (e < 3.8 || d < 40 || Math.abs(x) > 480 || z < -480 || vnoise(x * 0.028 + 31, z * 0.028 + 7) < (d < 110 ? 0.46 : 0.60)) continue; // aan het strand staan ze dichter dan in het achterland
    if (normal(x, z, nn)[1] < 0.88 || mudAt(x, z) > 0.2 || !off(out, x, z, 3.4) || !rocks.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + 1.6) || !off(life.crowd, x, z, 2) || !off(life.things, x, z, 2.5) || !life.boulders.every((o) => Math.hypot(o.p[0] - x, o.p[2] - z) > 4) || !jumps.every((j) => Math.hypot(j.R.x[j.i] - x, j.R.z[j.i] - z) > j.R.w[j.i] + 9)) continue;
    out.push({ x, z, y: height(x, z), k: 2, s, rot });
  }
  return out;
}

// Kruinen op de grond projecteren in de richting van de zon. Tussen de bladeren vallen vlekken licht door.
export function canopyShade(world, sun, ao, W, CELL, HALF, SUN) {
  const flat = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / flat, sz = SUN[2] / flat, run = (flat / SUN[1]) * 0.72, open = new Float32Array(W * W).fill(1), dark = new Float32Array(W * W).fill(1); // schaduw iets korter dan echt, net als bij de wanden
  for (const t of world.trees) {
    const T = TREES[t.k], R = T.crown * t.s, d = T.top * t.s * run, cx = t.x - sx * d, cz = t.z - sz * d, long = R * 1.7;
    const each = (x0, z0, rad, f) => { for (let j = Math.max(0, Math.floor((z0 - rad + HALF) / CELL)); j <= Math.min(W - 1, Math.ceil((z0 + rad + HALF) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 - rad + HALF) / CELL)); i <= Math.min(W - 1, Math.ceil((x0 + rad + HALF) / CELL)); i++) f(j * W + i, i * CELL - HALF - x0, j * CELL - HALF - z0); };
    each(cx, cz, long, (o, dx, dz) => { const a = (dx * sx + dz * sz) / long, b = (dz * sx - dx * sz) / R, q = a * a + b * b; if (q < 1) open[o] *= 1 - 0.8 * smooth(1, 0.45, q); });
    each(t.x, t.z, R * 1.1, (o, dx, dz) => { dark[o] *= 1 - 0.22 * (1 - smooth(0.2, 1, Math.hypot(dx, dz) / (R * 1.1))); });
  }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const o = j * W + i; if (open[o] < 1) { const x = i * CELL - HALF, z = j * CELL - HALF, gap = smooth(0.50, 0.68, vnoise(x * 0.23 + 11, z * 0.23) * 0.6 + vnoise(x * 0.47, z * 0.47 + 5) * 0.4) * 0.85; sun[o] *= lerp(Math.max(0.1, open[o]), 1, gap); } ao[o] *= Math.max(0.45, dark[o]); }
}
