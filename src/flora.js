// Planten en bomen van gefotografeerde bladeren (Poly Haven, CC0), gemaakt met tools/fetch-plants.py. Alles deelt een plaat, dus elke soort blijft een tekenopdracht per detailniveau.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './noise.js';
import { TREES } from './jungle.js';
import { Shape } from './shape.js';

const TAU = Math.PI * 2, S16 = (a, b, x, y) => [a / 16, b / 16, x / 16, y / 16];
// Vakken in de plaat, gelijk aan CELLS in tools/fetch-plants.py
const CELL = { tros: S16(0, 0, 6, 6), veer: S16(6, 0, 12, 6), tak: S16(12, 0, 16, 3), blad: S16(12, 3, 16, 6), varen: S16(0, 6, 8, 8), varen2: S16(8, 6, 16, 8), boomvaren: S16(0, 8, 6, 11), banaan: S16(0, 11, 6, 13), hart: S16(6, 8, 8, 10), struik: S16(8, 8, 12, 12), struik2: S16(12, 8, 16, 12), schors: S16(0, 13, 3, 16), mos: S16(3, 13, 6, 16), bloem: S16(6, 12, 8, 14), liaan: S16(8, 12, 12, 16), gras: S16(12, 12, 16, 16) };

// Kleur en doorzichtigheid staan in twee bestanden, zodat de kleur onder de randen klopt en er geen donkere randjes ontstaan
export async function loadPlants(name, size, sharp) {
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true });
    const [rgb, a] = await Promise.all([name, name + '_a'].map(async (f) => { const r = await fetch(`textures/${f}.webp`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return createImageBitmap(await r.blob(), { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }); }));
    c.drawImage(rgb, 0, 0); const D = c.getImageData(0, 0, size, size).data; c.drawImage(a, 0, 0); const A = c.getImageData(0, 0, size, size).data; rgb.close(); a.close(); for (let i = 0; i < D.length; i += 4) D[i + 3] = A[i];
    const t = new THREE.DataTexture(new Uint8Array(D.buffer), size, size); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = sharp ? 4 : 1; t.needsUpdate = true; return t;
  } catch (e) { console.warn('Gefotografeerde bladeren niet geladen:', e.message); return null; } // dan tekent foliage.js de bladeren zelf
}

