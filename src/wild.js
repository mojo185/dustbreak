// Beplanting buiten het oerwoud, van 3D-scans: droge struiken, kokerbomen en gras in de woestijn, helm in de duinen, sparren in de bergen en verkoolde bomen bij de vulkaan.
// Wat er op een baan groeit, staat in land.wild in tracks.js. De vormen komen uit textures/wild.* (tools/fetch-plants.py). Alles hier is alleen om te zien; bomen waar je op kunt botsen, plaatst world.js.
import * as THREE from 'three';
import { clamp, rng, vnoise } from './noise.js';
import { Field } from './culling.js';
import { kit } from './flora.js';
import { leafMaterial, farTree } from './foliage.js';

const TAU = Math.PI * 2, d = new THREE.Object3D(), flat = new WeakMap();
const setOf = (P) => flat.get(P) ?? (flat.set(P, { ...kit(P, { ...P.cells, schors: P.cells.spar_stam }), map: P.map, nor: P.nor, farMap: P.far, farNor: P.farNor, photo: true }), flat.get(P));
// Een groepje graspollen bij elkaar; w en h in meters, n = hoeveel, wide = hoe ver uit elkaar
const tuft = (K, cell, w, h, n, wide) => () => { const S = K.shape(), r = rng(91); for (let j = 0; j < n; j++) { const q = j ? Math.sqrt(r()) * wide : 0, u = r() * TAU, k = j ? 0.55 + r() * 0.5 : 1.1, x = Math.cos(u) * q, z = Math.sin(u) * q, y = r() * TAU; for (let i = 0; i < 3; i++) { const a = y + i * 1.05 + r() * 0.3, l = w * k * (0.9 + r() * 0.3), t = h * k * (0.85 + r() * 0.3); S.card(cell, [x + (r() - 0.5) * 0.2, t * 0.96, z + (r() - 0.5) * 0.2], [Math.cos(a) * l, 0, Math.sin(a) * l], [(r() - 0.5) * 0.15, -t, (r() - 0.5) * 0.15], [x, -3, z], (p) => 0.50 + clamp(p[1] / t / 2) * 0.58); } } return S.geo(); };
// Per soort: vorm dichtbij en ver, tot hoe ver je hem ziet, hoe steil hij kan staan, en hoe breed hij ongeveer is
const KIND = {
  droog: (K) => ({ near: tuft(K, 'droog', 0.60, 0.38, 5, 1.7), max: 120, r: 2, lie: 1 }), helm: (K) => ({ near: tuft(K, 'helm', 0.70, 0.48, 5, 1.8), max: 130, r: 2.1, lie: 1 }), alp: (K) => ({ near: tuft(K, 'alp', 0.52, 0.25, 7, 1.8), max: 95, r: 2, lie: 1 }),
  rooi: (K) => ({ ...K.bush('rooi', 2.1, 21, 1.35), max: 150, r: 1.5 }), rooi2: (K) => ({ ...K.bush('rooi2', 2.4, 22, 1.35), max: 140, r: 1.4 }),
  sears: (K) => ({ ...K.bush('sears', 1.05, 23, 1.3), max: 210, r: 2.6 }), sears2: (K) => ({ ...K.bush('sears2', 1.15, 24, 1.3), max: 170, r: 1.8 }),
  vetblad: (K) => ({ ...K.grown('vetblad', 1.15), max: 110, r: 1.1 }), koker: (K) => ({ ...K.grown('koker', 2.3), max: 380, r: 6.6, stam: 0.25, hoog: 5.5, cast: true, steep: 0.86, turn: 1 }), koker2: (K) => ({ ...K.grown('koker2', 1.5), max: 190, r: 2.4, stam: 0.13, hoog: 2, steep: 0.84, turn: 1 }),
  spar: (K) => ({ tree: ['spar2', 0.76, 0.84], max: 320, r: 6.5, stam: 0.2, hoog: 5.5, steep: 0.72 }),
};
const own = (world, x, z) => world.isle !== undefined && world.height(x, z) < world.isle + 1.2;

