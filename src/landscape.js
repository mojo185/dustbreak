// Alles wat stilstaat: terrein met detailniveaus, stenen, boog, verre mesa's, struiken en decor langs de baan.
import * as THREE from 'three';
import { buildWild } from './wild.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { N, W, CELL, HALF } from './world.js';
import { fbm, vnoise, rng, smooth, clamp, lerp } from './noise.js';
import { TILE, CELLS } from './soil.js';
import { terrainMaterial, mudMaterial, rockMaterial, scanMaterial, propMaterial, waterMaterial } from './shading.js';
import { Q, C, Culler, Field } from './culling.js';
import { buildJungle } from './foliage.js';
import { buildWinter, iceMaterial } from './winter.js';
import { buildVolcano, columnGeo } from './volcano.js';
import { buildCoast, farLand } from './sea.js';
import { buildCascades } from './cascade.js';
import { buildSummit } from './summit.js';
import { buildClouds } from './clouds.js';
import { buildDecks } from './walkway.js';
import { buildSprings } from './geysers.js';

export class Terrain {
  constructor(world, scene, scale, lite) {
    this.scale = scale; this.group = new THREE.Group(); scene.add(this.group); this.lite = lite; this.near = terrainMaterial(false, lite); this.far = terrainMaterial(true); const H = world.seen?.H ?? world.H, sh = world.shift; this.chunks = [];
    const g = (i, j) => H[clamp(j, 0, N) * W + clamp(i, 0, N)];
    const idx = [1, 2, 4, 8].map((s) => {
      const n = Q / s, r = n + 1, a = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * r + i; if ((i + j) & 1) a.push(o, o + r, o + 1, o + 1, o + r, o + r + 1); else a.push(o, o + r + 1, o + 1, o, o + r, o + r + 1); }
      const base = r * r; // schort tegen kieren
      const e = [[], [], [], []]; for (let i = 0; i <= n; i++) { e[0].push(i); e[1].push(n * r + i); e[2].push(i * r); e[3].push(i * r + n); }
      e.forEach((l, k) => { for (let i = 0; i < n; i++) { const p = l[i], q = l[i + 1], P = base + k * r + i, S = P + 1; if (k === 0 || k === 3) a.push(p, q, P, q, S, P); else a.push(p, P, q, q, P, S); } });
      return { e, r, attr: new THREE.BufferAttribute(new Uint16Array(a), 1) };
    });
    // Grond die na de klap zakt: per punt hoeveel en wanneer, en hoe de helling dan verandert. Blokken waar niets zakt krijgen dit niet en lezen nul
    const sink = (b, P, Nn) => {
      const n = P.length / 3, S = new Float32Array(n * 2), M = new Int8Array(n * 4), at = (a, i, j) => a[clamp(j, 0, N) * W + clamp(i, 0, N)], A = sh.after; let any = false, deep = 0;
      for (let o = 0; o < n; o++) { const i = Math.round((P[o * 3] + HALF) / CELL), j = Math.round((P[o * 3 + 2] + HALF) / CELL); let late = at(sh.late, i, j); const d = at(sh.D, i, j); if (!d) for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) late = Math.max(late, at(sh.late, i + a, j + c));
        const nx = at(A, i - 1, j) - at(A, i + 1, j), nz = at(A, i, j - 1) - at(A, i, j + 1), ny = 2 * CELL, l = Math.hypot(nx, ny, nz); S[o * 2] = d; S[o * 2 + 1] = late; deep = Math.min(deep, d); [nx, ny, nz].forEach((v, k) => { const m = (M[o * 4 + k] = Math.round(((v / l) * 127 - Nn[o * 4 + k]) / 2)); if (m) any = any || Math.abs(m) > 1; }); }
      if (deep < 0 || any) { b.setAttribute('aS', new THREE.BufferAttribute(S, 2)); b.setAttribute('aSN', new THREE.BufferAttribute(M, 4, true)); b.boundingSphere.radius -= deep; b.userData.deep = deep; }
    };
    for (let cj = 0; cj < C; cj++) for (let ci = 0; ci < C; ci++) {
      const lods = [1, 2, 4, 8].map((s, L) => {
        const n = Q / s, { r, e, attr } = idx[L], P = new Float32Array((r * r + 4 * r) * 3), Nn = new Int8Array((r * r + 4 * r) * 4);
        const put = (o, i, j, dy) => { const h = g(i, j), nx = g(i - 1, j) - g(i + 1, j), nz = g(i, j - 1) - g(i, j + 1), ny = 2 * CELL, l = Math.hypot(nx, ny, nz); P[o * 3] = i * CELL - HALF; P[o * 3 + 1] = h - dy; P[o * 3 + 2] = j * CELL - HALF; Nn[o * 4] = (nx / l) * 127; Nn[o * 4 + 1] = (ny / l) * 127; Nn[o * 4 + 2] = (nz / l) * 127; };
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(j * r + i, ci * Q + i * s, cj * Q + j * s, 0);
        e.forEach((l, k) => l.forEach((o, i) => put(r * r + k * r + i, ci * Q + (o % r) * s, cj * Q + ((o / r) | 0) * s, 1 + s * 0.8)));
        const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(P, 3)); b.setAttribute('normal', new THREE.BufferAttribute(Nn, 4, true)); b.setIndex(attr); b.computeBoundingSphere(); if (sh) sink(b, P, Nn); return b;
      });
      const m = new THREE.Mesh(lods[2], this.far); m.matrixAutoUpdate = false; this.group.add(m);
      { let lo = 1e9, hi = -1e9; const P = lods[0].attributes.position.array; for (let k = 1; k < (Q + 1) * (Q + 1) * 3; k += 3) { lo = Math.min(lo, P[k]); hi = Math.max(hi, P[k]); } lo += lods[0].userData.deep || 0; lods.lo = lo; lods.hi = hi; }
      this.chunks.push({ m, lods, lo: lods.lo, hi: lods.hi, x: (ci + 0.5) * Q * CELL - HALF, z: (cj + 0.5) * Q * CELL - HALF });
    }
  }
  detail(scale, lite) { this.scale = scale; if (lite !== this.lite) { this.lite = lite; this.near.dispose(); this.near = terrainMaterial(false, lite); } }
  update(cu) {
    let i = 0; for (const c of this.chunks) {
      if (!(c.m.visible = !!cu.sees(i++) && !cu.hidden(c.lo, c.hi))) continue;
      const d0 = Math.max(0, Math.hypot(c.x - cu.x, c.z - cu.z) - 45), d = d0 / this.scale, L = d < 40 ? 0 : d < 120 ? 1 : d < 280 ? 2 : 3, g = c.lods[L];
      if (c.m.geometry !== g) c.m.geometry = g; c.m.material = d0 > 95 ? this.far : this.near; const s = d0 < 45; if (c.m.receiveShadow !== s) c.m.receiveShadow = s;
    }
  }
}

