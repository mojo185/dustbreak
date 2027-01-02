// Hulpje van fetch-plants.py: tekent takken, struiken en hele bomen uit 3D-scans als plaatjes, en maakt stammen en planten lichter. Draait in een browser zonder venster.
// Gebruik: NODE_PATH=<map met playwright> node tools/bake-plants.cjs <map met scans> <map met three en meshoptimizer (node_modules)> <uit>
// Per plaatje twee bestanden: <naam>.png (kleur, doorzichtig waar niets is) en <naam>_n.png (rood/groen = helling naar rechts en omlaag, blauw = diepte).
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [scans, mods, out] = process.argv.slice(2);
// tree: bladerdek opgedeeld in k trossen; elke tros krijgt twee plaatjes (platst gezien en opzij) uit een handvol voorbeelden. low = [hoogte, afstand]: blad dat lager en verder van de stam hangt gaat weg, daar rijden wagens onderdoor. views: hele boom van rondom, voor in de verte
const TREES = {
  jacaranda: { scan: 'jacaranda_tree', leaf: /leaves/, trunk: /trunk/, twig: /branches/, k: 84, tris: 900, low: [5, 3.5] },
  slank: { scan: 'tree_small_02', leaf: /leaves/, trunk: /trunk/, twig: /branches/, k: 64, tris: 700 },
  eiland: { scan: 'island_tree_01', leaf: /leaves/, trunk: /island_tree_01$/, twig: /branches/, k: 64, tris: 700, low: [1.6, 0.9] },
  pachira: { scan: 'pachira_aquatica_01', mesh: /_d$/, leaf: /leaves/, trunk: /bark/, k: 26, tris: 420, low: [0.55, 0.16] },
  // de andere banen. both: de takken zitten bij de stam in, teken ze ook op de trossen; skip: dat deel doet niet mee (verkoolde bomen hebben geen blad)
  spar: { scan: 'fir_sapling_medium', mesh: /_a_/, leaf: /twigs/, trunk: /branches$/, both: true, k: 84, tris: 700, low: [0.9, 0.5] },
  spar2: { scan: 'fir_sapling_medium', mesh: /_b_/, leaf: /twigs/, trunk: /branches$/, both: true, k: 54, tris: 420 },
  kaal: { scan: 'tree_small_02', leaf: /branches/, trunk: /trunk/, skip: /leaves/, k: 46, tris: 700 },
  kaal2: { scan: 'jacaranda_tree', leaf: /branches/, trunk: /trunk/, skip: /leaves/, k: 46, tris: 800 },
  rooi: { scan: 'wild_rooibos_bush', mesh: /_a$/, leaf: /leaves|bush$/, trunk: /twigs/, both: true, k: 16, tris: 260 },
  rooi2: { scan: 'wild_rooibos_bush', mesh: /_b$/, leaf: /leaves|bush$/, trunk: /twigs/, both: true, k: 11, tris: 200 },
  sears: { scan: 'searsia_lucida', mesh: /_a_/, leaf: /leaves/, trunk: /lucida$/, twig: /twigs/, k: 30, tris: 420 },
  sears2: { scan: 'searsia_lucida', mesh: /_d_/, leaf: /leaves/, trunk: /lucida$/, twig: /twigs/, k: 18, tris: 300 },
};
// plant: dichtbij de vorm zelf (tris driehoeken), verderop twee gekruiste plaatjes
const PLANTS = {
  lepel: { scan: 'anthurium_botany_01', mesh: /01_a$/, tris: 760 }, lepel2: { scan: 'anthurium_botany_01', mesh: /04_d$/, tris: 480 }, streep: { scan: 'calathea_orbifolia_01', mesh: /_a$/, tris: 620 },
  varen: { scan: 'fern_02', mesh: /_b$/, tris: 900 }, varen2: { scan: 'fern_02', mesh: /_a$/, tris: 420 }, netel: { scan: 'nettle_plant', mesh: /tall_a/, tris: 520 }, kruid: { scan: 'weed_plant_02', mesh: /_a_/, tris: 340 },
  klaver: { scan: 'shrub_sorrel_01', mesh: /_d$/, tris: 420 }, bloem: { scan: 'periwinkle_plant', mesh: /_02_/, tris: 620 }, halm: { scan: 'grass_medium_02', mesh: /_e$/, tris: 420 }, halm2: { scan: 'grass_medium_02', mesh: /_d$/, tris: 420 },
  struik: { scan: 'pachira_aquatica_01', mesh: /_c$/, tris: 900 },
  koker: { scan: 'quiver_tree_01', leaf: /leaf/, trunk: /trunk/, tris: 1500, split: 0.75 }, koker2: { scan: 'quiver_tree_02', tris: 1100 }, vetblad: { scan: 'othonna_cerarioides', mesh: /_e$/, tris: 900 },
  pol: { scan: 'grass_medium_01', mesh: /large_a/, tris: 200 }, pol2: { scan: 'grass_medium_01', mesh: /large_c/, tris: 200 }, aar: { scan: 'grass_medium_01', mesh: /tall_a/, tris: 200 }, aar2: { scan: 'grass_medium_01', mesh: /tall_b/, tris: 200 },
};
const page = `<!doctype html><script type="importmap">{"imports":{"three":"/m/three/build/three.module.js","three/addons/":"/m/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptSimplifier as S } from '/m/meshoptimizer/meshopt_simplifier.js';
const R = new THREE.WebGLRenderer({ alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false }); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.setClearColor(0, 0);
const tex = async (u) => { const t = await new THREE.TextureLoader().loadAsync(u); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const mode = { value: 0 }, reach = { value: new THREE.Vector2() };
const look = (map, nor, alpha, xf) => new THREE.ShaderMaterial({ side: 2, uniforms: { map: { value: map }, nor: { value: nor }, al: { value: alpha }, ha: { value: alpha ? 1 : 0 }, xf: { value: xf }, mode, reach },
  vertexShader: 'varying vec2 v; varying vec3 n,p; uniform vec4 xf; void main(){ v = uv*xf.zw+xf.xy; n = normalMatrix*normal; vec4 q = modelViewMatrix*vec4(position,1.0); p = q.xyz; gl_Position = projectionMatrix*q; }',
  fragmentShader: 'varying vec2 v; varying vec3 n,p; uniform sampler2D map,nor,al; uniform float ha; uniform int mode; uniform vec2 reach; void main(){ if (ha > 0.5 && texture2D(al,v).r < 0.45) discard; if (mode == 0) { gl_FragColor = vec4(texture2D(map,v).rgb,1.0); return; } vec3 N = normalize(n); if (!gl_FrontFacing) N = -N; vec3 q1 = dFdx(p), q2 = dFdy(p); vec2 a = dFdx(v), b = dFdy(v); vec3 T = normalize(q1*b.y-q2*a.y+1e-9), B = normalize(-q1*b.x+q2*a.x+1e-9); if (a.x*b.y-a.y*b.x < 0.0) { T = -T; B = -B; } vec3 m = texture2D(nor,v).rgb*2.0-1.0; N = normalize(T*m.x-B*m.y+N*m.z); if (N.z < 0.0) N.z = -N.z; gl_FragColor = vec4(N.x*0.5+0.5, 0.5-N.y*0.5, clamp((-p.z-reach.x)/(reach.y-reach.x),0.0,1.0), 1.0); }' });
// Alle delen van een scan als losse vormen in wereldmaat, gesplitst in blad, twijg en stam
async function parts(c) {
  const g = await new GLTFLoader().loadAsync('/s/' + c.scan + '/m.gltf'), L = [], al = (await fetch('/s/' + c.scan + '/alpha.img')).ok ? await tex('/s/' + c.scan + '/alpha.img') : null; g.scene.updateMatrixWorld(true); const hit = []; g.scene.traverse((o) => o.isMesh && hit.push(o));
  for (const o of hit) { const names = [o.name, o.parent?.name ?? '']; if (c.mesh && !names.some((n) => c.mesh.test(n))) continue; const m = o.material; if (c.skip?.test(m.name)) continue; const G = o.geometry.clone().applyMatrix4(o.matrixWorld), kind = !c.leaf ? 'blad' : c.leaf.test(m.name) ? 'blad' : c.trunk.test(m.name) ? 'stam' : 'twijg', t = m.map, raw = (x) => { const q = x.clone(); q.colorSpace = THREE.NoColorSpace; q.needsUpdate = true; return q; };
    if (t.channel) G.setAttribute('uv', G.attributes.uv1); const mat = look(raw(t), raw(m.normalMap), kind === 'blad' ? al : null, new THREE.Vector4(t.offset.x, t.offset.y, t.repeat.x, t.repeat.y)); L.push({ kind, geo: G, mat }); }
  return L;
}
const V = (...a) => new THREE.Vector3(...a);
// Tekent delen in een vierkant rond c, kijkend langs -n, met up omhoog. half = halve maat. Geeft kleur en helling
function shoot(list, c, n, up, half, px) {
  const s = new THREE.Scene(); for (const [g, m] of list) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; s.add(o); } const cam = new THREE.OrthographicCamera(-half[0], half[0], half[1], -half[1], 0.001, 1000); cam.position.copy(c).addScaledVector(n, 100); cam.up.copy(up); cam.lookAt(c); cam.updateMatrixWorld(); reach.value.set(100 - Math.max(...half), 100 + Math.max(...half));
  R.setSize(px[0], px[1], false); return [0, 1].map((k) => { mode.value = k; R.clear(); R.render(s, cam); return R.domElement.toDataURL('image/png'); });
}
const centers = (g) => { const p = g.attributes.position, I = g.index.array, n = I.length / 3, C = new Float32Array(n * 3); for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const v = (p.array[I[t * 3] * 3 + k] + p.array[I[t * 3 + 1] * 3 + k] + p.array[I[t * 3 + 2] * 3 + k]) / 3; C[t * 3 + k] = v; } return C; };
const pick = (g, want) => { const I = g.index.array, o = []; for (let t = 0; t < I.length / 3; t++) if (want(t)) o.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); const q = g.clone(); q.setIndex(new THREE.BufferAttribute(Uint32Array.from(o), 1)); return q; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function kmeans(P, k) { // P: plekken; eerst ver uit elkaar beginnen, dan een paar keer bijstellen
  const n = P.length / 3, C = new Float32Array(k * 3), d = new Float32Array(n).fill(1e9), D = (i, j) => (P[i * 3] - C[j * 3]) ** 2 + (P[i * 3 + 1] - C[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - C[j * 3 + 2]) ** 2; let at = 0;
  for (let j = 0; j < k; j++) { C.set(P.subarray(at * 3, at * 3 + 3), j * 3); let s = 0; for (let i = 0; i < n; i++) { d[i] = Math.min(d[i], D(i, j)); s += d[i]; } let r = rnd() * s; at = 0; while (at < n - 1 && (r -= d[at]) > 0) at++; }
  for (let it = 0; it < 14; it++) { const S2 = new Float64Array(k * 4); for (let i = 0; i < n; i++) { let b = 0, bd = 1e9; for (let j = 0; j < k; j++) { const e = D(i, j); if (e < bd) { bd = e; b = j; } } S2[b * 4] += P[i * 3]; S2[b * 4 + 1] += P[i * 3 + 1]; S2[b * 4 + 2] += P[i * 3 + 2]; S2[b * 4 + 3]++; } for (let j = 0; j < k; j++) if (S2[j * 4 + 3]) for (let q = 0; q < 3; q++) C[j * 3 + q] = S2[j * 4 + q] / S2[j * 4 + 3]; }
  return { C, near: (x, y, z) => { let b = 0, bd = 1e9; for (let j = 0; j < k; j++) { const e = (x - C[j * 3]) ** 2 + (y - C[j * 3 + 1]) ** 2 + (z - C[j * 3 + 2]) ** 2; if (e < bd) { bd = e; b = j; } } return b; } };
}
function thinnest(P) { // richting waarin een tros het platst is (kleinste eigenvector)
  const n = P.length / 3, c = [0, 0, 0]; for (let i = 0; i < P.length; i++) c[i % 3] += P[i] / n; const M = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < n; i++) { const a = P[i * 3] - c[0], b = P[i * 3 + 1] - c[1], d = P[i * 3 + 2] - c[2]; M[0] += a * a; M[1] += a * b; M[2] += a * d; M[3] += b * b; M[4] += b * d; M[5] += d * d; } const tr = M[0] + M[3] + M[5]; let v = [0.2, 1, 0.1];
  for (let i = 0; i < 60; i++) { const w = [tr * v[0] - (M[0] * v[0] + M[1] * v[1] + M[2] * v[2]), tr * v[1] - (M[1] * v[0] + M[3] * v[1] + M[4] * v[2]), tr * v[2] - (M[2] * v[0] + M[4] * v[1] + M[5] * v[2])], l = Math.hypot(...w); v = w.map((x) => x / l); } return V(...v);
}
async function thin(g, want, keep = []) { // minder driehoeken, met de foto en de normaal erbij in de weging
  await S.ready; const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, n = P.count, pos = new Float32Array(n * 3), att = new Float32Array(n * 5); let m = 0; for (let i = 0; i < n; i++) { pos.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3); att.set([N.getX(i), N.getY(i), N.getZ(i), U.getX(i), U.getY(i)], i * 5); }
  let I = Uint32Array.from(g.index.array), e = 0; if (I.length / 3 > want) for (const fl of [[], ['Permissive'], ['Permissive', 'Prune']]) { [I, e] = S.simplifyWithAttributes(Uint32Array.from(g.index.array), pos, 3, att, 5, [0.15, 0.15, 0.15, 0.5, 0.5], null, want * 3, 1, fl); if (I.length <= want * 3.6) break; }
  const map = new Map(), o = { p: [], n: [], u: [], i: [], e }; for (const v of I) { if (!map.has(v)) { map.set(v, map.size); o.p.push(...pos.subarray(v * 3, v * 3 + 3)); o.n.push(...att.subarray(v * 5, v * 5 + 3)); o.u.push(...att.subarray(v * 5 + 3, v * 5 + 5)); } o.i.push(map.get(v)); } return o;
}
const box = (L) => { const b = new THREE.Box3(); for (const q of L) { q.geo.computeBoundingBox(); b.union(q.geo.boundingBox); } return b; };
const join = async (L) => { const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js'); return mergeGeometries(L.map((q) => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from({ length: q.geo.attributes[k].count * q.geo.attributes[k].itemSize }, (_, i) => q.geo.attributes[k].array[i]), q.geo.attributes[k].itemSize)); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(q.geo.index.array), 1)); return g; })); };
const re = (c) => { for (const k of ['leaf', 'trunk', 'twig', 'mesh', 'skip']) if (c[k]) c[k] = new RegExp(c[k]); return c; };
window.tree = async (c) => {
  const L = await parts(re(c)), leaf = L.filter((q) => q.kind === 'blad'), twig = L.filter((q) => q.kind === 'twijg' || (c.both && q.kind === 'stam')), bark = L.filter((q) => q.kind === 'stam'), foot = box(bark), F = foot.getCenter(V()).setY(foot.min.y);
  { const P = [], y = foot.min.y + (foot.max.y - foot.min.y) * 0.12; for (const q of bark) { const a = q.geo.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) < y) P.push([a.getX(i), a.getZ(i)]); } if (P.length) { F.x = P.reduce((a, b) => a + b[0], 0) / P.length; F.z = P.reduce((a, b) => a + b[1], 0) / P.length; } for (const q of L) q.geo.translate(-F.x, -F.y, -F.z); } // voet van de stam op nul
  if (c.low) for (const q of L) if (q.kind !== 'stam') { const C = centers(q.geo); q.geo = pick(q.geo, (t) => C[t * 3 + 1] > c.low[0] || Math.hypot(C[t * 3], C[t * 3 + 2]) < c.low[1]); }
  const B = box(L), shots = {}, all = L.map((q) => [q.geo, q.mat]);
  const lc = leaf.map((q) => centers(q.geo)), tc = twig.map((q) => centers(q.geo)), P = []; for (const C of lc) for (let i = 0, s = Math.max(1, Math.floor(C.length / 3 / 9000)); i < C.length / 3; i += s) P.push(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
  const K = kmeans(Float32Array.from(P), c.k), sets = Array.from({ length: c.k }, () => []); for (let i = 0; i < P.length; i += 3) sets[K.near(P[i], P[i + 1], P[i + 2])].push(P[i], P[i + 1], P[i + 2]);
  const mid = V((B.min.x + B.max.x) / 2, B.min.y + (B.max.y - B.min.y) * 0.5, (B.min.z + B.max.z) / 2), cl = sets.map((s, j) => { const c0 = V(K.C[j * 3], K.C[j * 3 + 1], K.C[j * 3 + 2]), d = []; for (let i = 0; i < s.length; i += 3) d.push(Math.hypot(s[i] - c0.x, s[i + 1] - c0.y, s[i + 2] - c0.z)); d.sort((a, b) => a - b); const n = s.length > 30 ? thinnest(s) : V(0, 1, 0), o = c0.clone().sub(mid); if (n.dot(o.lengthSq() > 0.001 ? o : V(0, 1, 0)) < 0) n.negate(); return { c: c0, r: d[Math.floor(d.length * 0.94)] || 0.1, n, m: s.length / 3, j }; }).filter((q) => q.m > 8);
  // voorbeelden: volle trossen van gewone grootte, ver uit elkaar in de kruin
  const rs = cl.map((q) => q.r).sort((a, b) => a - b), rm = rs[rs.length >> 1], good = cl.slice().sort((a, b) => b.m / (1 + 4 * Math.abs(b.r / rm - 1)) - a.m / (1 + 4 * Math.abs(a.r / rm - 1))).slice(0, 4), assign = lc.map((C) => { const a = new Uint8Array(C.length / 3); for (let i = 0; i < a.length; i++) a[i] = K.near(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]); return a; });
  good.forEach((q, i) => { const list = [...leaf.map((l, k) => [pick(l.geo, (t) => assign[k][t] === q.j && Math.hypot(lc[k][t * 3] - q.c.x, lc[k][t * 3 + 1] - q.c.y, lc[k][t * 3 + 2] - q.c.z) < q.r), l.mat]), ...twig.map((l, k) => [pick(l.geo, (t) => Math.hypot(tc[k][t * 3] - q.c.x, tc[k][t * 3 + 1] - q.c.y, tc[k][t * 3 + 2] - q.c.z) < q.r * 0.85), l.mat])], out = q.c.clone().sub(mid).setY(0).normalize(), flat = i < 2, n = flat ? q.n : V(-out.z, 0, out.x), up = flat ? (Math.abs(q.n.y) > 0.9 ? out : V(0, 1, 0)) : V(0, 1, 0); shots['tros' + i] = shoot(list, q.c, n, up, [q.r * 1.12, q.r * 1.12], [768, 768]); });
  const w = Math.max(Math.hypot(B.max.x, B.max.z), Math.hypot(B.min.x, B.min.z), B.max.x, -B.min.x, B.max.z, -B.min.z) * 0.98, h = (B.max.y - B.min.y) / 2 * 1.02, view = [w, h]; // alle aanzichten draaien om de voet van de stam
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; shots['rond' + i] = shoot(all, V(0, h, 0), V(Math.sin(a), 0, Math.cos(a)), V(0, 1, 0), view, view.map((v) => Math.round(v * 768 / Math.max(w, h)))); }
  return { shots, trunk: await thin(await join(bark), c.tris), cards: cl.map((q) => [...q.c.toArray(), q.r * 1.12, ...q.n.toArray()].map((x) => +x.toFixed(3))), view, top: B.max.y, mid: mid.toArray() };
};
window.plant = async (c) => {
  const L = await parts(re(c)), b = box(L), m = b.getCenter(V()), y0 = Math.max(b.min.y, -0.02); for (const q of L) q.geo.translate(-m.x, -y0, -m.z); const B = box(L), all = L.map((q) => [q.geo, q.mat]), half = [Math.max(B.max.x, -B.min.x, B.max.z, -B.min.z) * 1.02, B.max.y / 2 * 1.02], k = 768 / Math.max(...half), px = half.map((v) => Math.max(8, Math.round(v * k))), shots = {};
  for (let i = 0; i < 2; i++) shots['zij' + i] = shoot(all, V(0, half[1], 0), i ? V(1, 0, 0) : V(0, 0, 1), V(0, 1, 0), half, px);
  return { shots, half, mesh: await Promise.all([...new Set(L.map((q) => q.kind))].map(async (k) => { const l = L.filter((q) => q.kind === k), n = l.reduce((a, q) => a + q.geo.index.count, 0) / L.reduce((a, q) => a + q.geo.index.count, 0); return { kind: k, ...(await thin(await join(l), Math.max(60, c.tris * (L.length > 1 ? (k === 'blad' ? c.split ?? 0.85 : 1 - (c.split ?? 0.85)) : 1)))) }; })) };
};
window.ready = 1;</script>`;
(async () => {
  const s = http.createServer((q, a) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { a.writeHead(200, { 'content-type': 'text/html' }); return a.end(page); } const p = u.startsWith('/s/') ? path.join(scans, u.slice(3)) : path.join(mods, u.slice(3)); fs.readFile(p, (e, d) => { a.writeHead(e ? 404 : 200, { 'content-type': /js$/.test(p) ? 'text/javascript' : 'application/octet-stream' }); a.end(d); }); }); await new Promise((r) => s.listen(0, r));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); fs.mkdirSync(out, { recursive: true });
  const src = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v instanceof RegExp ? v.source : v])), only = process.env.ALLEEN?.split(',');
  await Promise.all([['tree', TREES], ['plant', PLANTS]].map(async ([kind, list]) => { const p = await b.newPage(); p.on('pageerror', (e) => console.error('FOUT', e.message)); p.on('console', (m) => m.type() === 'error' && console.error(m.text().slice(0, 400))); await p.goto(`http://localhost:${s.address().port}/`); await p.waitForFunction('window.ready');
    for (const [name, c] of Object.entries(list)) { if (only && !only.includes(name)) continue; const { shots, ...rest } = await p.evaluate(([k, c]) => window[k](c), [kind, src(c)]); for (const [n, two] of Object.entries(shots)) two.forEach((u, i) => fs.writeFileSync(path.join(out, `${name}_${n}${i ? '_n' : ''}.png`), Buffer.from(u.split(',')[1], 'base64'))); fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify({ kind, scan: c.scan, ...rest })); console.log(name, kind === 'tree' ? `${rest.cards.length} trossen, stam ${rest.trunk.i.length / 3}` : rest.mesh.map((m) => `${m.kind} ${m.i.length / 3} (${(m.e * 100).toFixed(1)}%)`).join(', ')); } }));
  await b.close(); s.close();
})().catch((e) => { console.error(e); process.exit(1); });
