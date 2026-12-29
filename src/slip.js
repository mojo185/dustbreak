// Slipstream in beeld: dunne luchtstrepen die van de achterkant van je voorligger om jouw wagen heen langs de camera trekken. Alleen voor de speler; de trek zelf zit in draft.js.
import * as THREE from 'three';
import { U } from './shading.js';
import { rng } from './noise.js';
const N = 48, BACK = 11; // aantal strepen, en hoe ver ze achter je doorlopen
export class Slip {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4), r = rng(41); for (let i = 0; i < a.length; i++) a[i] = r();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 3, 4].flatMap((k) => [-1, k / 2 - 1, 0, 1, k / 2 - 1, 0]), 3)); g.setIndex([0, 1, 2, 3].flatMap((k) => { const o = k * 2; return [o, o + 1, o + 3, o, o + 3, o + 2]; })); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    const v = () => ({ value: new THREE.Vector3() }); this.k = 0; this.u = { uFrom: v(), uAt: v(), uDir: v(), uSize: v(), uK: { value: 0 }, uRun: { value: 0 } }; // uSize: halve breedte van de voorligger, van jou, en jouw hoogte
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...U, ...this.u },
      vertexShader: /* glsl */ `attribute vec4 iF; uniform vec3 uFrom,uAt,uDir,uSize,uAmb; uniform float uK,uRun; varying vec2 vU; varying vec4 vC;
      vec3 path(float s, float len){ // s = meters vanaf de voorligger; eerst naar jou toe, dan recht door naar achteren
        vec3 c = s<len ? mix(uFrom,uAt,s/len) : uAt-uDir*(s-len); float open = smoothstep(0.0,len,s), a = iF.y*3.5-0.18; vec3 side = normalize(vec3(uDir.z,0.0,-uDir.x));
        return c+side*cos(a)*mix(uSize.x*0.8,uSize.y+0.35+iF.z*0.7,open)+vec3(0.0,sin(a)*mix(uSize.x*0.7,uSize.z+0.25+iF.z*0.6,open),0.0); }
      void main(){ float len = max(distance(uFrom,uAt),1.0), all = len+${BACK.toFixed(1)}, t = fract(iF.x+uRun*(0.8+0.4*iF.w)/all), s = t*all, h = 0.9+1.3*iF.w; vec3 p = path(clamp(s+position.y*h,0.0,all),len), q = path(clamp(s+position.y*h+0.2,0.0,all+0.2),len);
        vec4 a = viewMatrix*vec4(p,1.0), b = viewMatrix*vec4(q,1.0); vec3 n = normalize(cross(b.xyz-a.xyz,a.xyz)+vec3(1e-5)); float d = -a.z; a.xyz += n*position.x*(0.008+d*0.0017); vU = position.xy;
        vC = vec4(vec3(0.80,0.84,0.88)*(0.25+uAmb*2.8), uK*0.75*smoothstep(0.0,0.14,t)*(1.0-smoothstep(0.72,1.0,t))*smoothstep(0.8,2.6,d)); gl_Position = projectionMatrix*a; if (vC.a<=0.002) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
      fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb, vC.a*max(1.0-vU.x*vU.x,0.0)*max(1.0-vU.y*vU.y,0.0)); }' });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 19; this.mesh.visible = false; scene.add(this.mesh);
  }
  // on = mag het in beeld; c = de speler
  update(dt, c, on) {
    const o = c.lead, want = on && o ? Math.min(1, c.wake * 1.3) * (0.35 + 0.65 * c.tow) : 0; this.k += (want - this.k) * (1 - Math.exp(-dt * (want > this.k ? 6 : 9))); if (!on) this.k = 0;
    this.mesh.visible = this.k > 0.01; if (!this.mesh.visible) return; const u = this.u; u.uK.value = this.k; u.uRun.value += dt * (10 + Math.abs(c.speed) * 0.45);
    if (o) { const b = o.spec.box; u.uFrom.value.set(o.p[0] - o.f[0] * b[2], o.p[1] + o.spec.cy * 0.6, o.p[2] - o.f[2] * b[2]); u.uSize.value.set(b[0], c.spec.box[0], c.spec.cy + c.spec.box[1]); }
    u.uAt.value.set(...c.p); u.uDir.value.set(...c.f);
  }
}