// Modderhuid: per tegel van 8 m een net, dichtbij fijn en verderop grover. Alles in hooguit drie tekenopdrachten.
class MudSkin {
  constructor(world, scene, q) {
    this.soil = world.soil; this.reach = q.high ? 78 : 26 + 40 * q.lod; this.near = q.high ? 34 : 8 + 9 * q.lod; const n = this.soil.tiles.length, mat = mudMaterial(new THREE.Vector2(this.reach - 16, this.reach - 5));
    this.y = this.soil.tiles.map((t) => world.height(t.x + TILE / 2, t.z + TILE / 2));
    this.lods = [1, 2, 4].map((s) => {
      const c = CELLS / s, r = c + 1, P = new Float32Array(r * r * 3), Nn = new Float32Array(r * r * 3), I = []; for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) { P[(j * r + i) * 3] = i * s; P[(j * r + i) * 3 + 2] = j * s; Nn[(j * r + i) * 3 + 1] = 1; }
      for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const o = j * r + i; if ((i + j) & 1) I.push(o, o + r, o + 1, o + 1, o + r, o + r + 1); else I.push(o, o + r + 1, o + 1, o, o + r, o + r + 1); }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setIndex(I); const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iT', a);
      const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = -1; m.visible = false; scene.add(m); return { m, g, a, n: 0 }; // eerst tekenen: dekt het terrein eronder af
    });
  }
  update(cu) {
    for (const l of this.lods) l.n = 0;
    this.soil.tiles.forEach((t, k) => { const x = t.x + TILE / 2, z = t.z + TILE / 2, d = Math.sqrt(cu.dist2(x, z)) - TILE * 0.7; if (d > this.reach || !cu.seesAt(x, z) || !cu.inView(x, this.y[k], z, 6.5)) return; const l = this.lods[d < this.near ? 0 : d < this.near * 2 ? 1 : 2], [X, Y] = this.soil.slot(k); l.a.setXYZW(l.n++, t.x, t.z, X / (CELLS + 1), Y / (CELLS + 1)); });
    for (const l of this.lods) { l.m.visible = l.n > 0; l.g.instanceCount = l.n; if (l.n) { l.a.clearUpdateRanges(); l.a.addUpdateRange(0, l.n * 4); l.a.needsUpdate = true; } }
  }
}

export function rockGeo(seed, detail, flat = 1) {
  let g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'), 1e-3); const p = g.attributes.position, r = rng(seed), pl = [];
  for (let i = 0; i < 11; i++) { const v = new THREE.Vector3(r() - 0.5, (r() - 0.5) * flat, r() - 0.5).normalize(); pl.push([v, 0.62 + r() * 0.3]); }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of pl) { const k = v.dot(n); if (k > d) v.addScaledVector(n, (d - k) * 0.92); } v.multiplyScalar(0.94 + 0.22 * fbm(v.x * 2 + seed + v.z, v.y * 2 + v.z * 1.3, 3)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

// Rotsblok uit de wand: hoekig, met uitstekende en teruggesleten lagen.
function slabGeo(seed, fine) {
  let g = mergeVertices(new THREE.BoxGeometry(2, 2, 2, fine ? 3 : 1, fine ? 9 : 4, fine ? 3 : 1).deleteAttribute('uv').deleteAttribute('normal'), 1e-3); const p = g.attributes.position, r = rng(seed), L = Array.from({ length: 10 }, () => 0.80 + r() * 0.26), cut = Array.from({ length: 4 }, () => 1.05 + r() * 0.35);
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const t = (y + 1) / 2, k = L[Math.round(t * 9)] * (1.12 - 0.30 * t * t); [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([a, b], n) => { const o = (a * x + b * z) - cut[n]; if (o > 0) { x -= a * o * 0.5; z -= b * o * 0.5; } }); const w = 0.86 + 0.28 * fbm(x * 1.7 + seed * 3 + z, y * 1.6 + z * 1.3, 3); p.setXYZ(i, x * k * w, y * (0.94 + 0.12 * vnoise(x * 2 + seed, z * 2)), z * k * w); }
  g = toCreasedNormals(g, 0.5); return mergeVertices(g, 1e-3);
}

