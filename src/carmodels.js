// Procedurele voertuigen: carrosserie als loft langs +z, buizenframe, wielen met noppen.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { SPECS } from './vehicle.js';
import { carMaterial } from './shading.js';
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
  for (const s of [-1, 1]) { if (fine) out.push(tint(new THREE.LatheGeometry([[0.63, 0.46], [0.60, 0.50], [0.54, 0.42], [0.50, 0.1]].map(([r, z]) => new THREE.Vector2(r, z * s)), 18).rotateZ(Math.PI / 2), rimC)); for (let k = 0; k < (fine ? 6 : 3); k++) out.push(tint(box(0.12, fine ? 0.46 : 1.1, 0.15, -s * 0.3, fine ? 0.31 : 0, 0).rotateX((k / (fine ? 6 : 3)) * (fine ? 2 : 1) * Math.PI), rimC)); if (fine) out.push(tint(cyl(0.17, 0.19, 0.8, 0, 0, 0, 'x', 10), 0x2a2724)); }
  out.push(tint(cyl(0.44, 0.44, 0.16, 0, 0, 0, 'x', 14), 0x4a4642)); LUG = false; return mergeGeometries(out.map(clean));
}
const driver = (x, y, z, c, k = 1) => !FINE ? [tint(new THREE.SphereGeometry(0.18 * k, 6, 5).translate(x, y + 0.47 * k, z), c), tint(box(0.46 * k, 0.46 * k, 0.28 * k, x, y + 0.1 * k, z - 0.04), c)] : [tint(new THREE.SphereGeometry(0.17 * k, 12, 9).scale(1, 1.08, 1.15).translate(x, y + 0.47 * k, z), c), tint(new THREE.SphereGeometry(0.165 * k, 14, 10, 0, 6.3, 1.15, 0.75).scale(1.03, 1.05, 1.2).translate(x, y + 0.48 * k, z + 0.012), 0x070809), tint(box(0.46 * k, 0.46 * k, 0.28 * k, x, y + 0.1 * k, z - 0.04, 0.12), c), ...[-1, 1].map((s) => tint(tube([[x + s * 0.23 * k, y + 0.22 * k, z], [x + s * 0.27 * k, y, z + 0.2 * k], [x + s * 0.12 * k, y + 0.05 * k, z + 0.45 * k]], 0.06 * k), c)), tint(new THREE.TorusGeometry(0.17 * k, 0.018, 6, 18).rotateX(-0.35).translate(x, y + 0.06 * k, z + 0.47 * k), 0x0c0c0c)];

