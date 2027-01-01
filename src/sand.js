// De zandstorm van dichtbij: een doorlopende sluier van zand die met de wind over de baan trekt, en korrels die langs de camera jagen.
// Er wordt tijdens de race niets aangemaakt of opgeruimd. De sluier wordt op een kwart van de resolutie gerekend (low), gladgestreken (even) en daarna met oog voor randen in de stoflaag gelegd (veil in post.softScene); dat scheelt werk en strijkt de korrel glad. De korrels zijn een vaste voorraad die in een vak voor de camera rondloopt.
// Alles hangt aan de afstand die de wind heeft afgelegd (Weather.run), dus er springt nergens iets op en in de herhaling staat hij mee stil. Hoe sterk de storm is, regelt weather.js.
import * as THREE from 'three';
import { BAKE_UV, HAZE, U } from './shading.js';
import { clamp, rng } from './noise.js';
const MAX = 700, HALL = 95; // korrels, en hoe ver de sluier wordt uitgerekend; verderop neemt de nevel het over
export const sandy = (q) => (q.high ? { steps: 11, grains: MAX } : q.label === 'laag' ? { steps: 5, grains: 140 } : { steps: 8, grains: 380 });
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
    // licht zand, donker zand, doorzicht en afstand; kleur komt er pas in de stoflaag bij
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), flat = (m) => { const o = new THREE.Mesh(quad, m), sc = new THREE.Scene(); o.frustumCulled = false; sc.add(o); return sc; };
    this.raw = rt(); this.rt = rt(); this.px = new THREE.Vector2(1, 1); const RAY = 'varying vec3 vRay; varying vec2 v; void main(){ vec3 r = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.0); vRay = r*mat3(viewMatrix); v = position.xy*0.5+0.5; gl_Position = vec4(position.xy,0.0,1.0); }';
    const Z = `uniform highp sampler2D tDepth; float far(vec2 p){ return min(0.6000225/(4000.15-(texture2D(tDepth,p).r*2.0-1.0)*3999.85)*2000.0,${HALL.toFixed(1)}); }`;
    this.low = flat(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fog: false, blending: THREE.NoBlending, uniforms: { ...own, tDepth: mat.uniforms.tDepth }, vertexShader: RAY,
      fragmentShader: /* glsl */ `varying vec3 vRay; varying vec2 v; ${Z} ${BLOW}
      float cloud(vec3 p){ float a = textureLod(tStorm,vec2((p.x-uStorm.x)*0.0085+p.y*0.011,p.z*0.0125-p.y*0.007),0.0).r; vec2 b = textureLod(tStorm,vec2((p.x-uStorm.x*1.25)*0.023-p.y*0.019,p.z*0.029+p.y*0.031)+a*0.10,0.0).rg; return a*0.56+b.r*0.20+(1.0-b.g)*0.24; } // in alle drie de richtingen anders, zodat het wolken zijn en geen strepen
      void main(){ float z = far(v), l = length(vRay), D = min(z*l,${HALL.toFixed(1)}); vec3 d = vRay/l; if (D < 3.0) { gl_FragColor = vec4(0.0,0.0,1.0,z); return; }
        ivec2 c = ivec2(gl_FragCoord.xy); int k = ((c.x^c.y)&1)*8+(c.y&1)*4+(((c.x^c.y)>>1)&1)*2+((c.y>>1)&1); float j = (float(k)+0.5)/16.0, N = uStorm.z, T = 1.0; vec2 sum = vec2(0.0); // vast patroon van 4 bij 4: de pas hierna middelt precies die zestien, dus er blijft geen korrel over en er flikkert niets
        for (int i=0;i<11;i++) { if (float(i) >= N) break; float a = (float(i)+j)/N, t = 2.5+(D-2.5)*a*a, dt = (D-2.5)*2.0*a/N; vec3 q = cameraPosition+d*t; float up = max(q.y-textureLod(tGround,bakeUv(q.xz),0.0).r,0.0); vec2 w = along(q.xz);
          float g = squall(w), s = smoothstep(0.42,0.68,cloud(vec3(w.x+up*0.6,up,w.y)));
          float den = (0.070*exp(-up*0.40)*(0.15+0.85*s)*(0.35+g)+0.095*exp(-up*0.055)*s*s*(0.20+g))*smoothstep(2.5,18.0,t)*(1.0-smoothstep(${(HALL * 0.6).toFixed(1)},${HALL.toFixed(1)},t)), e = 1.0-exp(-den*dt*uStorm.y); // laag over de grond dik, daarboven wolken; rond de eigen wagen blijft het open
          float dark = clamp(s*1.30-0.25-up*0.022,0.0,1.0); sum += T*e*vec2(1.0-dark,dark); T *= 1.0-e; }
        gl_FragColor = vec4(sum,T,z); }` }));
    this.even = flat(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fog: false, blending: THREE.NoBlending, uniforms: { t: { value: this.raw.texture } }, vertexShader: 'void main(){ gl_Position = vec4(position.xy,0.0,1.0); }',
      fragmentShader: /* glsl */ `uniform highp sampler2D t; void main(){ ivec2 c = ivec2(gl_FragCoord.xy), m = textureSize(t,0)-1; float z = texelFetch(t,c,0).a, w = 0.0; vec3 o = vec3(0.0); for (int y=-1;y<3;y++) for (int x=-1;x<3;x++) { vec4 b = texelFetch(t,clamp(c+ivec2(x,y),ivec2(0),m),0); float k = 1.0/(0.06+max(abs(b.a-z)/z-0.10,0.0)); o += b.rgb*k; w += k; } gl_FragColor = vec4(o/w,z); }` }));
    this.veil = new THREE.Mesh(quad, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, tDepth: mat.uniforms.tDepth, t: { value: this.rt.texture }, uPx: { value: this.px } }, vertexShader: RAY,
      fragmentShader: /* glsl */ `varying vec3 vRay; varying vec2 v; uniform sampler2D t; uniform vec2 uPx; ${Z} ${HAZE}
      void main(){ float z = far(v), w = 0.0; vec3 c = vec3(0.0); for (int i=0;i<4;i++) { vec4 b = texture2D(t,v+vec2(i < 2 ? -0.6 : 0.6,(i&1) == 0 ? -0.6 : 0.6)*uPx); float k = 1.0/(0.04+abs(b.a-z)/z); c += b.rgb*k; w += k; } c /= w; gl_FragColor = vec4(hazeColor(normalize(vRay))*(vec3(1.24,1.22,1.16)*c.x+vec3(0.52,0.385,0.265)*c.y),1.0-c.z); }` })); this.veil.frustumCulled = false; this.veil.renderOrder = 10; soft.add(this.veil);
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(MAX * 4), r = rng(61); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4));
    this.vel = new THREE.Vector3(); this.at = new THREE.Vector3(); this.t = -1;
    this.grit = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...own, uVel: { value: this.vel } }, vertexShader: /* glsl */ `attribute vec4 iF; uniform vec3 uVel; varying vec2 vU; varying vec4 vC; ${HAZE} ${BLOW}
      void main(){ vU = position.xy; gl_Position = vec4(2.0,2.0,2.0,1.0); vec2 f = -normalize(vec2(viewMatrix[0][2],viewMatrix[2][2])+1e-5), c = cameraPosition.xz+f*13.0; // het vak ligt voor de camera, want erachter zie je niets
        float sp = 0.85+0.5*iF.w; vec2 p = mod(iF.xz*32.0+vec2(-0.892,0.451)*uStorm.x*sp-c,32.0)-16.0+c; float y = iF.y*iF.y*5.5, d; vec3 w = vec3(p.x,texture2D(tGround,bakeUv(p)).r+0.06+y+0.25*sin(uStorm.x*0.09+iF.x*40.0),p.y), v = w-cameraPosition; d = length(v);
        float al = smoothstep(1.5,4.5,d)*(1.0-smoothstep(17.0,26.0,d))*(0.25+0.75*squall(along(p)))*uStorm.y*exp(-y*0.22); if (al < 0.02) return;
        vec4 q = viewMatrix*vec4(w,1.0); vec3 s = (viewMatrix*vec4((vec3(-0.892,0.0,0.451)*uStorm.w*sp-uVel)*0.0025,0.0)).xyz; float l = length(s), wd = 0.007+0.011*iF.w*iF.w+d*0.0010; s *= clamp(l,wd*2.0,wd*4.0)/max(l,1e-4); // iets uitgerekt in de richting waarin hij langs de camera vliegt, nooit een lange streep
        vec2 side = normalize(vec2(s.y,-s.x)*max(-q.z,0.3)+vec2(-q.y,q.x)*s.z+vec2(1e-4,0.0)); q.xyz += s*position.y*0.5; q.xy += side*position.x*wd;
        vC = vec4(hazeColor(v/d)*mix(0.60,1.10,fract(iF.w*7.0)),al*0.50); gl_Position = projectionMatrix*q; }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ gl_FragColor = vec4(vC.rgb,vC.a*max(1.0-vU.x*vU.x,0.0)*max(1.0-vU.y*vU.y,0.0)); }' })); this.grit.frustumCulled = false; this.grit.renderOrder = 19; this.grit.visible = this.veil.visible = false; scene.add(this.grit);
  }
  // Door post.js aangeroepen zodra de diepte van het beeld bekend is. w en h = maat van de stoflaag
  draw(r, camera, w, h) {
    if (!this.veil.visible) return; w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); if (this.rt.width !== w || this.rt.height !== h) { this.raw.setSize(w, h); this.rt.setSize(w, h); } this.px.set(1 / w, 1 / h); r.setRenderTarget(this.raw); r.render(this.low, camera); r.setRenderTarget(this.rt); r.render(this.even, camera);
  }
  // here = hoe diep je in de storm zit, run en speed = weg en snelheid van de wind, fx = hoeveel de grafische chip aankan
  update(here, run, speed, q, fx, cam) {
    const on = here > 0.02, { steps, grains } = sandy(q); this.veil.visible = this.grit.visible = on; if (!on) { this.t = -1; return; }
    this.storm.value.set(run, here, Math.max(5, Math.round(steps * (fx < 1 ? 0.6 : 1))), speed); this.grit.geometry.instanceCount = Math.round(grains * Math.min(1, fx));
    const t = U.uTime.value, dt = t - this.t, v = this.vel; if (this.t >= 0 && dt < 0.001) return; P.copy(cam).sub(this.at).divideScalar(dt); if (this.t >= 0 && P.length() < 90) v.lerp(P, 0.3); else v.set(0, 0, 0); this.at.copy(cam); this.t = t;
  }
}
const P = new THREE.Vector3();