export function buildLandscape(world, root, q, scan = null, plants = null) { // scan = gescande rotsen, zie scan.js; plants = gefotografeerde bladeren, zie foliage.js
  world.plant(null); const scene = new THREE.Group(); root.add(scene); // alles hierin staat stil
  const terrain = new Terrain(world, scene, q.lod, !q.fine), skin = new MudSkin(world, scene, q), culler = new Culler(world), fields = []; const d = new THREE.Object3D(), r = rng(4242);
  // --- stenen ---
  const rm = rockMaterial(-0.6), vis = world.rocks.filter((k) => !k.hidden);
  if (scan) { // rechtop op de helling, en op maat van de bol waar wagens tegen botsen
    const up = new THREE.Vector3(), nn = [0, 0, 0], lie = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), kinds = scan.rocks.length;
    scan.rocks.forEach((g, v) => { const l = vis.filter((k) => Math.floor(k.rot * 50) % kinds === v).map((k) => { d.position.set(k.x, world.height(k.x, k.z) - k.r * 0.14, k.z); world.normal(k.x, k.z, nn); lie.setFromUnitVectors(Y, up.fromArray(nn).lerp(Y, 0.3).normalize()); d.quaternion.setFromAxisAngle(Y, k.rot).premultiply(lie); d.scale.set(k.r * 0.98, k.r * (0.5 + k.sq * 0.65), k.r * 0.98); d.updateMatrix(); return { m: d.matrix.clone(), r: k.r * 1.3 }; });
      if (l.length) fields.push(new Field(scene, l, { geo: g[q.high ? 0 : 1], lod: g[2], lodAt: q.high ? 55 : 28, mat: scanMaterial(scan, v), max: (r) => (90 + r * 177) * q.view, cast: true })); });
  } else for (let v = 0; v < 3; v++) {
    const l = vis.filter((k) => k.v === v).map((k) => { d.position.set(k.x, k.y - k.r * 0.15, k.z); d.rotation.set(k.rot * 0.3, k.rot, k.rot * 0.2); d.scale.set(k.r * 1.08, k.r * k.sq * 1.1, k.r); d.updateMatrix(); return { m: d.matrix.clone(), r: k.r }; });
    fields.push(new Field(scene, l, { geo: rockGeo(11 + v, q.high ? 3 : 2), lod: rockGeo(11 + v, 1), lodAt: q.high ? 55 : 28, mat: rm, max: (r) => (90 + r * 230) * q.view, cast: true }));
  }
  // --- wandblokken: breken de gladde canyonwand op in richels, pijlers en afgebroken hoeken. Alleen decor, ze staan buiten het rijvlak ---
  { const n = (q.high ? 1500 : 1000) * (world.trees.length ? 0.45 : 1), l = [[], []], nn = [0, 0, 0], sm = rockMaterial(-0.2); let got = 0;
    for (let t = 0; t < n * 14 && got < n; t++) {
      const R = world.routes[r() < 0.75 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 6 + Math.pow(r(), 1.5) * 44), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side, e = world.edgeAt(x, z); if (e < 7 || world.bare?.(x, z, 2)) continue; world.normal(x, z, nn); if (nn[1] > 0.62) continue;
      const s = Math.min(1.3 + 4.6 * r() * r(), (e - 3) * 0.42), tall = s * (0.8 + r() * 1.3), h = world.height(x, z), yaw = Math.atan2(nn[0], nn[2]) + (r() - 0.5) * 0.7; d.position.set(x - nn[0] * s * 0.45, h - tall * 0.25, z - nn[2] * s * 0.45); d.rotation.set((r() - 0.5) * 0.12, yaw, (r() - 0.5) * 0.12); d.scale.set(s * (0.9 + r() * 0.8), tall, s); d.updateMatrix(); l[got & 1].push({ m: d.matrix.clone(), r: Math.max(s * 1.8, tall) * 1.3 }); got++;
    }
    l.forEach((a, k) => fields.push(new Field(scene, a, { geo: (world.track.look.lava ? columnGeo : slabGeo)(21 + k, true), lod: (world.track.look.lava ? columnGeo : slabGeo)(21 + k, false), tall: true, lodAt: q.high ? 90 : 45, mat: sm, max: (r) => (130 + r * 34) * q.view }))); }
  // kiezels en brokken langs de rand
  { const n = (q.high ? 6000 : 2500) * (world.trees.length ? 0.4 : 1), l = []; for (let t = 0; t < n * 12 && l.length < n; t++) { const R = world.routes[r() < 0.8 ? 0 : 1], i = (r() * R.n) | 0, s = (r() < 0.5 ? -1 : 1) * (R.w[i] - 2.5 + Math.pow(r(), 1.6) * 16), x = R.x[i] - R.tz[i] * s + r() * 2, z = R.z[i] + R.tx[i] * s + r() * 2; if (world.edgeAt(x, z) < -2.5 || world.shift?.moves(x, z, 2) || (world.coast && world.coast.d(x, z) < 66)) continue; const sc = 0.07 + 0.3 * r() ** 3; d.position.set(x, world.height(x, z), z); d.rotation.set(r() * 6, r() * 6, r() * 6); d.scale.set(sc, sc * 0.7, sc * 0.9); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: sc }); } fields.push(new Field(scene, l, { geo: rockGeo(5, 0), mat: rm, max: (r) => (26 + r * 190) * q.view })); }
  // --- natuurlijke boog ---
  if (world.arch) { const A = world.arch, seg = 72, ring = 28, P = [], I = [], hgt = 17, half = A.half + 3; const c = (t) => { const a = Math.PI * t; return [-Math.cos(a) * half * (1 + 0.12 * Math.sin(a)), Math.pow(Math.sin(a), 0.62) * hgt]; };
    for (let i = 0; i <= seg; i++) { const t = i / seg, [cx, cy] = c(t), [ax, ay] = c(Math.max(0, t - 0.01)), [bx, by] = c(Math.min(1, t + 0.01)); let tx = bx - ax, ty = by - ay; const l = Math.hypot(tx, ty); tx /= l; ty /= l; const rad = 3.1 + 3.4 * Math.pow(Math.abs(t - 0.5) * 2, 2.2);
      for (let j = 0; j <= ring; j++) { const a = (j / ring) * Math.PI * 2, n = 0.68 + 0.75 * fbm(Math.cos(a) * 1.3 + t * 9, Math.sin(a) * 1.3 + 4 + t * 3, 4), sq = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 3.2) + Math.pow(Math.abs(Math.sin(a)), 3.2), 1 / 3.2), ox = Math.cos(a) * rad * n * sq, oz = Math.sin(a) * rad * 0.95 * n * sq, lx = cx - ty * ox, ly = cy + tx * ox - 3, up = Math.floor(ly / 1.6) * 0.0; P.push(A.x - A.tz * lx + A.tx * oz, A.y + ly + up, A.z + A.tx * lx + A.tz * oz); } }
    for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) { const a = i * (ring + 1) + j, b = a + ring + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g = mergeVertices(g, 1e-3); g.computeVertexNormals(); const mt = world.track.look.snow ? iceMaterial('ijsboog') : rockMaterial(-0.35); const m = new THREE.Mesh(g, mt); m.receiveShadow = true; scene.add(m); culler.prop(m, 700); }
  // --- verre mesa's en vlakte ---
  if (world.abyss === undefined) { const gs = []; for (let k = 0; k < (world.flight ? 0 : 26); k++) { if (world.isle !== undefined && k % 7 !== 2) continue; // rond een eiland hooguit wat eilanden in de verte
      const a = (k / 26) * Math.PI * 2 + r() * 0.2, R = (world.isle === undefined ? 680 : 1500) + r() * 900, rad = 45 + r() * r() * 190, h = (60 + r() * 120) * (world.track.look.snow ? 1.5 + rad / 160 : 1), seg = 72, alp = !!world.track.look.snow, rows = alp ? [[2.3, 0], [1.9, 0.12], [1.55, 0.25], [1.25, 0.37], [0.98, 0.50], [0.72, 0.64], [0.48, 0.79], [0.26, 0.93], [0.10, 1.02], [0, 1.05]] : [[1.75, 0], [1.45, 0.13], [1.16, 0.33], [1.03, 0.40], [1.0, 0.62], [0.95, 0.66], [0.92, 0.95], [0.88, 1.0], [0.3, 1.02], [0, 1.02]], P = [], I = [], low = world.coast ? 0.30 : 1, far = world.track.look.snow ? Math.max(R, 700 + rad * 2.5) : R, cx = Math.cos(a) * far, cz = Math.sin(a) * far, el = 0.5 + r() * 0.8;
      if (world.coast && cz + rad * 1.8 > world.coast.shore(cx)) continue; // niet in zee
      rows.forEach(([rr, y], j) => { for (let i = 0; i <= seg; i++) { const b = (i / seg) * Math.PI * 2, n = 0.55 + 0.85 * fbm(Math.cos(b) * 2.2 + k * 7, Math.sin(b) * 2.2 + 30, 5) + (alp ? 0.34 * (1 - Math.abs(2 * vnoise(Math.cos(b) * 5 + k * 5, Math.sin(b) * 5 + j * 0.35 + 9) - 1)) - 0.17 : j > 2 && j < 8 ? 0.10 * (vnoise(i * 0.9 + k * 3, 1) - 0.5) : 0); P.push(cx + Math.cos(b) * rad * rr * n, (world.isle === undefined ? 2 : -8) + y * h * low, cz + Math.sin(b) * rad * rr * n * el); } });
      for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const o = j * (seg + 1) + i, p = o + seg + 1; I.push(o, p, o + 1, o + 1, p, p + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); gs.push(g); }
    const pl = world.coast ? farLand() : new THREE.RingGeometry(500, 5000, 64, 6).rotateX(-Math.PI / 2).translate(0, 3.2, 0); pl.deleteAttribute('uv'); gs.push(pl);
    // binnen het vierkant van de hoogtekaart niets tekenen: ring begint op 500, net onder de rand
    const fm = rockMaterial(0.02, true); const flat = gs.pop(); if (world.isle === undefined) scene.add(new THREE.Mesh(flat, fm)); for (let k = 0; k < gs.length; k += 3) scene.add(new THREE.Mesh(mergeGeometries(gs.slice(k, k + 3)), fm)); }
  // --- struiken en gras ---
  const wild = plants && world.track.land.wild ? plants : null; if (wild) fields.push(...buildWild(world, scene, q, wild));
  else if (world.track.land.bush) { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
    for (let s = 0; s < 2; s++) for (let i = 0; i < (s ? 130 : 230); i++) { const x0 = 128 + s * 256 + (r() - 0.5) * 50, a = (r() - 0.5) * (s ? 1.5 : 2.6), l = (s ? 130 : 95) + r() * 100; c.strokeStyle = s ? `hsl(${36 + r() * 10},${38 + r() * 20}%,${34 + r() * 26}%)` : `hsl(${48 + r() * 26},${16 + r() * 16}%,${20 + r() * 22}%)`; c.lineWidth = s ? 1.6 : 2; c.beginPath(); c.moveTo(x0, 256); const ex = x0 + Math.sin(a) * l * 0.62, ey = 256 - Math.cos(a) * l; c.quadraticCurveTo(x0 + Math.sin(a) * l * 0.2, 256 - l * 0.6, ex, ey); c.stroke(); if (!s) for (let k = 0; k < 7; k++) { c.fillStyle = c.strokeStyle; const f = 0.45 + r() * 0.6; c.beginPath(); c.ellipse(lerp(x0, ex, f) + (r() - 0.5) * 14, lerp(256, ey, f) + (r() - 0.5) * 12, 3.6, 2, r() * 3, 0, 7); c.fill(); } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const mk = (s) => { const gs = [0, 1, 2].map((k) => { const g = new THREE.PlaneGeometry(1.7, 1).translate(0, 0.46, 0).rotateY((k * Math.PI) / 3); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * 0.5 + s * 0.5); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g; }); return mergeGeometries(gs); };
    const mat = propMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1 }, { key: 'bush', vpars: 'uniform vec3 uGale;', vert: 'transformed.x += sin(uTime*1.7+instanceMatrix[3].x)*0.05*position.y; { float gw = uGale.z*position.y*(0.42+0.10*sin(uTime*9.0+instanceMatrix[3].x*3.0)); transformed += (vec4(-gw*0.62,-gw*0.35,-gw*0.78,0.0)*instanceMatrix).xyz; }', normal: 'normal = normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);' });
    for (let s = 0; s < 2; s++) { const n = (q.high ? 3600 : 1500) * world.track.land.bush | 0, l = [];
      for (let tr = 0; tr < n * 14 && l.length < n; tr++) { const R = world.routes[r() < 0.8 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] - 0.5 + Math.pow(r(), 1.8) * 55), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side; if (world.edgeAt(x, z) < 0.3 || world.mudAt(x, z) > 0.3 || vnoise(x * 0.07 + s * 9, z * 0.07) < (world.coast ? 0.36 : 0.45) || (world.coast && world.coast.d(x, z) < 60)) continue; const nn = world.normal(x, z, [0, 0, 0]); if (nn[1] < 0.86) continue; const sc = 0.5 + r() * r() * 1.1; d.position.set(x, world.height(x, z) - 0.06, z); d.rotation.set(0, r() * 6, 0); d.scale.set(sc, sc * (0.7 + r() * 0.5), sc); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: sc }); }
      fields.push(new Field(scene, l, { geo: mk(s), mat, max: () => 135 * q.view })); } }
  // --- water in de doorwaadbare plassen ---
  const wm = waterMaterial(); for (const f of world.fords) { const g = new THREE.PlaneGeometry(f.w * 2, f.l * 2, f.dry ? Math.ceil(f.w * 2) : 1, f.dry ? Math.ceil(f.l * 2) : 1).rotateX(-Math.PI / 2); if (f.dry) { const P = g.attributes.position, I = [...g.index.array], a = Math.atan2(f.tx, f.tz), c = Math.cos(a), s = Math.sin(a), off = Array.from({ length: P.count }, (_, i) => f.dry(f.x + P.getX(i) * c + P.getZ(i) * s, f.z - P.getX(i) * s + P.getZ(i) * c)); g.setIndex(I.filter((_, i) => { const k = i - (i % 3); return !(off[I[k]] && off[I[k + 1]] && off[I[k + 2]]); })); } const m = new THREE.Mesh(g, wm); m.position.set(f.x, f.y, f.z); m.rotation.y = Math.atan2(f.tx, f.tz); m.renderOrder = 3; scene.add(m); culler.prop(m, 420); }
  buildProps(world, scene, r, culler); if (world.coast) fields.push(...buildCoast(world, scene, q, culler)); if (world.trees.length) fields.push(...(world.track.land.wood === 'spar' ? buildWinter : buildJungle)(world, scene, q, culler, plants));
  if (world.track.look.lava) fields.push(...buildVolcano(world, scene, q, culler, wild)); if (world.geysers) fields.push(...buildSprings(world, scene, q, culler)); if (world.cascades.length) fields.push(...buildCascades(world, scene, q, culler)); if (world.abyss !== undefined) fields.push(...buildSummit(world, scene, q, culler)); const lid = world.flight ? buildClouds(world, scene, q, culler) : null; if (lid) fields.push(lid);
  scene.updateMatrixWorld(true); scene.traverse((o) => { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; });
  const drop = (k) => scene.traverse((o) => { if (k === 'geometry') { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); } else if (o.material) { o.material.map?.dispose(); o.material.userData.own?.forEach((t) => t.dispose()); o.material.dispose(); } });
  // opruimen in twee stappen: vormen eerst, materialen pas als de volgende baan er staat, dan hoeven de shaders niet opnieuw vertaald te worden
  const view = q.view; return { culler, skin, lid, spare: () => terrain.chunks.flatMap((c) => c.lods.map((g, i) => [g, i < 2 ? terrain.near : terrain.far])), detail(q) { terrain.detail(q.lod, !q.fine); culler.reach = q.view / view; for (const f of fields) { f.amount?.(q.flakes); f.tune?.(q); } }, clear() { scene.removeFromParent(); for (const c of terrain.chunks) for (const g of c.lods) g.dispose(); drop('geometry'); }, dispose() { drop('material'); for (const f of fields) f.dispose?.(); terrain.near.dispose(); terrain.far.dispose(); skin.lods[0].m.material.dispose(); }, update(camera, car) { culler.update(camera, car); terrain.update(culler); skin.update(culler); for (const f of fields) f.update(culler); } };
}

