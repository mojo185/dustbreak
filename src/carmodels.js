// Procedurele voertuigen: carrosserie als loft langs +z, buizenframe, wielen met noppen.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { SPECS } from './vehicle.js';
import { carMaterial, carDepth, glassMaterial, U, BAKE_UV, SOIL } from './shading.js';
import { Rig, crewParts, BAR } from './crew.js';
import { Dents, dentable, refine, slice, force } from './dents.js';
import { HALF } from './world.js';
import { TILE, CELLS } from './soil.js';
import { depthFor } from './warm.js';
import { clamp, lerp, smooth } from './noise.js';
let FINE = true; // false = zelfde vorm met veel minder driehoeken, voor afstand en schaduw
let LUG = false;
const V = (x, y, z) => new THREE.Vector3(x, y, z), d = new THREE.Object3D(), UP = V(0, 1, 0);
const clean = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const tint = (g, c) => { g = clean(g); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, l, x, y, z, rx = 0, ry = 0, rz = 0) => { if (!FINE || LUG) { const g = clean(new THREE.BoxGeometry(w, h, l)); d.position.set(x, y, z); d.quaternion.setFromEuler(d.rotation.set(rx, ry, rz)); d.scale.set(1, 1, 1); d.updateMatrix(); return g.applyMatrix4(d.matrix); } d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.quaternion.setFromEuler(d.rotation); d.scale.set(1, 1, 1); d.updateMatrix(); const s = Math.min(w, h, l) * 0.18, sh = new THREE.Shape([[-w / 2 + s, -h / 2], [w / 2 - s, -h / 2], [w / 2, -h / 2 + s], [w / 2, h / 2 - s], [w / 2 - s, h / 2], [-w / 2 + s, h / 2], [-w / 2, h / 2 - s], [-w / 2, -h / 2 + s]].map((p) => new THREE.Vector2(...p))); return clean(new THREE.ExtrudeGeometry(sh, { depth: l - 2 * s, bevelSize: s, bevelThickness: s, bevelSegments: 1, bevelOffset: -s }).translate(0, 0, -(l - 2 * s) / 2)).applyMatrix4(d.matrix); };
const tube = (pts, r = 0.035, n = 7) => { if (!FINE) n = 3; const out = []; for (let i = 0; i < pts.length - 1; i++) { const a = V(...pts[i]), b = V(...pts[i + 1]), l = a.distanceTo(b); d.position.copy(a).lerp(b, 0.5); d.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); d.scale.set(1, 1, 1); d.updateMatrix(); out.push(clean(new THREE.CylinderGeometry(r, r, l, n, 1, true)).applyMatrix4(d.matrix)); if (FINE && i) out.push(clean(new THREE.SphereGeometry(r, n, 4)).translate(...pts[i])); } return mergeGeometries(out); };
const both = (f) => mergeGeometries([f(1), f(-1)]);
const cyl = (r1, r2, h, x, y, z, ax = 'y', n = 16) => { if (!FINE) n = 6; const g = clean(new THREE.CylinderGeometry(r1, r2, h, n)); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z); };
// doorsneden: [z, halve breedte onder, halve breedte boven, y onder, y boven, hoekigheid]
function loft(secs, crease = 0.7, sub = 3) {
  if (secs[0][0] > secs[secs.length - 1][0]) secs = [...secs].reverse(); // van achter naar voren, anders staan de vlakken binnenstebuiten
  const n = FINE ? 24 : 12, P = [], I = [], S = []; if (!FINE) sub = 1; else if (secs.length > 3) sub = 2; for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, a = secs[i], b = secs[i + 1]; S.push(a.map((v, q) => v + (b[q] - v) * t)); } S.push(secs[secs.length - 1]);
  for (const [z, wb, wt, y0, y1, p = 5] of S) for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2 + Math.PI / n, c = Math.cos(a), s = Math.sin(a), e = 2 / p, x = Math.sign(c) * Math.pow(Math.abs(c), e), y = Math.sign(s) * Math.pow(Math.abs(s), e), t = (y + 1) / 2; P.push(x * (wb + (wt - wb) * t), y0 + (y1 - y0) * t, z); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, e = b + n; I.push(a, b, c, b, e, c); }
  for (const [o, f] of [[0, 1], [(S.length - 1) * n, 0]]) for (let j = 1; j < n - 1; j++) f ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return clean(toCreasedNormals(g, crease));
}
// Plaatwerk uit een stuk: zijkant met echte wielkuipen en uitlopende schermen, afgeronde schouder en dek.
// w, belt, top, sill zijn functies van z; arches = [z, y, straal].
function hull({ z0, z1, n, arches, w, belt, top, sill, flare = 0.14, tum = 0.06, crown = 0.04 }) {
  const zs = new Set(), k0 = FINE ? n : Math.ceil(n / 3); for (let i = 0; i <= k0; i++) zs.add(z0 + ((z1 - z0) * i) / k0); for (const [zc, , R] of arches) for (const c of FINE ? [1.002, 0.998, 0.97, 0.9, 0.78, 0.62, 0.42, 0.21, 0] : [1.002, 0.998, 0.8, 0.4]) for (const q of [-1, 1]) zs.add(zc + q * c * R);
  const Z = [...zs].filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6).sort((a, b) => a - b), rows = FINE ? [0, 0.07, 0.2, 0.4, 0.62, 0.82, 1] : [0, 0.3, 1], P = [], I = [];
  const sec = (z) => {
    let lo = sill(z); for (const [zc, yc, R] of arches) if (Math.abs(z - zc) < R) lo = Math.max(lo, yc + Math.sqrt(R * R - (z - zc) ** 2)); const hi = Math.max(belt(z), lo + 0.05), W = w(z), o = [];
    const X = (y) => { let f = 0; for (const [zc, yc, R] of arches) { const e = Math.hypot(z - zc, y - yc) - R; f = Math.max(f, Math.exp(-((Math.max(0, e) / 0.17) ** 2)) * clamp((y - yc + 0.25) / 0.4)); } return W * (1 - tum * clamp((y - lo) / 0.8) ** 2) + flare * f; };
    o.push([X(lo) - 0.12, lo + 0.03], [X(lo) - 0.03, lo - 0.015]); for (const v of rows) { const y = lo + (hi - lo) * v; o.push([X(y), y]); } const x = X(hi), t = top(z); if (FINE) o.push([x - 0.02, hi + 0.025]); o.push([x - 0.07, Math.max(hi + 0.035, t)], [x - 0.11, t]); if (FINE) o.push([x * 0.45, t + crown * 0.8]); o.push([0, t + crown]); return o;
  };
  const S = Z.map(sec), m = S[0].length; for (const q of [1, -1]) { const b = P.length / 3; S.forEach((o, i) => o.forEach(([x, y]) => P.push(q * x, y, Z[i]))); for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = b + i * m + j, c = a + m; q > 0 ? I.push(a, a + 1, c, a + 1, c + 1, c) : I.push(a, c, a + 1, a + 1, c, c + 1); } }
  for (const [i, f] of [[0, 1], [S.length - 1, -1]]) { const b = P.length / 3; S[i].forEach(([x, y]) => P.push(x, y, Z[i], -x, y, Z[i])); for (let j = 0; j < m - 1; j++) { const a = b + j * 2; f > 0 ? I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return clean(toCreasedNormals(g, 0.62));
}
const ramp = (...p) => (z) => { if (z <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (z <= p[i][0]) return lerp(p[i - 1][1], p[i][1], smooth(p[i - 1][0], p[i][0], z)); return p[p.length - 1][1]; };
const well = (R, w, x, y, z) => tint(new THREE.CylinderGeometry(R, R, w, FINE ? 14 : 6, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(x, y, z), 0x0b0a09); // bovenste helft van de wielkuip
const flap = (x, z, y, w, h) => tint(box(w, h, 0.025, x, y - h / 2, z, 0.12), 0x0d0c0b);
// Een wiel met straal 1 en breedte 1; elk voertuig schaalt het naar zijn maat.
function wheel(fine = true) {
  const pr = [[0.62, -0.5], [0.86, -0.52], [0.95, -0.44], [0.97, 0], [0.95, 0.44], [0.86, 0.52], [0.62, 0.5]].map(([r, z]) => new THREE.Vector2(r, z)), out = [tint(new THREE.LatheGeometry(pr, fine ? 24 : 12).rotateZ(Math.PI / 2), 0x0c0b0a)], lugs = fine ? 18 : 0, rimC = 0xa89f93; LUG = true;
  for (let i = 0; i < lugs; i++) for (const s of [-1, 0, 1]) { const a = ((i + (s ? 0.5 : 0)) / lugs) * Math.PI * 2; out.push(tint(box(s ? 0.36 : 0.32, 0.09, 0.15, s * 0.33, 0.985, 0, 0, s * 0.45, s * -0.12).rotateX(a), 0x15120f)); }
  for (const s of [-1, 1]) { if (fine) out.push(tint(new THREE.LatheGeometry([[0.63, 0.46], [0.60, 0.50], [0.54, 0.42], [0.50, 0.1]].map(([r, z]) => new THREE.Vector2(r, z * s)), 18).rotateZ(Math.PI / 2), rimC)); for (let k = 0; k < (fine ? 6 : 3); k++) out.push(tint(box(0.12, fine ? 0.46 : 1.1, 0.15, -s * 0.3, fine ? 0.31 : 0, 0).rotateX((k / (fine ? 6 : 3)) * (fine ? 2 : 1) * Math.PI), rimC)); if (fine) out.push(tint(cyl(0.17, 0.19, 0.8, 0, 0, 0, 'x', 10), 0x2a2724)); if (fine) { out.push(tint(new THREE.LatheGeometry([[0.71, 0.47], [0.71, 0.53], [0.62, 0.53], [0.62, 0.47]].map(([r, z]) => new THREE.Vector2(r, z * s)), 24).rotateZ(Math.PI / 2), 0x7d756b), tint(bolts(Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [-s * 0.54, Math.cos(a) * 0.665, Math.sin(a) * 0.665]; }), 0.022), 0x2a2724), tint(bolts(Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; return [-s * 0.40, Math.cos(a) * 0.11, Math.sin(a) * 0.11]; }), 0.028), 0xb5aca0)); for (let i = 0; i < 9; i++) out.push(tint(slab(0.03, 0.10, 0.05, s * 0.5, 0.80, 0).rotateX((i / 9) * Math.PI * 2), 0x15120f)); } }
  out.push(tint(cyl(0.44, 0.44, 0.10, 0, 0, 0, 'x', 16), 0x8d857b)); LUG = false; return mergeGeometries(out.map(clean));
}
const turn = (g) => { g.bone = BAR; return g; }; // draait mee met het stuur
// Kleine details, alleen in de fijne vorm: boutjes, scharnieren, roosters.
const bolts = (pts, r = 0.014, ax = 'x') => mergeGeometries(pts.map((p) => clean(new THREE.CylinderGeometry(r, r * 1.2, r * 1.3, 6)).applyMatrix4(new THREE.Matrix4().makeRotationZ(ax === 'x' ? Math.PI / 2 : 0)).applyMatrix4(new THREE.Matrix4().makeRotationX(ax === 'z' ? Math.PI / 2 : 0)).translate(...p)));
const arc = (z, y, R, n, x) => Array.from({ length: n }, (_, i) => { const a = 0.35 + (i / (n - 1)) * (Math.PI - 0.7); return [x, y + Math.sin(a) * R, z + Math.cos(a) * R]; });
const slab = (w, h, l, x, y, z, rx, ry, rz) => { LUG = true; const g = box(w, h, l, x, y, z, rx, ry, rz); LUG = false; return g; }; // blokje zonder afgeschuinde randen
const mesh = (w, h, x, y, z, nx, ny, t = 0.012) => mergeGeometries([...Array.from({ length: nx }, (_, i) => slab(t, h, t, x - w / 2 + (w * (i + 0.5)) / nx, y, z)), ...Array.from({ length: ny }, (_, i) => slab(w, t, t, x, y - h / 2 + (h * (i + 0.5)) / ny, z))]);

