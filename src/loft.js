// Gladde vormen uit dwarsdoorsneden (scheepsrompen, de romp van de helikopter) en kleine hulpjes om onderdelen met een eigen kleur samen te voegen.
import * as THREE from 'three';
// rings: even lange rijen punten [x, y, z], van achter naar voren; ring = gesloten doorsnede, anders een open schaal. caps: dicht aan het begin en eind
export function loft(rings, { ring = true, caps = true } = {}) {
  const n = rings[0].length, P = rings.flat(2), I = [], m = ring ? n : n - 1;
  for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < m; i++) { const a = j * n + i, b = j * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  if (caps) for (const [j, s] of [[0, 1], [rings.length - 1, -1]]) { const o = P.length / 3, c = [0, 1, 2].map((k) => rings[j].reduce((t, p) => t + p[k], 0) / n); P.push(...c); rings[j].forEach((p) => P.push(...p)); for (let i = 0; i < m; i++) { const a = o + 1 + i, b = o + 1 + (i + 1) % n; I.push(...(s > 0 ? [o, b, a] : [o, a, b])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Doorsnede van een romp: afgeronde rechthoek rond (0, y) op diepte z, met halve maten a en b; e = 2 is een ellips, hoger wordt hoekiger
export const oval = (z, y, a, b, e = 2.4, n = 20, flat = 1) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** (2 / e) * a, y + Math.sign(s) * Math.abs(s) ** (2 / e) * b * (s < 0 ? flat : 1), z]; });
// Alles in een kleur, met een eigen getal per onderdeel voor de shader
export function part(g, c, k = 0) {
  if (!g.attributes.normal) g.computeVertexNormals(); if (g.index) g = g.toNonIndexed(); const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1)); return g;
}
export const box = (w, h, l, x, y, z, c, k = 0, seg = [1, 1, 1]) => part(new THREE.BoxGeometry(w, h, l, ...seg).translate(x, y, z), c, k);
// buis door een rij punten
export const pipe = (pts, r, c, k = 0, sides = 6) => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.3), Math.max(2, (pts.length - 1) * 3), r, sides), c, k);