const shapes = {
  buggy(c1, c2) {
    const s = SPECS.buggy, P = [], D = [], L = [], A = [];
    P.push(tint(hull({ z0: 0.5, z1: 2.0, n: 10, arches: [], w: ramp([0.5, 0.56], [1.1, 0.46], [1.7, 0.30], [2.0, 0.17]), belt: ramp([0.5, 0.44], [1.1, 0.34], [2.0, 0.10]), top: ramp([0.5, 0.60], [1.0, 0.50], [1.6, 0.30], [2.0, 0.15]), sill: ramp([0.5, -0.18], [1.4, -0.14], [2.0, 0.0]), tum: 0.2 }), c1));
    P.push(tint(both((q) => hull({ z0: -0.95, z1: 0.62, n: 8, arches: [], w: ramp([-0.95, 0.12], [-0.4, 0.21], [0.2, 0.20], [0.62, 0.09]), belt: ramp([-0.95, 0.34], [0.62, 0.24]), top: ramp([-0.95, 0.42], [0.62, 0.30]), sill: () => -0.17, tum: 0.15 }).translate(q * 0.66, 0, 0)), c1));
    for (const q of [-1, 1]) { P.push(tint(loft([[0.42, 0.10, 0.08, 0.40, 0.43, 4], [0.1, 0.14, 0.12, 0.47, 0.50, 4], [-0.36, 0.12, 0.10, 0.36, 0.40, 4]]).translate(q * 0.98, 0, s.hf), c1)); D.push(tint(tube([[q * 0.4, 0.2, s.hf - 0.1], [q * 0.95, 0.47, s.hf]], 0.02), 0x1b1917)); }
    P.push(tint(loft([[-0.55, 0.50, 0.42, 0.42, 0.66, 5], [-1.2, 0.42, 0.34, 0.46, 0.68, 5], [-1.7, 0.26, 0.2, 0.5, 0.62, 4]]), c1));
    P.push(tint(loft([[-1.22, 0.70, 0.70, 1.33, 1.35, 4], [-1.45, 0.70, 0.70, 1.36, 1.41, 4], [-1.70, 0.70, 0.70, 1.45, 1.47, 4]]), c1)); for (const q of [-1, 1]) P.push(tint(box(0.03, 0.24, 0.5, q * 0.68, 1.33, -1.45, -0.18), c1));
    P.push(tint(box(1.0, 0.04, 0.75, 0, 1.235, -0.12, 0.03), c1));
    const T = []; for (const q of [-1, 1]) T.push(tube([[q * 0.42, 0.48, 0.95], [q * 0.50, 1.20, 0.28], [q * 0.52, 1.22, -0.52], [q * 0.44, 0.60, -1.35], [q * 0.4, 0.1, -1.75]], 0.036), tube([[q * 0.62, 0.05, 0.62], [q * 0.66, 0.62, 0.15], [q * 0.64, 0.66, -0.6], [q * 0.44, 0.60, -1.35]], 0.03), tube([[q * 0.52, 1.22, -0.52], [q * 0.62, 0.0, -0.62]], 0.034), tube([[q * 0.50, 1.2, 0.28], [q * 0.65, 0.62, 0.12]], 0.026), tube([[q * 0.35, 0.62, -1.3], [q * 0.4, 1.32, -1.42]], 0.024));
    T.push(tube([[0.5, 1.2, 0.28], [-0.5, 1.2, 0.28]], 0.036), tube([[0.52, 1.22, -0.52], [-0.52, 1.22, -0.52]], 0.036), tube([[0.52, 1.2, -0.52], [-0.6, 0.1, -0.62]], 0.028), tube([[-0.52, 1.2, -0.52], [0.6, 0.1, -0.62]], 0.028), tube([[0.36, 0.16, 2.0], [-0.36, 0.16, 2.0]], 0.03), tube([[0.36, 0.16, 2.0], [0.3, -0.1, 1.6]], 0.03), tube([[-0.36, 0.16, 2.0], [-0.3, -0.1, 1.6]], 0.03), tube([[0.4, 0.1, -1.85], [-0.4, 0.1, -1.85]], 0.032));
    D.push(...T.map((g) => tint(g, 0x1b1917))); D.push(tint(box(1.15, 0.08, 2.9, 0, -0.18, -0.2), 0x141210));
    D.push(tint(box(0.62, 0.42, 0.62, 0, 0.18, -1.3), 0x34302c), tint(both((q) => cyl(0.05, 0.05, 0.55, q * 0.38, 0.3, -1.3, 'z')), 0x8a8178), tint(tube([[0.3, 0.3, -1.6], [0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(tube([[-0.3, 0.3, -1.6], [-0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(cyl(0.16, 0.16, 0.3, 0, 0.78, -1.0, 'z'), 0x55504a));
    D.push(tint(box(0.5, 0.7, 0.14, 0, 0.35, -0.42, -0.2), 0x23201d), ...driver(0, 0.32, -0.18, 0xd8cdbb));
    for (const q of [-1, 1]) { L.push(cyl(0.085, 0.085, 0.05, q * 0.17, 0.40, 1.42, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, q * 0.17, 0.40, 1.36, 'z'), 0x111111)); } for (let i = 0; i < 4; i++) { L.push(cyl(0.075, 0.075, 0.04, -0.33 + i * 0.22, 1.32, 0.33, 'z')); D.push(tint(cyl(0.09, 0.06, 0.1, -0.33 + i * 0.22, 1.32, 0.28, 'z'), 0x111111)); }
    A.push(box(0.16, 0.06, 0.03, 0.36, 0.5, -1.72), box(0.16, 0.06, 0.03, -0.36, 0.5, -1.72));
    return { P, D, L, A, plate: [[0.875, 0.10, -0.12, 0.66, 0.34]], decal: [[0.71, 1.41, -1.45, 0.42, 0.10]], w: [0.30, 0.40], exhaust: [0.32, 0.5, -1.98] };
  },
  pickup(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [];
    P.push(tint(hull({ z0: -2.42, z1: 2.42, n: 26, arches: [[1.72, -0.12, 0.64], [-1.62, -0.10, 0.66]], flare: 0.17, w: ramp([-2.42, 0.88], [-1.2, 0.93], [0.6, 0.93], [1.8, 0.88], [2.2, 0.80], [2.42, 0.66]), belt: ramp([-2.42, 0.86], [-1.0, 0.80], [0.8, 0.74], [1.7, 0.60], [2.25, 0.46], [2.42, 0.36]), top: ramp([-2.42, 0.50], [-1.12, 0.48], [-1.02, 0.82], [0.8, 0.80], [1.7, 0.70], [2.25, 0.54], [2.42, 0.42]), sill: ramp([-2.42, 0.20], [-2.1, 0.08], [-1.0, -0.12], [1.0, -0.12], [2.42, 0.06]) }), c1));
    P.push(tint(loft([[-0.05, 0.76, 0.70, 1.28, 1.40, 6], [-0.35, 0.78, 0.70, 1.28, 1.42, 6], [-0.85, 0.77, 0.68, 1.27, 1.40, 6]]), c1));
    G.push(loft([[0.80, 0.80, 0.78, 0.76, 0.80, 8], [0.02, 0.80, 0.68, 0.76, 1.36, 8], [-0.80, 0.80, 0.67, 0.78, 1.36, 8], [-1.0, 0.78, 0.70, 0.78, 0.84, 8]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.80, 0.78, 0.80], [q * 0.70, 1.36, 0.0], [q * 0.69, 1.36, -0.82], [q * 0.79, 0.80, -1.02]], 0.042), 0x14120f), tint(tube([[q * 0.70, 1.36, -0.38], [q * 0.84, 0.8, -0.42]], 0.04), 0x14120f));
    P.push(tint(loft([[2.10, 0.20, 0.14, 0.56, 0.63, 4], [1.75, 0.30, 0.22, 0.64, 0.80, 5], [1.15, 0.34, 0.26, 0.72, 0.90, 5], [0.85, 0.34, 0.26, 0.74, 0.86, 5]]), c1)); D.push(tint(box(0.40, 0.09, 0.05, 0, 0.72, 1.97, 0.35), 0x060505));
    P.push(tint(loft([[-0.62, 0.70, 0.66, 1.40, 1.43, 4], [-1.02, 0.70, 0.66, 1.42, 1.47, 4], [-1.18, 0.70, 0.66, 1.47, 1.49, 4]]), c1));
    for (const q of [-1, 1]) { D.push(flap(q * 0.98, -2.34, 0.06, 0.40, 0.40), flap(q * 0.96, 1.00, -0.08, 0.34, 0.24), tint(tube([[q * 0.98, -0.18, 0.95], [q * 1.08, -0.20, 0.8], [q * 1.08, -0.20, -0.8], [q * 0.98, -0.18, -0.95]], 0.045), 0x1a1815), tint(loft([[0.50, 0.03, 0.02, 0.88, 1.02, 4], [0.66, 0.08, 0.06, 0.87, 1.03, 4], [0.72, 0.06, 0.05, 0.90, 1.0, 4]]).translate(q * 1.03, 0, 0), 0x15130f), tint(tube([[q * 0.86, 0.80, 0.62], [q * 0.98, 0.94, 0.62]], 0.02), 0x15130f)); }
    D.push(tint(box(1.62, 0.34, 0.05, 0, 0.60, -2.43), 0x1a1714), tint(both((q) => cyl(0.07, 0.07, 0.9, q * 0.60, 0.72, -1.72, 'y', 10).rotateX(0)), 0xc78a12), tint(tube([[0.55, 0.8, -0.95], [0.60, 2.35, -1.25]], 0.008), 0x0c0b0a));
    for (const q of [-1, 1]) for (const z of [1.72, -1.62]) D.push(well(0.65, 0.42, q * 0.72, -0.10, z)); for (const q of [-1, 1]) D.push(tint(box(0.02, 0.6, 0.02, q * 0.955, 0.42, 0.62), 0x120b08), tint(box(0.02, 0.62, 0.02, q * 0.96, 0.4, -0.86), 0x120b08), tint(box(0.04, 0.04, 0.16, q * 0.955, 0.64, -0.7), 0x1a1815)); D.push(tint(box(1.9, 0.14, 0.12, 0, 0.0, -2.42), 0x24211e), tint(box(0.5, 0.22, 0.06, 0, -0.22, -2.4), 0x6d655c)); D.push(tint(box(1.7, 0.2, 4.2, 0, -0.14, -0.1), 0x12100e), tint(box(1.5, 0.3, 1.3, 0, 0.18, -1.65), 0x191613));
    D.push(tint(box(1.16, 0.26, 0.08, 0, 0.27, 2.42), 0x0a0908)); for (let i = 0; i < 6; i++) D.push(tint(box(0.03, 0.24, 0.03, -0.45 + i * 0.18, 0.27, 2.47), 0x3b3631));
    D.push(tint(tube([[-0.72, -0.06, 2.35], [-0.66, 0.0, 2.66], [0.66, 0.0, 2.66], [0.72, -0.06, 2.35]], 0.05), 0x2a2622), tint(tube([[-0.42, 0.0, 2.66], [-0.38, 0.50, 2.58], [0.38, 0.50, 2.58], [0.42, 0.0, 2.66]], 0.04), 0x2a2622), tint(box(0.95, 0.04, 0.5, 0, -0.12, 2.48, 0.5), 0x9a9289));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.62, 0.3, -1.05], [q * 0.62, 1.40, -1.10], [q * 0.70, 0.3, -2.2]], 0.045), 0x1d1a17)); D.push(tint(tube([[0.62, 1.40, -1.10], [-0.62, 1.40, -1.10]], 0.045), 0x1d1a17));
    for (const q of [-0.36, 0.36]) D.push(wheelStub(0.44, 0.30).rotateX(-0.45).translate(q, 0.66, -1.62)); D.push(tint(cyl(0.12, 0.12, 0.7, 0, 0.46, -2.1, 'x'), 0xa5301c));
    for (const q of [-1, 1]) { L.push(box(0.20, 0.11, 0.05, q * 0.66, 0.30, 2.40, 0, q * 0.5)); D.push(tint(box(0.26, 0.17, 0.06, q * 0.66, 0.30, 2.365, 0, q * 0.5), 0x0a0908)); A.push(box(0.09, 0.26, 0.04, q * 0.80, 0.62, -2.44)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.085, 0.085, 0.04, -0.55 + i * 0.22, 1.50, 0.0, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, -0.55 + i * 0.22, 1.50, -0.06, 'z'), 0x0f0e0d)); } for (const q of [-0.18, 0.18]) L.push(cyl(0.08, 0.08, 0.04, q, 0.54, 2.63, 'z'));
    D.push(...driver(0.36, 0.56, -0.3, 0x9c1f12)); D.push(tint(tube([[0.95, -0.12, -0.6], [1.0, -0.1, -1.05]], 0.06), 0x8d857b));
    return { P, D, L, A, G, plate: [[0.945, 0.36, -0.10, 0.84, 0.52]], decal: [[0.93, 0.70, 0.10, 1.5, 0.13]], roof: [0, 1.432, -0.36, 0.8, 0.5], w: [0.38, 0.40], exhaust: [1.0, -0.1, -1.1] };
  },
  kolos(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [];
    const ar = [[1.95, -0.02, 0.92], [-1.85, -0.02, 0.93]]; P.push(tint(hull({ z0: -2.72, z1: 2.62, n: 26, arches: ar, flare: 0.22, tum: 0.03, w: ramp([-2.72, 1.03], [-2.4, 1.08], [2.2, 1.08], [2.5, 1.05], [2.62, 0.97]), belt: ramp([-2.72, 1.28], [0.45, 1.28], [0.62, 1.06], [2.5, 1.06], [2.62, 1.0]), top: ramp([-2.72, 1.32], [0.45, 1.32], [0.62, 1.10], [2.62, 1.06]), sill: ramp([-2.72, 0.35], [-2.5, 0.25], [-1.0, 0.30], [1.0, 0.16], [2.62, 0.12]) }), c1));
    P.push(tint(loft([[2.10, 0.98, 0.92, 1.92, 2.08, 8], [1.6, 1.0, 0.92, 1.92, 2.13, 8], [0.68, 1.0, 0.92, 1.92, 2.10, 8]]), c1)); P.push(tint(box(2.0, 0.85, 0.12, 0, 1.5, 0.68), c1));
    G.push(loft([[2.56, 1.0, 0.98, 1.06, 1.12, 9], [2.18, 1.01, 0.93, 1.08, 1.98, 9], [0.78, 1.01, 0.93, 1.08, 1.98, 9], [0.70, 1.0, 0.93, 1.08, 1.98, 9]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 1.01, 1.08, 2.58], [q * 0.94, 1.98, 2.18]], 0.055), 0x14120f), tint(tube([[q * 0.96, 1.96, 1.45], [q * 1.05, 1.08, 1.45]], 0.055), 0x14120f), tint(box(0.1, 0.42, 0.26, q * 1.28, 1.45, 2.35), 0x161411), tint(tube([[q * 1.0, 1.7, 2.3], [q * 1.28, 1.55, 2.35]], 0.025), 0x161411));
    for (const q of [-1, 1]) for (const z of [1.95, -1.85]) D.push(well(0.92, 0.5, q * 0.86, -0.02, z)); D.push(tint(box(1.0, 0.36, 5.1, 0, -0.06, 0), 0x15120f)); P.push(tint(loft([[2.32, 0.90, 0.80, 2.10, 2.13, 4], [1.8, 0.92, 0.84, 2.12, 2.20, 5], [0.72, 0.90, 0.80, 2.10, 2.30, 5]]), c1)); D.push(tint(box(1.8, 0.06, 2.6, 0, 1.35, -1.15), 0x171412));
    for (const q of [-1, 1]) { D.push(flap(q * 1.12, -2.78, 0.42, 0.52, 0.62), flap(q * 1.12, 1.0, 0.30, 0.50, 0.40), tint(box(0.34, 0.05, 0.5, q * 1.10, 0.05, 0.75), 0x2a2622)); D.push(tint(cyl(0.11, 0.11, 2.3, q * 0.86, 1.35, 0.45), 0xb3aaa0), tint(cyl(0.15, 0.15, 1.0, q * 0.86, 1.15, 0.45), 0x5b544d), tint(cyl(0.24, 0.24, 1.1, q * 0.98, 0.10, 0.05, 'z'), 0x9e968c)); }
    D.push(tint(tube([[0.95, 1.36, 0.2], [0.95, 2.2, 0.1], [-0.95, 2.2, 0.1], [-0.95, 1.36, 0.2]], 0.07), 0x1d1a17), tint(tube([[0.95, 2.2, 0.1], [0.98, 1.36, -1.9]], 0.06), 0x1d1a17), tint(tube([[-0.95, 2.2, 0.1], [-0.98, 1.36, -1.9]], 0.06), 0x1d1a17)); for (const z of [-0.7, -1.75]) D.push(wheelStub(0.66, 0.42).rotateZ(Math.PI / 2).translate(0, 1.6, z));
    D.push(tint(box(2.3, 0.34, 0.3, 0, 0.0, 2.72), 0x2a2622), tint(box(1.5, 0.55, 0.05, 0, 0.58, 2.62), 0x0b0a09)); for (let i = 0; i < 5; i++) D.push(tint(box(1.5, 0.035, 0.04, 0, 0.38 + i * 0.1, 2.66), 0x4b453e)); D.push(tint(tube([[-0.8, 0.0, 2.9], [-0.8, 0.95, 2.82], [0.8, 0.95, 2.82], [0.8, 0.0, 2.9]], 0.06), 0x2a2622), tint(tube([[-0.8, 0.5, 2.86], [0.8, 0.5, 2.86]], 0.05), 0x2a2622));
    for (const q of [-1, 1]) { L.push(box(0.3, 0.2, 0.05, q * 0.86, 0.52, 2.64), cyl(0.12, 0.12, 0.04, q * 0.4, 0.98, 2.90, 'z')); D.push(tint(cyl(0.14, 0.1, 0.12, q * 0.4, 0.98, 2.84, 'z'), 0x111111)); A.push(box(0.3, 0.1, 0.05, q * 0.8, 0.45, -2.72)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.11, 0.11, 0.04, -0.7 + i * 0.28, 2.33, 2.02, 'z')); D.push(tint(cyl(0.13, 0.09, 0.14, -0.7 + i * 0.28, 2.33, 1.95, 'z'), 0x0f0e0d)); }
    D.push(...driver(0.5, 1.15, 1.45, 0x2c5b62, 1.15));
    return { P, D, L, A, G, plate: [[1.10, 0.74, 0.02, 0.92, 0.62]], decal: [[1.085, 1.16, -1.25, 2.3, 0.17], [1.02, 1.99, 1.4, 1.1, 0.10]], w: [0.50, 0.56], exhaust: [0.86, 2.55, 0.45] };
  },
};
function wheelStub(R, w) { return wheel(FINE).scale(w, R, R); }