const shapes = {
  motor(c1, c2) {
    const s = SPECS.motor, P = [], D = [], L = [], A = [], M2 = [], K2 = [], K = 0x171513, S2 = (f) => [1, -1].map(f);
    // tank en zijpanelen, zadel, spatborden
    P.push(tint(loft([[0.58, 0.07, 0.10, 0.20, 0.44, 4], [0.36, 0.14, 0.15, 0.16, 0.54, 4], [0.10, 0.12, 0.13, 0.20, 0.50, 4], [-0.06, 0.09, 0.10, 0.26, 0.42, 4]]), c1));
    for (const q of [1, -1]) P.push(tint(loft([[0.66, 0.025, 0.03, 0.10, 0.36, 4], [0.40, 0.03, 0.035, -0.02, 0.38, 4], [0.14, 0.02, 0.025, 0.10, 0.34, 4]]).translate(q * 0.18, 0, 0), c1), tint(loft([[-0.12, 0.02, 0.025, 0.12, 0.40, 4], [-0.45, 0.025, 0.03, 0.18, 0.46, 4], [-0.72, 0.02, 0.02, 0.32, 0.47, 4]]).translate(q * 0.13, 0, 0), c1));
    P.push(turn(tint(loft([[1.36, 0.05, 0.05, 0.26, 0.28, 4], [1.05, 0.08, 0.07, 0.34, 0.37, 4], [0.70, 0.07, 0.06, 0.36, 0.40, 4]]), c1)), tint(loft([[-0.62, 0.10, 0.09, 0.44, 0.48, 4], [-0.95, 0.09, 0.08, 0.48, 0.52, 4], [-1.18, 0.06, 0.05, 0.52, 0.55, 4]]), c1));
    D.push(tint(loft([[0.12, 0.09, 0.08, 0.44, 0.50, 5], [-0.35, 0.12, 0.10, 0.42, 0.50, 5], [-0.80, 0.09, 0.08, 0.46, 0.54, 5]]), 0x141210));
    // frame, blok, uitlaat, stuur
    D.push(...S2((q) => tint(tube([[q * 0.04, 0.42, 0.56], [q * 0.12, -0.16, 0.34], [q * 0.12, -0.20, -0.12], [q * 0.10, 0.38, -0.34], [q * 0.05, 0.42, -0.85]], 0.024), 0x8b2a16)));
    D.push(tint(box(0.24, 0.26, 0.40, 0, -0.06, 0.10), 0x3a3632), tint(cyl(0.10, 0.11, 0.26, 0, 0.12, 0.22, 'y', 10), 0x55504a), tint(cyl(0.11, 0.11, 0.30, 0, -0.08, -0.04, 'x', 12), 0x6d655c)); for (let i = 0; i < 4; i++) D.push(tint(box(0.26, 0.015, 0.26, 0, 0.04 + i * 0.05, 0.22), 0x7b736a));
    D.push(tint(tube([[-0.02, 0.14, 0.34], [-0.15, 0.02, 0.44], [-0.17, -0.10, 0.20], [-0.17, 0.10, -0.25]], 0.028), 0xa2937f), tint(cyl(0.06, 0.045, 0.46, 0, 0, 0, 'z', 10).rotateX(0.32).translate(-0.18, 0.24, -0.56), 0xb5aca0));
    D.push(turn(tint(tube([[0.38, 0.70, 0.36], [0.16, 0.62, 0.50], [-0.16, 0.62, 0.50], [-0.38, 0.70, 0.36]], 0.018), 0x9a9289)), ...S2((q) => turn(tint(cyl(0.026, 0.026, 0.13, q * 0.36, 0.695, 0.37, 'x', 7), K)))); D.push(turn(tint(box(0.24, 0.10, 0.10, 0, 0.56, 0.54, -0.4), K)));
    // koplampplaat en achterlicht
    P.push(turn(tint(loft([[0.74, 0.08, 0.11, 0.34, 0.60, 4], [0.68, 0.10, 0.13, 0.32, 0.62, 4]]), c1))); L.push(turn(cyl(0.065, 0.065, 0.03, 0, 0.47, 0.755, 'z'))); A.push(box(0.10, 0.04, 0.03, 0, 0.49, -1.17));
    for (const q of [1, -1]) D.push(tint(box(0.16, 0.025, 0.06, q * 0.20, -0.15, -0.06), 0x77706a));
    if (FINE) {
      // handkappen, spaken in de remschijven, ketting met tandwiel, radiateurs, kabels en een standaardje
      for (const q of [1, -1]) { K2.push(turn(tint(tube([[q * 0.44, 0.70, 0.36], [q * 0.40, 0.72, 0.47], [q * 0.27, 0.69, 0.47]], 0.012), K)), turn(tint(slab(0.15, 0.085, 0.015, q * 0.36, 0.715, 0.475, -0.2, q * 0.25), c1)), turn(tint(tube([[q * 0.31, 0.71, 0.42], [q * 0.42, 0.715, 0.42]], 0.008), 0xb5aca0)), tint(slab(0.05, 0.26, 0.13, q * 0.155, 0.24, 0.40, -0.2), 0x23201d)); for (let i = 0; i < 6; i++) M2.push(tint(slab(0.052, 0.008, 0.12, q * 0.156, 0.14 + i * 0.04, 0.42 - i * 0.008, -0.2), 0x7b736a)); }
      M2.push(tint(new THREE.TorusGeometry(0.115, 0.012, 4, 20).rotateY(Math.PI / 2).translate(0.10, -0.30, -0.80), 0xc78a12), tint(cyl(0.05, 0.05, 0.02, 0.10, -0.08, -0.16, 'x', 12), 0x8a8178)); K2.push(tint(tube([[0.10, -0.03, -0.16], [0.10, -0.19, -0.80]], 0.010, 4), 0x2a2622), tint(tube([[0.10, -0.13, -0.16], [0.10, -0.41, -0.80]], 0.010, 4), 0x2a2622));
      K2.push(turn(tint(tube([[0.10, 0.62, 0.52], [0.13, 0.50, 0.66], [0.10, 0.2, 0.68]], 0.007, 4), K)), turn(tint(tube([[-0.25, 0.68, 0.44], [-0.10, 0.52, 0.60], [-0.06, 0.30, 0.42]], 0.007, 4), K)), tint(tube([[0.12, -0.18, 0.02], [0.22, -0.30, -0.20]], 0.012, 5), 0x55504a)); M2.push(tint(bolts([[0.135, 0.30, 0.3], [0.135, 0.36, -0.3], [0.13, 0.02, 0.1], [-0.13, 0.02, 0.1], [-0.135, 0.30, 0.3]], 0.012), 0xb5aca0), tint(cyl(0.05, 0.05, 0.02, 0, 0.555, 0.30, 'y', 12), 0xb5aca0));
      for (let i = 0; i < 5; i++) K2.push(tint(slab(0.20, 0.006, 0.02, 0, 0.503, -0.05 - i * 0.12), 0x0a0908));
    }
    return { P, D, L, A, M: M2, K: K2, crew: { bike: true, suit: c2, accent: c1, helmet: c1 }, plate: [[0.16, 0.33, -0.44, 0.26, 0.20]], w: [0.13, 0.17], exhaust: [-0.18, 0.32, -0.82] };
  },
  buggy(c1, c2) {
    const s = SPECS.buggy, P = [], D = [], L = [], A = [], M = [], K = [];
    P.push(tint(hull({ z0: 0.5, z1: 2.0, n: 10, arches: [], w: ramp([0.5, 0.56], [1.1, 0.46], [1.7, 0.30], [2.0, 0.17]), belt: ramp([0.5, 0.44], [1.1, 0.34], [2.0, 0.10]), top: ramp([0.5, 0.60], [1.0, 0.50], [1.6, 0.30], [2.0, 0.15]), sill: ramp([0.5, -0.18], [1.4, -0.14], [2.0, 0.0]), tum: 0.2 }), c1));
    P.push(tint(both((q) => hull({ z0: -0.95, z1: 0.62, n: 8, arches: [], w: ramp([-0.95, 0.12], [-0.4, 0.21], [0.2, 0.20], [0.62, 0.09]), belt: ramp([-0.95, 0.34], [0.62, 0.24]), top: ramp([-0.95, 0.42], [0.62, 0.30]), sill: () => -0.17, tum: 0.15 }).translate(q * 0.66, 0, 0)), c1));
    for (const q of [-1, 1]) { P.push(tint(loft([[0.42, 0.10, 0.08, 0.40, 0.43, 4], [0.1, 0.14, 0.12, 0.47, 0.50, 4], [-0.36, 0.12, 0.10, 0.36, 0.40, 4]]).translate(q * 0.98, 0, s.hf), c1)); D.push(tint(tube([[q * 0.4, 0.2, s.hf - 0.1], [q * 0.95, 0.47, s.hf]], 0.02), 0x1b1917)); }
    P.push(tint(loft([[-0.55, 0.50, 0.42, 0.42, 0.66, 5], [-1.2, 0.42, 0.34, 0.46, 0.68, 5], [-1.7, 0.26, 0.2, 0.5, 0.62, 4]]), c1));
    P.push(tint(loft([[-1.22, 0.70, 0.70, 1.33, 1.35, 4], [-1.45, 0.70, 0.70, 1.36, 1.41, 4], [-1.70, 0.70, 0.70, 1.45, 1.47, 4]]), c1)); for (const q of [-1, 1]) P.push(tint(box(0.03, 0.24, 0.5, q * 0.68, 1.33, -1.45, -0.18), c1));
    P.push(tint(box(1.0, 0.04, 0.75, 0, 1.235, -0.12, 0.03), c1));
    const T = []; for (const q of [-1, 1]) T.push(tube([[q * 0.42, 0.48, 0.95], [q * 0.50, 1.20, 0.28], [q * 0.52, 1.22, -0.52], [q * 0.44, 0.60, -1.35], [q * 0.4, 0.1, -1.75]], 0.036), tube([[q * 0.62, 0.05, 0.62], [q * 0.66, 0.62, 0.15], [q * 0.64, 0.66, -0.6], [q * 0.44, 0.60, -1.35]], 0.03), tube([[q * 0.52, 1.22, -0.52], [q * 0.62, 0.0, -0.62]], 0.034), tube([[q * 0.50, 1.2, 0.28], [q * 0.65, 0.62, 0.12]], 0.026), tube([[q * 0.35, 0.62, -1.3], [q * 0.4, 1.32, -1.42]], 0.024));
    T.push(tube([[0.5, 1.2, 0.28], [-0.5, 1.2, 0.28]], 0.036), tube([[0.52, 1.22, -0.52], [-0.52, 1.22, -0.52]], 0.036), tube([[0.52, 1.2, -0.52], [-0.6, 0.1, -0.62]], 0.028), tube([[-0.52, 1.2, -0.52], [0.6, 0.1, -0.62]], 0.028), tube([[0.36, 0.16, 2.0], [-0.36, 0.16, 2.0]], 0.03), tube([[0.36, 0.16, 2.0], [0.3, -0.1, 1.6]], 0.03), tube([[-0.36, 0.16, 2.0], [-0.3, -0.1, 1.6]], 0.03), tube([[0.4, 0.1, -1.85], [-0.4, 0.1, -1.85]], 0.032));
    D.push(...T.map((g) => tint(g, 0x1b1917))); D.push(tint(box(0.7, 0.3, 0.9, 0, 0.02, 1.0), 0x1d1a17)); D.push(tint(box(1.15, 0.08, 2.9, 0, -0.18, -0.2), 0x141210));
    D.push(tint(box(0.62, 0.42, 0.62, 0, 0.18, -1.3), 0x34302c), tint(both((q) => cyl(0.05, 0.05, 0.55, q * 0.38, 0.3, -1.3, 'z')), 0x8a8178), tint(tube([[0.3, 0.3, -1.6], [0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(tube([[-0.3, 0.3, -1.6], [-0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(cyl(0.16, 0.16, 0.3, 0, 0.78, -1.0, 'z'), 0x55504a));
    D.push(tint(box(0.5, 0.7, 0.14, 0, 0.35, -0.42, -0.2), 0x23201d), tint(box(0.46, 0.10, 0.5, 0, 0.04, -0.12), 0x23201d));
    for (const q of [-1, 1]) { L.push(cyl(0.085, 0.085, 0.05, q * 0.17, 0.40, 1.42, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, q * 0.17, 0.40, 1.36, 'z'), 0x111111)); } for (let i = 0; i < 4; i++) { L.push(cyl(0.075, 0.075, 0.04, -0.33 + i * 0.22, 1.32, 0.33, 'z')); D.push(tint(cyl(0.09, 0.06, 0.1, -0.33 + i * 0.22, 1.32, 0.28, 'z'), 0x111111)); }
    A.push(box(0.16, 0.06, 0.03, 0.36, 0.5, -1.72), box(0.16, 0.06, 0.03, -0.36, 0.5, -1.72));
    if (FINE) {
      // kuipstoel met flappen, motorblok met spruitstuk, radiateur, voorruitloos dashboard, veerpoten, vlag en bouten
      for (const q of [-1, 1]) { K.push(tint(slab(0.05, 0.62, 0.22, q * 0.25, 0.38, -0.36, -0.2), 0x23201d), tint(slab(0.05, 0.22, 0.44, q * 0.25, 0.12, -0.10), 0x23201d), tint(slab(0.05, 0.16, 0.18, q * 0.16, 0.78, -0.42, -0.2), 0x23201d), tint(slab(0.04, 0.45, 0.012, q * 0.085, 0.5, -0.335, -0.2), 0x9c1f12)); for (let i = 0; i < 4; i++) M.push(tint(tube([[q * 0.24, 0.32, -1.10 - i * 0.11], [q * 0.36, 0.30, -1.12 - i * 0.11], [q * 0.38, 0.18, -1.2 - i * 0.09]], 0.020, 6), 0x9a8468)); M.push(tint(bolts([[q * 0.905, 0.27, 0.42], [q * 0.905, -0.06, 0.42], [q * 0.905, 0.29, -0.62], [q * 0.905, -0.06, -0.62]], 0.016), 0xb5aca0), tint(slab(0.015, 0.05, 0.10, q * 0.88, 0.32, -0.5), 0xb5aca0), tint(tube([[q * 0.36, 0.14, 1.82], [q * 0.66, 0.0, 1.62], [q * 0.70, 0.0, 1.15]], 0.026, 7), 0x1b1917)); }
      M.push(tint(mesh(0.62, 0.30, 0, 0.88, -1.23, 14, 1, 0.010), 0x8a8178)); K.push(tint(box(0.70, 0.34, 0.06, 0, 0.88, -1.19), 0x1d1a17), tint(slab(0.66, 0.10, 0.10, 0, 0.44, 0.40, 0.4), 0x171513), tint(tube([[-0.40, 1.32, -1.42], [-0.44, 2.35, -1.72]], 0.008, 4), 0x0c0b0a)); P.push(tint(slab(0.012, 0.18, 0.30, -0.44, 2.22, -1.86, 0.28), c1));
      for (let i = 0; i < 3; i++) M.push(tint(cyl(0.035, 0.035, 0.012, -0.12 + i * 0.12, 0.47, 0.345, 'z', 12), 0xd8cdbb)); K.push(tint(tube([[0.16, 0.78, -1.0], [0.22, 0.6, -1.15], [0.2, 0.38, -1.25]], 0.05, 8), 0x23201d)); M.push(tint(cyl(0.165, 0.165, 0.03, 0, 0.78, -0.84, 'z', 16), 0xb5aca0), tint(cyl(0.165, 0.165, 0.03, 0, 0.78, -1.16, 'z', 16), 0xb5aca0), tint(cyl(0.07, 0.07, 0.42, 0.52, 0.02, -1.0, 'z', 12), 0xa5301c), tint(slab(0.9, 0.015, 0.5, 0, -0.10, 1.75, 0.18), 0x9a9289));
      P.push(tint(slab(0.10, 0.03, 0.34, 0, 0.585, 1.02, 0.36), c2)); for (let i = 0; i < 3; i++) K.push(tint(slab(0.26, 0.012, 0.03, 0, 0.50 - i * 0.03, 1.24 + i * 0.09, 0.32), 0x0b0a09));
    }
    return { P, D, L, A, M, K, crew: { at: [0, 0.32, -0.18], suit: 0xd8cdbb, accent: c1, helmet: c2 }, plate: [[0.875, 0.10, -0.12, 0.66, 0.34]], decal: [[0.71, 1.41, -1.45, 0.42, 0.10]], w: [0.30, 0.40], exhaust: [0.32, 0.5, -1.98] };
  },
  pickup(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [], M = [], K = [];
    P.push(tint(hull({ z0: -2.42, z1: 2.42, n: 26, arches: [[1.72, -0.12, 0.64], [-1.62, -0.10, 0.66]], flare: 0.17, w: ramp([-2.42, 0.88], [-1.2, 0.93], [0.6, 0.93], [1.8, 0.88], [2.2, 0.80], [2.42, 0.66]), belt: ramp([-2.42, 0.86], [-1.0, 0.80], [0.8, 0.74], [1.7, 0.60], [2.25, 0.46], [2.42, 0.36]), top: ramp([-2.42, 0.50], [-1.12, 0.48], [-1.02, 0.82], [-0.92, 0.36], [0.55, 0.36], [0.72, 0.80], [1.7, 0.70], [2.25, 0.54], [2.42, 0.42]), sill: ramp([-2.42, 0.20], [-2.1, 0.08], [-1.0, -0.12], [1.0, -0.12], [2.42, 0.06]) }), c1));
    P.push(tint(loft([[-0.05, 0.76, 0.70, 1.28, 1.40, 6], [-0.35, 0.78, 0.70, 1.28, 1.42, 6], [-0.85, 0.77, 0.68, 1.27, 1.40, 6]]), c1));
    G.push(loft([[0.80, 0.80, 0.78, 0.76, 0.80, 8], [0.02, 0.80, 0.68, 0.76, 1.36, 8], [-0.80, 0.80, 0.67, 0.78, 1.36, 8], [-1.0, 0.78, 0.70, 0.78, 0.84, 8]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.80, 0.78, 0.80], [q * 0.70, 1.36, 0.0], [q * 0.69, 1.36, -0.82], [q * 0.79, 0.80, -1.02]], 0.042), 0x14120f), tint(tube([[q * 0.70, 1.36, -0.38], [q * 0.84, 0.8, -0.42]], 0.04), 0x14120f));
    P.push(tint(loft([[2.10, 0.20, 0.14, 0.56, 0.63, 4], [1.75, 0.30, 0.22, 0.64, 0.80, 5], [1.15, 0.34, 0.26, 0.72, 0.90, 5], [0.85, 0.34, 0.26, 0.74, 0.86, 5]]), c1)); D.push(tint(box(0.40, 0.09, 0.05, 0, 0.72, 1.97, 0.35), 0x060505));
    P.push(tint(loft([[-0.62, 0.70, 0.66, 1.40, 1.43, 4], [-1.02, 0.70, 0.66, 1.42, 1.47, 4], [-1.18, 0.70, 0.66, 1.47, 1.49, 4]]), c1));
    for (const q of [-1, 1]) { D.push(flap(q * 0.98, -2.34, 0.06, 0.40, 0.40), flap(q * 0.96, 1.00, -0.08, 0.34, 0.24), tint(tube([[q * 0.98, -0.18, 0.95], [q * 1.08, -0.20, 0.8], [q * 1.08, -0.20, -0.8], [q * 0.98, -0.18, -0.95]], 0.045), 0x1a1815), tint(loft([[0.50, 0.03, 0.02, 0.88, 1.02, 4], [0.66, 0.08, 0.06, 0.87, 1.03, 4], [0.72, 0.06, 0.05, 0.90, 1.0, 4]]).translate(q * 1.03, 0, 0), 0x15130f), tint(tube([[q * 0.86, 0.80, 0.62], [q * 0.98, 0.94, 0.62]], 0.02), 0x15130f)); }
    D.push(tint(box(1.62, 0.34, 0.05, 0, 0.60, -2.43), 0x1a1714), tint(both((q) => cyl(0.07, 0.07, 0.9, q * 0.60, 0.72, -1.72, 'y', 10).rotateX(0)), 0xc78a12), tint(tube([[0.55, 0.8, -0.95], [0.60, 2.35, -1.25]], 0.008), 0x0c0b0a));
    for (const q of [-1, 1]) for (const z of [1.72, -1.62]) D.push(well(0.65, 0.42, q * 0.72, -0.10, z)); for (const q of [-1, 1]) D.push(tint(box(0.02, 0.6, 0.02, q * 0.955, 0.42, 0.62), 0x120b08), tint(box(0.02, 0.62, 0.02, q * 0.96, 0.4, -0.86), 0x120b08), tint(box(0.04, 0.04, 0.16, q * 0.955, 0.64, -0.7), 0x1a1815)); D.push(tint(box(1.9, 0.14, 0.12, 0, 0.0, -2.42), 0x24211e), tint(box(0.5, 0.22, 0.06, 0, -0.22, -2.4), 0x6d655c)); D.push(tint(box(1.42, 0.5, 0.8, 0, 0.28, 1.45), 0x2b2724), tint(both((q) => cyl(0.09, 0.09, 0.7, q * 0.32, 0.56, 1.45, 'z', 8)), 0x8a8178), tint(box(0.5, 0.12, 0.4, 0, 0.60, 1.45), 0x6d655c), tint(box(1.66, 0.62, 1.62, 0, 0.24, -0.05), 0x100e0c)); D.push(tint(box(1.7, 0.2, 4.2, 0, -0.14, -0.1), 0x12100e), tint(box(1.5, 0.3, 1.3, 0, 0.18, -1.65), 0x191613));
    D.push(tint(box(1.16, 0.26, 0.08, 0, 0.27, 2.42), 0x0a0908)); for (let i = 0; i < 6; i++) D.push(tint(box(0.03, 0.24, 0.03, -0.45 + i * 0.18, 0.27, 2.47), 0x3b3631));
    D.push(tint(tube([[-0.72, -0.06, 2.35], [-0.66, 0.0, 2.66], [0.66, 0.0, 2.66], [0.72, -0.06, 2.35]], 0.05), 0x2a2622), tint(tube([[-0.42, 0.0, 2.66], [-0.38, 0.50, 2.58], [0.38, 0.50, 2.58], [0.42, 0.0, 2.66]], 0.04), 0x2a2622), tint(box(0.95, 0.04, 0.5, 0, -0.12, 2.48, 0.5), 0x9a9289));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.62, 0.3, -1.05], [q * 0.62, 1.40, -1.10], [q * 0.70, 0.3, -2.2]], 0.045), 0x1d1a17)); D.push(tint(tube([[0.62, 1.40, -1.10], [-0.62, 1.40, -1.10]], 0.045), 0x1d1a17));
    for (const q of [-0.36, 0.36]) D.push(wheelStub(0.44, 0.30).rotateX(-0.45).translate(q, 0.66, -1.62)); D.push(tint(cyl(0.12, 0.12, 0.7, 0, 0.46, -2.1, 'x'), 0xa5301c));
    for (const q of [-1, 1]) { L.push(box(0.20, 0.11, 0.05, q * 0.66, 0.30, 2.40, 0, q * 0.5)); D.push(tint(box(0.26, 0.17, 0.06, q * 0.66, 0.30, 2.365, 0, q * 0.5), 0x0a0908)); A.push(box(0.09, 0.26, 0.04, q * 0.80, 0.62, -2.44)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.085, 0.085, 0.04, -0.55 + i * 0.22, 1.50, 0.0, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, -0.55 + i * 0.22, 1.50, -0.06, 'z'), 0x0f0e0d)); } for (const q of [-0.18, 0.18]) L.push(cyl(0.08, 0.08, 0.04, q, 0.54, 2.63, 'z'));
    D.push(tint(tube([[0.95, -0.12, -0.6], [1.0, -0.1, -1.05]], 0.06), 0x8d857b));
    if (FINE) {
      for (const q of [-1, 1]) {
        // spatbordranden met bouten, deurgreep, scharnieren, raamnet, motorkappinnen, sleepogen, stoel
        for (const [z, y, R] of [[1.72, -0.12, 0.70], [-1.62, -0.10, 0.72]]) { const x = z > 0 ? 1.03 : 1.075; K.push(tint(tube(arc(z, y, R, 12, q * x), 0.028, 6), 0x15130f)); M.push(tint(bolts(arc(z, y, R + 0.055, 8, q * (x - 0.02)), 0.014), 0xb5aca0)); }
        M.push(tint(slab(0.02, 0.05, 0.09, q * 0.955, 0.66, 0.585), 0x55504a), tint(slab(0.02, 0.05, 0.09, q * 0.955, 0.16, 0.585), 0x55504a), tint(bolts([[q * 0.36, 0.835, 1.98 - 0.35], [q * 0.62, 0.79, 1.70]], 0.030, 'y'), 0xb5aca0), tint(tube([[q * 0.42, -0.08, 2.44], [q * 0.42, -0.08, 2.76], [q * 0.50, -0.08, 2.76], [q * 0.50, -0.08, 2.44]], 0.018, 6), 0xa5301c), tint(tube([[q * 0.70, -0.02, -2.42], [q * 0.70, -0.02, -2.56], [q * 0.60, -0.02, -2.56], [q * 0.60, -0.02, -2.42]], 0.018, 6), 0xa5301c));
        K.push(tint(box(0.44, 0.10, 0.46, q * 0.36, 0.40, -0.22), 0x1d1a17), tint(box(0.42, 0.56, 0.10, q * 0.36, 0.72, -0.52, -0.15), 0x1d1a17), tint(slab(0.05, 0.40, 0.16, q * 0.36 + 0.21, 0.74, -0.46, -0.15), 0x1d1a17), tint(slab(0.05, 0.40, 0.16, q * 0.36 - 0.21, 0.74, -0.46, -0.15), 0x1d1a17), tint(slab(0.22, 0.03, 0.05, q * 0.3, 0.845, 0.86, 0.1), 0x0b0a09));
        M.push(tint(tube([[q * 0.60, 0.42, -0.95], [q * 0.60, 1.30, -0.84], [q * 0.60, 1.31, -0.05], [q * 0.70, 0.80, 0.66]], 0.028, 7), 0xc9bfae)); // rolkooi binnen
        for (let i = 0; i < 4; i++) K.push(tint(slab(0.10, 0.012, 0.16, q * 0.50, 0.775 - i * 0.022, 1.28 + i * 0.075, 0.22, 0, q * -0.12), 0x0b0a09)); K.push(tint(tube([[q * 0.20, 0.835, 0.80], [q * 0.12, 0.98, 0.62]], 0.010, 4), 0x0c0b0a));
      }
      K.push(tint(slab(1.34, 0.16, 0.24, 0, 0.80, 0.52, 0.3), 0x171513), tint(mesh(1.12, 0.26, 0, 0.27, 2.47, 15, 4, 0.008), 0x3b3631), tint(mesh(1.5, 0.30, 0, 0.60, -2.465, 18, 4, 0.010), 0x34302c)); M.push(tint(cyl(0.05, 0.05, 1.0, 0, 0.0, 2.52, 'x', 12), 0x6d655c), tint(cyl(0.07, 0.07, 0.34, 0, 0.03, 2.54, 'x', 14), 0x9e968c), tint(slab(0.10, 0.09, 0.05, 0, 0.0, 2.72), 0xa5301c));
      // laadbak: brandstoftank, jerrycan, krik, radiateur met twee ventilatoren
      K.push(tint(box(0.24, 0.36, 0.16, 0.70, 0.52, -1.16), 0x5c2318), tint(slab(0.08, 0.05, 0.05, 0.70, 0.73, -1.16), 0x171513), tint(box(0.24, 0.36, 0.16, -0.70, 0.52, -1.16), 0x5c2318)); M.push(tint(slab(0.05, 0.05, 1.05, 0, 0.84, -1.55, -0.05), 0xa5301c), tint(tube([[0.22, 1.0, -1.12], [-0.22, 1.0, -1.12]], 0.02, 6), 0x1d1a17)); for (const q of [-0.32, 0.32]) { K.push(tint(new THREE.TorusGeometry(0.17, 0.02, 5, 18).translate(q, 1.12, -1.13), 0x0c0b0a)); for (let i = 0; i < 5; i++) K.push(tint(slab(0.04, 0.15, 0.012, 0, 0.085, 0, 0, 0.5).rotateZ((i / 5) * Math.PI * 2).translate(q, 1.12, -1.13), 0x1d1a17)); }
      M.push(tint(cyl(0.05, 0.062, 0.10, 1.0, -0.1, -1.09, 'z', 12), 0xb5aca0)); L.push(slab(1.0, 0.035, 0.02, 0, 0.155, 2.475)); D.push(tint(box(1.3, 0.05, 0.05, 0, 1.45, 0.0), 0x14120f));
    }
    return { P, D, L, A, G, M, K, crew: { at: [0.36, 0.60, -0.3], suit: 0x9c1f12, accent: 0xe6dcc8, helmet: c1 }, plate: [[0.945, 0.36, -0.10, 0.84, 0.52]], decal: [[0.93, 0.70, 0.10, 1.5, 0.13]], roof: [0, 1.432, -0.36, 0.8, 0.5], w: [0.38, 0.40], exhaust: [1.0, -0.1, -1.1] };
  },
  kolos(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [], M = [], K = [];
    const ar = [[1.95, -0.02, 0.92], [-1.85, -0.02, 0.93]]; P.push(tint(hull({ z0: -2.72, z1: 2.62, n: 26, arches: ar, flare: 0.22, tum: 0.03, w: ramp([-2.72, 1.03], [-2.4, 1.08], [2.2, 1.08], [2.5, 1.05], [2.62, 0.97]), belt: ramp([-2.72, 1.28], [0.45, 1.28], [0.62, 1.06], [2.5, 1.06], [2.62, 1.0]), top: ramp([-2.72, 1.32], [0.45, 1.32], [0.62, 1.10], [2.62, 1.06]), sill: ramp([-2.72, 0.35], [-2.5, 0.25], [-1.0, 0.30], [1.0, 0.16], [2.62, 0.12]) }), c1));
    P.push(tint(loft([[2.10, 0.98, 0.92, 1.92, 2.08, 8], [1.6, 1.0, 0.92, 1.92, 2.13, 8], [0.68, 1.0, 0.92, 1.92, 2.10, 8]]), c1)); P.push(tint(box(2.0, 0.85, 0.12, 0, 1.5, 0.68), c1));
    G.push(loft([[2.56, 1.0, 0.98, 1.06, 1.12, 9], [2.18, 1.01, 0.93, 1.08, 1.98, 9], [0.78, 1.01, 0.93, 1.08, 1.98, 9], [0.70, 1.0, 0.93, 1.08, 1.98, 9]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 1.01, 1.08, 2.58], [q * 0.94, 1.98, 2.18]], 0.055), 0x14120f), tint(tube([[q * 0.96, 1.96, 1.45], [q * 1.05, 1.08, 1.45]], 0.055), 0x14120f), tint(box(0.1, 0.42, 0.26, q * 1.28, 1.45, 2.35), 0x161411), tint(tube([[q * 1.0, 1.7, 2.3], [q * 1.28, 1.55, 2.35]], 0.025), 0x161411));
    for (const q of [-1, 1]) for (const z of [1.95, -1.85]) D.push(well(0.92, 0.5, q * 0.86, -0.02, z)); D.push(tint(box(1.9, 0.7, 2.3, 0, 0.72, 0.1), 0x100e0c), tint(box(1.5, 0.7, 0.3, 0, 0.62, 2.3), 0x2b2724)); D.push(tint(box(1.0, 0.36, 5.1, 0, -0.06, 0), 0x15120f)); P.push(tint(loft([[2.32, 0.90, 0.80, 2.10, 2.13, 4], [1.8, 0.92, 0.84, 2.12, 2.20, 5], [0.72, 0.90, 0.80, 2.10, 2.30, 5]]), c1)); D.push(tint(box(1.8, 0.06, 2.6, 0, 1.35, -1.15), 0x171412));
    for (const q of [-1, 1]) { D.push(flap(q * 1.12, -2.78, 0.42, 0.52, 0.62), flap(q * 1.12, 1.0, 0.30, 0.50, 0.40), tint(box(0.34, 0.05, 0.5, q * 1.10, 0.05, 0.75), 0x2a2622)); D.push(tint(cyl(0.11, 0.11, 2.3, q * 0.86, 1.35, 0.45), 0xb3aaa0), tint(cyl(0.15, 0.15, 1.0, q * 0.86, 1.15, 0.45), 0x5b544d), tint(cyl(0.24, 0.24, 1.1, q * 0.98, 0.10, 0.05, 'z'), 0x9e968c)); }
    D.push(tint(tube([[0.95, 1.36, 0.2], [0.95, 2.2, 0.1], [-0.95, 2.2, 0.1], [-0.95, 1.36, 0.2]], 0.07), 0x1d1a17), tint(tube([[0.95, 2.2, 0.1], [0.98, 1.36, -1.9]], 0.06), 0x1d1a17), tint(tube([[-0.95, 2.2, 0.1], [-0.98, 1.36, -1.9]], 0.06), 0x1d1a17)); for (const z of [-0.7, -1.75]) D.push(wheelStub(0.66, 0.42).rotateZ(Math.PI / 2).translate(0, 1.6, z));
    D.push(tint(box(2.3, 0.34, 0.3, 0, 0.0, 2.72), 0x2a2622), tint(box(1.5, 0.55, 0.05, 0, 0.58, 2.62), 0x0b0a09)); for (let i = 0; i < 5; i++) D.push(tint(box(1.5, 0.035, 0.04, 0, 0.38 + i * 0.1, 2.66), 0x4b453e)); D.push(tint(tube([[-0.8, 0.0, 2.9], [-0.8, 0.95, 2.82], [0.8, 0.95, 2.82], [0.8, 0.0, 2.9]], 0.06), 0x2a2622), tint(tube([[-0.8, 0.5, 2.86], [0.8, 0.5, 2.86]], 0.05), 0x2a2622));
    for (const q of [-1, 1]) { L.push(box(0.3, 0.2, 0.05, q * 0.86, 0.52, 2.64), cyl(0.12, 0.12, 0.04, q * 0.4, 0.98, 2.90, 'z')); D.push(tint(cyl(0.14, 0.1, 0.12, q * 0.4, 0.98, 2.84, 'z'), 0x111111)); A.push(box(0.3, 0.1, 0.05, q * 0.8, 0.45, -2.72)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.11, 0.11, 0.04, -0.7 + i * 0.28, 2.33, 2.02, 'z')); D.push(tint(cyl(0.13, 0.09, 0.14, -0.7 + i * 0.28, 2.33, 1.95, 'z'), 0x0f0e0d)); }
    if (FINE) {
      for (const q of [-1, 1]) {
        for (const [z, R] of [[1.95, 1.0], [-1.85, 1.01]]) { K.push(tint(tube(arc(z, -0.02, R, 12, q * 1.27), 0.036, 6), 0x15130f)); M.push(tint(bolts(arc(z, -0.02, R + 0.07, 9, q * 1.225), 0.018), 0xb5aca0)); }
        // treden, tankdop en banden, deurnaad met greep, luchthoorns, sleephaken, spiegelarm, hitteschild
        for (let i = 0; i < 3; i++) M.push(tint(slab(0.07, 0.04, 0.42, q * 1.13, 0.16 + i * 0.26, 0.72), 0x8a8178)); for (const z of [-0.25, 0.32]) M.push(tint(new THREE.TorusGeometry(0.248, 0.014, 4, 20).translate(q * 0.98, 0.10, z), 0x55504a)); M.push(tint(cyl(0.06, 0.06, 0.05, q * 1.02, 0.35, 0.05, 'y', 12), 0xa5301c));
        K.push(tint(slab(0.015, 0.74, 0.02, q * 1.092, 0.70, 0.62), 0x120b08), tint(slab(0.015, 0.90, 0.02, q * 1.045, 1.52, 0.80), 0x120b08)); M.push(tint(slab(0.03, 0.04, 0.18, q * 1.10, 0.98, 0.78), 0x55504a), tint(tube([[q * 0.66, 2.30, 1.0], [q * 0.66, 2.33, 1.62]], 0.035, 9), 0xc9bfae), tint(cyl(0.085, 0.035, 0.16, q * 0.66, 2.335, 1.68, 'z', 12), 0xc9bfae), tint(tube([[q * 0.55, -0.02, 2.86], [q * 0.55, -0.02, 3.0], [q * 0.42, -0.02, 3.0], [q * 0.42, -0.02, 2.86]], 0.03, 7), 0xa5301c));
        for (let i = 0; i < 5; i++) K.push(tint(slab(0.02, 0.10, 0.10, q * 1.012, 1.35, 0.86 + i * 0.001, 0), 0x0b0a09), tint(cyl(0.158, 0.158, 0.02, q * 0.86, 0.75 + i * 0.19, 0.45, 'y', 12), 0x2a2622)); M.push(tint(cyl(0.125, 0.112, 0.14, q * 0.86, 2.55, 0.45, 'y', 12), 0x6d5a48), tint(bolts([[q * 1.09, 0.92, 0.52], [q * 1.09, 0.50, 0.52], [q * 1.105, 1.24, -2.5], [q * 1.105, 1.24, 0.3], [q * 1.105, 0.46, -2.55]], 0.020), 0xb5aca0));
        K.push(tint(box(0.52, 0.12, 0.52, q * 0.5, 0.98, 1.40), 0x1d1a17), tint(box(0.50, 0.70, 0.12, q * 0.5, 1.36, 1.13, -0.12), 0x1d1a17), tint(tube([[q * 0.30, 1.10, 2.56], [q * 0.10, 1.42, 2.44]], 0.012, 4), 0x0c0b0a));
      }
      K.push(tint(slab(1.80, 0.22, 0.30, 0, 1.12, 2.28, 0.3), 0x171513), tint(mesh(1.44, 0.48, 0, 0.58, 2.655, 20, 3, 0.010), 0x34302c)); M.push(tint(cyl(0.09, 0.09, 0.7, 0, 0.02, 2.90, 'x', 14), 0x8a8178), tint(cyl(0.13, 0.13, 0.05, 0.36, 0.02, 2.90, 'x', 14), 0x55504a), tint(cyl(0.13, 0.13, 0.05, -0.36, 0.02, 2.90, 'x', 14), 0x55504a));
      // laadbak: gereedschapskist, spanbanden over de reservewielen, ladder achterop
      M.push(tint(box(1.7, 0.30, 0.34, 0, 1.53, -2.45), 0x8d857b), tint(slab(0.16, 0.06, 0.03, 0.4, 1.56, -2.635), 0x2a2622), tint(slab(0.16, 0.06, 0.03, -0.4, 1.56, -2.635), 0x2a2622)); for (const z of [-0.7, -1.75]) K.push(tint(slab(0.07, 0.015, 1.40, 0, 1.825, z), 0xc78a12)); for (const q of [-0.18, 0.18]) M.push(tint(tube([[q + 0.62, 0.30, -2.80], [q + 0.62, 1.30, -2.76]], 0.018, 6), 0x9e968c)); for (let i = 0; i < 4; i++) M.push(tint(slab(0.36, 0.025, 0.03, 0.62, 0.42 + i * 0.25, -2.79), 0x9e968c));
      A.push(cyl(0.05, 0.05, 0.05, 0.85, 2.235, 0.80, 'y', 10), cyl(0.05, 0.05, 0.05, -0.85, 2.235, 0.80, 'y', 10)); for (let i = 0; i < 5; i++) L.push(slab(0.10, 0.03, 0.02, -0.6 + i * 0.3, 2.135, 2.33));
    }
    return { P, D, L, A, G, M, K, crew: { at: [0.5, 1.20, 1.45], k: 1.12, suit: 0x2c5b62, accent: c2, helmet: 0xe6dcc8 }, plate: [[1.10, 0.74, 0.02, 0.92, 0.62]], decal: [[1.085, 1.16, -1.25, 2.3, 0.17], [1.02, 1.99, 1.4, 1.1, 0.10]], w: [0.50, 0.56], exhaust: [0.86, 2.55, 0.45] };
  },
  quad(c1, c2) {
    const P = [], D = [], L = [], A = [], M = [], K = [], INK = 0x171513, fr = (q, g) => { const o = g.translate(q, 0, 0); return o; };
    // kuip: neus, tank en zijpanelen
    P.push(tint(loft([[1.12, 0.09, 0.07, 0.10, 0.17, 4], [0.98, 0.20, 0.17, 0.06, 0.31, 4], [0.72, 0.25, 0.20, 0.08, 0.43, 4], [0.44, 0.22, 0.16, 0.12, 0.47, 4], [0.14, 0.15, 0.13, 0.16, 0.41, 4], [-0.02, 0.12, 0.10, 0.20, 0.34, 4]]), c1));
    for (const q of [1, -1]) {
      P.push(tint(fr(q * 0.62, loft([[1.13, 0.10, 0.09, 0.10, 0.125, 4], [1.00, 0.155, 0.14, 0.23, 0.265, 4], [0.80, 0.175, 0.16, 0.315, 0.355, 4], [0.58, 0.17, 0.155, 0.30, 0.34, 4], [0.38, 0.14, 0.13, 0.17, 0.205, 4], [0.27, 0.11, 0.10, 0.02, 0.05, 4]])), c1));
      P.push(tint(fr(q * 0.61, loft([[-0.22, 0.12, 0.11, 0.04, 0.07, 4], [-0.36, 0.17, 0.15, 0.20, 0.24, 4], [-0.56, 0.20, 0.18, 0.33, 0.375, 4], [-0.80, 0.20, 0.18, 0.34, 0.385, 4], [-1.02, 0.17, 0.15, 0.25, 0.285, 4], [-1.14, 0.12, 0.10, 0.15, 0.175, 4]])), c1));
      // bruggen van kuip naar scherm
      P.push(tint(loft([[0.92, 0.17, 0.16, 0.21, 0.25, 4], [0.70, 0.19, 0.17, 0.28, 0.33, 4], [0.50, 0.17, 0.15, 0.24, 0.29, 4]]).translate(q * 0.34, 0, 0), c1), tint(loft([[-0.42, 0.17, 0.15, 0.23, 0.28, 4], [-0.70, 0.19, 0.17, 0.31, 0.36, 4], [-0.98, 0.16, 0.14, 0.26, 0.30, 4]]).translate(q * 0.32, 0, 0), c1));
      P.push(tint(fr(q * 0.165, loft([[0.02, 0.02, 0.02, 0.12, 0.33, 4], [-0.40, 0.03, 0.025, 0.08, 0.34, 4], [-0.86, 0.025, 0.02, 0.16, 0.34, 4]])), c1));
      // voetplaat met beugel, frame, koplamp
      D.push(tint(box(0.24, 0.03, 0.34, q * 0.36, -0.19, 0.04), 0x77706a), tint(tube([[q * 0.22, -0.18, 0.42], [q * 0.56, -0.17, 0.26], [q * 0.56, -0.17, -0.18], [q * 0.22, -0.18, -0.34]], 0.022), 0x9a9289));
      D.push(tint(tube([[q * 0.14, 0.05, 1.06], [q * 0.20, -0.16, 0.86], [q * 0.20, -0.20, -0.60], [q * 0.13, 0.20, -0.98]], 0.026), 0x8b2a16), tint(tube([[q * 0.15, 0.30, 0.62], [q * 0.19, -0.18, 0.40]], 0.022), 0x8b2a16));
      L.push(box(0.10, 0.055, 0.03, q * 0.115, 0.225, 1.045, -0.5, q * 0.35)); D.push(tint(box(0.13, 0.085, 0.04, q * 0.115, 0.225, 1.03, -0.5, q * 0.35), 0x0a0908)); A.push(box(0.09, 0.04, 0.03, q * 0.26, 0.30, -1.06));
    }
    // blok, uitlaat, zadel, stuur, voorbeugel
    D.push(tint(box(0.26, 0.30, 0.46, 0, -0.02, -0.06), 0x3a3632), tint(cyl(0.11, 0.12, 0.24, 0, 0.12, 0.10, 'y', 10), 0x55504a), tint(cyl(0.12, 0.12, 0.34, 0, -0.08, -0.12, 'x', 12), 0x6d655c)); for (let i = 0; i < 4; i++) D.push(tint(box(0.27, 0.015, 0.27, 0, 0.04 + i * 0.045, 0.10), 0x7b736a));
    D.push(tint(tube([[0.06, 0.16, 0.22], [0.21, 0.08, 0.30], [0.23, 0.02, 0.0], [0.22, 0.16, -0.50]], 0.028), 0xa2937f), tint(cyl(0.065, 0.05, 0.44, 0, 0, 0, 'z', 10).rotateX(0.14).translate(0.20, 0.21, -0.86), 0xb5aca0));
    D.push(tint(loft([[0.10, 0.10, 0.08, 0.34, 0.41, 5], [-0.20, 0.155, 0.13, 0.32, 0.39, 5], [-0.55, 0.17, 0.145, 0.33, 0.41, 5], [-0.84, 0.12, 0.10, 0.36, 0.46, 5]]), 0x141210));
    D.push(turn(tint(tube([[0.38, 0.61, 0.30], [0.15, 0.55, 0.42], [-0.15, 0.55, 0.42], [-0.38, 0.61, 0.30]], 0.018), 0x9a9289)), ...[1, -1].map((q) => turn(tint(cyl(0.027, 0.027, 0.13, q * 0.36, 0.605, 0.31, 'x', 7), INK)))); D.push(turn(tint(box(0.22, 0.09, 0.09, 0, 0.555, 0.43, -0.3), INK)), tint(tube([[0, 0.52, 0.42], [0, 0.10, 0.60]], 0.03), 0x2a2622));
    D.push(tint(tube([[0.17, -0.10, 1.00], [0.20, -0.04, 1.24], [0.17, 0.17, 1.26], [-0.17, 0.17, 1.26], [-0.20, -0.04, 1.24], [-0.17, -0.10, 1.00]], 0.022), 0x1d1a17), tint(box(0.36, 0.025, 0.36, 0, -0.17, 0.98, 0.5), 0x9a9289), tint(tube([[0.20, 0.30, -0.95], [0.18, 0.26, -1.22], [-0.18, 0.26, -1.22], [-0.20, 0.30, -0.95]], 0.02), 0x1d1a17));
    if (FINE) {
      for (const q of [1, -1]) {
        // handkappen, remleidingen, profiel op de voetplaat, boutjes, radiateurlamellen
        K.push(turn(tint(slab(0.16, 0.085, 0.015, q * 0.35, 0.625, 0.415, -0.2, q * 0.25), c1)), turn(tint(tube([[q * 0.44, 0.61, 0.30], [q * 0.40, 0.63, 0.41], [q * 0.27, 0.60, 0.41]], 0.012), INK)), turn(tint(tube([[q * 0.25, 0.60, 0.37], [q * 0.12, 0.44, 0.56], [q * 0.12, 0.24, 0.70]], 0.007, 4), INK)));
        for (let i = 0; i < 6; i++) M.push(tint(slab(0.22, 0.02, 0.02, q * 0.36, -0.165, -0.09 + i * 0.055), 0xb5aca0)); K.push(tint(mesh(0.24, 0.30, 0, 0, 0, 6, 6, 0.008).rotateX(Math.PI / 2).translate(q * 0.40, -0.175, -0.10), 0x2a2622));
        M.push(tint(bolts([[q * 0.60, 0.362, 0.88], [q * 0.60, 0.35, 0.56], [q * 0.60, 0.385, -0.56], [q * 0.60, 0.39, -0.84]], 0.014, 'y'), 0xb5aca0), tint(tube([[q * 0.22, 0.42, -0.60], [q * 0.24, 0.47, -0.76], [q * 0.20, 0.42, -0.94]], 0.012, 5), 0x9a9289));
        for (let i = 0; i < 3; i++) K.push(tint(slab(0.012, 0.022, 0.13, q * (0.214 - i * 0.012), 0.20 + i * 0.055, 0.60, 0.15), 0x0b0a09)); P.push(tint(slab(0.05, 0.012, 0.32, q * 0.62, 0.352, 0.69, 0.03), c2), tint(slab(0.05, 0.012, 0.36, q * 0.61, 0.384, -0.70), c2));
      }
      K.push(tint(mesh(0.24, 0.13, 0, 0.12, 1.10, 8, 4, 0.008), 0x34302c), tint(tube([[0.17, 0.30, -0.98], [0.20, 1.55, -1.22]], 0.008, 4), 0x0c0b0a)); P.push(tint(slab(0.012, 0.18, 0.28, 0.20, 1.44, -1.35, 0.2), c2)); M.push(tint(cyl(0.045, 0.045, 0.02, 0, 0.455, 0.42, 'y', 12), 0xb5aca0), tint(cyl(0.045, 0.045, 0.20, 0, -0.02, 1.22, 'x', 12), 0x9e968c), tint(new THREE.TorusGeometry(0.05, 0.012, 5, 12).translate(0, -0.02, 1.27), 0xa5301c));
      for (let i = 0; i < 4; i++) K.push(tint(slab(0.26, 0.006, 0.02, 0, 0.396 + i * 0.004, -0.18 - i * 0.12), 0x0a0908)); M.push(tint(cyl(0.056, 0.05, 0.03, 0.20, 0.243, -1.085, 'z', 12), 0x55504a));
    }
    return { P, D, L, A, M, K, crew: { bike: true, quad: true, suit: c2, accent: c1, helmet: c1 }, plate: [[0.195, 0.22, -0.62, 0.24, 0.19]], w: [0.24, 0.30], exhaust: [0.2, 0.25, -1.12] };
  },
  super(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [], M = [], K = [], INK = 0x14120f;
    const ar = [[1.50, -0.21, 0.565], [-1.42, -0.15, 0.59]];
    // lage wig met hoge schermen: voorin een korte neus, achter de cabine het motordek
    P.push(tint(hull({ z0: -2.20, z1: 2.28, n: 28, arches: ar, flare: 0.13, tum: 0.10, crown: 0.02, w: ramp([-2.20, 0.90], [-1.5, 0.96], [-0.5, 0.93], [0.4, 0.86], [1.5, 0.92], [2.0, 0.82], [2.28, 0.58]), belt: ramp([-2.20, 0.40], [-1.4, 0.47], [-0.6, 0.41], [0.5, 0.31], [1.45, 0.41], [2.0, 0.19], [2.28, 0.03]), top: ramp([-2.20, 0.46], [-1.3, 0.52], [-0.62, 0.48], [-0.5, 0.18], [0.72, 0.18], [0.88, 0.36], [1.5, 0.375], [2.0, 0.18], [2.28, 0.05]), sill: ramp([-2.20, 0.02], [-1.9, -0.08], [-0.8, -0.24], [0.9, -0.24], [2.0, -0.16], [2.28, -0.10]) }), c1));
    P.push(tint(loft([[0.12, 0.62, 0.55, 0.60, 0.70, 6], [-0.20, 0.66, 0.56, 0.62, 0.745, 6], [-0.62, 0.64, 0.52, 0.62, 0.735, 6]]), c1), tint(loft([[-0.58, 0.60, 0.44, 0.44, 0.735, 5], [-1.05, 0.56, 0.36, 0.44, 0.64, 5], [-1.70, 0.46, 0.30, 0.44, 0.53, 5]]), c1));
    G.push(loft([[1.02, 0.70, 0.68, 0.30, 0.34, 8], [0.12, 0.76, 0.57, 0.30, 0.685, 8], [-0.58, 0.76, 0.53, 0.38, 0.70, 8], [-0.92, 0.72, 0.52, 0.42, 0.48, 8]]));
    // inlaten achter de deur, zijskirts, spiegels, stijlen
    for (const q of [-1, 1]) {
      D.push(tint(loft([[-0.36, 0.015, 0.012, 0.02, 0.30, 4], [-0.62, 0.05, 0.05, -0.08, 0.36, 4], [-0.80, 0.05, 0.05, -0.05, 0.36, 4]]).translate(q * 0.905, 0, 0), 0x0b0a09), tint(tube([[q * 0.74, 0.33, 1.00], [q * 0.575, 0.685, 0.12], [q * 0.535, 0.70, -0.58]], 0.028), INK), tint(tube([[q * 0.555, 0.69, -0.40], [q * 0.78, 0.38, -0.52]], 0.034), INK));
      D.push(tint(tube([[q * 0.90, -0.26, 0.86], [q * 1.02, -0.27, 0.70], [q * 1.02, -0.27, -0.70], [q * 0.92, -0.26, -0.84]], 0.040), 0x1a1815), tint(tube([[q * 0.80, 0.36, 0.72], [q * 0.97, 0.47, 0.70]], 0.014), INK)); P.push(tint(loft([[0.62, 0.05, 0.04, 0.44, 0.54, 4], [0.76, 0.07, 0.05, 0.43, 0.55, 4], [0.82, 0.04, 0.03, 0.46, 0.52, 4]]).translate(q * 1.0, 0, 0), c1));
      D.push(well(0.47, 0.36, q * 0.74, -0.17, 1.46), well(0.58, 0.40, q * 0.74, -0.15, -1.42)); D.push(flap(q * 0.98, -2.08, -0.02, 0.36, 0.34), flap(q * 0.95, 0.90, -0.14, 0.30, 0.20), tint(box(0.015, 0.50, 0.015, q * 0.885, 0.06, 0.80), 0x120b08), tint(box(0.015, 0.02, 1.10, q * 0.905, -0.12, 0.22), 0x120b08));
      // koplampen: smalle streep in een donkere kas, achterlichten als balk
      D.push(tint(box(0.36, 0.09, 0.10, q * 0.60, 0.135, 2.03, -0.30, q * 0.42), 0x0a0908)); L.push(box(0.30, 0.030, 0.05, q * 0.605, 0.160, 2.075, -0.30, q * 0.42), box(0.10, 0.045, 0.05, q * 0.50, 0.110, 2.125, -0.30, q * 0.42)); A.push(box(0.46, 0.045, 0.04, q * 0.54, 0.34, -2.215));
    }
    // bodemplaat, vloer, achterkant met diffuser, spoiler, dubbele uitlaat
    D.push(tint(box(1.62, 0.12, 3.9, 0, -0.27, 0), 0x12100e), tint(box(1.30, 0.40, 1.5, 0, 0.0, 0.0), 0x100e0c), tint(box(1.24, 0.04, 0.62, 0, -0.20, 2.14, -0.42), 0x9a9289), tint(box(1.66, 0.24, 0.05, 0, 0.22, -2.20), 0x0d0c0b), tint(box(1.30, 0.04, 0.55, 0, -0.17, -2.02, 0.42), 0x9a9289), tint(box(0.95, 0.14, 0.05, 0, -0.01, 2.27), 0x0a0908));
    P.push(tint(loft([[-1.92, 0.88, 0.86, 0.60, 0.615, 4], [-2.12, 0.90, 0.88, 0.64, 0.665, 4], [-2.30, 0.90, 0.88, 0.70, 0.715, 4]]), c1)); for (const q of [-0.55, 0.55]) D.push(tint(box(0.03, 0.18, 0.24, q, 0.55, -2.04), INK)); for (const q of [-0.13, 0.13]) D.push(tint(cyl(0.075, 0.065, 0.30, q, 0.36, -2.16, 'z', 12), 0xb5aca0));
    // terreinuitrusting: vier verstralers op de neus, dakrek met reservewiel, lichtbalk, trekogen
    D.push(tint(tube([[-0.42, 0.22, 1.90], [-0.40, 0.33, 1.96], [0.40, 0.33, 1.96], [0.42, 0.22, 1.90]], 0.018), INK)); for (let i = 0; i < 4; i++) { const x = -0.315 + i * 0.21; L.push(cyl(0.080, 0.080, 0.03, x, 0.345, 2.055, 'z')); D.push(tint(cyl(0.092, 0.06, 0.10, x, 0.345, 2.00, 'z'), 0x0f0e0d)); }
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.50, 0.70, 0.04], [q * 0.52, 0.83, -0.02], [q * 0.50, 0.83, -0.92], [q * 0.44, 0.62, -1.02]], 0.020), INK)); for (const z of [-0.04, -0.34, -0.64, -0.90]) D.push(tint(tube([[0.51, 0.83, z], [-0.51, 0.83, z]], 0.016), INK)); D.push(wheelStub(0.36, 0.24).rotateZ(Math.PI / 2).translate(0, 0.97, -0.50));
    D.push(tint(box(0.92, 0.09, 0.07, 0, 0.86, 0.04), 0x0f0e0d)); for (let i = 0; i < (FINE ? 8 : 1); i++) L.push(FINE ? slab(0.085, 0.055, 0.02, -0.385 + i * 0.11, 0.862, 0.082) : box(0.84, 0.055, 0.02, 0, 0.862, 0.082));
    if (FINE) {
      for (const q of [-1, 1]) {
        // opgeschroefde schermranden, deurgreep, roosters, stoel en rolkooi
        for (const [z, y, R] of ar) { const x = z > 0 ? 1.035 : 1.075; K.push(tint(tube(arc(z, y, R + 0.055, 13, q * x), 0.034, 6), 0x15130f)); M.push(tint(bolts(arc(z, y, R + 0.11, 9, q * (x - 0.03)), 0.013), 0xb5aca0)); }
        M.push(tint(slab(0.02, 0.025, 0.12, q * 0.90, 0.20, -0.22), 0x55504a), tint(tube([[q * 0.34, -0.12, 2.24], [q * 0.34, -0.12, 2.42], [q * 0.26, -0.12, 2.42], [q * 0.26, -0.12, 2.24]], 0.016, 6), 0xa5301c), tint(tube([[q * 0.60, 0.05, -0.62], [q * 0.50, 0.66, -0.50], [q * 0.52, 0.66, 0.08], [q * 0.68, 0.30, 0.86]], 0.022, 7), 0xc9bfae));
        K.push(tint(box(0.42, 0.08, 0.46, q * 0.33, -0.12, -0.08), 0x1d1a17), tint(box(0.40, 0.56, 0.09, q * 0.33, 0.20, -0.36, -0.28), 0x1d1a17)); for (let i = 0; i < 4; i++) K.push(tint(slab(0.045, 0.012, 0.26, q * (0.30 + i * 0.09), 0.400 - i * 0.002, 1.36, 0.05, 0, q * -0.05), 0x0b0a09));
        for (let i = 0; i < 4; i++) K.push(tint(slab(0.02, 0.015, 0.22, q * 0.965, 0.02 + i * 0.08, -0.70), 0x55504a)); K.push(tint(tube([[q * 0.16, 0.345, 0.98], [q * 0.10, 0.49, 0.72]], 0.008, 4), 0x0c0b0a)); M.push(tint(bolts([[q * 0.44, 0.335, 1.80], [q * 0.40, 0.55, -1.80]], 0.022, 'y'), 0xb5aca0)); D.push(tint(tube([[q * 0.72, 0.24, -2.22], [q * 0.70, 0.04, -2.36], [q * 0.30, 0.0, -2.38]], 0.026), 0x1d1a17));
      }
      D.push(tint(tube([[0.32, 0.0, -2.38], [-0.32, 0.0, -2.38]], 0.026), 0x1d1a17)); K.push(tint(slab(1.16, 0.12, 0.24, 0, 0.25, 0.66, 0.3), 0x171513), tint(mesh(0.92, 0.13, 0, -0.01, 2.30, 18, 4, 0.007), 0x34302c), tint(mesh(1.50, 0.18, 0, 0.20, -2.23, 22, 4, 0.009), 0x34302c)); for (let i = 0; i < 6; i++) K.push(tint(slab(0.62 - i * 0.04, 0.02, 0.07, 0, 0.695 - i * 0.030, -0.82 - i * 0.14, 0.45), 0x0b0a09));
      K.push(tint(slab(0.06, 0.012, 0.76, 0, 1.105, -0.50), 0xc78a12)); P.push(tint(slab(0.30, 0.010, 0.62, 0, 0.398, 1.32, 0.0), c2)); for (let i = 0; i < 4; i++) K.push(tint(slab(0.02, 0.16, 0.42, -0.45 + i * 0.3, -0.16, -2.08, 0.42), 0x1d1a17)); M.push(tint(cyl(0.082, 0.082, 0.03, 0.13, 0.36, -2.30, 'z', 14), 0x6d5a48), tint(cyl(0.082, 0.082, 0.03, -0.13, 0.36, -2.30, 'z', 14), 0x6d5a48));
    }
    return { P, D, L, A, G, M, K, crew: { at: [0.33, 0.07, -0.12], k: 0.92, suit: 0xd8cdbb, accent: c2, helmet: c1 }, plate: [[0.925, 0.10, 0.18, 0.66, 0.36]], decal: [[0.985, -0.19, 0.0, 1.1, 0.10]], w: [0.34, 0.42], exhaust: [0.13, 0.36, -2.34] };
  },
  monster(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [], M = [], K = [], INK = 0x14120f, TUBE = c2, ar = [[1.75, 0.22, 0.84], [-1.75, 0.22, 0.84]];
    // hoge pick-upcarrosserie, los op een buizenframe
    P.push(tint(hull({ z0: -2.36, z1: 2.36, n: 26, arches: ar, flare: 0.16, tum: 0.07, w: ramp([-2.36, 0.90], [-1.2, 0.95], [0.8, 0.95], [2.0, 0.92], [2.36, 0.78]), belt: ramp([-2.36, 1.24], [-0.9, 1.20], [0.8, 1.16], [1.9, 1.10], [2.36, 0.98]), top: ramp([-2.36, 1.02], [-1.10, 1.02], [-1.0, 1.26], [-0.9, 0.86], [0.55, 0.86], [0.72, 1.22], [1.8, 1.16], [2.36, 1.03]), sill: ramp([-2.36, 0.62], [-1.0, 0.46], [1.0, 0.46], [2.36, 0.56]) }), c1));
    P.push(tint(loft([[0.18, 0.76, 0.68, 1.64, 1.74, 6], [-0.25, 0.79, 0.70, 1.65, 1.79, 6], [-0.82, 0.77, 0.67, 1.64, 1.76, 6]]), c1)); G.push(loft([[0.86, 0.80, 0.78, 1.18, 1.22, 8], [0.20, 0.82, 0.70, 1.18, 1.71, 8], [-0.80, 0.82, 0.68, 1.20, 1.72, 8], [-1.0, 0.80, 0.70, 1.20, 1.27, 8]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.82, 1.20, 0.86], [q * 0.71, 1.71, 0.18], [q * 0.70, 1.72, -0.80], [q * 0.81, 1.22, -1.02]], 0.045), INK), tint(tube([[q * 0.71, 1.71, -0.30], [q * 0.86, 1.20, -0.34]], 0.042), INK));
    // blok door de motorkap met compressor en twee inlaten
    D.push(tint(box(0.62, 0.30, 0.86, 0, 1.24, 1.42), 0x3a3632), tint(box(0.40, 0.20, 0.66, 0, 1.46, 1.40), 0xb5aca0), tint(box(0.52, 0.17, 0.40, 0, 1.64, 1.44), 0x1a1815), tint(box(0.44, 0.11, 0.03, 0, 1.655, 1.645), 0x9c1f12), tint(cyl(0.10, 0.10, 0.06, 0, 1.44, 1.77, 'z', 14), 0x6d655c), tint(cyl(0.13, 0.13, 0.06, 0, 1.16, 1.88, 'z', 14), 0x6d655c)); for (const q of [-1, 1]) D.push(tint(box(0.16, 0.12, 0.76, q * 0.36, 1.33, 1.42, 0, 0, q * -0.5), c2));
    for (const q of [-1, 1]) for (let i = 0; i < 4; i++) D.push(tint(tube([[q * 0.36, 1.24, 1.12 + i * 0.19], [q * 0.62, 1.27, 1.10 + i * 0.19], [q * 0.74, 1.44, 1.02 + i * 0.19]], 0.042), 0xa2937f));
    // horens van de bizon, op de neus
    for (const q of [-1, 1]) { const h = [[0.34, 1.02, 2.38, 0.085], [0.60, 1.03, 2.50, 0.082], [0.80, 1.16, 2.58, 0.064], [0.86, 1.36, 2.60, 0.042], [0.80, 1.52, 2.60, 0.016]]; for (let i = 0; i < 4; i++) { const a = V(q * h[i][0], h[i][1], h[i][2]), b = V(q * h[i + 1][0], h[i + 1][1], h[i + 1][2]), g = new THREE.CylinderGeometry(h[i + 1][3], h[i][3], a.distanceTo(b) * 1.04, FINE ? 12 : 5); d.position.copy(a).lerp(b, 0.5); d.quaternion.setFromUnitVectors(UP, b.sub(a).normalize()); d.scale.set(1, 1, 1); d.updateMatrix(); D.push(tint(g.applyMatrix4(d.matrix), i > 2 ? 0x2a2622 : 0xe3d6ba)); } }
    // frame van buizen, assen met differentieel, veerbokken
    for (const q of [-1, 1]) { D.push(tint(tube([[q * 0.42, 0.42, 2.20], [q * 0.46, 0.06, 1.55], [q * 0.46, -0.16, 0.75], [q * 0.46, -0.16, -0.75], [q * 0.46, 0.06, -1.55], [q * 0.42, 0.46, -2.20]], 0.062), TUBE), tint(tube([[q * 0.46, 0.44, 1.95], [q * 0.50, 0.46, 0.0], [q * 0.46, 0.46, -1.95]], 0.052), TUBE)); for (const [a, b] of [[1.55, 1.05], [0.55, 1.05], [0.55, 0.0], [-0.55, 0.0], [-0.55, -1.05], [-1.55, -1.05]]) D.push(tint(tube([[q * 0.48, 0.45, b], [q * 0.46, Math.abs(a) > 1 ? 0.06 : -0.16, a]], 0.036), TUBE));
      for (const z of [1.75, -1.75]) D.push(tint(tube([[q * 0.50, 0.40, z + 0.30], [q * 0.62, 0.92, z], [q * 0.50, 0.40, z - 0.30]], 0.045), TUBE)); D.push(tint(tube([[q * 0.30, -0.18, 0.55], [q * 0.70, -0.40, 1.60]], 0.045), 0x9e968c), tint(tube([[q * 0.30, -0.18, -0.55], [q * 0.70, -0.40, -1.60]], 0.045), 0x9e968c)); }
    for (const z of [1.55, 0.6, -0.6, -1.55]) D.push(tint(tube([[0.46, Math.abs(z) > 1 ? 0.06 : -0.16, z], [-0.46, Math.abs(z) > 1 ? 0.06 : -0.16, z]], 0.045), TUBE)); D.push(tint(box(0.62, 0.36, 0.86, 0, 0.06, 0.05), 0x2b2724), tint(cyl(0.06, 0.06, 3.0, 0, -0.22, 0, 'z', 10), 0x8a8178), tint(box(1.60, 0.44, 1.66, 0, 0.68, -0.08), 0x100e0c), tint(box(1.70, 0.05, 1.30, 0, 0.98, -1.66), 0x191613));
    for (const q of [-1, 1]) for (const z of [1.75, -1.75]) D.push(well(0.86, 0.34, q * 0.78, 0.20, z));
    // neus, bumpers, lampen, laadbak met kooi en twee vlaggen
    D.push(tint(box(1.24, 0.26, 0.06, 0, 0.80, 2.36), 0x0a0908), tint(tube([[-0.70, 0.52, 2.30], [-0.64, 0.56, 2.56], [0.64, 0.56, 2.56], [0.70, 0.52, 2.30]], 0.06), 0x2a2622), tint(box(1.50, 0.20, 0.08, 0, 0.72, -2.38), 0x24211e)); for (let i = 0; i < 7; i++) D.push(tint(box(0.03, 0.24, 0.03, -0.48 + i * 0.16, 0.80, 2.40), 0x4b453e));
    for (const q of [-1, 1]) { L.push(box(0.22, 0.10, 0.05, q * 0.62, 0.84, 2.355, 0, q * 0.4)); D.push(tint(box(0.28, 0.17, 0.06, q * 0.62, 0.84, 2.32, 0, q * 0.4), 0x0a0908)); A.push(box(0.10, 0.22, 0.04, q * 0.80, 0.96, -2.38)); D.push(tint(tube([[q * 0.66, 1.0, -1.06], [q * 0.66, 1.80, -1.06], [q * 0.74, 1.10, -2.20]], 0.05), TUBE), tint(tube([[q * 0.66, 1.10, -2.10], [q * 0.78, 2.72, -2.42]], 0.012), 0x0c0b0a)); if (FINE) P.push(tint(slab(0.014, 0.34, 0.56, q * 0.77, 2.50, -2.68, 0.2), q > 0 ? c2 : c1)); }
    D.push(tint(tube([[0.66, 1.80, -1.06], [-0.66, 1.80, -1.06]], 0.05), TUBE), tint(tube([[0.66, 1.80, -1.06], [-0.74, 1.10, -2.20]], 0.034), TUBE), tint(tube([[-0.66, 1.80, -1.06], [0.74, 1.10, -2.20]], 0.034), TUBE), tint(cyl(0.20, 0.20, 0.86, 0, 1.22, -1.52, 'x', 16), 0xa5301c)); for (let i = 0; i < 5; i++) { L.push(cyl(0.095, 0.095, 0.04, -0.5 + i * 0.25, 1.89, 0.10, 'z')); D.push(tint(cyl(0.11, 0.08, 0.13, -0.5 + i * 0.25, 1.89, 0.035, 'z'), 0x0f0e0d)); }
    if (FINE) {
      for (const q of [-1, 1]) {
        for (const [z, y, R] of ar) { K.push(tint(tube(arc(z, y, R + 0.05, 13, q * 1.07), 0.034, 6), 0x15130f)); M.push(tint(bolts(arc(z, y, R + 0.11, 9, q * 1.05), 0.017), 0xb5aca0)); }
        K.push(tint(slab(0.018, 0.62, 0.02, q * 0.955, 0.84, 0.70), 0x120b08), tint(slab(0.018, 0.62, 0.02, q * 0.955, 0.84, -0.78), 0x120b08), tint(slab(0.04, 0.045, 0.18, q * 0.95, 1.06, -0.62), 0x55504a), tint(tube([[q * 0.86, 1.20, 0.68], [q * 1.02, 1.34, 0.66]], 0.02), INK), tint(box(0.10, 0.17, 0.20, q * 1.05, 1.36, 0.66), INK));
        M.push(tint(tube([[q * 0.62, 0.90, -0.92], [q * 0.62, 1.64, -0.80], [q * 0.63, 1.66, 0.16], [q * 0.74, 1.20, 0.76]], 0.034, 7), 0xc9bfae), tint(bolts([[q * 0.50, 1.215, 1.92], [q * 0.70, 1.20, 1.0]], 0.03, 'y'), 0xb5aca0), tint(tube([[q * 0.40, 0.56, 2.56], [q * 0.40, 0.56, 2.72], [q * 0.52, 0.56, 2.72], [q * 0.52, 0.56, 2.56]], 0.024, 6), 0xa5301c));
        for (const z of [1.45, 2.05, -1.45, -2.05]) M.push(tint(cyl(0.055, 0.055, 0.44, q * 0.60, 0.50, z, 'y', 10), 0xc78a12)); K.push(tint(mesh(0.02, 0.5, q * 0.75, 1.44, -0.62, 1, 5, 0.012), 0x34302c));
      }
      K.push(tint(box(0.50, 0.12, 0.52, 0, 0.74, 0.0), 0x1d1a17), tint(box(0.50, 0.76, 0.12, 0, 1.12, -0.30, -0.12), 0x1d1a17), tint(slab(1.50, 0.18, 0.26, 0, 1.18, 0.66, 0.3), 0x171513), tint(mesh(1.16, 0.24, 0, 0.80, 2.385, 16, 3, 0.009), 0x34302c), tint(tube([[0, 1.44, 1.81], [0.12, 1.30, 1.82], [0.12, 1.16, 1.90], [0, 1.03, 1.90], [-0.12, 1.16, 1.90], [-0.12, 1.30, 1.82], [0, 1.54, 1.81]], 0.018, 5), 0x0c0b0a));
      for (let i = 0; i < 7; i++) M.push(tint(slab(0.42, 0.022, 0.03, 0, 1.565, 1.12 + i * 0.09), 0x8a8178)); for (const z of [-1.28, -1.52, -1.76]) M.push(tint(new THREE.TorusGeometry(0.205, 0.012, 4, 18).rotateY(Math.PI / 2).translate((z + 1.52) * 1.2, 1.22, -1.52), 0x55504a)); P.push(tint(slab(0.34, 0.012, 0.80, 0, 1.815, -0.30, -0.02), c2)); K.push(tint(slab(0.92, 0.012, 0.05, 0, 1.30, 0.92, 0.2), 0x0b0a09));
    }
    return { P, D, L, A, G, M, K, crew: { at: [0, 1.00, -0.02], k: 1.06, suit: 0x2c5b62, accent: c2, helmet: 0xe6dcc8 }, plate: [[0.965, 0.76, -0.04, 0.80, 0.50]], decal: [[0.965, 1.08, -0.04, 1.3, 0.10]], w: [0.70, 0.70], exhaust: [0.74, 1.46, 1.3] };
  },
};
function wheelStub(R, w) { return wheel(FINE).scale(w, R, R); }

