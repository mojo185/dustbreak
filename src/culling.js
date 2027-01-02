// Culling: niets naar de grafische chip sturen wat toch niet te zien is.
//  1. occlusion: vooraf berekende zichtbaarheid per stuk baan (PVS), dus niets achter canyonwanden
//  2. frustum:   niets buiten het camerabeeld
//  3. afstand:   kleine dingen verdwijnen eerder dan grote
import * as THREE from 'three';
import { N, CELL, HALF, worldHash } from './world.js';
import { PVS, PVS_STEP } from './pvs.js';

export const Q = 48, C = N / Q; // cellen per blok, blokken per zijde
const chunkOf = (x, z) => { const i = Math.min(C - 1, Math.max(0, ((x + HALF) / (Q * CELL)) | 0)), j = Math.min(C - 1, Math.max(0, ((z + HALF) / (Q * CELL)) | 0)); return j * C + i; };

export class Culler {
  constructor(world) {
    this.world = world; this.row = -1; this.on = true; this.reach = 1; // reach: maal deze factor zijn losse stenen en planten verder of minder ver te zien
    this.p = new Float32Array(24); this.fr = new THREE.Frustum(); this.m = new THREE.Matrix4(); this.x = this.y = this.z = 0; this.props = []; this.side = 0; this.lid = world.flight ? [world.flight.base, world.flight.base + world.flight.rise] : null; // side: 1 = camera boven het wolkendek, -1 = eronder: de andere kant is niet te zien
    const V = PVS[world.id]; if (worldHash(world) === V?.hash) { const s = atob(V.data); this.bits = Uint8Array.from(s, (c) => c.charCodeAt(0)); } else console.warn('Zichtbaarheidsdata hoort niet bij deze wereld. Draai tools/build-pvs.mjs.');
    this.seen = (c) => this.sees(c); this.base = new Map(); let b = 0; for (const R of world.routes) { this.base.set(R, b); b += Math.ceil(R.n / PVS_STEP); }
  }
  update(camera, car) {
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.m); this.fr.planes.forEach((q, i) => { this.p[i * 4] = q.normal.x; this.p[i * 4 + 1] = q.normal.y; this.p[i * 4 + 2] = q.normal.z; this.p[i * 4 + 3] = q.constant; });
    this.x = camera.position.x; this.y = camera.position.y; this.z = camera.position.z;
    const R = car.route, off = car.dist > R.w[car.idx] + 5 || this.y > this.world.height(this.x, this.z) + 7.5;
    this.row = this.bits && this.on && !off ? this.base.get(R) + Math.floor(car.idx / PVS_STEP) : -1;
    for (const o of this.props) o.m.visible = (!o.when || (o.when === 2) === this.world.shift.open) && o.c.some(this.seen) && this.inView(o.x, o.y, o.z, o.r) && this.dist2(o.x, o.z) < o.max * o.max;
  }
  sees(c) { if (this.row < 0) return true; const o = this.row * C * C + c; return (this.bits[o >> 3] >> (o & 7)) & 1; }
  seesAt(x, z) { return this.sees(chunkOf(x, z)); }
  dist2(x, z) { return (x - this.x) ** 2 + (z - this.z) ** 2; }
  hidden(lo, hi) { return this.side > 0 ? hi < this.lid[0] - 2 : this.side < 0 && lo > this.lid[1] + 3; }
  inView(x, y, z, r) { if (this.side && this.hidden(y - r, y + r)) return false; const p = this.p; for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false; return true; }
  // Hele bol tegelijk: 0 = buiten beeld, 1 = op de rand, 2 = helemaal in beeld
  inBall(x, y, z, r) { const p = this.p; let all = 2; for (let i = 0; i < 24; i += 4) { const d = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3]; if (d < -r) return 0; if (d < r) all = 1; } return all; }
  // vast decorstuk dat als geheel aan of uit gaat
  prop(m, max, when = 0) { m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere, c = s.center.clone(); m.updateMatrixWorld(); c.applyMatrix4(m.matrixWorld); const e = s.radius + 12, on = new Set(); for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) on.add(chunkOf(c.x + a * e, c.z + b * e)); /* alle blokken waar het in staat, met wat ruimte: hoge dingen steken boven een rand uit */ this.props.push({ m, x: c.x, y: c.y, z: c.z, r: s.radius + 1, c: [...on], max: max * 1.5, when }); }
}

