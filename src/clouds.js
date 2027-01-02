// Hemelvlucht: een baan door de wolken. Bij mooi weer hangen er losse wolken, met een wolk bij elke sprong en overal zicht op het land eronder (zie volume.js).
// Bij onweer en 's nachts ligt er een dicht dek. Van onderen een laag grijs plafond, van boven een zonnige wolkenzee met de bergrug erin, en ertussen een paar tellen wit.
// De camera zit altijd aan een kant, dus alleen die kant wordt getekend. Het licht per kant staat in shading.js (sides), de sprongen in flight.js.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './noise.js';
import { covered } from './light.js';
import { Volume } from './volume.js';
import { HALF } from './world.js';
import { BAKE_UV, HAZE, U, propMaterial, sunDir, through } from './shading.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { Field } from './culling.js';
import { DECK, Deck, Wisps, cloudTile, flags, peaks, pick } from './summit.js';

const AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'], ROUGH = 0.6, FAR = 60, SPAN = 460;

// ---------- plafond ----------
// De onderkant van het dek: zware, doorhangende bollen. Boven de schans is het dunner en valt er licht doorheen, zodat je van ver ziet waar je heen moet.
class Ceiling {
  constructor(world, scene, q, tile, dome) {
    const F = world.flight, U1 = F.up, aim = (a) => [U1.x + U1.tx * a, U1.z + U1.tz * a], [x, z] = aim(34);
    const rings = q.high ? 90 : 56, seg = q.high ? 160 : 100, P = [], I = []; for (let j = 0; j <= rings; j++) { const R = 0.6 * Math.pow(4300, j / rings); for (let i = 0; i < seg; i++) { const a = (i + (j & 1) * 0.5) / seg * Math.PI * 2; P.push(Math.cos(a) * R, R * 6.28 / seg, Math.sin(a) * R); } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; if (j & 1) I.push(a, d, c, a, b, d); else I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...pick(...AIR, 'tGround'), tCloud: { value: tile }, uDeck: { value: new THREE.Vector4(F.base + 3, 1, tile.image.width, 0) }, ...dome, uGap: { value: new THREE.Vector4(x, z, U1.tx, U1.tz) } }, vertexShader: /* glsl */ `varying vec3 w; ${DECK}
      void main(){ vec2 p = cameraPosition.xz+position.xz, u = (p+uTime*vec2(-2.1,1.1))/${SPAN.toFixed(1)}; float l = log2(max(position.y*uDeck.z/${SPAN.toFixed(1)},1.0)), far = smoothstep(500.0,2400.0,length(position.xz)); w = vec3(p.x,uDeck.x+domeY(p)+4.0-textureLod(tCloud,u*0.7,l).r*13.0-far*26.0,p.y); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 w; uniform sampler2D tCloud,tGround; uniform vec4 uGap; uniform float uTime; uniform vec3 uSun,uSunC,uAmb; ${BAKE_UV} ${HAZE}
      void main(){ vec3 v = w-cameraPosition; float ds = length(v); vec3 V = v/ds; vec2 u = (w.xz+uTime*vec2(-2.1,1.1))/${SPAN.toFixed(1)}; vec4 a = texture2D(tCloud,u*0.7), b = texture2D(tCloud,u*2.3+0.3+uTime*0.0011), c = texture2D(tCloud,u*0.17+0.6);
        float n = a.r*0.55+b.r*0.25+c.r*0.35, thin = smoothstep(0.62,0.22,n); vec2 g = a.ba*0.7*0.13+b.ba*0.035; vec3 N = normalize(vec3(g.x,-1.0,g.y)); // bol hangt laag en is donker, ertussen schemert het licht door
        vec3 base = hazeColor(normalize(vec3(V.x,0.0,V.z)+1e-4)); float side = dot(N,normalize(vec3(uSun.x,-0.35,uSun.z))); vec3 col = base*(0.50+0.85*thin+0.42*side);
        vec2 q = w.xz-uGap.xy; float al = dot(q,uGap.zw), ac = q.x*uGap.w-q.y*uGap.z, hole = exp(-(al*al/900.0+ac*ac/420.0)*(0.75+0.9*b.r)); col += (uSunC*vec3(5.2,4.7,4.0)+uAmb*0.55)*hole*(0.45+0.55*thin)*0.62;
        if (max(abs(w.x),abs(w.z)) < ${(HALF - 1).toFixed(1)}) col = mix(col,hazeColor(V),smoothstep(-9.0,0.0,texture2D(tGround,bakeUv(w.xz)).r-w.y)); // rots verdwijnt er zacht in
        gl_FragColor = vec4(mix(col,hazeColor(V),(1.0-exp(-max(ds-40.0,0.0)*0.0011*uHaze[0].w))*(1.0-hole*0.5)*(1.0-uHaze[5].w)+uHaze[5].w*(1.0-cloudFog(ds))),1.0); }` }));
    m.frustumCulled = false; scene.add(m);
  }
}