function buildProps(world, scene, r, culler) {
  const M = world.main, st = [], d = new THREE.Object3D();
  const beam = (a, b, t = 0.09) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), g = new THREE.CylinderGeometry(t, t, l, 6); d.position.copy(A).lerp(B, 0.5); d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); d.scale.set(1, 1, 1); d.updateMatrix(); return g.applyMatrix4(d.matrix); };
  // startpoort
  const i = 0, y = M.y[i], X = M.w[i] + 1.5, gate = new THREE.Group(); const gy = (s) => world.height(M.x[i] - M.tz[i] * s, M.z[i] + M.tx[i] * s) - y;
  for (const s of [-1, 1]) { const b = gy(X * s) - 0.5; for (const [ox, oz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) st.push(beam([X * s + ox, b, oz], [X * s + ox, 9.2, oz], 0.1)); for (let k = 0; k < 7; k++) { const h = b + 0.5 + k * 1.35; st.push(beam([X * s - 0.6, h, -0.6], [X * s + 0.6, h + 1.3, -0.6], 0.05), beam([X * s - 0.6, h, 0.6], [X * s + 0.6, h + 1.3, 0.6], 0.05), beam([X * s + 0.6, h, -0.6], [X * s + 0.6, h + 1.3, 0.6], 0.05), beam([X * s - 0.6, h + 1.3, -0.6], [X * s - 0.6, h, 0.6], 0.05)); } }
  for (const h of [6.7, 9.2]) for (const z of [-0.6, 0.6]) st.push(beam([-X, h, z], [X, h, z], 0.1));
  for (let k = -10; k < 10; k++) st.push(beam([k * X / 10, k & 1 ? 6.7 : 9.2, -0.6], [(k + 1) * X / 10, k & 1 ? 9.2 : 6.7, -0.6], 0.05), beam([k * X / 10, k & 1 ? 6.7 : 9.2, 0.6], [(k + 1) * X / 10, k & 1 ? 9.2 : 6.7, 0.6], 0.05));
  const steel = new THREE.Mesh(mergeGeometries(st), propMaterial({ color: 0x57504a, metalness: 0.75, roughness: 0.5 })); steel.castShadow = true; gate.add(steel);
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 256; const c = cv.getContext('2d'); c.fillStyle = '#b3200d'; c.fillRect(0, 0, 2048, 256); c.fillStyle = '#e8d9bf'; c.font = 'italic 190px Anton, Impact, "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DUSTBREAK', 1024, 140);
  for (let k = 0; k < 2; k++) for (let a = 0; a < 8; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) & 1 ? '#14100d' : '#e8d9bf'; c.fillRect(k * (2048 - 512) + a * 64, b * 64, 64, 64); }
  c.globalAlpha = 0.18; for (let k = 0; k < 900; k++) { c.fillStyle = r() < 0.5 ? '#3a1c0e' : '#c79a6a'; c.beginPath(); c.arc(r() * 2048, 256 - r() * r() * 256, r() * 14, 0, 7); c.fill(); }
  const bt = new THREE.CanvasTexture(cv); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8; const ban = new THREE.Mesh(new THREE.PlaneGeometry(X * 2 - 1.6, 2.7), propMaterial({ map: bt, side: THREE.DoubleSide, roughness: 0.9 })); ban.position.set(0, 7.95, -0.75); ban.rotation.y = Math.PI; gate.add(ban); const b2 = ban.clone(); b2.position.z = 0.75; b2.rotation.y = 0; gate.add(b2);
  gate.position.set(M.x[i], y, M.z[i]); gate.rotation.y = Math.atan2(M.tx[i], M.tz[i]); scene.add(gate); gate.updateMatrixWorld(true); for (const o of gate.children) culler.prop(o, 520);
  if (world.belt) buildQuarry(world, scene, r, culler, beam, steel.material);
  // vlaggen langs de start en bij schansen
  const fg = new THREE.PlaneGeometry(0.95, 3.4, 4, 12); { const p = fg.attributes.position; for (let k = 0; k < p.count; k++) { const v = (p.getY(k) + 1.7) / 3.4, u = (p.getX(k) + 0.475) / 0.95; p.setXYZ(k, u * (0.95 - 0.5 * v * v) + v * v * 0.25, 1.3 + v * 3.4, 0); } }
  const spots = []; for (let k = -34; k < 40; k += 5) for (const s of [-1, 1]) spots.push([M, M.at(k), s * (M.w[M.at(k)] + 0.6)]); for (const j of world.jumps) for (const s of [-1, 1]) for (const k of [0, -4]) spots.push([j.R, j.R.at(j.i + k), s * (j.R.w[j.i] + 0.2)]);
  // per groepje samengevoegd: een tekenopdracht, en samen aan of uit
  const fm = propMaterial({ side: THREE.DoubleSide, vertexColors: true }, { key: 'flag', vpars: 'attribute vec2 aF; varying vec2 vF; uniform vec3 uGale;', pars: 'varying vec2 vF;', vert: 'vF = aF; transformed.xz += uGale.z*aF.x*(vec2(-0.25,-0.32)+vec2(0.11,0.15)*sin(uTime*19.0+position.y*2.3-aF.x*6.0+position.x)); transformed.xz += vec2(0.6,0.8)*sin(uTime*7.0+position.y*1.6-aF.x*4.0+position.x)*0.16*aF.x;', color: 'float st = step(0.5,fract(vF.y*0.6)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85,0.75,0.6), st*step(3.2,vF.y)); extra = diffuseColor.rgb*vec3(1.0,0.75,0.5)*0.75*bake.r;' });
  const col = [0xb3200d, 0xd9890f, 0x1d5c63, 0xded0b4], fl = [], po = [];
  const flush = (when) => { const f = new THREE.Mesh(mergeGeometries(fl), fm), p = new THREE.Mesh(mergeGeometries(po), steel.material); f.castShadow = true; scene.add(f, p); culler.prop(f, 330, when); culler.prop(p, 200, when); fl.length = po.length = 0; };
  spots.forEach(([R, k, s], n) => { const x = R.x[k] - R.tz[k] * s, z = R.z[k] + R.tx[k] * s, w = world.shift?.when(R, x, z) ?? 0, h = w === 2 ? world.shift.later(x, z) : world.height(x, z), g = fg.clone(), c = new THREE.Color(col[n % 4]), P = g.attributes.position, cs = new Float32Array(P.count * 3), aF = new Float32Array(P.count * 2); for (let q = 0; q < P.count; q++) { cs.set([c.r, c.g, c.b], q * 3); aF.set([P.getX(q) * 1.2, P.getY(q)], q * 2); } g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); g.setAttribute('aF', new THREE.BufferAttribute(aF, 2)); d.position.set(x, h, z); d.rotation.set(0, Math.atan2(-R.tx[k], -R.tz[k]) + 1.2 + r() * 0.4, 0); d.scale.set(1, 1, 1); d.updateMatrix(); fl.push(g.applyMatrix4(d.matrix)); po.push(new THREE.CylinderGeometry(0.025, 0.035, 4.8, 5).translate(x, h + 2.35, z)); if (fl.length === (n < 30 ? 10 : 4)) flush(w); }); if (fl.length) flush();
  // pijlborden in bochten
  const ac = document.createElement('canvas'); ac.width = 256; ac.height = 128; const a = ac.getContext('2d'); a.fillStyle = '#14100d'; a.fillRect(0, 0, 256, 128); a.fillStyle = '#f0a21a'; for (let k = 0; k < 3; k++) { a.beginPath(); const o = 22 + k * 74; a.moveTo(o, 14); a.lineTo(o + 30, 14); a.lineTo(o + 66, 64); a.lineTo(o + 30, 114); a.lineTo(o, 114); a.lineTo(o + 36, 64); a.fill(); } const at = new THREE.CanvasTexture(ac); at.colorSpace = THREE.SRGBColorSpace; const am = propMaterial({ map: at, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: at, emissiveIntensity: 0.18 });
  const bg = new Map(); for (const R of world.routes) for (let k = 0; k < R.n; k += 7) { if (Math.abs(R.k[k]) < 0.0125) continue; const s = R.k[k] > 0 ? 1 : -1, off = -s * (R.w[k] + 0.4), x = R.x[k] - R.tz[k] * off, z = R.z[k] + R.tx[k] * off; const w = world.shift?.when(R, x, z) ?? 0; if ((w === 2 ? world.edgeLater(x, z) : world.edgeAt(x, z)) < 0) continue; const h = w === 2 ? world.shift.later(x, z) : world.height(x, z), g = new THREE.PlaneGeometry(2.3, 1.15); if (s < 0) { const u = g.attributes.uv; for (let q = 0; q < u.count; q++) u.setX(q, 1 - u.getX(q)); } d.position.set(x, h + 1.45, z); d.rotation.set(0, Math.atan2(-R.tx[k], -R.tz[k]) - s * 0.35, 0); d.updateMatrix(); const key = Math.round(x / 60) + '_' + Math.round(z / 60) + '_' + w, e = bg.get(key) || bg.set(key, [[], [], w]).get(key); e[0].push(g.applyMatrix4(d.matrix)); e[1].push(new THREE.CylinderGeometry(0.05, 0.05, 2, 5).translate(x, h + 0.6, z)); }
  for (const [b, l, w] of bg.values()) { const m = new THREE.Mesh(mergeGeometries(b), am), n = new THREE.Mesh(mergeGeometries(l), steel.material); scene.add(m, n); culler.prop(m, 320, w); culler.prop(n, 140, w); }
  buildSigns(world, scene, culler, steel); buildDecks(world, scene, culler);
}