const PAL = [[0xd97a08, 0x1b1a19], [0x1f6f78, 0xe6dcc8], [0xe3d3b0, 0x9c1f12], [0x5c7a1e, 0x1b1a19], [0x24221f, 0xd97a08], [0xb8b0a4, 0x1f4d8a], [0x6d1f16, 0xd9b25a], [0xb81f0c, 0xefe6d6], [0x2f4a9c, 0xf0a21a], [0xe8e2d4, 0x2c6b4a], [0x7a3f8f, 0xe6dcc8], [0x3f8fb0, 0x24221f]];
const STYLE = [2, 0, 1, 3, 0, 1, 2, 1, 0, 3, 2, 1], cache = {};
const LOGO = ['Rood Ravijn', 'Zandkoorts', 'Kolos Diesel', 'Stofhart', 'Dune 9 Olie', 'Hamada Banden', 'Roestwerk', 'Dustbreak', 'Lianenkloof', 'Noordkam', 'Kiezel 4x4', 'IJswater'];
function plateTex(n, a, id) { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#e9dfcb'; x.fillRect(0, 0, 256, 160); x.fillStyle = a; x.fillRect(0, 0, 256, 20); x.fillRect(0, 140, 256, 20); x.fillStyle = '#17120e'; x.font = 'italic 112px Anton, Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 124, 85); x.fillStyle = '#15110e'; x.fillRect(0, 164, 256, 92); x.fillStyle = '#efe4cd'; x.font = 'italic 40px Anton, Impact, "Arial Black", sans-serif'; x.fillText(LOGO[id].toUpperCase(), 128, 188, 240); x.fillText(LOGO[(id + 3) % 8].toUpperCase(), 128, 234, 240); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

const MAT = { P: [0.32, 0.0, 0, 1], D: [0.52, 0.45, 0, 0], M: [0.30, 0.85, 0, 0], K: [0.78, 0.0, 0, 0], L: [0.2, 0, 1, 0], A: [0.4, 0, 2, 0], G: [0.08, 0, 0, 0] };
// Alles van een carrosserie in een geometrie: ruwheid, metaal en licht zitten in de hoekpunten.
// Losse onderdelen: elk driehoekje hoort op grond van zijn plaats bij een onderdeel (0 = vast aan het chassis).
export const HOOD = 1, LEFT = 2, RIGHT = 3, ROOF = 4, FRONT = 5, REAR = 6;
const PART = {
  motor: (k, x, y, z) => (k === 'R' ? ROOF : k === 'P' && z > 0.66 ? FRONT : k === 'P' && z < -0.6 ? REAR : k === 'P' && Math.abs(x) > 0.145 && z > 0.1 ? (x > 0 ? LEFT : RIGHT) : 0), // ROOF = de rijder
  buggy: (k, x, y, z, nx) => (y > 1.27 && z < -1.2 ? REAR : y > 1.2 && z > -0.75 && (k === 'P' || k === 'L' || z > 0.26) ? ROOF : k === 'P' && z > 1.0 && Math.abs(x) > 0.6 ? FRONT : k === 'P' && z > 0.52 ? HOOD : k === 'P' && Math.abs(x) > 0.43 && y < 0.6 && z > -1 ? (x > 0 ? LEFT : RIGHT) : 0),
  pickup: (k, x, y, z, nx, ny) => (y > 1.385 && z < 0.3 && z > -1.3 && Math.abs(x) < 0.8 ? ROOF : z > 2.47 ? FRONT : z < -2.36 && y > 0.3 ? REAR : z > 0.86 && ny > 0.55 && y > 0.4 && Math.abs(x) < 0.86 ? HOOD : k === 'P' && Math.abs(nx) > 0.55 && Math.abs(x) > 0.7 && z > -0.86 && z < 0.8 && y < 0.9 ? (x > 0 ? LEFT : RIGHT) : 0),
  quad: (k, x, y, z) => (k === 'R' ? ROOF : k !== 'P' ? 0 : z > 0.98 && Math.abs(x) < 0.4 ? FRONT : Math.abs(x) > 0.4 && z > 0 ? (x > 0 ? LEFT : RIGHT) : Math.abs(x) > 0.4 || z < -0.86 ? REAR : z > 0.36 ? HOOD : 0),
  super: (k, x, y, z, nx, ny) => (y > 0.655 && z < 0.35 && z > -0.95 ? ROOF : z > 2.2 ? FRONT : z < -2.12 && y > 0.05 ? REAR : z > 0.98 && ny > 0.55 && y > 0.12 && Math.abs(x) < 0.82 ? HOOD : k === 'P' && Math.abs(nx) > 0.5 && Math.abs(x) > 0.7 && z > -0.72 && z < 0.86 && y < 0.6 ? (x > 0 ? LEFT : RIGHT) : 0),
  monster: (k, x, y, z, nx, ny) => (y > 1.66 && z < 0.5 && z > -0.9 ? ROOF : z > 2.28 && y > 0.3 ? FRONT : z < -2.28 && y > 0.3 ? REAR : z > 0.82 && ny > 0.5 && y > 0.9 && Math.abs(x) < 0.8 ? HOOD : k === 'P' && Math.abs(nx) > 0.5 && Math.abs(x) > 0.7 && z > -0.86 && z < 0.8 && y < 1.3 ? (x > 0 ? LEFT : RIGHT) : 0),
  kolos: (k, x, y, z, nx) => (y > 2.03 && z > 0.6 ? ROOF : z > 2.69 ? FRONT : z < -2.66 && y > 0.4 ? REAR : z > 2.5 && y > 0.25 && y < 1.05 && Math.abs(x) < 0.8 ? HOOD : k === 'P' && Math.abs(nx) > 0.5 && y > 0.5 && y < 1.35 && z > -0.8 && z < 0.95 ? (x > 0 ? LEFT : RIGHT) : 0),
};
// Snijlijnen in het plaatwerk, op dezelfde maten als hierboven: [as, plek]
const CUTS = { motor: [[2, 0.66], [2, -0.6], [2, 0.1]], quad: [[2, 0.98], [2, 0], [2, 0.36], [2, -0.86], [0, 0.4], [0, -0.4]], buggy: [[2, 1], [2, 0.52], [2, -1], [0, 0.6], [0, -0.6], [1, 0.6]], pickup: [[2, 2.47], [2, -2.36], [2, 0.86], [2, 0.8], [2, -0.86], [0, 0.86], [0, -0.86]], super: [[2, 2.2], [2, -2.12], [2, 0.98], [2, 0.86], [2, -0.72], [0, 0.82], [0, -0.82]], monster: [[2, 2.28], [2, -2.28], [2, 0.82], [2, -0.86], [0, 0.8], [0, -0.8]], kolos: [[2, 2.69], [2, -2.66], [2, 0.95], [2, -0.8], [1, 0.5], [1, 1.35]] };
function markParts(type, k, g) {
  if (k === 'C') return void g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count), f = PART[type]; for (let i = 0; i < p.count; i += 3) { const c = [0, 0, 0], m = [0, 0, 0]; for (let j = 0; j < 3; j++) { c[0] += p.getX(i + j) / 3; c[1] += p.getY(i + j) / 3; c[2] += p.getZ(i + j) / 3; m[0] += n.getX(i + j) / 3; m[1] += n.getY(i + j) / 3; } a.fill(f(k, ...c, m[0], m[1]), i, i + 3); } g.setAttribute('aPart', new THREE.BufferAttribute(a, 1));
}
// Een onderdeel als eigen vorm, voor als het eraf vliegt. c = midden, r = maat.
function partGeo(geo, id) {
  const P = geo.attributes.aPart, I = [], x = geo.index.array; for (let i = 0; i < x.length; i += 3) if (Math.round(P.getX(x[i])) === id && Math.round(P.getX(x[i + 1])) === id && Math.round(P.getX(x[i + 2])) === id) I.push(x[i], x[i + 1], x[i + 2]); if (!I.length) return null;
  const map = new Map(), J = I.map((v) => (map.has(v) ? map.get(v) : (map.set(v, map.size), map.size - 1))), g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) { const d = new Float32Array(map.size * a.itemSize); if (k !== 'aPart') for (const [o, q] of map) for (let c = 0; c < a.itemSize; c++) d[q * a.itemSize + c] = a.array[o * a.itemSize + c]; g.setAttribute(k, new THREE.BufferAttribute(d, a.itemSize)); }
  for (let i = 0, a = g.attributes.aRig.array; i < a.length; i += 2) a[i] = 0; g.setIndex(J); g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3()); return { geo: g, bb, map: [...map.keys()], c, r: Math.max(0.06, Math.min(s.x, s.y, s.z) * 0.5), big: Math.max(s.x, s.y, s.z) };
}
// Omgevingsschaduw per hoekpunt: de carrosserie als grof blokjesmodel, en vanuit elk hoekpunt kijken hoeveel lucht er te zien is.
// Zo worden cabine, wielkuipen, grille en onderkant donker zonder iets te kosten tijdens het rijden.
const DIRS = (() => { const o = []; for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) { const l = Math.hypot(x, y, z); o.push([x / l, y / l, z / l]); } return o; })();
function voxels(geo) {
  const P = geo.attributes.position.array, I = geo.index.array, s = 0.07, g = { s, x: -1.6, y: -0.8, z: -3.2, nx: 46, ny: 54, nz: 92 }; g.d = new Uint8Array(g.nx * g.ny * g.nz);
  for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], l = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), n = Math.ceil(l / (s * 0.9)); for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v, k = (((P[a] * w + P[b] * u + P[c] * v - g.x) / s) | 0) + g.nx * ((((P[a + 1] * w + P[b + 1] * u + P[c + 1] * v - g.y) / s) | 0) + g.ny * (((P[a + 2] * w + P[b + 2] * u + P[c + 2] * v - g.z) / s) | 0)); if (k >= 0 && k < g.d.length) g.d[k] = 1; } }
  return g;
}
function occlude(geo, g) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, R = geo.attributes.aRig.array;
  for (let v = 0, n = P.length / 3; v < n; v++) {
    const o = v * 3, nx = N[o], ny = N[o + 1], nz = N[o + 2], x = P[o] + nx * 0.10, y = P[o + 1] + ny * 0.10, z = P[o + 2] + nz * 0.10; let sum = 0, tot = 0;
    for (const [a, b, c] of DIRS) { const w = a * nx + b * ny + c * nz; if (w < 0.2) continue; tot += w; let open = b < -0.3 ? 0.45 : 1; for (let q = 0.05; q < 0.95; q += 0.085) { const i = ((x + a * q - g.x) / g.s) | 0, j = ((y + b * q - g.y) / g.s) | 0, k = ((z + c * q - g.z) / g.s) | 0; if (i < 0 || j < 0 || k < 0 || i >= g.nx || j >= g.ny || k >= g.nz) break; if (g.d[i + g.nx * (j + g.ny * k)]) { open *= 0.15 + 0.7 * (q / 0.95); break; } } sum += open * w; }
    const lo = R[v * 2] ? 0.4 : 0.12; R[v * 2 + 1] = lo + (1 - lo) * Math.min(1, (sum / (tot || 1)) * 1.12); // de bestuurder blijft herkenbaar in een donkere cabine
  }
}
const rigs = {}; // vorm in rust, een per type
function bodyGeo(type, id, fine) {
  FINE = fine; const [c1, c2] = PAL[id], S = shapes[type](c1, c2), out = [], put = (g, k, mat, bone) => { if (k === 'P' && fine) for (const [as, at] of CUTS[type]) g = slice(g, as, at); const n = g.attributes.position.count, m = new Float32Array(n * 4), b = new Float32Array(n * 2); for (let i = 0; i < n; i++) { m.set(mat, i * 4); b[i * 2] = bone; b[i * 2 + 1] = 1; } g.setAttribute('aMat', new THREE.BufferAttribute(m, 4)); g.setAttribute('aRig', new THREE.BufferAttribute(b, 2)); markParts(type, k, g); out.push(k === 'C' || k === 'R' ? g : refine(g, !fine ? 0.9 : k === 'P' ? 0.27 : 0.7)); };
  for (const k of ['P', 'D', 'M', 'K', 'L', 'A', ...(fine ? [] : ['G'])]) for (let g of S[k] || []) { const bone = g.bone || 0; g = clean(g); if (!g.attributes.color) g = tint(g, k === 'L' ? 0xfff1d8 : k === 'G' ? 0x0a0c0d : 0x660a04); put(g, k, MAT[k], bone); }
  for (const [g, col, mat, bone] of crewParts((rigs[type] ??= new Rig(S.crew)), S.crew, fine)) put(tint(g, col), S.crew.bike && bone ? 'R' : 'C', mat, bone);
  FINE = true; const geo = mergeVertices(mergeGeometries(out), 1e-4); occlude(geo, (cache['v' + type] ??= voxels(geo))); return { S, geo: dentable(geo) };
}
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), X = V(1, 0, 0), Z = V(0, 0, 1), X1 = V(0, 0, 0), Z1 = V(0, 0, 0), shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), shadowMats = shadowMat.clone(); // de tweede voor alle wielen samen: een gedeeld materiaal wisselt elk beeld van shader
// Alleen in de schaduwkaart tekenen: buiten die ronde staat het aantal driehoeken op nul.
function caster(o, g) { const n = new THREE.BufferGeometry(); for (const k of ['position', 'aRig', 'aPart', 'aDent']) if (g.attributes[k]) n.setAttribute(k, g.attributes[k]); n.setIndex(g.index); n.setDrawRange(0, 0); n.boundingSphere = g.boundingSphere; o.geometry = n; o.castShadow = true; o.onBeforeShadow = () => n.setDrawRange(0, Infinity); o.onAfterShadow = () => n.setDrawRange(0, 0); return o; }
// Veerpoot: schroefveer om een demper, lengte 1 langs z
function coil() { const p = []; for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 12; p.push(V(Math.cos(a), Math.sin(a), 0.12 + (i / 60) * 0.76 - 0.5)); } return clean(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 60, 0.2, 4)); }

