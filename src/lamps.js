// Koplampen, achterlichten en het zoeklicht van de helikopter. De wagens die het dichtst bij de camera rijden, verlichten echt de weg (uLamp, zie lampLight in shading.js).
// Gloed en lichtbundels zijn losse vlakken: samen twee tekenopdrachten voor het hele veld.
import * as THREE from 'three';
import { HAZE, LAMPS, U } from './shading.js';
import { MAX_RACERS } from './driver.js';
import { clamp } from './noise.js';
const HALO = MAX_RACERS * 4 + 2, BEAM = MAX_RACERS + 2, HELI = 0.13, POWER = 5; // HELI = halve breedte van het zoeklicht per meter afstand
const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], P = new THREE.Vector3(), D = new THREE.Vector3(), R = new THREE.Vector3(), E = new THREE.Vector3();

// Waar de lampen van een wagen zitten: { x, y, z } met x de halve afstand ertussen. end = 1 voor, -1 achter
const spots = new Map();
function find(geos, end) {
  let far = -1e9; const v = []; for (const g of geos || []) { const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const z = a.getZ(i) * end; v.push([a.getX(i), a.getY(i), z]); far = Math.max(far, z); } }
  if (!v.length) return null; const l = v.filter((p) => p[2] > far - 0.3), n = l.length; return { x: l.reduce((s, p) => s + Math.abs(p[0]), 0) / n, y: l.reduce((s, p) => s + p[1], 0) / n, z: far * end };
}
const spotsOf = (view) => { const t = view.car.type; if (!spots.has(t)) spots.set(t, { head: find(view.shape.L, 1) || { x: 0.5, y: 0.2, z: 1.8 }, tail: find(view.shape.A, -1) || { x: 0.5, y: 0.2, z: -1.8 } }); return spots.get(t); };