class Clouds {
  constructor(world, scene, q, culler) {
    const F = this.F = world.flight, R = world.main, tile = this.tile = cloudTile(q.high ? 512 : 256, sunDir.toArray()), full = this.full = covered(world.light), mid = this.mid = F.base + 1, ridge = [...Array(R.n).keys()].filter((i) => F.part(i) === 2), part = (k) => ridge.map((i) => R[k][i]), U1 = F.up;
    this.world = world; this.n = tile.image.width; this.k = 0; this.up = !full; this.last = ''; U.uHaze.value.set([U1.x, U1.z, U1.tx, U1.tz], 28); // zie hazeAmount
    const dome = { uDome: { value: new THREE.Vector4(U1.x, U1.z, U1.tx, U1.tz) }, uDomeH: { value: F.rise } };
    if (full) { this.ceiling = new Ceiling(world, scene, q, tile, dome); this.deck = new Deck(world, scene, q, tile, mid, ROUGH, FAR, dome); }
    if (full) this.wisps = new Wisps({ main: { n: ridge.length, x: part('x'), z: part('z'), y: part('y'), w: part('w'), tx: part('tx'), tz: part('tz') }, abyss: mid - 14, height: world.height }, scene, tile);
    this.far = full ? peaks(world, scene, q, tile, mid, ROUGH, FAR) : peaks(world, scene, q, tile, 128, 1, 0, -2000); for (const f of [F.up, F.down]) flags(world, scene, culler, f, []); for (const p of world.track.flags || []) flags(world, scene, culler, null, [p]);
    this.posts = this.stakes(scene); this.volume = new Volume(world, full ? [] : this.scatter(ridge)); this.soft = this.volume.soft; this.mats = this.volume.mats; if (this.volume.puffs) scene.add(this.volume.puffs.m); this.volume.grey(false); this.tune(q); this.show();
  }
  // Losse wolken bij mooi weer: een krans langs de flanken van de rug, en verder weg hier en daar een boven het dal. Nooit boven de weg, zodat je altijd land blijft zien.
  scatter(ridge) {
    const r = rng(616), R = this.world.main, l = [], F = this.F, clear = (x, z, w, y) => { for (let i = 0; i < R.n; i += 6) if (Math.hypot(R.x[i] - x, R.z[i] - z) < w + R.w[i] + 6 && R.y[i] > y - w * 0.6) return false; return l.every((p) => Math.hypot(p[0] - x, p[2] - z) > (p[3] + w) * 0.7); };
    for (let t = 0; t < 400 && l.length < 11; t++) { const i = ridge[(r() * ridge.length) | 0], w = 26 + r() * 26, s = (r() < 0.5 ? -1 : 1) * (w + 26 + r() * 50), x = R.x[i] - R.tz[i] * s, z = R.z[i] + R.tx[i] * s, y = F.base - 8 + r() * 14; if (clear(x, z, w, y)) l.push([x, y, z, w, (r() * 2) | 0, r()]); }
    for (let t = 0; t < 600 && l.length < 30; t++) { const a = r() * 6.28, d = 180 + r() * r() * 1300, w = 45 + r() * 55 + d * 0.05, x = Math.cos(a) * d, z = -100 + Math.sin(a) * d, y = 62 + r() * 60 + d * 0.03; if (clear(x, z, w, y)) l.push([x, y, z, w, (r() * 2) | 0, r()]); }
    return l;
  }
  // Oranje palen met een witte band langs de weg, zoals op een bergpas: dicht op elkaar waar het smal is of bochtig, zodat je ook in de wolken en in het donker ziet waar de weg loopt
  stakes(scene) {
    const { main: R, height, edgeAt } = this.world, l = [], d = new THREE.Object3D(), tube = (a, b, r, c) => { const g = new THREE.CylinderGeometry(r, r, b - a, 6).translate(0, (a + b) / 2, 0), n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => c[i % 3]), 3)); return g; };
    let next = 0; for (let i = 0; i < R.n; i++) { if (i * R.step < next) continue; const p = this.F.part(i), tight = Math.abs(R.k[i]) > 0.008; next = (i + 0.5) * R.step + (p === 2 || tight ? 9 : 17); if (p === 1) continue;
      for (const s of [-1, 1]) { const o = s * (R.w[i] + 0.45), x = R.x[i] - R.tz[i] * o, z = R.z[i] + R.tx[i] * o; if (edgeAt(x, z) < 0.25) continue; d.position.set(x, height(x, z), z); d.rotation.set(0, i, (i % 5 - 2) * 0.03); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: 1 }); } }
    return new Field(scene, l, { geo: mergeGeometries([tube(-0.5, 1.05, 0.065, [0.90, 0.20, 0.02]), tube(1.05, 1.30, 0.07, [0.95, 0.95, 0.92]), tube(1.30, 1.55, 0.065, [0.90, 0.20, 0.02])]), mat: propMaterial({ vertexColors: true, roughness: 0.6 }, { key: 'paal', color: 'extra = diffuseColor.rgb*(0.16+0.20*uNight);' }), max: () => 190 });
  }
  // Bovenkant van het dek op een plek, net als deckY in de shader
  top(x, z) { const n = this.n, h = this.tile.userData.h, t = U.uTime.value, D = this.deck.u.uDeck.value, g = (v) => ((Math.floor(v * n) % n) + n) % n; return D.x + this.F.lid(x, z) - this.F.base + D.y * (h[g((z + t * 1.1) / SPAN) * n + g((x - t * 2.1) / SPAN)] - 0.6) * 56; }
  tune(q) { this.deck?.tune(q); if (this.wisps) { this.wisps.tune(q); this.wispy = this.wisps.m.visible; } this.volume.tune(q); this.show(); } // een dicht dek hoort bij het weer en gaat dus nooit uit, hooguit wordt het gladder
  show() { if (!this.full) return; this.wisps.m.visible = this.up && this.wispy; this.ceiling.m.visible = !this.up; this.deck.m.visible = this.far.visible = this.up; }
  look(camera, culler) {
    const { x, y, z } = camera.position; if (!this.full) { const white = y > (this.white ? 55 : 58); if (white !== this.white) through(this.white = white, [0, 0, 0, 0]); return; } const lo = this.F.lid(x, z), top = Math.max(lo + 2, this.top(x, z) + 1), k = this.k = smooth(lo - 9, lo - 3, y) * smooth(top + 5, top - 1, y), t = clamp((y - lo + 4) / (top - lo + 4)), up = this.up ? y > lo - 2 : y > lo + 0.5; culler.side = up ? 1 : -1;
    const key = `${up}${k.toFixed(2)}${t.toFixed(2)}`; if (key === this.last) return; this.last = key; const was = this.up; this.up = up; if (up !== was) this.show(); this.volume.grey(!up && this.world.light === 'onweer');
    // hoe hoger in de wolk, hoe lichter: van grijs naar het wit van de zon erboven
    through(up, [0, 0, 0, 0]); if (k > 0) { const s = U.uSunC.value, a = U.uAmb.value, lit = [0.62 * s.x + 0.24 * a.x, 0.60 * s.y + 0.27 * a.y, 0.56 * s.z + 0.32 * a.z], dull = [0.42 * a.x, 0.45 * a.y, 0.49 * a.z], e = up ? 0.35 + 0.65 * t : 0.45 * t, m = up ? lit : dull.map((v) => v * 1.5); through(up, [...dull.map((v, i) => lerp(v, m[i], e)), k]); }
  }
  // Zit deze plek in een wolk?
  at(p) { return this.F.cloudAt(p[0], p[1], p[2], this.full); }
  update(culler) { this.posts.update(culler); }
  dispose() { this.tile.dispose(); this.volume.dispose(); }
}
export const buildClouds = (world, scene, q, culler) => new Clouds(world, scene, q, culler);
