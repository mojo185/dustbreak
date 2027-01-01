// Planten en bomen van 3D-scans (Poly Haven, CC0), gemaakt met tools/fetch-plants.py.
// Bomen: dichtbij de echte stam met het bladerdek als trossen van gescande takken, verderop een plaatje van de hele boom dat met je meedraait.
// Planten: dichtbij de gescande vorm zelf, verderop twee gekruiste plaatjes. Alles deelt een plaat, dus elke soort blijft een tekenopdracht per detailniveau.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './noise.js';
import { TREES } from './jungle.js';
import { Shape } from './shape.js';

const TAU = Math.PI * 2, KINDS = ['jacaranda', 'slank', 'eiland', 'pachira']; // volgorde van de rijen in bomen.webp
// Welke scan bij welke boom hoort (k uit jungle.js, twee varianten) en hoe groot: breedte, hoogte
const SPECIES = [[['jacaranda', 0.80, 1.02], ['slank', 3.5, 4.5]], [['eiland', 2.1, 2.25], ['pachira', 7.0, 5.6]]];

// Kleur en doorzichtigheid staan in twee bestanden, zodat de kleur onder de randen klopt en er geen donkere randjes ontstaan
async function picture(name, w, h, an, alpha = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true });
  const all = await Promise.all((alpha ? [name, name + '_a'] : [name]).map(async (f) => { const r = await fetch(`textures/${f}.webp`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return createImageBitmap(await r.blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }));
  const [D, A] = all.map((b) => { c.drawImage(b, 0, 0); b.close(); return c.getImageData(0, 0, w, h).data; }); if (A) for (let i = 0; i < D.length; i += 4) D[i + 3] = A[i];
  const t = new THREE.DataTexture(new Uint8Array(D.buffer), w, h); t.colorSpace = alpha ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t;
}
// n = maat van de plaat. Zonder fine blijven de hellingen per blad weg (stand laag)
export async function loadPlants(name, n, sharp, fine = true) {
  try {
    const bin = fetch(`textures/${name}.bin`).then((r) => { if (!r.ok) throw new Error(`${name}.bin: ${r.status}`); return r.arrayBuffer(); }), an = sharp ? 4 : 1;
    const [map, far, nor, farNor, b] = await Promise.all([picture(name, n, n, an), picture('bomen', n, n / 2, an), fine ? picture(name + '_n', n / 2, n / 2, 1, false) : null, fine ? picture('bomen_n', n / 2, n / 4, 1, false) : null, bin]);
    const k = new Uint32Array(b, 0, 1)[0]; return { ...JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, k))), data: b.slice(4 + k), map, far, nor, farNor };
  } catch (e) { console.warn('Gescande planten niet geladen:', e.message); return null; } // dan tekent foliage.js de bladeren zelf
}

// Zet een vorm uit planten.bin in een Shape. ao(p, n) = hoeveel licht een punt krijgt
function add(S, P, m, sx, sy, ao) {
  const p = new Int16Array(P.data, m.o), n = new Int8Array(P.data, m.o), u = new Uint16Array(P.data, m.o), I = new Uint16Array(P.data, m.o + m.v * 16, m.i), b = S.P.length / 3, k = m.s / 32767;
  for (let i = 0; i < m.v; i++) { const q = [p[i * 8] * k * sx, p[i * 8 + 1] * k * sy, p[i * 8 + 2] * k * sx], N = [n[i * 16 + 6] / 127, n[i * 16 + 7] / 127, n[i * 16 + 8] / 127]; S.v(q, N, [u[i * 8 + 5] / 65535, u[i * 8 + 6] / 65535], ao(q, N)); } for (const i of I) S.I.push(b + i);
}
const dir = (a) => [Math.cos(a), Math.sin(a)];

