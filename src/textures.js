// Fototexturen (Poly Haven, CC0): zes ondergronden per baan (real.photos in tracks.js), gemaakt met tools/fetch-textures.py.
// tPhotoN: per laag helling (rg), hoogte (b) en helderheid (a, wortel van de helft), zodat een ondergrond maar een keer lezen kost. tPhoto: de kleuren van de grote wand, 0,5 = gewoon.
import * as THREE from 'three';
let ready = null, key = '';

async function pixels(name, n, ctx) {
  const r = await fetch(`textures/${name}.webp`); if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const b = await createImageBitmap(await r.blob()); ctx.setTransform(1, 0, 0, -1, 0, n); ctx.drawImage(b, 0, 0, n, n); b.close(); // omgekeerd: v loopt omhoog
  return ctx.getImageData(0, 0, n, n).data;
}
const finish = (t, space, an) => { t.colorSpace = space; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = an; t.needsUpdate = true; return t; };
async function load(names, n, sharp) {
  const c = document.createElement('canvas'); c.width = c.height = n; const ctx = c.getContext('2d', { willReadFrequently: true }), M = n * n * 4, S = new Uint8Array(M * names.length), wall = new Uint8Array(await pixels(names[0], n, ctx)); // de wand heeft kleur nodig
  for (const [k, name] of names.entries()) { S.set(await pixels(name + '_n', n, ctx), k * M); if (!k) continue; const a = await pixels(name, n, ctx); for (let i = 0; i < M; i += 4) S[k * M + i + 3] = a[i]; }
  return [finish(new THREE.DataTexture(wall, n, n), THREE.SRGBColorSpace, sharp ? 4 : 1), finish(new THREE.DataArrayTexture(S, n, n, names.length), THREE.NoColorSpace, sharp ? 4 : 1)];
}
// sharp = ook ver weg op de weg scherp blijven; dat is het duurst, dus alleen op een computer.
// Lukt het ophalen niet, dan geeft dit null en houdt de baan zijn in code gemaakte texturen. De volgende keer probeert hij het opnieuw.
export function loadPhotos(names, n, sharp) {
  if (ready && key === names.join()) return ready; const old = ready; key = names.join();
  const mine = ready = load(names, n, sharp).catch((e) => { console.warn('Fototexturen niet geladen:', e.message); if (ready === mine) ready = null; return null; }); old?.then((p) => p?.forEach((t) => t.dispose())); return mine;
}