const shape = () => new Shape(CELL), dir = (a) => [Math.cos(a), Math.sin(a)];
// Stam langs punten [x, y, z, straal]. sides altijd even: de schors spiegelt halverwege, bij een oneven aantal rekt hij daar uit
const limb = (S, a, b, r0, r1, sides, n = 3, sag = 0) => S.tube(Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + Math.sin(t * Math.PI) * sag, lerp(a[2], b[2], t), lerp(r0, r1, t)]; }), sides, () => 0.75, Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 3));
// Bladerdek: takjes rondom elke tak, buiten schuin en bovenop plat. De schermen overlappen, met hier en daar een gat waar de lucht doorheen komt.
function canopy(S, r, k, blobs, cards, size, mid, core, twigs) {
  const put = (kind, c, n, w, spin, o, ao) => { const l = Math.hypot(...n), q = n.map((v) => v / l), e = Math.abs(q[1]) > 0.95 ? [1, 0, 0] : [-q[2], 0, q[0]], m = Math.hypot(...e), E = e.map((v) => v / m), f = [q[1] * E[2] - q[2] * E[1], q[2] * E[0] - q[0] * E[2], q[0] * E[1] - q[1] * E[0]]; S.card(kind, c, E.map((v, i) => (v * Math.cos(spin) + f[i] * Math.sin(spin)) * w), E.map((v, i) => (f[i] * Math.cos(spin) - v * Math.sin(spin)) * w), o, ao); };
  for (const [x, y, z, R] of blobs) {
    for (let i = 0; i < cards; i++) { // gelijk verdeeld over een platte bol, van boven tot net onder de rand
      const h = 1 - (i + 0.5) / cards * 1.5, a = i * 2.39996 + r() * 0.8, u = Math.sqrt(Math.max(0, 1 - h * h)), dx = Math.cos(a) * u, dz = Math.sin(a) * u, in1 = 0.72 + r() * 0.34, c = [x + dx * R * in1, y + h * R * 0.62 * in1, z + dz * R * in1];
      put(k, c, [dx * 0.7 + (r() - 0.5) * 1.5, Math.abs(h) * 0.5 + 0.25 + r() * 0.5, dz * 0.7 + (r() - 0.5) * 1.5], size * (0.7 + r() * 0.55), r() * TAU, [x, y - R * 0.6, z], (p) => clamp(0.60 + (p[1] - mid) * 0.045 + h * 0.24 + (u - 0.6) * 0.15, 0.44, 1.06));
    }
    for (let i = 0; i < twigs; i++) { const a = r() * TAU, [cx, cz] = dir(a), h = r() * 0.9 - 0.25; S.blade(k === 'veer' ? 'tak' : 'banaan', [x + cx * R * 0.8, y + h * R * 0.6, z + cz * R * 0.8], a + (r() - 0.5), size * (k === 'veer' ? 1.3 : 0.95), size * (k === 'veer' ? 0.45 : 0.2), 0.25 + r() * 0.4, 0.4 + r() * 0.5, 2, 0.7); } // losse takjes maken de rand rafelig
    if (core) S.core([x, y, z], R * 0.60, 0, 0.42, 'struik2');
  }
}
// k: 0 woudreus, 1 loofboom met geveerd blad, 2 boomvaren. v = variant
function tree(k, far, high, v) {
  const S = shape(), r = rng(300 + k * 10 + v), T = TREES[k], H = T.top, R = T.crown;
  if (k === 2) { // boomvaren: stam van oude bladvoeten, een brede krans en dorre veren eronder
    const n = far ? 3 : 6, at = (t) => [0.9 * t * t, H * 0.86 * t, 0.4 * Math.sin(t * 2.4), T.trunk * (t < 0.06 ? 1.5 : lerp(1.0, 0.72, t) + (t > 0.94 ? 0.25 : 0))]; S.tube(Array.from({ length: n }, (_, i) => at(i / (n - 1))), far ? 4 : 8, () => 0.7, 5); const o = at(1).slice(0, 3), m = far ? 9 : 17;
    for (let i = 0; i < m; i++) { const ring = i % 3; S.blade('boomvaren', o, (i / m) * TAU * 1.01 + r() * 0.35, R * (1.0 + r() * 0.35), far ? 1.05 : 0.92, 0.25 + ring * 0.33, 0.62 + r() * 0.3, far ? 2 : 5, 0.5, far ? 0 : 0.22); }
    if (!far) for (let i = 0; i < 5; i++) S.blade('boomvaren', [o[0], o[1] - 0.25, o[2]], i * 1.3 + r(), R * 0.62, 0.55, -0.5, 0.75, 3, 0.25); return S.geo();
  }
  const base = k ? 0.42 : 0.62, bend = (k ? 0.9 : 0.5) * (v ? -1 : 1), n = far ? 3 : 7, stem = (t) => [Math.sin(t * 2.6) * bend, -0.6 + t * (H * (k ? 0.8 : 0.92) + 0.6), (Math.cos(t * 2.1) - 1) * bend * 0.8];
  S.tube(Array.from({ length: n }, (_, i) => { const t = i / (n - 1), f = Math.max(0, 1 - t * (k ? 6 : 4.5)); return [...stem(t), T.trunk * (lerp(1, k ? 0.42 : 0.5, t) + f * f * (k ? 0.5 : 0.9))]; }), far ? 4 : high ? 10 : 8, (p) => 0.55 + 0.35 * clamp(p[1] / 5), k ? 3 : 5);
  // plankwortels
  if (!k && !far) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r() * 0.6, [x, z] = dir(a), h = 2.0 + r() * 2.0, l = 1.7 + r() * 1.1; for (const s of [-1, 1]) { const N = [-z * s, 0.25, x * s], P = [[x * 0.4, h, z * 0.4, 0.1, 0], [x * 0.85, h * 0.36, z * 0.85, 0.45, 0.55], [x * l, -0.5, z * l, 1, 0.95], [x * 0.4, -0.5, z * 0.4, 0.1, 0.95]].map((p, j) => S.v([p[0] - z * s * 0.09, p[1], p[2] + x * s * 0.09], N, S.uv('schors', p[3], p[4]), j > 1 ? 0.45 : 0.8)); S.I.push(P[0], P[1], P[3], P[1], P[2], P[3]); } }
  // takken naar losse bladerschermen op verschillende hoogtes
  const arms = k ? 5 : 7, crownR = R * (k ? 0.92 : 1), blobs = [[...stem(1).map((q, j) => q + (j === 1 ? R * 0.16 : 0)), crownR * (k ? 0.60 : 0.52)]];
  for (let i = 0; i < arms; i++) { const a = (i / arms) * TAU + v * 0.5 + r() * 0.5, low = !k && i === 3 + v, t = base + (i % 3) * (k ? 0.14 : 0.10) + r() * 0.06, p = stem(t), l = R * (low ? 0.62 : 0.44 + r() * 0.26), [x, z] = dir(a), rad = crownR * (low ? 0.28 : 0.38 + r() * 0.16), q = [p[0] + x * l, low ? H * 0.62 : H * (0.86 + (i % 3) * 0.07) + r() * 1.2 - (k ? 0.4 : 0), p[2] + z * l];
    if (!far || i % 2 === 0) limb(S, p, q, T.trunk * 0.40, T.trunk * 0.13, 4, far ? 2 : 4, -0.4); blobs.push([q[0], q[1] + rad * 0.2, q[2], rad]); }
  canopy(S, r, k ? 'veer' : 'tros', blobs, far ? 7 : high ? 24 : 15, (k ? 1.15 : 1.4) * (far ? 1.7 : high ? 1 : 1.2), H, true, far ? 0 : high ? 5 : 2);
  if (!far && !k) {
    for (let i = 0; i < 8; i++) { const b = blobs[1 + (i % arms)], a = r() * TAU, l = 2.4 + r() * 3.6; S.card('liaan', [b[0] + Math.cos(a) * b[3] * 0.6, b[1] - l / 2 + 0.2, b[2] + Math.sin(a) * b[3] * 0.6], [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8], [0, -l / 2, 0], [0, b[1] - 4, 0], 0.72); } // hangplanten
    for (let i = 0; i < 9; i++) { const a = r() * TAU, y = 0.8 + i * 0.75, t = (y + 0.6) / (H * 0.92 + 0.6), p = stem(t), [x, z] = dir(a), q = T.trunk * 1.12; S.card(i % 3 ? 'liaan' : 'struik', [p[0] + x * q, y, p[2] + z * q], [-z * 0.62, 0, x * 0.62], [x * -0.1, -0.72, z * -0.1], [p[0] - x, y - 0.4, p[2] - z], 0.62); } // klimop langs de stam
    for (let i = 0; i < 2; i++) { const a = r() * TAU, p = stem(0.40 + i * 0.13), [x, z] = dir(a), o = [p[0] + x * T.trunk * 0.6, p[1], p[2] + z * T.trunk * 0.6]; for (let j = 0; j < 7; j++) S.blade('varen2', o, a + (j - 3) * 0.5, 1.2 + r() * 0.4, 0.17, 0.55, 1.0, 3, 0.5); } // varens die op de stam groeien
  }
  return S.geo();
}
const spray = (S, r, k, n, len, wide, lift, drop, seg, fold = 0.2) => { for (let i = 0; i < n; i++) S.blade(Array.isArray(k) ? k[i % k.length] : k, [0, 0.02, 0], (i / n) * TAU + r() * 0.5, len * (0.72 + r() * 0.5), wide * (0.85 + r() * 0.3), lift * (0.55 + r() * 0.8), drop * (0.8 + r() * 0.4), seg, 0.42, fold); };
// blad op een steel: steel omhoog en naar buiten, het blad hangt er schuin aan
function stalk(S, r, k, a, h, out, len, wide, ao = 0.9) {
  const [x, z] = dir(a), p = [x * out, h, z * out], m = [x * out * 0.35, h * 0.62, z * out * 0.35], w = 0.018 + h * 0.008, N = [x * 0.4, 0.8, z * 0.4], row = [[0, 0, 0], m, p].map((q, i) => [-1, 1].map((s) => S.v([q[0] - z * w * s, q[1], q[2] + x * w * s], N, S.uv('banaan', 0.5, 0.42 + s * 0.02), 0.4 + i * 0.2)));
  for (let i = 0; i < 2; i++) S.I.push(row[i][0], row[i][1], row[i + 1][0], row[i][1], row[i + 1][1], row[i + 1][0]); S.blade(k, [p[0] - x * len * 0.08, p[1], p[2] - z * len * 0.08], a + (r() - 0.5) * 0.5, len, wide, 0.10 + r() * 0.25, 0.45 + r() * 0.35, 3, ao, 0.18);
}
const plant = {
  varen: () => { const S = shape(), r = rng(71); spray(S, r, ['varen', 'varen2'], 11, 1.3, 0.17, 0.95, 0.95, 4); return S.geo(); },
  varenbos: () => { const S = shape(), r = rng(75); spray(S, r, 'boomvaren', 9, 1.7, 0.42, 1.0, 0.85, 4, 0.15); return S.geo(); },
  banaan: () => { const S = shape(), r = rng(72); for (let i = 0; i < 11; i++) stalk(S, r, 'banaan', (i / 11) * TAU * 1.7 + r() * 0.4, 0.45 + (i % 4) * 0.42 + r() * 0.2, 0.25 + r() * 0.35, 1.35 + r() * 0.6, 0.30 + r() * 0.08); return S.geo(); },
  olifant: () => { const S = shape(), r = rng(74); for (let i = 0; i < 9; i++) stalk(S, r, 'hart', (i / 9) * TAU * 1.3 + r() * 0.4, 0.55 + (i % 3) * 0.38 + r() * 0.2, 0.45 + r() * 0.45, 0.85 + r() * 0.4, 0.40 + r() * 0.14); return S.geo(); },
  groot: () => { const S = shape(), r = rng(78); for (let i = 0; i < 12; i++) stalk(S, r, 'blad', (i / 12) * TAU * 1.6 + r() * 0.5, 0.18 + (i % 4) * 0.17, 0.16 + r() * 0.26, 0.55 + r() * 0.25, 0.20 + r() * 0.07); return S.geo(); },
  struik: () => { const S = shape(), r = rng(73); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU * 2 + r() * 0.5, q = i < 3 ? 0.15 : 0.5, w = 0.55 + r() * 0.22, y = 0.42 + r() * 0.35, t = 0.25 + r() * 0.5, [x, z] = dir(a); S.card('struik', [x * q, y, z * q], [-z * w, 0, x * w], [x * w * t, -w, z * w * t], [0, -0.4, 0], (p) => clamp(0.5 + p[1] * 0.5, 0.4, 1.05)); } for (let i = 0; i < 4; i++) { const a = r() * TAU, [x, z] = dir(a), w = 0.42 + r() * 0.15; S.card('struik2', [x * 0.32, 0.95 + r() * 0.2, z * 0.32], [w, x * -0.2, 0], [0, z * -0.25, w], [0, 0, 0], 1.0); } return S.geo(); },
  bloem: () => { const S = shape(), r = rng(79); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r(), [x, z] = dir(a), w = 0.30 + r() * 0.12; S.card('struik2', [x * 0.22, 0.22 + r() * 0.12, z * 0.22], [-z * w, 0, x * w], [x * w * 0.7, -w * 0.6, z * w * 0.7], [0, -0.5, 0], 0.8); } for (let i = 0; i < 9; i++) { const a = r() * TAU, q = 0.12 + r() * 0.4, [x, z] = dir(a), w = 0.085; S.card('bloem', [x * q, 0.42 + r() * 0.2, z * q], [-z * w, 0, x * w], [x * w * 0.7, -w * 0.7, z * w * 0.7], [0, 0, 0], 1.05); } return S.geo(); },
  gras: () => { const S = shape(), r = rng(80); for (let i = 0; i < 4; i++) { const a = i * 0.785 + r() * 0.3; S.card('gras', [(r() - 0.5) * 0.2, 0.40, (r() - 0.5) * 0.2], [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62], [(r() - 0.5) * 0.3, -0.46, (r() - 0.5) * 0.3], [0, -3, 0], (p) => 0.5 + clamp(p[1]) * 0.5); } return S.geo(); },
  liaan: () => { const S = shape(), r = rng(81); for (let i = 0; i < 4; i++) { const l = 0.32 + r() * 0.2; S.card('liaan', [-0.6 + i * 0.4, -l, 0.06 + r() * 0.12], [0.34, 0, (r() - 0.5) * 0.2], [0, -l, 0], [0, -0.4, -2], (p) => 0.95 + p[1] * 0.25); } return S.geo(); },
};
export const photoSet = (map) => ({ map, photo: true, variants: 2, tree, plant, cells: CELL });
