// De zandstorm van dichtbij: een doorlopende sluier van zand die met de wind over de baan trekt, en korrels die langs de camera jagen.
// Er wordt tijdens de race niets aangemaakt of opgeruimd. De sluier wordt op een kwart van de resolutie gerekend (draw) en daarna met oog voor randen in de stoflaag gelegd (veil in post.softScene); dat scheelt werk en strijkt de korrel glad. De korrels zijn een vaste voorraad die in een vak voor de camera rondloopt.
// Alles hangt aan de afstand die de wind heeft afgelegd (Weather.run), dus er springt nergens iets op en in de herhaling staat hij mee stil. Hoe sterk de storm is, regelt weather.js.
import * as THREE from 'three';
import { BAKE_UV, HAZE, U } from './shading.js';
import { clamp, rng } from './noise.js';
const MAX = 1400, HALL = 95; // korrels, en hoe ver de sluier wordt uitgerekend; verderop neemt de nevel het over
export const sandy = (q) => (q.high ? { steps: 11, grains: MAX } : q.label === 'laag' ? { steps: 5, grains: 260 } : { steps: 8, grains: 700 });
// Naadloze wolken van 128 bij 128: r = zachte vlekken voor de sluier, g = opbollende koppen voor de zandwand aan de horizon (zie makeSky in shading.js)
function tile(n = 128) {
  const r = rng(83), lay = (c) => { const g = Array.from({ length: c * c }, r), s = (v) => v * v * v * (v * (v * 6 - 15) + 10); return (x, y) => { const u = x / n * c, v = y / n * c, i = u | 0, j = v | 0, a = s(u - i), b = s(v - j), q = (p, o) => g[((j + o) % c) * c + (i + p) % c]; return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; }; };
  const A = [5, 10, 20, 40].map(lay), B = [5, 10, 20, 40].map(lay), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let f = 0, b = 0, w = 0.5; for (let k = 0; k < 4; k++) { f += A[k](x, y) * w; b += (1 - Math.abs(B[k](x, y) * 2 - 1) ** 1.5) * w; w *= 0.5; } const o = (y * n + x) * 4; d[o] = clamp(0.5 + (f / 0.9375 - 0.5) * 1.8) * 255; d[o + 1] = clamp(1 - b / 0.9375) * 255; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// Plek in de wind: x = met de wind mee, y = er dwars op. De vlagen zijn grote plekken die over de baan schuiven; sluier en korrels gebruiken dezelfde.
const BLOW = /* glsl */ `uniform vec4 uStorm; uniform sampler2D tStorm,tGround; ${BAKE_UV}
  vec2 along(vec2 p){ return vec2(dot(p,vec2(-0.892,0.451)),dot(p,vec2(0.451,0.892))); }
  float squall(vec2 w){ return smoothstep(0.35,0.70,textureLod(tStorm,vec2((w.x-uStorm.x*0.8)*0.0026,w.y*0.0045),1.0).r); }`;

export class Sand {
  constructor(scene, soft, mat) { // mat = het materiaal van de zachte deeltjes, voor de diepte van het beeld
    U.tStorm.value = tile(); this.storm = { value: new THREE.Vector4(0, 0, 10, 0) }; const own = { ...U, uStorm: this.storm }, quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.px = new THREE.Vector2(1, 1); this.low = new THREE.Scene();
    this.veil = new THREE.Mesh(quad, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { tDepth: mat.uniforms.tDepth, t: { value: this.rt.texture }, uPx: { value: this.px } }, vertexShader: 'varying vec2 v; void main(){ v = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }',
      fragmentShader: /* glsl */ `varying vec2 v; uniform highp sampler2D tDepth; uniform sampler2D t; uniform vec2 uPx; float far(vec2 p){ return min(0.6000225/(4000.15-(texture2D(tDepth,p).r*2.0-1.0)*3999.85)*2000.0,${HALL.toFixed(1)}); }
      void main(){ float z = far(v), w = 0.0; vec4 c = vec4(0.0); for (int i=0;i<5;i++) { vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? -0.9 : 0.9, i == 1 || i == 3 ? -0.9 : 0.9), p = v+o*uPx; float k = 1.0/(0.04+abs(far(p)-z)/z); c += texture2D(t,p)*k; w += k; } gl_FragColor = c/w; }` })); this.veil.frustumCulled = false; this.veil.renderOrder = 10; soft.add(this.veil);
    this.march = new THREE.Mesh(quad, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fog: false, uniforms: { ...own, tDepth: mat.uniforms.tDepth, uRes: { value: this.size = new THREE.Vector2(1, 1) }, uSeed: (this.seed = { value: 0 }) },
      vertexShader: `varying vec3 vRay; void main(){ vec3 r = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.0); vRay = r*mat3(viewMatrix); gl_Position = vec4(position.xy,0.0,1.0); }`,
      fragmentShader: /* glsl */ `varying vec3 vRay; uniform highp sampler2D tDepth; uniform vec2 uRes; uniform float uSeed; ${HAZE} ${BLOW}
      void main(){ float z = 0.6000225/(4000.15-(texture2D(tDepth,gl_FragCoord.xy/uRes).r*2.0-1.0)*3999.85)*2000.0, l = length(vRay), D = min(z*l,${HALL.toFixed(1)}); vec3 d = vRay/l; if (D < 3.0) discard;
        float j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+uSeed)*0.6+0.2, N = uStorm.z, T = 1.0; vec2 sum = vec2(0.0); // elk beeld een andere verspringing, dan zie je geen raster
        for (int i=0;i<11;i++) { if (float(i) >= N || T < 0.12) break; float a = (float(i)+j)/N, t = 2.5+(D-2.5)*a*a, dt = (D-2.5)*2.0*a/N; vec3 q = cameraPosition+d*t; float up = max(q.y-textureLod(tGround,bakeUv(q.xz),0.0).r,0.0); vec2 w = along(q.xz); w.x += up*1.3; // de top van een vlaag leunt voorover
          float g = squall(w), n = textureLod(tStorm,vec2((w.x-uStorm.x)*0.0075,w.y*0.018+up*0.016),0.0).r*0.64+textureLod(tStorm,vec2((w.x-uStorm.x*1.3)*0.021,w.y*0.050+up*0.042),0.0).r*0.36, s = smoothstep(0.40,0.72,n);
          float den = (0.10*exp(-up*0.55)*(0.10+s)*(0.35+g)+0.085*exp(-up*0.075)*s*s*(0.12+g))*smoothstep(2.5,15.0,t)*(1.0-smoothstep(${(HALL * 0.6).toFixed(1)},${HALL.toFixed(1)},t)), e = 1.0-exp(-den*dt*uStorm.y); // laag over de grond dik, daarboven losse flarden; rond de eigen wagen blijft het open
          sum += T*e*vec2(1.0,clamp(s*1.15-up*0.045,0.0,1.0)); T *= 1.0-e; }
        gl_FragColor = vec4(hazeColor(d)*(vec3(1.22,1.20,1.15)*(sum.x-sum.y)+vec3(0.60,0.47,0.34)*sum.y),1.0-T); }` })); this.march.frustumCulled = false; this.low.add(this.march);
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(MAX * 4), r = rng(61); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4));
    this.vel = new THREE.Vector3(); this.at = new THREE.Vector3(); this.t = -1;
    this.grit = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...own, uVel: { value: this.vel } }, vertexShader: /* glsl */ `attribute vec4 iF; uniform vec3 uVel; varying vec2 vU; varying vec4 vC; ${HAZE} ${BLOW}
      void main(){ vU = position.xy; gl_Position = vec4(2.0,2.0,2.0,1.0); vec2 f = -normalize(vec2(viewMatrix[0][2],viewMatrix[2][2])+1e-5), c = cameraPosition.xz+f*13.0; // het vak ligt voor de camera, want erachter zie je niets
        float sp = 0.85+0.5*iF.w; vec2 p = mod(iF.xz*32.0+vec2(-0.892,0.451)*uStorm.x*sp-c,32.0)-16.0+c; float y = iF.y*iF.y*5.5, d; vec3 w = vec3(p.x,texture2D(tGround,bakeUv(p)).r+0.06+y+0.25*sin(uStorm.x*0.09+iF.x*40.0),p.y), v = w-cameraPosition; d = length(v);
        float al = smoothstep(1.5,4.5,d)*(1.0-smoothstep(17.0,26.0,d))*(0.25+0.75*squall(along(p)))*uStorm.y*exp(-y*0.22); if (al < 0.02) return;
        vec4 q = viewMatrix*vec4(w,1.0); vec3 s = (viewMatrix*vec4((vec3(-0.892,0.0,0.451)*uStorm.w*sp-uVel)*0.012,0.0)).xyz; float l = length(s); s *= min(1.0,0.50/max(l,0.01)); // zo lang als de korrel in een beeld aflegt, gezien vanaf de rijdende camera
        vec2 side = normalize(vec2(s.y,-s.x)*max(-q.z,0.3)+vec2(-q.y,q.x)*s.z+vec2(1e-4,0.0)); q.xyz += s*position.y*0.5; q.xy += side*position.x*(0.006+0.011*iF.w*iF.w+d*0.0013);
        vC = vec4(hazeColor(v/d)*mix(0.35,1.45,step(0.5,fract(iF.w*7.0))),al*0.85); gl_Position = projectionMatrix*q; }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb,vC.a*max(1.0-vU.x*vU.x,0.0)*max(1.0-vU.y*vU.y,0.0)); }' })); this.grit.frustumCulled = false; this.grit.renderOrder = 19; this.grit.visible = this.veil.visible = false; scene.add(this.grit);
  }
  // Door post.js aangeroepen zodra de diepte van het beeld bekend is. w en h = maat van de stoflaag
  draw(r, camera, w, h) {
    if (!this.veil.visible) return; w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); this.size.set(w, h); this.px.set(1 / w, 1 / h); r.setRenderTarget(this.rt); r.render(this.low, camera);
  }
  // here = hoe diep je in de storm zit, run en speed = weg en snelheid van de wind, fx = hoeveel de grafische chip aankan
  update(here, run, speed, q, fx, cam) {
    const on = here > 0.02, { steps, grains } = sandy(q); this.veil.visible = this.grit.visible = on; if (!on) { this.t = -1; return; } this.seed.value = (this.seed.value + 0.618034) % 1;
    this.storm.value.set(run, here, Math.max(5, Math.round(steps * (fx < 1 ? 0.6 : 1))), speed); this.grit.geometry.instanceCount = Math.round(grains * Math.min(1, fx));
    const t = U.uTime.value, dt = t - this.t, v = this.vel; if (this.t >= 0 && dt < 0.001) return; P.copy(cam).sub(this.at).divideScalar(dt); if (this.t >= 0 && P.length() < 90) v.lerp(P, 0.3); else v.set(0, 0, 0); this.at.copy(cam); this.t = t;
  }
}
const P = new THREE.Vector3();