// Wegwijzers naar de droge paden, met erop wat voor pad het is: een aan de rand vlak voor de afslag, en een op de punt waar het pad loskomt van de baan.
function buildSigns(world, scene, culler, steel) {
  const M = world.main, d = new THREE.Object3D(), made = {}, paint = (text) => {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d');
  for (const k of [0, 1]) { // boven wijst naar rechts, onder naar links
    c.save(); c.translate(0, k * 256); c.fillStyle = '#e8dcc0'; c.fillRect(0, 0, 512, 256); c.fillStyle = '#1d5c63'; c.fillRect(12, 12, 488, 232); c.fillStyle = '#f4ead2'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '84px Anton, sans-serif'; c.fillText(text, 256, 74, 440);
    if (k) { c.translate(512, 0); c.scale(-1, 1); } c.beginPath(); for (const [x, y] of [[90, 158], [330, 158], [330, 126], [430, 182], [330, 238], [330, 206], [90, 206]]) c.lineTo(x, y); c.fill(); c.restore();
  }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const mat = propMaterial({ map, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.3 }); return mat; };
  for (const B of world.shift ? [...world.paths, world.shift.neu] : world.paths) {
    const fresh = B === world.shift?.neu, edgeAt = fresh ? world.edgeLater : world.edgeAt, text = fresh ? 'NIEUWE WEG' : B.bord || (world.slick ? 'VASTE GROND' : 'DROOG PAD'), mat = (made[text] ??= paint(text));
    const m = M.at(B.from + 24), side = Math.sign((B.x[24] - M.x[m]) * -M.tz[m] + (B.z[24] - M.z[m]) * M.tx[m]); // 1 = het pad ligt rechts
    const at = [], a = M.at(B.from - 4); for (const e of [1.6, 1.0, 2.4]) { const u = side * (M.w[a] + e), x = M.x[a] - M.tz[a] * u, z = M.z[a] + M.tx[a] * u; if (edgeAt(x, z) > 0.4) { at.push([x, z, M, a]); break; } }
    for (let i = 20; i < B.n / 2; i++) { const u = -side * (B.w[i] + 1.6), x = B.x[i] - B.tz[i] * u, z = B.z[i] + B.tx[i] * u; if (edgeAt(x, z) > 1.3) { at.push([x, z, B, i]); break; } }
    const boards = [], posts = []; for (const [x, z, R, i] of at) {
      const h = fresh ? world.shift.later(x, z) : world.height(x, z), g = new THREE.PlaneGeometry(4, 2), uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setY(q, uv.getY(q) * 0.5 + (side > 0 ? 0.5 : 0)); // de kaart staat op zijn kop: boven = 0,5 tot 1
      d.position.set(x, h + 2.7, z); d.rotation.set(0, Math.atan2(-R.tx[i], -R.tz[i]), 0); d.updateMatrix(); boards.push(g.applyMatrix4(d.matrix)); for (const s of [-1.5, 1.5]) posts.push(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5).translate(x - R.tz[i] * s - R.tx[i] * -0.06, h + 1.3, z + R.tx[i] * s - R.tz[i] * -0.06));
    }
    if (!boards.length) continue; const b = new THREE.Mesh(mergeGeometries(boards), mat), p = new THREE.Mesh(mergeGeometries(posts), steel.material); scene.add(b, p); culler.prop(b, 320, fresh ? 2 : 0); culler.prop(p, 140, fresh ? 2 : 0);
  }
}