// Bol om alles in een blok heen
function ball(l) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const o of l) [o.x, o.y, o.z].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  const c = lo.map((v, i) => (v + hi[i]) / 2); return [...c, Math.max(...l.map((o) => Math.hypot(o.x - c[0], o.y - c[1], o.z - c[2]) + o.r * 1.4))];
}
const put = (T, i, e, k) => { const q = i * 16; for (let j = 0; j < 12; j++) T[q + j] = e[j] * k; T[q + 12] = e[12]; T[q + 13] = e[13]; T[q + 14] = e[14]; T[q + 15] = 1; };
// Veel gelijke voorwerpen: een tekenopdracht per detailniveau, met elk frame alleen de zichtbare exemplaren erin.
export class Field {
  constructor(scene, items, { geo, mat, lod = null, lodMat = mat, lodAt = 0, max, cast = false, sort = false, tall = false }) { // sort: dichtbij eerst tekenen, zodat voorste bladeren de achterste afdekken
    this.sort = sort; this.lodAt = lodAt; this.cells = new Map();
    // soft: planten vloeien korrel voor korrel in en uit beeld (zie foliage.js). Elke plant heeft daarbij zijn eigen afstand, zodat ze nooit met een hele rij tegelijk verschijnen.
    const soft = this.soft = !!(mat.userData.soft && lodMat.userData.soft), own = (e, r) => max(r) * (soft ? 0.72 + 0.53 * (Math.abs(Math.sin(e[12] * 12.9898 + e[14] * 78.233) * 43758.5453) % 1) : 1);
    this.tall = tall || soft; this.big = items.some((i) => i.r > 6); // planten en rotsplaten steken boven de rand van een heuvel uit waar hun grond nog achter ligt: die wachten dus niet op de vooraf berekende zichtbaarheid
    for (const { m, r } of items) { const e = m.elements, c = chunkOf(e[12], e[14]); (this.cells.get(c) || this.cells.set(c, []).get(c)).push({ e: Float32Array.from(e), r, x: e[12], y: e[13], z: e[14], max: own(e, r) }); }
    const mk = (g, n, sh, mt = mat) => { const im = new THREE.InstancedMesh(g, mt, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = sh; im.receiveShadow = sh || !lod; im.count = 0; if (soft) { const h = im.geometry = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) h.setAttribute(k, g.attributes[k]); h.setIndex(g.index); h.groups = g.groups; im.fade = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage); im.geometry.setAttribute('aFade', im.fade); } scene.add(im); return im; };
    this.near = mk(geo, items.length, cast); this.far = lod ? mk(lod, items.length, false, lodMat) : null; this.biggest = Math.max(...items.map((i) => max(i.r))) * (soft ? 1.25 : 1);
    // vaste lijst met het midden van elk blok, zodat er per beeld niets wordt aangemaakt
    this.order = [...this.cells].map(([c, l]) => ({ c, l, x: ((c % C) + 0.5) * Q * CELL - HALF, z: (((c / C) | 0) + 0.5) * Q * CELL - HALF, d: 0, ball: ball(l) })); this.live = []; this.drawn = [this.near, this.far].filter(Boolean);
  }
  hide() { this.near.visible = false; if (this.far) this.far.visible = false; }
  update(cu) {
    let n = 0, f = 0; const soft = this.soft, FA = soft && this.near.fade.array, FB = soft && this.far?.fade.array, lodAt = this.lodAt, band = this.big ? 0.12 : 0.35, A = this.near.instanceMatrix.array, B = this.far?.instanceMatrix.array, far1 = cu.reach, reach = this.biggest * far1 + 46;
    // eerst de zichtbare blokken, en alleen die op afstand zetten: invoegen, want het zijn er weinig
    const list = this.live, all = this.order; let k = 0; for (let i = 0; i < all.length; i++) { const e = all[i]; e.d = cu.dist2(e.x, e.z); if (e.d > reach * reach || (!this.tall && !cu.sees(e.c))) continue; let j = k++; if (this.sort) for (; j > 0 && list[j - 1].d > e.d; j--) list[j] = list[j - 1]; list[j] = e; }
    for (let i = 0; i < k; i++) { const l = list[i].l, b = list[i].ball, ins = cu.inBall(b[0], b[1], b[2], b[3]), dark = this.near.castShadow && cu.dist2(b[0], b[2]) < (b[3] + 20) ** 2; // eerst het hele blok: ligt dat buiten beeld, dan hoeft geen enkele plant meer bekeken te worden
      if (!ins && !dark) continue; const sure = ins === 2 && !cu.side;
      for (let j = 0; j < l.length; j++) { const o = l[j];
        const d2 = cu.dist2(o.x, o.z); const max = o.max * far1; if (d2 > max * max) continue; if (!sure && !cu.inView(o.x, o.y, o.z, o.r * 1.4) && !(this.near.castShadow && d2 < 400)) continue;
const d = Math.sqrt(d2), far = B && d > lodAt;
        if (soft) { // gone: welk deel er weg is. Onder nul het omgekeerde patroon, zodat de fijne en de grove vorm elkaar precies aanvullen
          const gone = Math.max(0, 1 - (max - d) / (max * band)), mix = B ? (d - lodAt * 0.75) / (lodAt * 0.25) : 0;
          if (!far) { FA[n] = mix > 0 ? mix : B ? 0 : gone; put(A, n++, o.e, 1); } if (far || mix > 0) { FB[f] = far ? gone : -mix; put(B, f++, o.e, 1); } continue;
        }
        put(far ? B : A, far ? f++ : n++, o.e, Math.min(1, (max - d) / (max * 0.15)));
      }
    }
    for (const im of this.drawn) { const k = im === this.near ? n : f; im.count = k; im.visible = k > 0; if (k) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, k * 16); im.instanceMatrix.needsUpdate = true; if (soft) { im.fade.clearUpdateRanges(); im.fade.addUpdateRange(0, k); im.fade.needsUpdate = true; } } }
  }
}
