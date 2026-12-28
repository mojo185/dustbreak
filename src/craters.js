// De uitbarsting in beeld: kraters en de nieuwe schans als een lap grond boven op het terrein, en alles wat er rookt en gloeit.
// Waar en wanneer er iets inslaat, bepaalt eruption.js.
import * as THREE from 'three';
import { rise } from './eruption.js';
import { propMaterial } from './shading.js';
import { DUST, FIRE, PLUME, SMOKE, SPARK } from './effects.js';

const R = () => Math.random() - 0.5, RINGS = 16, SPOKES = 36, LIFT = 0.05;
// Pas zichtbaar na de klap: waar een blok neerkomt, verraadt het spel niet. aS: afstand tot het midden (0 tot 1). uHit: x = seconden na de inslag, y = eigen patroon, z = schans
const LOOK = /* glsl */ `
  float r1 = texture2D(tRock,vWP.xz*0.19+uHit.y).b, r2 = texture2D(tRock,vWP.xz*0.83).b, r3 = texture2D(tCliff,vWP.xz*0.11+uHit.y).b, d = vS, al;
  float hot = exp(-uHit.x*0.06), bowl = smoothstep(0.42,0.12,d)*(1.0-uHit.z), edge = d+(r1-0.5)*0.42+(r2-0.5)*0.18;
  al = smoothstep(0.98,0.70,edge); diffuseColor.rgb = mix(vec3(0.060,0.056,0.054), vec3(0.018,0.016,0.015), max(bowl, smoothstep(0.35,0.7,r1)*0.6))*(0.65+0.7*r2);
  float crack = (1.0-smoothstep(0.24,0.40,r1+(r2-0.5)*0.12))*(1.0-smoothstep(0.25,0.80,d+(r3-0.5)*0.4))*(1.0-0.55*uHit.z); /* koelt af: het is gestold gesteente, geen lava */ extra = mix(vec3(2.4,0.30,0.012),vec3(5.0,1.5,0.14),hot)*crack*(0.16+0.84*hot) + vec3(1.7,0.25,0.015)*bowl*hot*smoothstep(0.35,0.75,r2);
  diffuseColor.a = al;`;

export class Craters {
  constructor(world, scene) {
    this.f = world.life.fury; this.world = world; this.list = this.f.sites.map((s) => {
      const size = s.ramp ? [27, 11] : [s.reach + 1.5, s.reach + 1.5], n = (SPOKES + 1) * (RINGS + 1), P = new Float32Array(n * 3), N = new Float32Array(n * 3), S = new Float32Array(n), I = []; let o = 0;
      const h = (x, z) => world.height(x, z) + rise(s, x, z);
      for (let j = 0; j <= RINGS; j++) for (let i = 0; i <= SPOKES; i++, o++) { const a = (i / SPOKES) * Math.PI * 2, d = j / RINGS, u = Math.cos(a) * d * size[0] - (s.ramp ? 7 : 0), v = Math.sin(a) * d * size[1], x = s.x + s.tx * u - s.tz * v, z = s.z + s.tz * u + s.tx * v, e = 0.35, nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), l = Math.hypot(nx, 2 * e, nz); P.set([x - s.x, h(x, z) - s.y + LIFT, z - s.z], o * 3); N.set([nx / l, (2 * e) / l, nz / l], o * 3); S[o] = d; if (j < RINGS && i < SPOKES) { const q = o + SPOKES + 1; I.push(o, o + 1, q, o + 1, q + 1, q); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1)); g.setIndex(I);
      const hit = { value: new THREE.Vector3(0, s.k * 0.37, s.ramp ? 1 : 0) }, m = new THREE.Mesh(g, propMaterial({ transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, { key: 'krater', uniforms: { uHit: hit }, vpars: 'attribute float aS;', vary: 'varying float vS;', vert: 'vS = aS;', pars: 'uniform vec3 uHit;', color: LOOK }));
      m.position.set(s.x, s.y, s.z); m.renderOrder = 1; m.receiveShadow = true; m.visible = false; scene.add(m); return { s, m, hit: hit.value, r: Math.max(...size) };
    });
  }
  update(T, cu) { for (const { s, m, hit, r } of this.list) { const a = s.hit === null ? -1 : T - s.hit; m.visible = a >= 0 && cu.dist2(s.x, s.z) < 230 * 230 && cu.seesAt(s.x, s.z) && cu.inView(s.x, s.y, s.z, r); hit.x = Math.max(0, a); } }
  // Rooksporen achter de vliegende blokken (ver weg dikker, zodat je ze ziet aankomen), en rook en vonken uit verse kraters
  smoke(dt, T, boulders, cam, parts, rate) {
    for (const b of boulders) if (b.fly) for (let k = 0, m = dt * 34 * rate, far = 1 + Math.hypot(b.p[0] - cam.x, b.p[2] - cam.z) / 90; k < m; k++) if (Math.random() < m - k) { const t = Math.random() * dt, p = [0, 1, 2].map((i) => b.p[i] - b.v[i] * t + R() * 1.2); parts.add(PLUME, ...p, R() * 2, 0.4, R() * 2, 2.2 + Math.random() * 1.6, 1.2 * far, 3.8 * far); parts.add(FIRE, ...p, b.v[0] * 0.5, b.v[1] * 0.5, b.v[2] * 0.5, 0.35 + Math.random() * 0.3, 1.7 * far, 0.8 * far); if (Math.random() < 0.5) parts.add(SPARK, ...p, b.v[0] * 0.3 + R() * 8, b.v[1] * 0.3 + R() * 8, b.v[2] * 0.3 + R() * 8, 0.9, 0.05, 0); }
    for (const { s, m } of this.list) if (s.hit !== null && T > s.hit && m.visible) { const a = T - s.hit, k = 0.25 + 0.75 * Math.exp(-a / 12), d = Math.hypot(s.x - cam.x, s.z - cam.z); if (Math.random() < dt * 9 * k * rate) parts.add(SMOKE, s.x + R() * 3, s.y + 0.4, s.z + R() * 3, R(), 1.6 + Math.random(), R(), 2.4 + Math.random() * 1.5, 0.6, 3.2); if (d < 90 && Math.random() < dt * 8 * k * rate) parts.add(SPARK, s.x + R() * 4, s.y + 0.4, s.z + R() * 4, R() * 3, 3 + Math.random() * 4, R() * 3, 0.8 + Math.random() * 0.5, 0.025, 0); }
  }
  // De klap zelf: aarde en stenen in een kegel omhoog, en een stofring over de grond
  impact(e, parts, rate) {
    for (let i = 0, n = 26 * rate; i < n; i++) { const a = (i / n) * 6.283, f = 9 + Math.random() * 8; parts.add(DUST, e.x + Math.cos(a) * 2, e.y + 0.4, e.z + Math.sin(a) * 2, Math.cos(a) * f, 0.8 + Math.random() * 2, Math.sin(a) * f, 1.8 + Math.random() * 1.4, 0.8, 4.4); }
    for (let i = 0, n = 34 * rate; i < n; i++) { const a = Math.random() * 6.283, f = 1 + Math.random() * 5; parts.add(i % 2 ? DUST : PLUME, e.x + R() * 2, e.y + 0.5, e.z + R() * 2, Math.cos(a) * f, 7 + Math.random() * 13, Math.sin(a) * f, 1.6 + Math.random() * 1.6, 0.8, 3.6); }
  }
}
