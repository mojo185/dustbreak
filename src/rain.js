// Onweer en orkaan: regen om de camera heen, spatten op de grond, en bliksem met donder. Alleen beeld en geluid; dat regen de motor koelt, staat in vehicle.js.
import * as THREE from 'three';
import { BAKE_UV, FIRELIGHT, HAZE, U, shine } from './shading.js';
import { rng } from './noise.js';
const QUAD = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], MAX = 3500;
const field = (n, seed) => { const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4), r = rng(seed); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4)); return g; };

export class Rain {
  constructor(scene) {
    this.vel = { value: new THREE.Vector3() }; this.p = new THREE.Vector3(); this.t = -1; const uniforms = { ...U, uVel: this.vel, uWind: (this.wind = { value: new THREE.Vector2(-3.4, 1.7) }), uOff: (this.off = { value: new THREE.Vector2() }) }, base = { transparent: true, depthWrite: false, uniforms };
    // druppels: streepjes in de richting waarin ze voor de camera langs vallen, dus schuin naar je toe als je hard rijdt
    const drops = new THREE.ShaderMaterial({ ...base, vertexShader: /* glsl */ `attribute vec4 iF; uniform float uTime; uniform vec3 uVel,uAmb; uniform vec2 uWind,uOff; varying vec2 vU; varying vec4 vC; ${HAZE} ${FIRELIGHT}
      void main(){ vec3 box = vec3(24.0,15.0,24.0), w = vec3(uWind.x,-15.0-iF.w*3.0,uWind.y), p = mod(iF.xyz*box+vec3(uOff.x,w.y*uTime,uOff.y)-cameraPosition, box)-box*0.5; float d = length(p), l; vec3 q = (viewMatrix*vec4(p,0.0)).xyz, s = (viewMatrix*vec4((w-uVel)*0.026,0.0)).xyz; l = length(s); s *= min(1.0,0.75/max(l,0.01));
        vec2 side = normalize(vec2(s.y,-s.x)*max(-q.z,0.3)+vec2(-q.y,q.x)*s.z+vec2(1e-4,0.0)); float wd = 0.0025+d*0.0014; q += s*position.y*0.5; q.xy += side*position.x*wd; vU = position.xy;
        float a = smoothstep(0.7,2.2,d)*(1.0-smoothstep(8.0,12.0,d)); vC = vec4(vec3(0.62,0.68,0.74)*uAmb*2.0+fireLight(p+cameraPosition,vec3(0.0))*2.2, a*0.55); gl_Position = projectionMatrix*vec4(q,1.0); if (a <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb, vC.a*max(1.0-vU.x*vU.x,0.0)*max(1.0-vU.y*vU.y,0.0)); }' /* bij randverzachting ligt vU soms buiten het vlak; zonder max geeft dat felle stippen */ });
    // spatten: elke druppel kiest telkens een nieuwe plek op de grond en springt daar even op
    const splash = new THREE.ShaderMaterial({ ...base, vertexShader: /* glsl */ `attribute vec4 iF; uniform float uTime; uniform vec3 uAmb; uniform sampler2D tGround; varying vec2 vU; varying vec4 vC; varying float vT; ${BAKE_UV} ${HAZE} ${FIRELIGHT}
      void main(){ float c = uTime*(2.6+iF.w)+iF.z*7.0, k = floor(c), t = fract(c); vec2 h = fract(iF.xy+vec2(k*0.6180,k*0.7549)), p = mod(h*26.0-cameraPosition.xz,26.0)-13.0; vec3 g = vec3(p.x+cameraPosition.x,0.0,p.y+cameraPosition.z); g.y = texture2D(tGround,bakeUv(g.xz)).r; float d = distance(g,cameraPosition), s = (0.045+0.05*iF.w)*(0.4+t);
        vec4 q = viewMatrix*vec4(g+vec3(0.0,s*0.75,0.0),1.0); q.xy += position.xy*s; vU = position.xy; vT = t; vC = vec4(vec3(0.62,0.68,0.74)*uAmb*1.3+fireLight(g,vec3(0.0,1.0,0.0))*1.6,(1.0-t)*0.40*(1.0-smoothstep(7.0,13.0,d))); gl_Position = projectionMatrix*q; if (d > 13.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; varying float vT; void main(){ vec2 p = vec2(vU.x,vU.y+0.8); float r = length(p*vec2(0.9,0.75)), a = smoothstep(0.32,0.0,abs(r-0.35-0.75*vT))*step(0.0,p.y); gl_FragColor = vec4(vC.rgb, vC.a*a); }' });
    this.m = [new THREE.Mesh(field(MAX, 23), drops), new THREE.Mesh(field(MAX * 0.3 | 0, 29), splash)]; for (const o of this.m) { o.frustumCulled = false; o.renderOrder = 19; o.visible = false; scene.add(o); }
  }
  // wind en off: windsnelheid en hoe ver de wind de druppels al heeft verplaatst, zie weather.js
  update(n, cam, wind, off) {
    this.wind.value.set(...wind); this.off.value.set(...off);
    const [a, b] = this.m; a.visible = b.visible = n > 0; a.geometry.instanceCount = Math.min(n, MAX); b.geometry.instanceCount = Math.min(n, MAX) * 0.3 | 0;
    const t = U.uTime.value, dt = t - this.t, v = this.vel.value; if (dt < 0.001) return; P.copy(cam).sub(this.p).divideScalar(dt); if (P.length() < 90) v.lerp(P, 0.3); else v.set(0, 0, 0); this.p.copy(cam); this.t = t;
  }
}
const P = new THREE.Vector3();

// Bliksem. Wanneer en waar volgt uit de tijd en het nummer van de race, dus vrienden in een kamer zien dezelfde flitsen.
const SLOT = 8.5; // seconden, hooguit een inslag per vak
export const strike = (seed, k) => { const r = rng(((seed | 0) * 131 + k * 7919 + 77) | 0); r(); return r() < 0.22 ? null : { k, t: k * SLOT + r() * (SLOT - 2.2), a: r() * Math.PI * 2, d: 300 + r() * r() * 900, s: 0.65 + r() * 0.35, form: (r() * 3) | 0 }; };
// felheid op t seconden na de inslag. Hooguit twee pieken per inslag, dus nooit een flikkering die snel genoeg gaat om kwaad te kunnen
export const pulse = (t, soft) => (t < 0 || t > 1.6 ? 0 : soft ? 0.3 * Math.min(1, t / 0.18) * Math.exp(-Math.max(0, t - 0.18) / 0.35) : Math.min(1, t / 0.02) * Math.exp(-t / 0.10) + (t > 0.42 ? 0.6 * Math.min(1, (t - 0.42) / 0.02) * Math.exp(-(t - 0.42) / 0.16) : 0));
function boltGeo(seed) { // gekartelde lijn van de wolken naar de grond, met vertakkingen; hoogte 1
  const r = rng(seed), pos = [], ix = [], line = (x, y, dx, len, w, kids) => { let px = x, py = y; const n = Math.max(4, Math.round(len * 34)); for (let i = 1; i <= n; i++) { const nx = px + dx / n + (r() - 0.5) * 0.034, ny = py - (len / n) * (0.6 + 0.8 * r()), a = w * (1 - (kids ? 0.3 : 0.9) * (i - 1) / n), b = w * (1 - (kids ? 0.3 : 0.9) * i / n), o = pos.length / 3; pos.push(px - a, py, 0, px + a, py, 0, nx - b, ny, 0, nx + b, ny, 0); ix.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); if (kids && r() < 0.17) line(nx, ny, (r() - 0.5) * 0.5, 0.10 + r() * 0.22, w * 0.45, false); px = nx; py = ny; } };
  line(0, 1, (r() - 0.5) * 0.3, 1.15, 0.0045, true); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); return g;
}
export class Thunder {
  constructor(scene) { this.bolts = [5, 11, 19].map((s) => { const m = new THREE.Mesh(boltGeo(s), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m; }); this.k = null; this.told = null; }
  off() { for (const m of this.bolts) m.visible = false; U.uBolt.value.w = 0; this.f = 0; }
  // on: 0 uit, 1 zacht (rustig oplichten, geen straal), 2 vol. Geeft terug hoeveel licht er bij komt
  update(on, light, seed, time, cam, sound, loud) {
    const k = Math.floor(time / SLOT); let f = 0; for (const m of this.bolts) m.visible = false;
    if (on > 0) for (const s of [strike(seed, k - 1), strike(seed, k)]) {
      if (!s || time < s.t) continue; const t = time - s.t, p = pulse(t, on < 2) * s.s * (1 - 0.4 * (s.d - 300) / 900);
      if (this.told !== seed + s.k && t > s.d / 340) { this.told = seed + s.k; if (t < s.d / 340 + 1) sound.play('donder' + (s.k & 1), { v: loud * (1.05 - 0.6 * (s.d - 300) / 900), rate: 0.92 + 0.16 * s.s, echo: 0.3 }); }
      if (p < 0.004) continue; if (this.k !== s.k) { this.k = s.k; this.at = [cam.x + Math.sin(s.a) * s.d, cam.z + Math.cos(s.a) * s.d]; } f = Math.max(f, p); U.uBolt.value.set(this.at[0] - cam.x, 130, this.at[1] - cam.z, p);
      if (on > 1) { const m = this.bolts[s.form], h = 380; m.visible = true; m.position.set(this.at[0], -20, this.at[1]); m.rotation.y = Math.atan2(cam.x - this.at[0], cam.z - this.at[1]); m.scale.set(h, h, h); m.material.color.setRGB(2.2, 2.7, 4.2).multiplyScalar(Math.min(1.6, p * 2.4)); }
    }
    if (f === 0) U.uBolt.value.w = 0; if (f !== this.f || light !== this.light) shine(light, f); this.f = f; this.light = light; return f;
  }
}