export function buildWild(world, scene, q, photos) {
  const K = setOf(photos), T = world.track, snow = T.land.wood === 'spar', low = leafMaterial(K, true, { gust: !!world.coast, snow, dry: true }), fields = [], r = rng(3131), nn = [0, 1, 0], m = q.high ? 1 : q.lod > 0.6 ? 0.55 : 0.35; let tall, far;
  for (const [kind, n, { from = 0.6, reach = 45, pow = 1.6, patch = 0.42, size = 1, seed = kind.length * 37 + n * 0.013 }] of T.land.wild) {
    const S = KIND[kind](K), l = [], want = n * (S.r > 2.2 ? Math.max(m, 0.7) : m);
    for (let t = 0; t < want * 12 && l.length < want; t++) {
      const R = world.routes[r() < 0.82 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + from + r() ** pow * reach), x = R.x[i] - R.tz[i] * side + (r() - 0.5) * 2, z = R.z[i] + R.tx[i] * side + (r() - 0.5) * 2;
      if (Math.abs(x) > 490 || Math.abs(z) > 490 || world.edgeAt(x, z) < from || world.decks?.low(x, z, world.height(x, z)) || world.mudAt(x, z) > 0.3 || vnoise(x * 0.06 + seed, z * 0.06) < patch || world.waterAt(x, z) > 0.02 || own(world, x, z) || (world.shift && world.bare(x, z, 0.5))) continue;
      if (world.coast && world.coast.d(x, z) < 42) continue; if (world.hotAt && world.hotAt(x, z) < 4) continue; if (world.normal(x, z, nn)[1] < (S.steep ?? 0.78)) continue;
      if (!S.lie && S.r > 1.2 && (world.rocksNear?.(x, z) ?? []).some?.((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.6)) continue;
      const s = size * (0.62 + r() * 0.7), k = S.turn ? 0.15 : S.lie ?? 0.6; d.position.set(x, world.height(x, z) - 0.05 * s, z); d.rotation.set(nn[2] * k, r() * TAU, -nn[0] * k); d.scale.set(s, s * (0.82 + r() * 0.34), s); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: S.r * s });
    }
    if (!l.length) continue; const V = q.view; if (S.stam) world.plant(l.map(({ m: { elements: e }, r }) => ({ x: e[12], y: e[13], z: e[14], dik: S.stam * r / S.r, hoog: S.hoog * r / S.r })));
    if (S.tree) { const [name, sx, sy] = S.tree; tall ??= leafMaterial(K, false, { snow }); far ??= farTree(K, { snow }); fields.push(new Field(scene, l, { geo: K.scan(name, sx, sy, 77, !q.high, { tuft: 1.05, open: 0.45, lift: 0.75, stem: 0.16 }), lod: K.billboard(name, sx, sy), lodMat: far, lodAt: q.high ? 60 : 28, mat: tall, max: () => S.max * V, sort: true })); continue; }
    fields.push(new Field(scene, l, { geo: S.near(), lod: S.far?.() ?? null, lodAt: (q.high ? 34 : q.fine ? 20 : 13) * (S.r > 5 ? 2 : 1), mat: low, max: () => S.max * V, sort: true, cast: !!S.cast && q.high }));
  }
  return fields;
}
// Bomen die world.js plaatst: k = soort in de plaat, list = [{ m, r }]. snow: besneeuwd; still: verkoold hout zonder blad
const looks = new WeakMap();
export function woods(scene, q, photos, kind, list, { sx, sy, seed = 1, from = kind, tuft = 1.05, snow = false, still = false, stem = 0, max, cast = false }) {
  const K = setOf(photos), key = `${snow}${still}`; let L = looks.get(K); if (!L) looks.set(K, L = {}); const [mat, far] = L[key] ??= [leafMaterial(K, false, { snow, still }), farTree(K, { snow, still })];
  return new Field(scene, list, { geo: K.scan(kind, sx, sy, seed, !q.high, { from, tuft, stem, open: 0.45, lift: still ? 0.12 : 0.75 }), lod: K.billboard(kind, sx, sy), lodMat: far, lodAt: q.high ? 75 : q.fine ? 42 : 30, mat, max, sort: true, cast });
}
