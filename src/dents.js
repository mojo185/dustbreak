// Deuken: elke klap drukt het plaatwerk rond de geraakte plek in, en deuken stapelen zich op.
// De vorm in rust blijft staan; per hoekpunt houden we bij hoever het verschoven is (aDent.xyz) en hoe gehavend de lak daar is (aDent.w).
// Rekenen gebeurt alleen op het moment van de klap, dus rijden met schade kost niets extra.
import * as THREE from 'three';
import { clamp } from './noise.js';

// Knipt lange driehoeken in kleinere, zodat een vlak paneel echt kan kreuken. Elke te lange rand wordt in het midden geknipt, dus buren blijven op elkaar aansluiten.
export function refine(g, max) { return remake(g, (t, out) => {
  const cut = (a, b, c, r) => {
    const x = r < 4 && far(a, b) > max, y = r < 4 && far(b, c) > max, z = r < 4 && far(c, a) > max, k = x + y + z; if (!k) return out(a, b, c); r++;
    if (k === 3) { const p = mix(a, b, 0.5), q = mix(b, c, 0.5), s = mix(c, a, 0.5); cut(a, p, s, r); cut(p, b, q, r); cut(s, q, c, r); return cut(p, q, s, r); }
    if (k === 1) { if (y) [a, b, c] = [b, c, a]; else if (z) [a, b, c] = [c, a, b]; const p = mix(a, b, 0.5); cut(a, p, c, r); return cut(p, b, c, r); }
    if (!x) [a, b, c] = [b, c, a]; else if (!y) [a, b, c] = [c, a, b]; const p = mix(a, b, 0.5), q = mix(b, c, 0.5); cut(p, b, q, r); cut(a, p, q, r); cut(a, q, c, r);
  }; cut(...t, 0);
}, (P, i) => { for (let j = 0; j < 9; j += 3) { const k = (j + 3) % 9; if (Math.hypot(P[i + j] - P[i + k], P[i + j + 1] - P[i + k + 1], P[i + j + 2] - P[i + k + 2]) > max) return true; } return false; }); }
// Een hoekpunt is hier een rijtje getallen: eerst de plek, dan alle andere eigenschappen.
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), mix = (a, b, f) => a.map((q, i) => q + (b[i] - q) * f);
// Loopt alle driehoeken langs; alleen waar need(...) ja zegt wordt er geknipt, de rest gaat ongewijzigd mee.
function remake(g, work, need) {
  const names = ['position', ...Object.keys(g.attributes).filter((k) => k !== 'position')], A = names.map((k) => g.attributes[k]), P = A[0].array, n = A[0].count, keep = [], add = [];
  for (let i = 0; i < n; i += 3) { if (!need(P, i * 3)) { keep.push(i); continue; } const t = [0, 1, 2].map((j) => { const v = []; for (const a of A) for (let c = 0; c < a.itemSize; c++) v.push(a.array[(i + j) * a.itemSize + c]); return v; }); work(t, (a, b, c) => add.push(a, b, c)); }
  if (!add.length) return g; const o = new THREE.BufferGeometry(); let at = 0;
  names.forEach((k, q) => { const s = A[q].itemSize, S = A[q].array, d = new Float32Array((keep.length * 3 + add.length) * s); let w = 0; for (const i of keep) for (let c = i * s, e = c + 3 * s; c < e; c++) d[w++] = S[c]; for (const v of add) for (let c = 0; c < s; c++) d[w++] = v[at + c]; at += s; o.setAttribute(k, new THREE.BufferAttribute(d, s)); }); return o;
}
// Snijdt een vorm door langs een vlak, zodat een deur of motorkap een strakke rand krijgt in plaats van een zaagtand. as = 0 x, 1 y, 2 z.
export function slice(g, as, at) {
  const D = (q) => (Math.abs(q - at) < 0.012 ? 0 : q - at); return remake(g, (t, out) => {
    for (const s of [1, -1]) { const poly = []; for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3], da = D(a[as]) * s, db = D(b[as]) * s; if (da >= 0) poly.push(a); if ((da > 0 && db < 0) || (da < 0 && db > 0)) poly.push(mix(a, b, da / (da - db))); } for (let j = 1; j < poly.length - 1; j++) out(poly[0], poly[j], poly[j + 1]); }
  }, (P, i) => { const a = D(P[i + as]), b = D(P[i + 3 + as]), c = D(P[i + 6 + as]); return Math.max(a, b, c) > 0 && Math.min(a, b, c) < 0; });
}