const FIRST = -3; // wagens eerst tekenen: wat er achter zit hoeft dan niet meer uitgerekend te worden
// Alle wielen en draagarmen van alle auto's samen: drie tekenopdrachten in totaal.
export class Fleet {
  constructor(scene, cars, q) {
    this.q = q; const N = Math.max(8, cars.length), mk = (g, n, m, sh) => { const o = new THREE.InstancedMesh(g, m, n); if (!m.transparent) o.renderOrder = FIRST; o.frustumCulled = false; o.receiveShadow = sh; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
    const rub = carMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }, { key: 'rubber', instanced: true }); this.w = [cache.wh ??= mergeVertices(wheel(true), 1e-4), cache.wl ??= mergeVertices(wheel(false), 1e-4)].map((g, i) => { g = g.clone(); const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 36), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDirt', a); const o = mk(g, N * 9, rub, !i); o.dirt = a; return o; });
    this.arms = mk(cache.arm ??= clean(new THREE.CylinderGeometry(1, 1.2, 1, 6, 1, true).rotateX(Math.PI / 2)), N * 8, new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.5 }), false); this.arms.setColorAt(0, new THREE.Color()); this.c = [new THREE.Color(0x3a3531), new THREE.Color(0xc78a12)];
    this.coils = mk(cache.coil ??= coil(), N * 4, new THREE.MeshStandardMaterial({ color: 0xc78a12, metalness: 0.2, roughness: 0.45 }), false); this.arms.castShadow = true; this.cine = false; // cine = van dichtbij gefilmd, dus eerder de fijne vorm
    this.ws = caster(mk(this.w[1].geometry, N * 5, shadowMats, false), this.w[1].geometry); // schaduw van de wielen
    this.pan = mk(cache.pan ??= new THREE.BoxGeometry(1, 1, 1), 180, new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.5 }), false); this.pan.setColorAt(0, new THREE.Color());
    // zachte schaduw onder de auto, ook waar geen zon komt
    // een netje dat de hoogte van de grond volgt, met donkere plekken waar de banden staan
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: U, vertexShader: `varying vec2 u; varying vec2 k; uniform sampler2D tGround,tSoil,tSoilIx; ${BAKE_UV} ${SOIL}
      void main(){ u=position.xz*2.0; vec4 w=instanceMatrix*vec4(position,1.0); k=vec2(instanceMatrix[3].w,instanceMatrix[0].w); w.w=1.0; float h=texture2D(tGround,bakeUv(w.xz)).r+0.035; vec2 tp=(w.xz+${HALF.toFixed(1)})/${TILE.toFixed(1)}; vec4 ix=texelFetch(tSoilIx,ivec2(tp),0); if(ix.b>0.5) h+=max(0.0,soilH(soilPx(floor(ix.rg*255.0+0.5),fract(tp)*${CELLS.toFixed(1)}))); w.y=h; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: 'varying vec2 u; varying vec2 k; void main(){ vec2 a=abs(u); float d=length(max(a-vec2(0.22,0.42),0.0)/vec2(0.72,0.56)), b=1.0-smoothstep(0.0,1.0,d); vec2 q=(vec2(abs(a.x-k.y),a.y-0.62))/vec2(k.y>0.1?0.23:0.6,0.17); float t=exp(-dot(q,q)*1.6)*(1.0-smoothstep(0.85,1.0,max(a.x,a.y))); gl_FragColor=vec4(0.012,0.007,0.005,max(b*0.70,t*0.85)*k.x); }' });
    this.blob = mk(cache.blob ??= new THREE.PlaneGeometry(1, 1, 6, 10).rotateX(-Math.PI / 2), N, bm, false); this.blob.renderOrder = 2;
    this.views = cars.map((c) => new CarView(c, scene, q, this)); this.scene = scene;
  }
  spare() { return this.views.flatMap((v) => v.parts.filter(Boolean).map((p) => [p.geo, v.partMat])); } // onderdelen die er nog aan zitten, zie warm.js
  wheel(lo, m, v, burnt) { const o = this.w[lo]; if (o.count >= o.instanceMatrix.count) return; o.setMatrixAt(o.count, m); o.dirt.setXYZW(o.count, v.mud, v.wet.value, burnt, v.dust); o.count++; }
  panel(o, q) { const p = this.pan; if (p.count >= 180) return; p.setMatrixAt(p.count, M4.compose(o.p, q, o.s)); p.setColorAt(p.count++, o.col); }
  arm(m, k) { const o = k === 2 ? this.coils : this.arms; if (o.count >= o.instanceMatrix.count) return; if (k === 2) return void o.setMatrixAt(o.count++, m); o.setMatrixAt(o.count, m); o.setColorAt(o.count++, this.c[k]); }
  update(dt, race, cu, menu) {
    this.w[0].count = this.w[1].count = this.arms.count = this.pan.count = this.blob.count = this.ws.count = this.coils.count = 0; for (const v of this.views) v.update(dt, race, cu, menu);
    for (const o of [...this.w, this.arms, this.pan, this.blob, this.ws, this.coils]) { o.visible = o.count > 0; for (const a of [o.instanceMatrix, o.dirt, o.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, o.count * a.itemSize); a.needsUpdate = true; } }
  }
}
export class CarView {
  constructor(car, scene, q, fleet) {
    this.car = car; this.fleet = fleet; this.scene = scene; this.q = q; const s = car.spec, k = car.type + car.look, hi = (cache['h' + k] ??= bodyGeo(car.type, car.look, true)), lo = (cache['l' + k] ??= bodyGeo(car.type, car.look, false)), S = hi.S; this.dirt = { value: new THREE.Vector4() }; this.root = new THREE.Group(); scene.add(this.root); this.wd = S.w; this.exhaust = S.exhaust; this.shape = S;
    this.wet = { value: 0 }; this.gone = new Array(8).fill(0); this.pose = { value: this.gone.map(() => new THREE.Matrix4()) }; this.strain = this.gone.slice(); this.swing = this.gone.map(() => ({ a: 0, v: 0, s: 1 })); this.bend = [0, 0, 0, 0]; this.lastHit = [-9, 0]; this.mud = 0; this.drip = 0; this.dust = 0.12 + car.look * 0.02; this.n = [0, 1, 0]; const wh = { value: new THREE.Vector4(s.hf, s.hr, ...s.paint) }, lc = new THREE.Color(PAL[car.look][1]), liv = { value: new THREE.Vector4(lc.r, lc.g, lc.b, STYLE[car.look]) }; this.crew = new Rig(S.crew); const bones = { value: this.crew.bones }, o = { dirt: this.dirt, wet: this.wet, wh, liv, pose: this.pose, bones, vertexMat: true }, mk = (g, m) => { const e = new THREE.Mesh(g, m); e.renderOrder = m.transparent ? 0 : FIRST; this.root.add(e); return e; };
    this.hi = mk(hi.geo, carMaterial({ vertexColors: true, ...(q.coat && { clearcoat: 1, clearcoatRoughness: 0.12 }) }, { ...o, key: 'body', coat: q.coat, bump: true })); this.hi.receiveShadow = true; this.lo = mk(lo.geo, carMaterial({ vertexColors: true }, { ...o, key: 'body' }));
    this.shadow = caster(mk(lo.geo, shadowMat), q.high ? hi.geo : lo.geo); this.shadow.customDepthMaterial = carDepth(this.pose, bones); this.glass = S.G ? mk(cache['g' + k] ??= dentable(refine(mergeGeometries(S.G.map(clean)), 0.25)), glassMaterial()) : null;
    const nr = [7, 23, 88, 41, 15, 66, 9, 1, 54, 32, 77, 11][car.look], pg = (cache['p' + k] ??= (() => { const l = [], uv = (g, v0, v1) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setY(i, v0 + (v1 - v0) * a.getY(i)); return g; }; for (const [L, v0, v1] of [[S.plate, 0.375, 1], [S.decal || [], 0.19, 0.345]]) for (const [x, y, z, w, h] of L) for (const sd of [-1, 1]) l.push(uv(new THREE.PlaneGeometry(w, h), v0, v1).rotateY((sd * Math.PI) / 2).translate(sd * (x + 0.012), y, z)); if (S.roof) l.push(uv(new THREE.PlaneGeometry(S.roof[3], S.roof[4]), 0.375, 1).rotateZ(Math.PI).rotateX(-Math.PI / 2).translate(S.roof[0], S.roof[1], S.roof[2])); return dentable(refine(mergeGeometries(l.map((g) => g.toNonIndexed())), 0.2)); })());
    this.plate = mk(pg, carMaterial({ map: (cache['t' + car.look] ??= plateTex(nr, '#' + new THREE.Color(PAL[car.look][0]).getHexString(), car.look)), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }, { dirt: this.dirt, wet: this.wet, wh, key: 'plate', dent: true })); this.debris = []; this.visible = true;
    // losse onderdelen: vorm uit de carrosserie gesneden, zelfde lak en modder, aan twee kanten zichtbaar
    this.parts = (cache['q' + k] ??= [1, 2, 3, 4, 5, 6].map((id) => partGeo(hi.geo, id))); this.dents = new Dents([hi.geo, lo.geo, this.glass?.geometry, pg], s.open ? 0.2 : 0.12 + s.box[0] * 0.24); this.partMat = carMaterial({ vertexColors: true, side: THREE.DoubleSide }, { ...o, pose: { value: this.gone.map(() => new THREE.Matrix4()) }, bones: { value: new Rig(S.crew).bones }, key: 'body' }); const warm = new THREE.Mesh((this.parts.find(Boolean) || hi).geo, this.partMat); warm.visible = false; warm.receiveShadow = true; scene.add(warm); // alvast vertalen, zodat de eerste crash niet hapert
  }
  // Een motor hangt in de bocht, draaiend om het punt waar de banden de grond raken, en tilt bij vol gas zijn voorwiel op, draaiend om het achterwiel. Alleen beeld, de fysica blijft rechtop.
  lean(dt) {
    const c = this.car, s = c.spec, h = s.L + s.R - 0.13 - s.sag, slope = c.wrecked ? 0 : clamp(Math.atan2(c.x[1], Math.max(0.3, c.u[1])), -0.5, 0.5) * (c.ground ? 0.8 : 0); this.slope = (this.slope || 0) + (slope - (this.slope || 0)) * (1 - Math.exp(-dt * 8)); // op een schuine helling blijft hij overeind, niet haaks op de grond
    const a = c.wrecked ? 0 : c.bank + c.wob - this.slope, turn = dt > 0 ? (c.bank - (this.wasBank ?? c.bank)) / dt : 0; this.wasBank = c.bank;
    this.bar = (this.bar || 0) + (clamp(c.steer - turn * 0.05 + c.wob * 0.4, -0.5, 0.5) - (this.bar || 0)) * (1 - Math.exp(-dt * 18)); // tegensturen: even de andere kant op om hem te laten vallen
    const Q = this.root.quaternion; P1.set(0, -h, -s.hr).applyQuaternion(Q); this.root.position.add(P1);
    Q.multiply(Q1.setFromAxisAngle(Z, a)).multiply(Q1.setFromAxisAngle(X, c.wrecked ? 0 : -c.lift)); this.root.position.sub(P1.set(0, -h, -s.hr).applyQuaternion(Q));
  }
  update(dt, race, cu, menu) {
    const c = this.car, s = c.spec, F = this.fleet, star = c.isPlayer || c.focus; /* focus: de hoofdrol in de herhaling */ this.root.position.set(...c.p); this.root.quaternion.set(...c.q); if (s.bike) this.lean(dt); this.grime(dt, race); this.flap(dt); this.dents.settle(); if (menu ? c.isPlayer : this.visible || c.isPlayer) this.crew.update(dt, c, race.cars, race.time < 0, s.bike ? this.bar : c.steer); this.dirt.value.set(this.mud, c.input.brake > 0.1 || c.input.hand ? 9 : 1.5, c.wrecked ? 1 : 0, this.dust);
    const dist = Math.hypot(c.p[0] - cu.x, c.p[1] - cu.y, c.p[2] - cu.z), blink = c.ghost > 0 && Math.floor(c.ghost * 14) % 2, near = dist < 48;
    const see = !blink && (!menu || c.isPlayer) && (star || (dist > s.box[2] * 0.95 + 0.3 && dist < 420 && (dist < 40 || cu.seesAt(c.p[0], c.p[2])) && cu.inView(c.p[0], c.p[1], c.p[2], 4.5)));
    const hi = dist < (this.q.high ? 45 : F.cine ? 22 : 13) || star; this.visible = see; this.hi.visible = see && hi; this.lo.visible = see && !hi; if (this.glass) this.glass.visible = see && hi && !c.wrecked; this.plate.visible = see && dist < 60 && !this.gone[LEFT] && !this.gone[RIGHT] && !this.gone[ROOF] && !this.swing[LEFT].on && !this.swing[RIGHT].on; this.shadow.visible = near && !blink && (!menu || c.isPlayer); this.root.visible = this.hi.visible || this.lo.visible || this.shadow.visible;
    if (see && dist < 90) { // contactschaduw volgt de grond en vervaagt als de auto loskomt
      const w = race.world, g = w.top(c.p[0], c.p[2]), k = clamp(1 - (c.p[1] - g - 0.75) / 1.6) , B = F.blob; if (k > 0.02) { w.normal(c.p[0], c.p[2], this.n); P1.set(...this.n); Z1.set(...c.f).addScaledVector(P1, -P1.dot(Z1)).normalize(); X1.crossVectors(P1, Z1); M4.makeBasis(X1.multiplyScalar(s.bike ? 0.9 : s.hw * 3.1), P1, Z1.multiplyScalar(s.box[2] * 2.35)); M4.setPosition(c.p[0], g + 0.05, c.p[2]); M4.elements[15] = k; M4.elements[3] = s.bike ? 0 : 0.645; B.setMatrixAt(B.count++, M4); }
    }
    const cast = this.shadow.visible; if ((see || cast) && !c.wrecked) c.wheels.forEach((w, i) => {
      if (w.twin) return; const y = w.y - (s.L - w.comp), k = w.front ? 0 : 1; const bn = this.bend[i] || 0; Q1.setFromAxisAngle(UP, (w.front ? -(s.bike ? this.bar : c.steer) * 1.15 : 0) + bn * 0.55); if (bn) Q1.multiply(Q2.setFromAxisAngle(Z, bn * Math.sign(w.x))); Q1.multiply(Q2.setFromAxisAngle(X, w.spin)); if (bn) Q1.multiply(Q2.setFromAxisAngle(UP, bn * 0.3)); /* krom wiel: staat scheef en slingert */ Q1.premultiply(this.root.quaternion); P1.set(s.bike ? 0 : w.x, y, w.z).applyQuaternion(this.root.quaternion).add(this.root.position); M4.compose(P1, Q1, S1.set(this.wd[k], w.R, w.R)); if (cast) F.ws.setMatrixAt(F.ws.count++, M4); if (!see) return; F.wheel(hi ? 0 : 1, M4, this, 0);
      if (dist > 28) return; const bx = 0.115, ix = Math.sign(w.x) * Math.min(0.32, s.hw * 0.33), th = Math.max(s.open ? 0.6 : 1, s.R / 0.72), set = (n, r, x0, y0, z0, x1, y1, z1) => { const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0); Q1.setFromUnitVectors(Z, P1.set((x1 - x0) / l, (y1 - y0) / l, (z1 - z0) / l)).premultiply(this.root.quaternion); P1.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).applyQuaternion(this.root.quaternion).add(this.root.position); F.arm(M4.compose(P1, Q1, S1.set(r, r, l)), n); }; if (s.bike) { // voorvork en schokbreker draaien mee met het stuur
        const B = this.crew.bones[BAR], a = this.bar * 1.15, ca = Math.cos(a), sa = Math.sin(a); for (const q of [-bx, bx]) { if (w.front) { const p = X1.set(q, 0.60, w.z - 0.345).applyMatrix4(B).toArray(), e = [q * ca, y, w.z + q * sa], m = p.map((v, i) => v + (e[i] - v) * 0.52); set(1, 0.024, ...p, ...m); set(0, 0.034, ...p.map((v, i) => v + (e[i] - v) * 0.42), ...e); } else set(0, 0.03, q, -0.1, -0.12, q, y, w.z); } if (!w.front && dist < 14) set(2, 0.045, 0, 0.22, -0.30, 0, y + 0.20, -0.52); return;
      }
      const yt = s.tower ?? 0.42 * (s.R / 0.5), zt = w.z - 0.1; set(0, 0.05 * th, ix, -0.12, w.z + 0.14, w.x * 0.92, y - 0.03, w.z); set(0, 0.035 * th, ix, 0.02, w.z - 0.14, w.x * 0.92, y + 0.06, w.z); set(0, 0.032 * th, ix * 1.5, yt, zt, w.x * 0.78, y + 0.02, w.z); if (dist < 14) set(2, 0.07 * th, ix * 1.5, yt, zt, w.x * 0.78, y + 0.02, w.z); else set(1, 0.065 * th, ix * 1.5, yt, zt, w.x * 0.78, y + 0.02, w.z);
    });
    const D = this.debris; for (let i = D.length - 1; i >= 0; i--) if (D[i].t > D[i].life) { const m = D[i].mesh; if (m) { m.removeFromParent(); if (m.geometry !== D[i].part.geo) m.geometry.dispose(); } D.splice(i, 1); }
    for (const o of D) {
      o.t += dt; const far = Math.hypot(o.p.x - cu.x, o.p.z - cu.z);
      if (!o.rest) {
        o.v[1] -= 13.5 * dt; const dr = Math.exp(-dt * (o.part ? 0.5 : 0.25)); o.v[0] *= dr; o.v[2] *= dr; o.p.x += o.v[0] * dt; o.p.y += o.v[1] * dt; o.p.z += o.v[2] * dt; const h = race.world.top(o.p.x, o.p.z) + o.r;
        if (o.p.y < h) { const hard = -o.v[1]; o.p.y = h; race.world.normal(o.p.x, o.p.z, this.n); const vn = o.v[0] * this.n[0] + o.v[1] * this.n[1] + o.v[2] * this.n[2]; if (vn < 0) for (let q = 0; q < 3; q++) o.v[q] -= 1.42 * vn * this.n[q]; const f = Math.exp(-dt * (o.wheel ? 1.2 : 9)) * (hard > 2 ? 0.8 : 1); o.v[0] *= f; o.v[2] *= f; o.w *= hard > 2 ? 0.75 : Math.exp(-dt * 5); if (hard < 1.2 && Math.hypot(o.v[0], o.v[2]) < 0.5) o.rest = true; }
        Q2.setFromAxisAngle(o.ax, o.w * dt); o.q.premultiply(Q2).normalize();
      }
      const vis = far < 150 && cu.inView(o.p.x, o.p.y, o.p.z, 1.6), k = Math.min(1, (o.life - o.t) * 1.5);
      if (o.mesh) { o.mesh.visible = vis && far < 90; o.mesh.castShadow = far < 25; if (vis) { o.mesh.quaternion.copy(o.q); o.mesh.position.copy(P1.copy(o.part.c).multiplyScalar(-k).applyQuaternion(o.q)).add(o.p); o.mesh.scale.setScalar(k); } }
      else if (vis) { if (o.panel) { S1.copy(o.s); o.s.multiplyScalar(k); F.panel(o, o.q); o.s.copy(S1); } else F.wheel(far < 30 ? 0 : 1, M4.compose(o.p, o.q, S1.copy(o.s).multiplyScalar(k)), this, 0.6); }
    }
  }
  // Modder blijft plakken: nat en donker uit de plas, daarna droogt hij op en brokkelt hij langzaam af. Ook wie achter een ander rijdt, krijgt de laag.
  grime(dt, race) {
    const c = this.car, v = Math.min(1, Math.abs(c.speed) / 16); let m = c.inMud * v * 0.27; if (m > 0.02 || c.inMud > 0.2) this.wet.value += (1 - this.wet.value) * (1 - Math.exp(-dt * 2.5)); else this.wet.value *= Math.exp(-dt / 16);
    this.drip = Math.max(0, this.drip - dt); // diep water spoelt de modder eraf: hoe dieper en harder, hoe schoner. Een laagje doet bijna niets. Daarna druipt het nog even na.
    if (c.wade > 0.03) { const k = Math.min(1, 0.25 + v) * clamp((c.wade - 0.03) / 0.3) * dt, was = this.mud; this.mud = Math.max(0, this.mud - k * (0.25 + this.mud * 2.6)); this.dust = Math.max(0, this.dust - k * 1.6); this.wet.value = Math.min(1, this.wet.value + dt * 3); if (was - this.mud > 0.001) this.drip = Math.min(2.2, this.drip + (was - this.mud) * 9); }
    for (const o of race.cars) if (o !== c && o.inMud > 0.3 && o.speed > 10) { const x = c.p[0] - o.p[0], z = c.p[2] - o.p[2], b = -(x * o.f[0] + z * o.f[2]); if (b > 0 && b < 11 && Math.abs(x * o.x[0] + z * o.x[2]) < 3.2) m += 0.10; }
    const rain = U.uRain.value * (1 - U.uSnow.value); if (rain) { this.mud = Math.max(0, this.mud - dt * 0.022 * rain); this.dust = Math.max(0.04, this.dust - dt * 0.05 * rain); this.wet.value = Math.max(this.wet.value, 0.35 * rain); } // regen spoelt langzaam schoon
    this.mud = clamp(this.mud + dt * (m - (this.wet.value < 0.4 ? 0.004 : 0))); this.dust = clamp(this.dust + dt * (c.ground ? v * 0.011 * (1 - rain) * (1 - c.inMud) : 0), 0, 0.9);
  }
  add(p, r, e, push = 1) { // iets dat losvliegt
    const c = this.car, R = Math.random; if (this.debris.length > 46) return; const o = { p, r, t: 0, life: 9 + R() * 4, q: new THREE.Quaternion().copy(this.root.quaternion), ax: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), w: 4 + R() * 14, v: [c.v[0] * 0.8 + (R() - 0.5) * 11 * push, Math.max(c.v[1], 0) * 0.7 + (2.5 + R() * 8) * push, c.v[2] * 0.8 + (R() - 0.5) * 11 * push], ...e }; this.debris.push(o); return o;
  }
  // Een onderdeel breekt af en vliegt weg als eigen stuk plaatwerk.
  lose(id, push = 1) {
    this.dents.settle(); const g = this.parts[id - 1]; if (!g || this.gone[id]) return false; this.gone[id] = 1; const at = this.pose.value[id].clone(); this.pose.value[id].makeScale(0, 0, 0); this.swing[id].on = false; let geo = g.geo;
    if (this.dents.used) { // het onderdeel houdt zijn deuken
      const H = this.hi.geometry.attributes, d = new Float32Array(g.map.length * 4), n = new Float32Array(g.map.length * 3); const D = H.aDent.array, N = H.normal.array, M = g.map; for (let i = 0, k = M.length; i < k; i++) { const v = M[i], a = i * 4, b = v * 4, c = i * 3, e = v * 3; d[a] = D[b]; d[a + 1] = D[b + 1]; d[a + 2] = D[b + 2]; d[a + 3] = D[b + 3]; n[c] = N[e]; n[c + 1] = N[e + 1]; n[c + 2] = N[e + 2]; }
      geo = new THREE.BufferGeometry(); for (const k of Object.keys(g.geo.attributes)) geo.setAttribute(k, g.geo.attributes[k]); geo.setIndex(g.geo.index); geo.boundingBox = g.bb; geo.setAttribute('aDent', new THREE.BufferAttribute(d, 4)); geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); }
    const mesh = new THREE.Mesh(geo, this.partMat); mesh.receiveShadow = true; mesh.castShadow = false; depthFor(mesh); this.scene.add(mesh);
    const out = P1.copy(g.c).applyMatrix4(at).applyQuaternion(this.root.quaternion).clone(), o = this.add(out.clone().add(this.root.position), g.r + 0.03, { part: g, mesh, hot: push > 0.8 && Math.random() < 0.6 }, push); if (!o) { mesh.removeFromParent(); return true; } out.normalize(); for (const [k, q] of [[0, out.x], [1, Math.max(0.2, out.y)], [2, out.z]]) o.v[k] += q * 5 * push; return true;
  }
  shards(n, x, y, z, rock) { const R = Math.random; for (let i = 0; i < n; i++) { const s = rock ? 0.06 + R() * R() * 0.32 : 0.05 + R() * 0.22; this.add(V(x + (R() - 0.5), y + R() * 0.4, z + (R() - 0.5)), s * 0.4, { panel: true, s: rock ? V(s, s * 0.7, s * 0.9) : V(s * 1.6, 0.025, s), col: new THREE.Color(rock ? (R() < 0.5 ? 0x7a4426 : 0x9b6a45) : R() < 0.55 ? PAL[this.car.look][i & 1] : 0x1a1816), life: 3 + R() * 4 }, rock ? 0.8 : 1.15); } }
  // Elke klap deukt het plaatwerk in. Het dichtstbijzijnde onderdeel raakt eerst los en gaat dan klapperen, nog een klap en het vliegt eraf. Wielen raken krom.
  dent(e) {
    const c = this.car, open = c.spec.open; if (c.ghost > 0 && !c.wrecked) return; if (this.clock - this.lastHit[0] < 0.14 && e.a < this.lastHit[1] * 1.25) return; this.lastHit = [this.clock, e.a];
    const inv = Q1.copy(this.root.quaternion).invert(), l = P1.set(e.x, e.y, e.z).sub(this.root.position).applyQuaternion(inv).clone(), d = e.n ? V(...e.n).applyQuaternion(inv) : l.clone().negate().normalize(); const under = d.y > 0.72; if (under && e.a < 7) return; // op zijn buik landen is geen deuk
    this.dents.snap(l); const deep = force(e.a, open) * (under ? 0.3 : 1), big = open ? 0.6 : c.spec.box[0]; this.dents.hit(l, d, deep, (0.42 + deep * 1.9) * (0.45 + 0.55 * big), clamp((e.a - 0.8) * 0.095, 0.05, 0.8));
    c.wheels.forEach((w, i) => { if (w.twin || c.spec.bike) return; const q = Math.hypot(w.x - l.x, w.z - l.z); if (q < 1 && e.a > 6) this.bend[i] = clamp(this.bend[i] + (e.a - 5) * 0.018 * (1 - q * 0.6) * (Math.random() < 0.8 ? 1 : -1), -0.16, 0.26); });
    if (c.wrecked || e.a < 4) return; let b = 0, bd = 1.5; this.parts.forEach((g, i) => { if (!g || (open && i + 1 === ROOF) || this.gone[i + 1]) return; const q = g.bb.distanceToPoint(l); if (q < bd) { bd = q; b = i + 1; } }); if (!b) return;
    const s = (this.strain[b] += clamp((e.a - 3) / 13) * (1 - bd * 0.5)); if (s > 1 || (b === ROOF && s > 0.8)) this.lose(b, 0.45); else if (s > 0.38 && b !== ROOF && !open && !this.swing[b].on) Object.assign(this.swing[b], { on: true, a: 0, v: 1.5, s: l.x > 0 ? 1 : -1 });
  }
  // Losse onderdelen: de motorkap klappert in de rijwind, deuren zwaaien open in de bocht, bumpers hangen aan een kant.
  flap(dt) {
    this.clock = (this.clock || 0) + dt; const c = this.car, v = Math.abs(c.speed), T = this.clock, side = c.w[1] * v * 0.02;
    for (let id = 1; id < 7; id++) {
      const s = this.swing[id], g = this.parts[id - 1]; if (!s.on || !g) continue; const bb = g.bb, wind = Math.min(1, v / 40), sh = Math.sin(T * 31 + id * 2) * 0.6 + Math.sin(T * 47 + id) * 0.4, shake = (c.ground ? 1 : 0.3) * wind; let to, hi, ax, x = 0, y = 0, z = 0;
      if (id === HOOD) { to = 0.08 + wind * 0.34; hi = 0.62; if (c.isPlayer && this.fleet.nose) to = hi = 0.12; ax = X; /* zicht houden vanaf de neus */ y = bb.min.y + (bb.max.y - bb.min.y) * 0.7; z = bb.min.z; }
      else if (id === LEFT || id === RIGHT) { to = 0.22 + clamp((id === LEFT ? side : -side) * 2, -0.2, 0.7) - wind * 0.12; hi = 1.1; ax = UP; x = id === LEFT ? bb.max.x : bb.min.x; z = bb.max.z; }
      else { to = 0.2; hi = 0.34; ax = Z; x = s.s > 0 ? bb.min.x : bb.max.x; y = bb.max.y; z = (bb.min.z + bb.max.z) / 2; }
      s.v += ((to - s.a) * 70 - s.v * 5 + sh * shake * 60) * dt; s.a += s.v * dt; if (s.a < 0.02) { s.a = 0.02; s.v = Math.abs(s.v) * 0.4; } if (s.a > hi) { s.a = hi; s.v = -Math.abs(s.v) * 0.4; }
      const sg = id === HOOD ? -1 : id === LEFT ? -1 : id === RIGHT ? 1 : s.s > 0 ? -1 : 1; this.pose.value[id].makeRotationAxis(ax, sg * s.a).multiply(M4.makeTranslation(-x, -y, -z)).premultiply(M4.makeTranslation(x, y, z));
      if (!c.wrecked && (this.strain[id] += dt * wind * (id === HOOD ? 0.055 : 0.03)) > 1) this.lose(id, 0.3);
    }
  }
  wreck(q = 1) { // wielen, plaatwerk en scherven vliegen eraf
    const c = this.car, why = c.why, B = c.spec.box, open = c.spec.open; // total loss: rondom ingedrukt, met de zwaarste klap waar het misging
    { const put = (x, y, z, dx, dy, dz, k) => { const l = this.dents.snap(V(x * B[0], y * B[1], z * B[2])), d = V(dx, dy, dz).normalize(); this.dents.hit(l, d, 0.34 * k * (open ? 0.5 : 1), (0.75 + 0.35 * k) * (open ? 0.6 : B[0]), 0.6 * k); }, R = () => Math.random() * 2 - 1;
      if (why === 'dak' || why === 'geplet') { put(-0.4, 1.6, 0, 0.15, -1, 0, 1.2); put(0.5, 1.6, -0.2, -0.15, -1, 0.1, 1.1); } else put(R() * 0.7, 0.2, 1, 0, -0.1, -1, 1.2); for (let i = 0; i < 4; i++) { const s = i & 1 ? 1 : -1; put(s, 0.2, R() * 0.9, -s, -0.1, R() * 0.4, 0.55 + Math.random() * 0.5); } if (why !== 'oververhit') put(R() * 0.7, 0.2, -1, 0, -0.1, 1, 0.8); }
    for (const w of c.wheels) if (!w.twin) this.add(V(c.spec.bike ? 0 : w.x, -0.3, w.z).applyQuaternion(this.root.quaternion).add(this.root.position), w.R * 0.9, { wheel: true, s: V(this.wd[w.front ? 0 : 1], w.R, w.R), ax: V(...c.x), w: 10 + Math.random() * 16, life: 12 });
    for (let id = 1; id <= 6; id++) if (Math.random() < 0.82 || (c.spec.open && id === ROOF)) this.lose(id, why === 'dak' || why === 'val' ? 0.6 : 1.1); this.shards(Math.round(16 * q), c.p[0], c.p[1] + 0.5, c.p[2], false); if (why === 'wand' || why === 'rots') this.shards(Math.round(14 * q), c.p[0] + c.f[0] * 2, c.p[1] + 0.6, c.p[2] + c.f[2] * 2, true);
  }
  // Naar een ander moment in de herhaling: puin weg, deuken van toen terug. scars = klappen met tijdstip, place(t) zet de wagen op zijn plek van dat moment
  restore(scars, place, [mud, dust, wet]) {
    this.repair(); this.lastHit = [-9, 0]; const c = this.car, at = () => { this.root.position.set(...c.p); this.root.quaternion.set(...c.q); };
    for (const x of scars) { place(x.T); at(); this.clock = x.T; if (x.e.t === 'wreck') this.wreck(0); else this.dent(x.e); } for (const o of this.debris) if (o.mesh) { o.mesh.removeFromParent(); if (o.mesh.geometry !== o.part.geo) o.mesh.geometry.dispose(); }
    this.debris.length = 0; this.mud = mud; this.dust = dust; this.wet.value = wet; this.drip = 0; this.bank = 0; this.crew.v = null; this.clock = 1e3;
  }
  repair() { this.gone.fill(0); this.strain.fill(0); this.bend.fill(0); this.pose.value.forEach((m) => m.identity()); for (const s of this.swing) { s.on = false; s.a = s.v = 0; } this.dents.reset(); this.mud *= 0.4; } // het puin blijft nog even liggen
}
