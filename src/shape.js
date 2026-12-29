// Bouwdoos voor plantvormen, gebruikt door foliage.js (getekende bladeren) en flora.js (gefotografeerde bladeren).
import * as THREE from 'three';
import { clamp, lerp, vnoise } from './noise.js';

const TAU = Math.PI * 2;
// Kleine bouwdoos voor plantvormen: positie, richting voor het licht, plek in de textuur en schaduw per hoekpunt.
export class Shape {
  constructor(cells) { this.cells = cells; this.P = []; this.N = []; this.T = []; this.A = []; this.I = []; }
  uv(k, u, v) { const [a, b, x, y] = this.cells[k], e = 0.003; return [lerp(a + e, x - e, clamp(u)), lerp(b + e, y - e, clamp(v))]; }
  v(p, n, t, a) { this.P.push(...p); this.N.push(...n); this.T.push(...t); this.A.push(a, a, a); return this.P.length / 3 - 1; }
  // rechthoek rond c met halve assen a en b; het licht valt alsof het blad op een bol om o zit
  card(k, c, a, b, o, ao) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => { const p = c.map((x, i) => x + a[i] * s + b[i] * t), n = p.map((x, i) => x - o[i]), l = Math.hypot(...n) || 1; return this.v(p, [n[0] / l, n[1] / l + 0.35, n[2] / l], this.uv(k, s * 0.5 + 0.5, t * 0.5 + 0.5), typeof ao === 'function' ? ao(p) : ao); }); this.I.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  // gebogen blad: begint in o, gaat richting hoek yaw, stijgt met lift en zakt door met drop
  // fold: het blad staat in een ondiepe V, met de nerf onderaan; dat kost een extra rij punten
  blade(k, o, yaw, len, wide, lift, drop, seg, ao0 = 0.45, fold = 0) {
    const dx = Math.cos(yaw), dz = Math.sin(yaw), rows = fold ? [-1, 0, 1] : [-1, 1]; let last;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, run = len * t * (1 - 0.18 * drop * t), y = o[1] + len * (lift * t - drop * t * t), n = [dx * 0.35 * (drop * 2 * t - lift), 0.8, dz * 0.35 * (drop * 2 * t - lift)], a = lerp(ao0, 1, Math.min(1, t * 1.6)), m = [o[0] + dx * run, y, o[2] + dz * run];
      const e = rows.map((s) => this.v([m[0] - dz * wide * s, m[1] + Math.abs(s) * wide * fold, m[2] + dx * wide * s], [n[0] - dz * (fold ? -0.3 : 0.35) * s, n[1], n[2] + dx * (fold ? -0.3 : 0.35) * s], this.uv(k, t, s * 0.5 + 0.5), a));
      if (last) for (let j = 0; j + 1 < e.length; j++) this.I.push(last[j], last[j + 1], e[j], last[j + 1], e[j + 1], e[j]); last = e;
    }
  }
  // buis langs punten [x, y, z, straal]
  tube(pts, sides, ao = () => 1, rep = 3) { let last; pts.forEach((p, i) => { const row = []; for (let s = 0; s <= sides; s++) { const a = (s / sides) * TAU, q = Array.isArray(p[4]) ? p[4] : [1, 0, 0, 0, 0, 1], n = [Math.cos(a) * q[0] + Math.sin(a) * q[3], Math.cos(a) * q[1] + Math.sin(a) * q[4], Math.cos(a) * q[2] + Math.sin(a) * q[5]], w = (i / (pts.length - 1)) * rep, v = Math.abs((w % 2) - 1); row.push(this.v([p[0] + n[0] * p[3], p[1] + n[1] * p[3], p[2] + n[2] * p[3]], n, this.uv('schors', Math.abs(((s / sides) * 2) % 2 - 1), v), ao(p))); } if (last) for (let s = 0; s < sides; s++) this.I.push(last[s], row[s], last[s + 1], last[s + 1], row[s], row[s + 1]); last = row; }); }
  // donkere kern van een kruin: houdt het licht tegen en dekt af wat erachter zit
  core(c, r, detail, ao, k = 'tros') { const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, b = this.P.length / 3; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.8 + 0.4 * vnoise(x * 2 + c[0] + 9, z * 2 + y * 2 + c[2] + 9); this.v([c[0] + x * r * n, c[1] + y * r * 0.72 * n, c[2] + z * r * n], [x, y + 0.2, z], this.uv(k, 0.5 + x * 0.23 + z * 0.06, 0.5 + z * 0.22 - y * 0.12), ao * (0.65 + 0.35 * y)); this.I.push(b + i); } }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.A, 3)); g.setIndex(this.I); return g; }
}