// Zoutgroeve: een lopende band op een vakwerkbrug over de baan, met een storthoop aan het eind, en zoutbergen op de vlakte.
function buildQuarry(world, scene, r, culler, beam, steel) {
  const B = world.belt, g = new THREE.Group(), st = [], wide = B.half + 26, top = (u) => 11 + u * 0.16, y0 = (u, v = 0) => world.height(B.x - B.tz * u + B.tx * v, B.z + B.tx * u + B.tz * v) - B.y - 0.4;
  for (const v of [-0.9, 0.9]) { for (const h of [0, 1.7]) st.push(beam([-wide, top(-wide) + h, v], [wide, top(wide) + h, v], 0.1)); for (let k = 0; k < 24; k++) { const a = -wide + (k / 24) * 2 * wide, b = -wide + ((k + 1) / 24) * 2 * wide; st.push(beam([a, top(a) + (k & 1 ? 1.7 : 0), v], [b, top(b) + (k & 1 ? 0 : 1.7), v], 0.055)); } }
  for (const u of [-B.half, B.half, -wide + 4, wide - 4]) { for (const v of [-1, 1]) st.push(beam([u, y0(u, v * 1.8), v * 1.8], [u, top(u), v * 0.9], 0.15)); for (let h = Math.max(y0(u), -2) + 2; h < top(u) - 1; h += 2.6) { const w = (q) => 1.8 - 0.9 * clamp((q - y0(u)) / (top(u) - y0(u))); st.push(beam([u, h, -w(h)], [u, h + 2, w(h + 2)], 0.06), beam([u, h, w(h)], [u, h + 2, -w(h + 2)], 0.06)); } }
  const s = new THREE.Mesh(mergeGeometries(st), steel); s.castShadow = true; g.add(s);
  const paint = propMaterial({ vertexColors: true }), col = (q, c) => { const k = new THREE.Color(c), a = new Float32Array(q.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([k.r, k.g, k.b], i); q.deleteAttribute('uv'); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; }, len = 2 * wide * Math.hypot(1, 0.16), tilt = Math.atan(0.16);
  const parts = [col(new THREE.BoxGeometry(len, 0.12, 1.3).rotateZ(tilt).translate(0, top(0) + 0.35, 0), 0x1c1a18), col(new THREE.BoxGeometry(len, 0.1, 2.2).rotateZ(tilt).translate(0, top(0) + 1.85, 0), 0xc98a16)];
  for (let k = 0; k < 26; k++) { const u = -wide + (k + r()) * (2 * wide) / 26; parts.push(col(new THREE.ConeGeometry(0.55, 0.5, 6).rotateY(r() * 3).translate(u, top(u) + 0.6, 0), 0xe9e2d6)); }
  const m = new THREE.Mesh(mergeGeometries(parts), paint); m.castShadow = true; g.add(m);
  g.position.set(B.x, B.y, B.z); g.rotation.y = Math.atan2(B.tx, B.tz); scene.add(g); g.updateMatrixWorld(true); for (const o of g.children) culler.prop(o, 620);
  // zoutbergen: kegels met een ingezakte flank, alleen ruim buiten de baan
  const heaps = [], mat = rockMaterial(0.9); for (let t = 0; t < 3000 && heaps.length < 16; t++) {
    const R = world.main, i = (r() * R.n) | 0, h = 5 + r() * 8, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 20 + h * 1.5 + r() * 22), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side; if (R.c[i] > 0.35 || Math.abs(x) > 440 || Math.abs(z) > 440 || world.edgeAt(x, z) < 17 + h * 1.5 || heaps.some((q) => Math.hypot(q[0] - x, q[1] - z) < 24)) continue; heaps.push([x, z]);
    const c = new THREE.ConeGeometry(h * 1.6, h, 22, 6, true); c.deleteAttribute('uv'); const p = c.attributes.position; for (let k = 0; k < p.count; k++) { const X = p.getX(k), Y = p.getY(k), Z = p.getZ(k), n = 0.86 + 0.3 * fbm(X * 0.5 + t, Z * 0.5 + Y * 0.3, 3); p.setXYZ(k, X * n, Y < h * 0.45 ? Y : h * 0.42, Z * n); } let q = mergeVertices(c.deleteAttribute('normal'), 1e-3); q.computeVertexNormals(); const o = new THREE.Mesh(q, mat); o.position.set(x, world.height(x, z) + h / 2 - 1.2, z); scene.add(o); culler.prop(o, 520);
  }
}