const PAL = [[0xd97a08, 0x1b1a19], [0x1f6f78, 0xe6dcc8], [0xe3d3b0, 0x9c1f12], [0x5c7a1e, 0x1b1a19], [0x24221f, 0xd97a08], [0xb8b0a4, 0x1f4d8a], [0x6d1f16, 0xd9b25a], [0xb81f0c, 0xefe6d6]];
const STYLE = [2, 0, 1, 3, 0, 1, 2, 1], cache = {};
const LOGO = ['Rood Ravijn', 'Zandkoorts', 'Kolos Diesel', 'Stofhart', 'Dune 9 Olie', 'Hamada Banden', 'Roestwerk', 'Dustbreak'];
function plateTex(n, a, id) { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#e9dfcb'; x.fillRect(0, 0, 256, 160); x.fillStyle = a; x.fillRect(0, 0, 256, 20); x.fillRect(0, 140, 256, 20); x.fillStyle = '#17120e'; x.font = 'italic 112px Anton, Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 124, 85); x.fillStyle = '#15110e'; x.fillRect(0, 164, 256, 92); x.fillStyle = '#efe4cd'; x.font = 'italic 40px Anton, Impact, "Arial Black", sans-serif'; x.fillText(LOGO[id].toUpperCase(), 128, 188, 240); x.fillText(LOGO[(id + 3) % 8].toUpperCase(), 128, 234, 240); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

const MAT = { P: [0.32, 0.0, 0, 1], D: [0.52, 0.45, 0, 0], L: [0.2, 0, 1, 0], A: [0.4, 0, 2, 0], G: [0.08, 0, 0, 0] };
// Alles van een carrosserie in een geometrie: ruwheid, metaal en licht zitten in de hoekpunten.
function bodyGeo(type, id, fine) {
  FINE = fine; const [c1, c2] = PAL[id], S = shapes[type](c1, c2), out = []; for (const k of ['P', 'D', 'L', 'A', ...(fine ? [] : ['G'])]) for (let g of S[k] || []) { g = clean(g); if (!g.attributes.color) g = tint(g, k === 'L' ? 0xfff1d8 : k === 'G' ? 0x0a0c0d : 0x660a04); const m = new Float32Array(g.attributes.position.count * 4); for (let i = 0; i < m.length; i += 4) m.set(MAT[k], i); g.setAttribute('aMat', new THREE.BufferAttribute(m, 4)); out.push(g); }
  FINE = true; return { S, geo: mergeVertices(mergeGeometries(out), 1e-4) };
}
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), X = V(1, 0, 0), Z = V(0, 0, 1), X1 = V(0, 0, 0), Z1 = V(0, 0, 0), shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// Alle wielen en draagarmen van alle auto's samen: drie tekenopdrachten in totaal.
export class Fleet {
  constructor(scene, cars, q) {
    this.q = q; const mk = (g, n, m, sh) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.receiveShadow = sh; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
    const rub = carMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }, { key: 'rubber', instanced: true }); this.w = [cache.wh ??= mergeVertices(wheel(true), 1e-4), cache.wl ??= mergeVertices(wheel(false), 1e-4)].map((g, i) => { g = g.clone(); const a = new THREE.InstancedBufferAttribute(new Float32Array(72 * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDirt', a); const o = mk(g, 72, rub, !i); o.dirt = a; return o; });
    this.arms = mk(cache.arm ??= clean(new THREE.CylinderGeometry(1, 1.2, 1, 6, 1, true).rotateX(Math.PI / 2)), 64, new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.5 }), false); this.arms.setColorAt(0, new THREE.Color()); this.c = [new THREE.Color(0x3a3531), new THREE.Color(0xc78a12)];
    this.pan = mk(cache.pan ??= new THREE.BoxGeometry(1, 1, 1), 60, new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.5 }), false); this.pan.setColorAt(0, new THREE.Color());
    // zachte schaduw onder de auto, ook waar geen zon komt
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 u; varying float k; void main(){ u=position.xz*2.0; vec4 w=instanceMatrix*vec4(position,1.0); k=instanceMatrix[3].w; w.w=1.0; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec2 u; varying float k; void main(){ vec2 a=abs(u); float d=length(max(a-vec2(0.35,0.5),0.0)/vec2(0.65,0.5)); gl_FragColor=vec4(0.012,0.007,0.005,(1.0-smoothstep(0.0,1.0,d))*k); }' });
    this.blob = mk(cache.blob ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 8, bm, false); this.blob.renderOrder = 2;
    this.views = cars.map((c) => new CarView(c, scene, q, this)); this.scene = scene;
  }
  wheel(lo, m, v, burnt) { const o = this.w[lo]; if (o.count >= 72) return; o.setMatrixAt(o.count, m); o.dirt.setXYZW(o.count, v.mud, v.wet.value, burnt, v.dust); o.count++; }
  panel(o, q) { const p = this.pan; if (p.count >= 60) return; p.setMatrixAt(p.count, M4.compose(o.p, q, o.s)); p.setColorAt(p.count++, o.col); }
  arm(m, k) { const o = this.arms; o.setMatrixAt(o.count, m); o.setColorAt(o.count++, this.c[k]); }
  update(dt, race, cu, menu) {
    this.w[0].count = this.w[1].count = this.arms.count = this.pan.count = this.blob.count = 0; for (const v of this.views) v.update(dt, race, cu, menu);
    for (const o of [...this.w, this.arms, this.pan, this.blob]) { o.visible = o.count > 0; for (const a of [o.instanceMatrix, o.dirt, o.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, o.count * a.itemSize); a.needsUpdate = true; } }
  }
}
export class CarView {
  constructor(car, scene, q, fleet) {
    this.car = car; this.fleet = fleet; this.q = q; const s = car.spec, k = car.type + car.id, hi = (cache['h' + k] ??= bodyGeo(car.type, car.id, true)), lo = (cache['l' + k] ??= bodyGeo(car.type, car.id, false)), S = hi.S; this.dirt = { value: new THREE.Vector4() }; this.root = new THREE.Group(); scene.add(this.root); this.wd = S.w; this.exhaust = S.exhaust;
    this.wet = { value: 0 }; this.mud = 0; this.dust = 0.12 + car.id * 0.02; this.n = [0, 1, 0]; const wh = { value: new THREE.Vector4(s.hf, s.hr, car.type === 'kolos' ? 0.42 : 0, car.type === 'kolos' ? 0.12 : 0) }, lc = new THREE.Color(PAL[car.id][1]), liv = { value: new THREE.Vector4(lc.r, lc.g, lc.b, STYLE[car.id]) }; const o = { dirt: this.dirt, wet: this.wet, wh, liv, vertexMat: true }, mk = (g, m) => { const e = new THREE.Mesh(g, m); this.root.add(e); return e; };
    this.hi = mk(hi.geo, carMaterial({ vertexColors: true, ...(q.high && { clearcoat: 1, clearcoatRoughness: 0.12 }) }, { ...o, key: 'body', coat: q.high, bump: true })); this.hi.receiveShadow = true; this.lo = mk(lo.geo, carMaterial({ vertexColors: true }, { ...o, key: 'body' }));
    this.shadow = mk(lo.geo, shadowMat); this.shadow.castShadow = true; this.glass = S.G ? mk(cache['g' + k] ??= mergeGeometries(S.G.map(clean)), new THREE.MeshStandardMaterial({ color: 0x0a0c0d, roughness: 0.06, transparent: true, opacity: 0.72, envMapIntensity: 1.6 })) : null;
    const nr = [7, 23, 88, 41, 15, 66, 9, 1][car.id], pg = (cache['p' + k] ??= (() => { const l = [], uv = (g, v0, v1) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setY(i, v0 + (v1 - v0) * a.getY(i)); return g; }; for (const [L, v0, v1] of [[S.plate, 0.375, 1], [S.decal || [], 0.19, 0.345]]) for (const [x, y, z, w, h] of L) for (const sd of [-1, 1]) l.push(uv(new THREE.PlaneGeometry(w, h), v0, v1).rotateY((sd * Math.PI) / 2).translate(sd * (x + 0.012), y, z)); if (S.roof) l.push(uv(new THREE.PlaneGeometry(S.roof[3], S.roof[4]), 0.375, 1).rotateZ(Math.PI).rotateX(-Math.PI / 2).translate(S.roof[0], S.roof[1], S.roof[2])); return mergeGeometries(l); })());
    this.plate = mk(pg, carMaterial({ map: (cache['t' + car.id] ??= plateTex(nr, '#' + new THREE.Color(PAL[car.id][0]).getHexString(), car.id)), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }, { dirt: this.dirt, wet: this.wet, wh, key: 'plate' })); this.debris = []; this.visible = true;
  }
  update(dt, race, cu, menu) {
    const c = this.car, s = c.spec, F = this.fleet; this.root.position.set(...c.p); this.root.quaternion.set(...c.q); this.grime(dt, race); this.dirt.value.set(this.mud, c.input.brake > 0.1 || c.input.hand ? 9 : 1.5, c.wrecked ? 1 : 0, this.dust);
    const dist = Math.hypot(c.p[0] - cu.x, c.p[1] - cu.y, c.p[2] - cu.z), blink = c.ghost > 0 && Math.floor(c.ghost * 14) % 2, near = dist < 48;
    const see = !blink && (!menu || c.isPlayer) && (c.isPlayer || (dist > s.box[2] * 0.95 + 0.3 && dist < 420 && (dist < 40 || cu.seesAt(c.p[0], c.p[2])) && cu.inView(c.p[0], c.p[1], c.p[2], 4.5)));
    const hi = dist < (this.q.high ? 45 : 13) || c.isPlayer; this.visible = see; this.hi.visible = see && hi; this.lo.visible = see && !hi; if (this.glass) this.glass.visible = see && hi; this.plate.visible = see && dist < 60; this.shadow.visible = near && !blink && (!menu || c.isPlayer); this.root.visible = this.hi.visible || this.lo.visible || this.shadow.visible;
    if (see && dist < 90) { // contactschaduw volgt de grond en vervaagt als de auto loskomt
      const w = race.world, g = w.height(c.p[0], c.p[2]), k = clamp(1 - (c.p[1] - g - 0.75) / 1.6) * 0.78, B = F.blob; if (k > 0.02) { w.normal(c.p[0], c.p[2], this.n); P1.set(...this.n); Z1.set(...c.f).addScaledVector(P1, -P1.dot(Z1)).normalize(); X1.crossVectors(P1, Z1); M4.makeBasis(X1.multiplyScalar(s.hw * 3.1), P1, Z1.multiplyScalar(s.box[2] * 2.35)); M4.setPosition(c.p[0], g + 0.05, c.p[2]); M4.elements[15] = k; B.setMatrixAt(B.count++, M4); }
    }
    if (see && !c.wrecked) c.wheels.forEach((w, i) => {
      const y = w.y - (s.L - w.comp), k = w.front ? 0 : 1; Q1.setFromAxisAngle(UP, w.front ? -c.steer * 1.15 : 0).multiply(Q2.setFromAxisAngle(X, w.spin)).premultiply(this.root.quaternion); P1.set(w.x, y, w.z).applyQuaternion(this.root.quaternion).add(this.root.position); F.wheel(hi ? 0 : 1, M4.compose(P1, Q1, S1.set(this.wd[k], w.R, w.R)), this, 0);
      if (dist > 28) return; const ix = Math.sign(w.x) * 0.32, set = (n, r, x0, y0, z0, x1, y1, z1) => { const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0); Q1.setFromUnitVectors(Z, P1.set((x1 - x0) / l, (y1 - y0) / l, (z1 - z0) / l)).premultiply(this.root.quaternion); P1.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).applyQuaternion(this.root.quaternion).add(this.root.position); F.arm(M4.compose(P1, Q1, S1.set(r, r, l)), n); }; set(0, 0.05, ix, -0.12, w.z, w.x * 0.92, y, w.z); set(1, 0.065, ix * 1.5, 0.42 * (s.R / 0.5), w.z - 0.1, w.x * 0.78, y + 0.02, w.z);
    });
    for (const o of this.debris) { o.t += dt; o.v[1] -= 13.5 * dt; o.p.x += o.v[0] * dt; o.p.y += o.v[1] * dt; o.p.z += o.v[2] * dt; const h = race.world.height(o.p.x, o.p.z) + o.r; if (o.p.y < h) { o.p.y = h; if (o.v[1] < 0) o.v[1] *= -0.45; o.v[0] *= 0.93; o.v[2] *= 0.93; o.w *= 0.96; } o.e.x += o.w * dt; o.e.z += o.w * 0.6 * dt; Q1.setFromEuler(o.e); if (cu.inView(o.p.x, o.p.y, o.p.z, 1)) { if (o.panel) F.panel(o, Q1); else F.wheel(dist < 30 ? 0 : 1, M4.compose(o.p, Q1, o.s), this, 0.6); } }
  }
  // Modder blijft plakken: nat en donker uit de plas, daarna droogt hij op en brokkelt hij langzaam af. Ook wie achter een ander rijdt, krijgt de laag.
  grime(dt, race) {
    const c = this.car, v = Math.min(1, Math.abs(c.speed) / 16); let m = c.inMud * v * 0.17; if (m > 0.02 || c.inMud > 0.2) this.wet.value += (1 - this.wet.value) * (1 - Math.exp(-dt * 2.5)); else this.wet.value *= Math.exp(-dt / 16);
    for (const o of race.cars) if (o !== c && o.inMud > 0.3 && o.speed > 10) { const x = c.p[0] - o.p[0], z = c.p[2] - o.p[2], b = -(x * o.f[0] + z * o.f[2]); if (b > 0 && b < 11 && Math.abs(x * o.x[0] + z * o.x[2]) < 3.2) m += 0.10; }
    this.mud = clamp(this.mud + dt * (m - (this.wet.value < 0.4 ? 0.004 : 0))); this.dust = clamp(this.dust + dt * (c.ground ? v * 0.011 * (1 - c.inMud) : 0), 0, 0.9);
  }
  wreck() { // wielen en platen vliegen eraf
    const c = this.car, s = c.spec, R = Math.random; this.repair(); const add = (p, r, e) => { this.debris.push({ p, r, t: 0, e: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: 5 + R() * 18, v: [c.v[0] * 0.75 + (R() - 0.5) * 13, Math.max(c.v[1], 0) + 4 + R() * 9, c.v[2] * 0.75 + (R() - 0.5) * 13], ...e }); };
    c.wheels.forEach((w) => add(V(w.x, -0.3, w.z).applyQuaternion(this.root.quaternion).add(this.root.position), w.R * 0.9, { s: V(this.wd[w.front ? 0 : 1], w.R, w.R) }));
    for (let k = 0; k < 7; k++) add(V(c.p[0] + (R() - 0.5) * 2, c.p[1] + 0.6, c.p[2] + (R() - 0.5) * 2), 0.08, { panel: true, s: V(0.7 - (k % 3) * 0.15, 0.04, 0.9 - (k % 3) * 0.2), col: new THREE.Color(k < 5 ? PAL[c.id][k & 1] : 0x1a1816) });
  }
  repair() { this.debris.length = 0; this.mud *= 0.4; }
}
