// Hemelvlucht: een baan onder en boven hetzelfde wolkendek. Van onderen een laag grijs plafond, van boven een zonnige wolkenzee met de bergrug erin, en ertussen een paar tellen wit.
// De camera zit altijd aan een kant, dus alleen die kant wordt getekend. Het licht per kant staat in shading.js (sides), de sprongen in flight.js.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './noise.js';
import { HALF } from './world.js';
import { BAKE_UV, HAZE, U, sunDir, through } from './shading.js';
import { DECK, Deck, Wisps, cloudTile, flags, peaks, pick } from './summit.js';

const AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'], ROUGH = 0.6, FAR = 60, SPAN = 460;

// ---------- plafond ----------
// De onderkant van het dek: zware, doorhangende bollen. Boven de schans is het dunner en valt er licht doorheen, zodat je van ver ziet waar je heen moet.
class Ceiling {
  constructor(world, scene, q, tile) {
    const F = world.flight, U1 = F.up, aim = (a) => [U1.x + U1.tx * a, U1.z + U1.tz * a], [x, z] = aim(34);
    const rings = q.high ? 90 : 56, seg = q.high ? 160 : 100, P = [], I = []; for (let j = 0; j <= rings; j++) { const R = 0.6 * Math.pow(4300, j / rings); for (let i = 0; i < seg; i++) { const a = (i + (j & 1) * 0.5) / seg * Math.PI * 2; P.push(Math.cos(a) * R, R * 6.28 / seg, Math.sin(a) * R); } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; if (j & 1) I.push(a, d, c, a, b, d); else I.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...pick(...AIR, 'tGround'), tCloud: { value: tile }, uDeck: { value: new THREE.Vector4(F.lo + 2, 1, tile.image.width, 0) }, uGap: { value: new THREE.Vector4(x, z, U1.tx, U1.tz) } }, vertexShader: /* glsl */ `varying vec3 w; uniform sampler2D tCloud; uniform vec4 uDeck; uniform float uTime;
      void main(){ vec2 p = cameraPosition.xz+position.xz, u = (p+uTime*vec2(-2.1,1.1))/${SPAN.toFixed(1)}; float l = log2(max(position.y*uDeck.z/${SPAN.toFixed(1)},1.0)), far = smoothstep(500.0,2400.0,length(position.xz)); w = vec3(p.x,uDeck.x+4.0-textureLod(tCloud,u*0.7,l).r*13.0-far*26.0,p.y); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); }`,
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
    const F = this.F = world.flight, R = world.main, tile = this.tile = cloudTile(q.high ? 512 : 256, sunDir.toArray()), mid = this.mid = F.hi - 7, ridge = [...Array(R.n).keys()].filter((i) => F.part(i) === 2), part = (k) => ridge.map((i) => R[k][i]);
    this.world = world; this.n = tile.image.width; this.k = 0; this.up = false; this.last = '';
    this.ceiling = new Ceiling(world, scene, q, tile); this.deck = new Deck(world, scene, q, tile, mid, ROUGH, FAR); this.wisps = new Wisps({ main: { n: ridge.length, x: part('x'), z: part('z'), y: part('y'), w: part('w'), tx: part('tx'), tz: part('tz') }, abyss: mid - 14, height: world.height }, scene, tile);
    this.far = peaks(world, scene, q, tile, mid, ROUGH, FAR); for (const f of [F.up, F.down]) flags(world, scene, culler, f, []); for (const p of world.track.flags || []) flags(world, scene, culler, null, [p]);
    this.tune(q); this.show();
  }
  // Bovenkant van het dek op een plek, net als deckY in de shader
  top(x, z) { const n = this.n, h = this.tile.userData.h, t = U.uTime.value, D = this.deck.u.uDeck.value, g = (v) => ((Math.floor(v * n) % n) + n) % n; return D.x + D.y * (h[g((z + t * 1.1) / SPAN) * n + g((x - t * 2.1) / SPAN)] - 0.6) * 56; }
  tune(q) { this.deck.tune(q); this.wisps.tune(q); this.wispy = this.wisps.m.visible; this.deck.m.visible = this.up; this.wisps.m.visible = this.up && this.wispy; } // het dek hoort bij de baan en gaat dus nooit uit, hooguit wordt het gladder
  show() { this.ceiling.m.visible = !this.up; this.deck.m.visible = this.far.visible = this.up; this.wisps.m.visible = this.up && this.wispy; }
  look(camera, culler) {
    const { x, y, z } = camera.position, { lo } = this.F, top = Math.max(lo + 7, this.top(x, z) + 1.5), k = this.k = smooth(lo - 7, lo - 1, y) * smooth(top + 5, top - 1, y), t = clamp((y - lo) / (top - lo)), up = this.up ? y > lo + 2 : y > (lo + top) / 2 + 1; culler.side = up ? 1 : -1;
    const key = `${up}${k.toFixed(2)}${t.toFixed(2)}`; if (key === this.last) return; this.last = key; const was = this.up; this.up = up; if (up !== was) this.show();
    // hoe hoger in de wolk, hoe lichter: van grijs naar het wit van de zon erboven
    through(up, [0, 0, 0, 0]); if (k > 0) { const s = U.uSunC.value, a = U.uAmb.value, lit = [0.62 * s.x + 0.24 * a.x, 0.60 * s.y + 0.27 * a.y, 0.56 * s.z + 0.32 * a.z], dull = [0.42 * a.x, 0.45 * a.y, 0.49 * a.z], e = up ? 0.35 + 0.65 * t : 0.45 * t, m = up ? lit : dull.map((v) => v * 1.5); through(up, [...dull.map((v, i) => lerp(v, m[i], e)), k]); }
  }
  update() {}
  dispose() { this.tile.dispose(); }
}
export const buildClouds = (world, scene, q, culler) => new Clouds(world, scene, q, culler);
