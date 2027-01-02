// Tussenmodel: dezelfde hoekpunten, maar minder driehoeken. Punten in hetzelfde blokje van een paar centimeter vallen samen, en driehoeken die daardoor plat worden vervallen.
// Alleen de lijst met driehoeken en de plek van de punten zijn nieuw. Deuken, verf en botten blijven gedeeld met het fijne model, dus een deuk zit vanzelf in allebei.
import * as THREE from 'three';

export function reduce(geo, size) {
  const { position: P, normal: N, color: C, aRig: R, aPart: A, aMat: M } = geo.attributes, n = P.count, best = new Map(), cell = new Map(), keys = new Float64Array(n), home = new Uint32Array(n), to = new Uint32Array(n), far = new Float64Array(n);
  const q = (x, s) => Math.floor(x / s) + 512, side = (x, w) => Math.round(x * w) + 1;
  // per blokje (en bot, en los onderdeel) een vaste plek, en daarbinnen per kleur en richting het punt dat daar het dichtst bij ligt: zo blijven naden dicht en randen scherp
  for (let v = 0; v < n; v++) {
    const x = P.getX(v), y = P.getY(v), z = P.getZ(v), man = R && R.getX(v) > 0, lamp = M && M.getZ(v) > 0, s = man || lamp ? size * 0.4 : size, w = man ? 0 : 1.2; // armen, benen en lampen zijn klein: daar kleinere blokjes
    const c = ((q(x, s) * 1024 + q(y, s)) * 1024 + q(z, s)) * 512 + (R ? R.getX(v) : 0) * 16 + (A ? A.getX(v) : 0) + (lamp ? 256 : 0); let h = cell.get(c); if (h === undefined) cell.set(c, h = v); home[v] = h;
    const way = (side(N.getX(v), w) * 3 + side(N.getY(v), w)) * 3 + side(N.getZ(v), w), col = C ? (C.getX(v) * 15 & 15) * 256 + (C.getY(v) * 15 & 15) * 16 + (C.getZ(v) * 15 & 15) : 0, mat = M ? Math.round((M.getX(v) * 100 + M.getZ(v) * 7 + M.getW(v)) * 8) + 2048 : 0, k = keys[v] = ((h * 27 + way) * 4096 + col) * 4096 + mat;
    const d = far[v] = (x - P.getX(h)) ** 2 + (y - P.getY(h)) ** 2 + (z - P.getZ(h)) ** 2, b = best.get(k); if (b === undefined || d < far[b]) best.set(k, v);
  }
  for (let v = 0; v < n; v++) to[v] = best.get(keys[v]);
  const I = geo.index.array, out = [], seen = new Set(), at = P.array.slice();
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2]; if (home[a] === home[b] || home[b] === home[c] || home[a] === home[c]) continue; // plat: twee hoeken in hetzelfde blokje
    let x = to[a], y = to[b], z = to[c]; while (x > y || x > z) { const t = x; x = y; y = z; z = t; } const k = (x * n + y) * n + z; if (!seen.has(k)) { seen.add(k); out.push(x, y, z); }
  }
  for (const v of out) for (let k = 0, h = home[v] * 3; k < 3; k++) at[v * 3 + k] = P.array[h + k]; // alle punten van een blokje op precies dezelfde plek, anders komen er kieren
  const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a); g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1)); geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere; return g;
}
// Ruimt een vorm op die zijn hoekpunten deelt met een vorm die blijft bestaan: alleen wat in `own` staat, gaat echt weg.
export function shed(g, own = []) { for (const k of Object.keys(g.attributes)) if (!own.includes(k)) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