export function dentable(geo) { // eenmalig per vorm
  const n = geo.attributes.position.count; const a = new THREE.BufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aDent', a); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage); geo.userData.rest = geo.attributes.normal.array.slice(); return geo;
}
// De vorm in groepjes van 64 opeenvolgende punten, elk met zijn omhullende doos. Een klap raakt maar een klein deel; de andere groepjes slaat hij in een keer over.
const RUN = 64;
function boxes(P) {
  const n = Math.ceil(P.length / 3 / RUN), b = new Float32Array(n * 6); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { let lo = 1e9, hi = -1e9; for (let v = i * RUN, e = Math.min(P.length / 3, v + RUN); v < e; v++) { const x = P[v * 3 + k]; if (x < lo) lo = x; if (x > hi) hi = x; } b[i * 6 + k] = lo; b[i * 6 + k + 3] = hi; } return b;
}
const off = (x, lo, hi) => (x < lo ? lo - x : x > hi ? x - hi : 0);
const fold = (t) => Math.abs(t - 2 * Math.floor(t * 0.5) - 1) * 2 - 1; // zigzag van -1 tot 1: scherpe vouwen in plaats van golven
export class Dents {
  constructor(geos, limit) { this.geos = geos.filter(Boolean); this.limit = limit; this.total = 0; this.used = true; this.reset(); }
  reset() { if (!this.used) return; this.used = false; this.total = 0; for (const g of this.geos) { g.attributes.aDent.array.fill(0); g.userData.mark?.fill(0); g.userData.late = false; g.attributes.normal.array.set(g.userData.rest); g.attributes.aDent.needsUpdate = g.attributes.normal.needsUpdate = true; } }
  // Dichtstbijzijnde punt van het plaatwerk (op de grove vorm, dat scheelt rekenen), want de botsvorm is een ruwe doos.
  snap(l) { const g = this.geos[1], P = g.attributes.position.array, R = g.attributes.aRig.array; let b = -1, bd = 1e9; for (let i = 0, v = 0; i < P.length; i += 3, v += 2) { if (R[v]) continue; const d = (P[i] - l.x) ** 2 + (P[i + 1] - l.y) ** 2 + (P[i + 2] - l.z) ** 2; if (d < bd) { bd = d; b = i; } } if (b >= 0) l.set(P[b], P[b + 1], P[b + 2]); return l; }
  // l = plek, d = richting naar binnen, deep = diepte in meters, rad = straal, hurt = hoeveel lak eraf gaat
  hit(l, d, deep, rad, hurt) {
    this.used = true; this.total += deep; const lim = this.limit;
    for (const g of this.geos) {
      const P = g.attributes.position.array, D = g.attributes.aDent.array, R = g.attributes.aRig?.array, n = P.length / 3, mark = (g.userData.mark ??= new Uint8Array(n)), glass = R ? 1 : 1.7, B = (g.userData.boxes ??= boxes(P)), far = rad * rad * 1.0001; let any = false;
      for (let b = 0; b < B.length; b += 6) if (off(l.x, B[b], B[b + 3]) ** 2 + off(l.y, B[b + 1], B[b + 4]) ** 2 + off(l.z, B[b + 2], B[b + 5]) ** 2 < far) for (let v = (b / 6) * RUN, end = Math.min(n, v + RUN); v < end; v++) {
        if (R && R[v * 2] > 0.5) continue; const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], q = ((x - l.x) ** 2 + (y - l.y) ** 2 + (z - l.z) ** 2) / (rad * rad); if (q >= 1) continue;
        const w = (1 - q) * (1 - q), o = v * 4, f1 = fold(x * 3.1 + y * 5.3 + z * 1.7), f2 = fold(z * 4.7 - y * 3.4 + x * 1.3), k = deep * w * (0.86 + 0.26 * f1), c = deep * w * 0.34;
        let a = D[o] + d.x * k + c * f2 * (1 - Math.abs(d.x)), b = D[o + 1] + d.y * k + c * f1 * 0.7, e = D[o + 2] + d.z * k + c * fold(x * 4.1 - y * 2.9) * (1 - Math.abs(d.z)); const m = Math.sqrt(a * a + b * b + e * e); if (m > lim) { const s = (lim + (m - lim) * 0.15) / m; a *= s; b *= s; e *= s; }
        D[o] = a; D[o + 1] = b; D[o + 2] = e; D[o + 3] = Math.min(1, D[o + 3] + hurt * glass * w * (0.8 + 0.3 * f2)); mark[v] = 1; any = true;
      }
      if (any) { g.userData.late = true; g.attributes.aDent.needsUpdate = true; }
    }
  }
  // Een keer per beeld de nieuwe vouwen laten glimmen, ook als er meer klappen tegelijk vielen.
  settle() { for (const g of this.geos) if (g.userData.late) { this.normals(g, g.userData.mark); g.userData.mark.fill(0); g.userData.late = false; } }
  normals(g, mark) {
    const P = g.attributes.position.array, D = g.attributes.aDent.array, N = g.attributes.normal.array, I = g.index?.array, n = I ? I.length : P.length / 3; for (let v = 0; v < mark.length; v++) if (mark[v]) N[v * 3] = N[v * 3 + 1] = N[v * 3 + 2] = 0;
    for (let i = 0; i < n; i += 3) {
      const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2; if (!(mark[a] || mark[b] || mark[c])) continue;
      const ax = P[a * 3] + D[a * 4], ay = P[a * 3 + 1] + D[a * 4 + 1], az = P[a * 3 + 2] + D[a * 4 + 2], ux = P[b * 3] + D[b * 4] - ax, uy = P[b * 3 + 1] + D[b * 4 + 1] - ay, uz = P[b * 3 + 2] + D[b * 4 + 2] - az, vx = P[c * 3] + D[c * 4] - ax, vy = P[c * 3 + 1] + D[c * 4 + 1] - ay, vz = P[c * 3 + 2] + D[c * 4 + 2] - az, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (mark[a]) { N[a * 3] += x; N[a * 3 + 1] += y; N[a * 3 + 2] += z; } if (mark[b]) { N[b * 3] += x; N[b * 3 + 1] += y; N[b * 3 + 2] += z; } if (mark[c]) { N[c * 3] += x; N[c * 3 + 1] += y; N[c * 3 + 2] += z; }
    }
    const R = g.userData.rest; for (let v = 0; v < mark.length; v++) if (mark[v]) { const o = v * 3, l = Math.sqrt(N[o] * N[o] + N[o + 1] * N[o + 1] + N[o + 2] * N[o + 2]); if (l > 1e-9) { N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; } else { N[o] = R[o]; N[o + 1] = R[o + 1]; N[o + 2] = R[o + 2]; } } g.attributes.normal.needsUpdate = true;
  }
}
export const force = (a, open) => clamp((a - 1.5) * 0.043, 0, 0.44) * (open ? 0.5 : 1); // klap in m/s naar diepte