export function photoSet(P) {
  const cells = { ...P.cells, varen: P.cells.veer, schors: P.cells.slank_stam }, shape = () => new Shape(cells); // varen en schors: zo noemt foliage.js ze
  // Scan als boom: de stam, en per tros twee gekruiste plaatjes van een echte tak. Het licht valt alsof het bladerdek een bol is; de helling per blad komt uit de plaat.
  function scan(kind, sx, sy, seed, few) {
    const S = shape(), T = P.trees[kind], r = rng(seed), mid = [T.mid[0] * sx, T.top * sy * 0.62, T.mid[2] * sx], H = T.top * sy, R = Math.max(...T.cards.map((c) => Math.hypot(c[0], c[2]) + c[3] * 0.5)) * sx; add(S, P, T.trunk, sx, sy, (p) => 0.50 + 0.35 * smooth(H * 0.7, 0, p[1]) * smooth(-0.3, 1.5, p[1]));
    T.cards.forEach((c, j) => { if (few && j % 3 === 2) return; const o = [c[0] * sx, c[1] * sy, c[2] * sx], n = [c[4], c[5], c[6]], w = c[3] * (few ? 1.25 : 1.06) * (0.94 + 0.16 * r()), d = [o[0] - mid[0], o[1] - mid[1], o[2] - mid[2]], l = Math.hypot(d[0], d[2]) || 1, out = [d[0] / l, 0, d[2] / l], deep = clamp(Math.hypot(d[0] / R, d[1] / (H * 0.4), d[2] / R)), ao = clamp(0.38 + 0.50 * deep + 0.24 * d[1] / (H * 0.4), 0.32, 1.08);
      const X = Math.abs(n[1]) > 0.9 ? [out[2] * 1, 0, -out[0]] : [n[2], 0, -n[0]], m = Math.hypot(...X) || 1, e = X.map((v) => v / m), f = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], s = (r() - 0.5) * (Math.abs(n[1]) > 0.7 ? 6 : 0.9), cs = Math.cos(s), sn = Math.sin(s), A = e.map((v, i) => v * cs + f[i] * sn), B = e.map((v, i) => v * sn - f[i] * cs), g = mid.map((v, i) => v - (i === 1 ? H * 0.12 : 0));
      S.card(`${kind}_tros${(r() * 2) | 0}`, o, A.map((v, i) => v * w * (i === 1 ? sy : sx)), B.map((v, i) => v * w * (i === 1 ? sy : sx)), g, ao); if (!few || j % 2) S.card(`${kind}_tros${2 + ((r() * 2) | 0)}`, o, out.map((v) => v * w * sx), [0, -w * sy, 0], g, ao * 0.94); });
    return S.geo();
  }
  // Hele boom als plaatje: x loopt van -1 tot 1 over de breedte, de grafische chip draait hem naar de camera en kiest het aanzicht
  function billboard(kind, sx, sy) {
    const T = P.trees[kind], row = KINDS.indexOf(kind), w = T.view[0] * sx, h = T.view[1] * 2 * sy, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w, h, 0, -w, h, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0].map((v, i) => (i % 2 ? (row + 0.006 + v * 0.988) / 4 : v)), 2)); g.setAttribute('color', new THREE.Float32BufferAttribute([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1, 1, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
  }
  // k: 0 woudreus, 1 loofboom, 2 boomvaren. v = variant
  function tree(k, far, high, v) {
    if (k < 2) { const [kind, sx, sy] = SPECIES[k][v]; return far ? billboard(kind, sx, sy) : scan(kind, sx, sy, 300 + k * 10 + v, !high); }
    const S = shape(), r = rng(320), T = TREES[k], H = T.top, R = T.crown, n = far ? 3 : 7, at = (t) => [0.9 * t * t, H * 0.86 * t, 0.4 * Math.sin(t * 2.4), T.trunk * (t < 0.06 ? 1.5 : lerp(1.0, 0.72, t) + (t > 0.94 ? 0.25 : 0))]; S.tube(Array.from({ length: n }, (_, i) => at(i / (n - 1))), far ? 4 : 8, () => 0.6, 5); const o = at(1).slice(0, 3), m = far ? 10 : 22;
    for (let i = 0; i < m; i++) { const ring = i % 4; S.blade('boomvaren', o, (i / m) * TAU * 1.01 + r() * 0.35, R * (0.92 + r() * 0.40), far ? 0.95 : 0.80, 0.85 - ring * 0.26 + r() * 0.15, 0.75 + r() * 0.35, far ? 2 : 6, 0.45, far ? 0 : 0.24); } // jonge veren staan op, oude hangen
    if (!far) for (let i = 0; i < 7; i++) S.blade('boomvaren', [o[0], o[1] - 0.25, o[2]], i * 0.93 + r() * 0.5, R * 0.60, 0.42, -0.6 - r() * 0.3, 0.7, 3, 0.22); return S.geo(); // dorre veren langs de stam
  }
  // Gescande plant, maal = hoeveel groter dan de scan. Verderop twee plaatjes kruislings
  const grown = (kind, maal, up = maal) => ({
    near: () => { const S = shape(), q = P.plants[kind], H = q.half[1] * 2 * up; for (const m of q.mesh) add(S, P, m, maal, up, (p) => 0.42 + 0.58 * clamp(p[1] / H * 1.25 + Math.hypot(p[0], p[2]) / (q.half[0] * maal) * 0.4)); return S.geo(); },
    far: () => { const S = shape(), q = P.plants[kind], w = q.half[0] * maal, h = q.half[1] * up; S.card(kind + '_zij0', [0, h, 0], [w, 0, 0], [0, -h, 0], [0, -w, 0], (p) => 0.48 + 0.5 * clamp(p[1] / h / 2)); S.card(kind + '_zij1', [0, h, 0], [0, 0, -w], [0, -h, 0], [0, -w, 0], (p) => 0.48 + 0.5 * clamp(p[1] / h / 2)); return S.geo(); },
  });
  const only = (f) => ({ near: f, far: null }), plant = {
    lepel: grown('lepel', 2.5), lepel2: grown('lepel2', 3.6), streep: grown('streep', 3.0, 3.3), varen: grown('varen', 2.4), varen2: grown('varen2', 2.8), netel: grown('netel', 6.0, 5.0), kruid: grown('kruid', 3.6), klaver: grown('klaver', 7.5), bloem: grown('bloem', 3.2), struik: grown('struik', 2.3, 2.0),
    varenbos: only(() => { const S = shape(), r = rng(75); for (let i = 0; i < 11; i++) S.blade('boomvaren', [0, 0.02, 0], (i / 11) * TAU + r() * 0.5, 1.75 * (0.72 + r() * 0.5), 0.40 * (0.85 + r() * 0.3), 0.55 + (i % 3) * 0.3 + r() * 0.15, 0.85 + r() * 0.3, 4, 0.36, 0.18); return S.geo(); }),
    gras: only(() => { const S = shape(), r = rng(80); for (let i = 0; i < 4; i++) { const a = i * 0.785 + r() * 0.3, w = 0.62 + r() * 0.15, h = 0.36 + r() * 0.08, [x, z] = dir(a); S.card('gras', [(r() - 0.5) * 0.3, h * 0.96, (r() - 0.5) * 0.3], [x * w, 0, z * w], [(r() - 0.5) * 0.2, -h, (r() - 0.5) * 0.2], [0, -3, 0], (p) => 0.42 + clamp(p[1]) * 0.6); } return S.geo(); }),
    // hangplanten: een dicht gordijn met losse slierten ervoor; 1 hoog, bovenkant op nul
    liaan: only(() => { const S = shape(), r = rng(81); for (let i = 0; i < 3; i++) { const l = 0.36 + r() * 0.16; S.card('liaan', [(i - 1) * 0.42 + (r() - 0.5) * 0.2, -l + 0.04, 0.05 + i * 0.05], [(r() < 0.5 ? -1 : 1) * (0.34 + r() * 0.06), 0, (r() - 0.5) * 0.16], [(r() - 0.5) * 0.08, -l, 0.05], [0, -0.4, -2], (p) => 0.88 + p[1] * 0.2); } for (let i = 0; i < 3; i++) { const l = 0.45 + r() * 0.25; S.card('liaan2', [(i - 1) * 0.5 + (r() - 0.5) * 0.3, -l + 0.06, 0.18 + r() * 0.06], [0.2, 0, (r() - 0.5) * 0.2], [0, -l, 0], [0, -0.4, -2], 0.98); } return S.geo(); }),
    klimop: only(() => { const S = shape(), r = rng(83); for (let i = 0; i < 2; i++) { const a = i * 1.1 + 0.3, w = 0.95 - i * 0.2, c = Math.cos(a) * w, s = Math.sin(a) * w; S.card('klimop', [i * 0.35, i * -0.3, 0.04 + i * 0.07], [c, s, 0.05], [s, -c, r() * 0.1], [0, 0, -2], 0.9 + i * 0.1); } return S.geo(); }),
  };
  return { map: P.map, nor: P.nor, farMap: P.far, farNor: P.farNor, photo: true, variants: 2, tree, plant, cells };
}