export class Lamps {
  constructor(scene) {
    const mk = (n, names, vertexShader, fragmentShader) => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
      const a = names.map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { fogColor: U.fogColor, fogNear: U.fogNear, fogFar: U.fogFar, uHaze: U.uHaze, uRain: U.uRain }, vertexShader, fragmentShader })); m.frustumCulled = false; m.renderOrder = 18; m.visible = false; scene.add(m); return { m, g, a, n: 0 };
    };
    // gloed: iP plek en maat, iC kleur en felheid. Iets naar de camera toe, anders snijdt de bumper hem doormidden
    this.halo = mk(HALO, ['iP', 'iC'], /* glsl */ `attribute vec4 iP,iC; varying vec2 vU; varying vec3 vC; ${HAZE}
      void main(){ vec3 l = iP.xyz-cameraPosition; float d = length(l); vec4 q = viewMatrix*vec4(iP.xyz-l/d*min(0.35,d*0.2),1.0); q.xy += position.xy*iP.w*(1.0+d*0.012); vU = position.xy; vC = iC.rgb*iC.a*(1.0-hazeAmount(l,cameraPosition.y)); gl_Position = projectionMatrix*q; }`,
    `varying vec2 vU; varying vec3 vC; uniform float uRain; void main(){ float r = length(vU), e = max(1.0-r,0.0); float a = exp(-r*r*70.0)*3.0+exp(-r*r*9.0)*0.30*e+e*e*0.05*(1.0+uRain); gl_FragColor = vec4(vC*a,1.0); }`);
    // bundel: iP begin en lengte, iD richting en halve breedte per meter, iC felheid. Een vlak langs de bundel dat naar de camera draait
    this.beam = mk(BEAM, ['iP', 'iD', 'iC'], /* glsl */ `attribute vec4 iP,iD,iC; varying vec3 vU; varying vec3 vC; ${HAZE}
      void main(){ float t = position.y*0.5+0.5, z = t*iP.w; vec3 p = iP.xyz+iD.xyz*z, v = p-cameraPosition, s = cross(iD.xyz,v); float d = length(v), across = length(s)/max(d,0.01); s /= max(length(s),1e-4); float w = iC.y+z*iD.w; p += s*position.x*w; vU = vec3(position.x,t,w);
        vC = vec3(iC.z,0.88,iC.w)*iC.x*smoothstep(0.03,0.45,across)*smoothstep(0.5,5.0,d)*(1.0-hazeAmount(v,cameraPosition.y)); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
    `varying vec3 vU; varying vec3 vC; void main(){ float x = 1.0-vU.x*vU.x; gl_FragColor = vec4(vC*x*x*(1.0-vU.y)*(1.0-vU.y)*min(1.0,vU.y*30.0),1.0); }`);
  }
  put(o, ...rows) { rows.forEach((r, i) => o.a[i].array.set(r, o.n * 4)); o.n++; }
  // k = hoe hard de lampen nodig zijn (light.lamps), q.lamps = hoeveel er tegelijk de weg verlichten, menu = alleen de eigen wagen staat er
  update(k, q, fleet, show, race, cam, menu) {
    const { halo, beam } = this, c = cam.position, t = U.uTime.value; halo.n = beam.n = 0; let n = 0;
    if (k > 0) {
      const max = Math.min(LAMPS, q.lamps), near = [], heli = !menu && U.uNight.value > 0.8 ? show?.heli?.[0]?.h : null;
      for (const v of fleet.views) {
        const o = v.car, s = spotsOf(v); if (menu && !o.isPlayer) continue; const d = o.isPlayer ? 0 : Math.hypot(o.p[0] - c.x, o.p[1] - c.y, o.p[2] - c.z), hurt = o.wrecked ? 0 : o.damage > 0.6 ? (Math.sin(t * 31 + o.id) + Math.sin(t * 17.3) > -0.6 ? 0.8 : 0.15) : 1; // zwaar beschadigd: de lampen flikkeren
        if (!hurt) continue; if (d < 150) near.push([d, v, s, hurt]);
        if (!v.visible || d > 330) continue; const Q = v.root.quaternion, O = v.root.position;
        for (const [l, front] of [[s.head, 1], [s.tail, 0]]) for (const sd of l.x > 0.12 ? [-1, 1] : [0]) {
          P.set(sd * l.x, l.y, l.z + (front ? 0.04 : -0.04)).applyQuaternion(Q).add(O); D.set(0, 0, front ? 1 : -1).applyQuaternion(Q); E.copy(c).sub(P).normalize(); const f = E.dot(D); if (f < 0.04) continue;
          if (front) { const p = (0.10 + 0.9 * f ** 6) * k * hurt; this.put(halo, [P.x, P.y, P.z, 0.55 + 1.15 * f ** 4], [1, 0.86, 0.66, p * 1.5]); } else { const br = o.input.brake > 0.1 || o.input.hand; this.put(halo, [P.x, P.y, P.z, br ? 0.62 : 0.42], [1, 0.05, 0.02, (0.35 + 0.65 * f) * (br ? 1.1 : 0.42) * hurt]); }
        }
      }
      near.sort((a, b) => a[0] - b[0]); const room = max - (heli ? 1 : 0), cut = near.length > room ? near[room][0] : 1e9; // de verste lamp dooft langzaam uit, zodat wisselen niet opvalt
      const lamp = (p, w, d, narrow, r, half) => { const L = U.uLamp.value; L[n * 3].set(p.x, p.y, p.z, w); L[n * 3 + 1].set(d.x, d.y, d.z, narrow); L[n * 3 + 2].set(r.x, r.y, r.z, half); n++; };
      for (const [d, v, s, hurt] of near.slice(0, room)) {
        const w = k * hurt * clamp((cut - d) / 14) * clamp((150 - d) / 40), Q = v.root.quaternion, h = s.head; if (w <= 0.01) continue; P.set(0, h.y, h.z).applyQuaternion(Q).add(v.root.position); D.set(0, 0, 1).applyQuaternion(Q); R.set(1, 0, 0).applyQuaternion(Q); lamp(P, w * POWER * (h.x > 0.12 ? 1 : 0.8), D, 0, R, h.x);
        if (q.beams && (v.visible || v.car.isPlayer)) this.put(beam, [P.x, P.y, P.z, 13], [D.x, D.y - 0.03, D.z, 0.16], [w * (0.035 + 0.05 * U.uRain.value), h.x + 0.25, 1, 0.72]);
      }
      if (heli) { // het zoeklicht volgt de speler, iets voor de wagen uit
        const o = race.player; P.set(...heli.p); P.y -= 1; D.set(o.p[0] + o.f[0] * 13 + Math.sin(t * 0.7) * 3, o.p[1], o.p[2] + o.f[2] * 13 + Math.cos(t * 0.53) * 3).sub(P); const L = D.length(); D.divideScalar(L); const w = clamp((115 - L) / 25); if (w > 0) { R.set(D.z, 0, -D.x).normalize(); lamp(P, w * 0.9, D, HELI, R, 0); if (q.beams) this.put(beam, [P.x, P.y, P.z, L * 1.25], [D.x, D.y, D.z, HELI], [w * 0.05, 0.3, 0.8, 1]); }
      }
    }
    U.uLampN.value = n; for (const o of [halo, beam]) { o.m.visible = o.n > 0; o.g.instanceCount = o.n; if (o.n) for (const a of o.a) { a.clearUpdateRanges(); a.addUpdateRange(0, o.n * 4); a.needsUpdate = true; } }
  }
}
