// Gescande rotsen (Poly Haven, CC0): de vormen uit textures/<set>.bin en hun foto's, gemaakt met tools/fetch-rocks.py. Een baan kiest een set met real.rocks in tracks.js.
// tScan: kleur (rgb, 0,5 = gewoon). tScanN: normaal van de volle scan in de ruimte van de rots. Per rots een laag, dus een keer laden voor alle vormen.
import * as THREE from 'three';
let ready = null, key = '';

async function get(file) { const r = await fetch(`textures/${file}`); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r; }
// u16 rotsen, u16 niveaus; per niveau u16 punten, u16 indices, plaats 3 x i16 / 8192, uv 2 x u16, normaal 3 x i8 (aangevuld tot even) en de indices
function shapes(b) {
  const [n, levels] = new Uint16Array(b, 0, 2), out = []; let o = 4;
  const take = (T, k) => { const a = new T(b, o, k); o += a.byteLength; return a; };
  for (let i = 0; i < n; i++) { const l = []; for (let j = 0; j < levels; j++) {
    const [v, t] = take(Uint16Array, 2), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(take(Int16Array, v * 3), (x) => x / 8192), 3)); g.setAttribute('uv', new THREE.BufferAttribute(take(Uint16Array, v * 2).slice(), 2, true));
    const s = take(Int8Array, v * 3), q = new Int8Array(v * 4); o += v % 2; for (let k = 0; k < v; k++) q.set(s.subarray(k * 3, k * 3 + 3), k * 4); // vier bytes per normaal, dat wil de grafische chip
    const N = new THREE.InterleavedBuffer(q, 4); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(N, 3, 0, true)); g.setIndex(new THREE.BufferAttribute(take(Uint16Array, t).slice(), 1)); l.push(g);
  } out.push(l); }
  return out;
}
async function layers(files, n, space, an) {
  const c = document.createElement('canvas'); c.width = c.height = n; const ctx = c.getContext('2d', { willReadFrequently: true }), M = n * n * 4, S = new Uint8Array(M * files.length);
  const all = await Promise.all(files.map(async (f) => createImageBitmap(await (await get(f)).blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'medium' })));
  all.forEach((b, k) => { ctx.drawImage(b, 0, 0); b.close(); S.set(ctx.getImageData(0, 0, n, n).data, k * M); });
  const t = new THREE.DataArrayTexture(S, n, n, files.length); t.colorSpace = space; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t;
}
async function load(set, n, sharp) {
  const rocks = shapes(await (await get(`${set}.bin`)).arrayBuffer()), name = (s) => rocks.map((_, k) => `${set}_${k}${s}.webp`);
  const [color, normal] = await Promise.all([layers(name(''), n, THREE.SRGBColorSpace, sharp ? 4 : 1), layers(name('_n'), n, THREE.NoColorSpace, 1)]); return { rocks, color, normal };
}
// Lukt het ophalen niet, dan geeft dit null en tekent de baan zijn stenen uit code.
export function loadScan(set, n, sharp) {
  if (ready && key === set) return ready; const old = ready; key = set;
  const mine = ready = load(set, n, sharp).catch((e) => { console.warn('Gescande rotsen niet geladen:', e.message); if (ready === mine) ready = null; return null; }); old?.then((s) => { s?.color.dispose(); s?.normal.dispose(); }); return mine;
}
