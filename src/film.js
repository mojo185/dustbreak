// Filmcamera en stoflicht. Drie passen op verkleind beeld, allemaal uit de diepte van het hoofdbeeld:
// Elk effect kan los aan of uit terwijl het spel loopt: film.on = { blur, ao, light }. Wat uit staat wordt ook niet getekend.
//  1. per beeldpunt hoe snel het langs de camera schuift (elke wagen met zijn eigen beweging) en hoe ingesloten het ligt
//  2. die insluiting gladstrijken
//  3. zonlicht en schaduw in de stoffige lucht (volumetrisch licht), met de vooraf berekende zon op de grond en de schaduwkaart van de wagens. Achter wagens hangt dikker stof, daar zie je de bundels het best
import * as THREE from 'three';
import { smooth } from './noise.js';
import { U, BAKE_UV, SHAFT } from './shading.js';
const CARS = 12, FAR = 9; // verder dan FAR meter in een beeld: camera of wagen is verplaatst, geen beweging
const VIEW = /* glsl */ `uniform highp sampler2D tZ; uniform mat4 iVP; uniform vec3 eye; uniform vec2 res;
  vec3 wp(vec2 p){ p=(floor(p*res+0.25)+0.5)/res; /* midden van een beeldpunt, anders horen diepte en plek niet bij elkaar en komen er donkere strepen */ vec4 q=iVP*vec4(vec3(p,texture2D(tZ,p).r)*2.0-1.0,1.0); return q.xyz/q.w; }
  float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }`;

// Stukken voor de eindpas in post.js
export const FILM_PARS = 'uniform sampler2D tA,tV; uniform vec3 film; float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }';
export const filmMain = (n) => /* glsl */ `if(film.x+film.y>0.5){ vec4 A=texture2D(tA,uv); float vl=length(A.xy*src);
  if(film.x>0.5&&vl>1.0){ vec3 m=vec3(0.0); float w=0.0, jj=ign(gl_FragCoord.xy); for(int i=0;i<${n};i++){ vec2 q=uv+A.xy*((float(i)+jj)/${n}.0-0.5); vec4 b=texture2D(tA,q); float ok=b.w<A.w-0.8&&length(b.xy*src)<vl*0.5?0.02:1.0; /* een scherpe wagen niet uitsmeren over de weg erachter */ m+=min(texture2D(t,q).rgb,vec3(9.0))*ok; w+=ok; } c=m/w; }
  if(film.y>0.5) c*=mix(vec3(A.z),vec3(1.0),vec3(0.16,0.09,0.05)); }
  if(film.z>0.5){ vec4 V=texture2D(tV,uv); c=c*(1.0-V.a)+V.rgb; }`;

export class Film {
  constructor(depth, lite, rays = 1) { // rays = hoe fijn het licht in de lucht is: 1 zuinig, 2 gewoon, 3 fijn
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), m4 = () => Array.from({ length: CARS }, () => new THREE.Matrix4());
    this.on = { blur: true, ao: true, light: true };
    this.raw = rt(); this.aux = rt(); this.fog = rt(); this.vol = rt(); this.now = m4(); this.old = m4(); this.who = new Array(CARS).fill(null); this.vp = new THREE.Matrix4(); this.eye = new THREE.Vector3(); this.fresh = true;
    const u = (this.u = { tZ: { value: depth }, iVP: { value: new THREE.Matrix4() }, VP: { value: this.vp }, pVP: { value: new THREE.Matrix4() }, eye: { value: this.eye }, res: { value: new THREE.Vector2() }, shut: { value: 0 }, shade: { value: 1 }, inv: { value: m4() }, prv: { value: m4() }, ext: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) } });
    const mk = (f, x = {}) => new THREE.ShaderMaterial({ vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: 'varying vec2 v;\n' + f, uniforms: { ...u, ...x }, depthTest: false, depthWrite: false });
    const AO = lite ? 7 : 11, ST = [6, 10, 18][rays - 1];
    this.mAux = mk(`${VIEW} uniform mat4 VP,pVP,inv[${CARS}],prv[${CARS}]; uniform vec4 ext[${CARS}]; uniform float shut,shade;
      void main(){ vec3 p=wp(v), q=p; float dist=distance(p,eye);
        if(dist<160.0) for(int i=0;i<${CARS};i++){ vec3 l=(inv[i]*vec4(p,1.0)).xyz; if(abs(l.x)<ext[i].x&&l.y>-ext[i].w&&l.y<ext[i].y&&abs(l.z)<ext[i].z){ q=(prv[i]*vec4(l,1.0)).xyz; break; } }
        vec4 a=VP*vec4(p,1.0), b=pVP*vec4(q,1.0); vec2 vel=b.w>0.05?(a.xy/a.w-b.xy/b.w)*0.5*shut:vec2(0.0); vel*=min(1.0,0.05/max(length(vel*vec2(res.x/res.y,1.0)),1e-5));
        float ao=1.0; if(shade>0.5&&dist<70.0){ vec2 e=1.0/res; vec3 x1=wp(v+vec2(e.x,0.0))-p, x2=p-wp(v-vec2(e.x,0.0)), y1=wp(v+vec2(0.0,e.y))-p, y2=p-wp(v-vec2(0.0,e.y)); vec3 N=normalize(cross(dot(x1,x1)<dot(x2,x2)?x1:x2,dot(y1,y1)<dot(y2,y2)?y1:y2)+vec3(1e-9)); float r=clamp(0.95/dist,0.006,0.16), an=ign(gl_FragCoord.xy)*6.2832, o=0.0;
          for(int i=0;i<${AO};i++){ float k=(float(i)+0.6)/${AO}.0; an+=2.39996; vec3 d=wp(v+vec2(cos(an)*res.y/res.x,sin(an))*r*k)-p; float l=length(d); o+=max(0.0,dot(d,N)/(l+1e-3)-0.12)*smoothstep(1.9,0.5,l); } ao=pow(clamp(1.0-o/${AO}.0*2.1,0.0,1.0),1.5); ao=mix(ao,1.0,smoothstep(35.0,70.0,dist)); }
        gl_FragColor=vec4(vel,ao,min(dist,6e4)); }`);
    this.mSoft = mk(`uniform sampler2D t; uniform vec2 px; void main(){ vec4 A=texture2D(t,v); float o=0.0,w=0.0; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec4 b=texture2D(t,v+vec2(x,y)*px*1.3); float k=step(abs(b.w-A.w),0.05*A.w+0.15)+0.001; o+=b.z*k; w+=k; } gl_FragColor=vec4(A.xy,o/w,A.w); }`, { t: { value: this.raw.texture }, px: { value: new THREE.Vector2() } });
    // Zon op een punt in de lucht: langs de zonnestraal naar beneden tot de grond, en daar de gebakken zon aflezen.
    this.mVol = mk(`${VIEW} uniform sampler2D tBake,tGround,tRock; uniform float uTime; uniform vec3 uDust,uSun,uSunC,uAmb; uniform float fogNear,fogFar; uniform highp sampler2DShadow tSh; uniform mat4 mSh; uniform float shOn; uniform vec4 puff[${SHAFT}]; ${BAKE_UV}
      void main(){ vec3 p=wp(v), d=p-eye; float D=min(length(d),170.0); d=normalize(d); vec3 S=uSun; vec2 sl=S.xz/S.y; float mu=max(dot(d,S),0.0), ph=0.10+0.95*mu*mu*mu+0.8*pow(mu,16.0), j=ign(gl_FragCoord.xy), T=1.0, here=fogNear*(1.0-smoothstep(0.0,250.0,fogFar)); vec3 c=vec3(0.0);
        for(int i=0;i<${ST};i++){ float a=(float(i)+j)/${ST}.0, t=D*a*a, dt=D*2.0*a/${ST}.0; vec3 q=eye+d*t; float h=textureLod(tGround,bakeUv(q.xz),0.0).r, up=max(q.y-h,0.0); h=textureLod(tGround,bakeUv(q.xz-sl*up),0.0).r; float s=textureLod(tBake,bakeUv(q.xz-sl*max(q.y-h,0.0)),0.0).r;
          if(shOn>0.5&&s>0.01&&t<60.0){ vec3 k=(mSh*vec4(q,1.0)).xyz; if(all(greaterThan(k,vec3(0.02)))&&all(lessThan(k,vec3(0.98)))) s*=textureLod(tSh,vec3(k.xy,k.z-0.002),0.0); }
          float near=0.0; for(int w=0;w<${SHAFT};w++){ if(puff[w].w<=0.0) break; vec3 o=q-puff[w].xyz; near+=puff[w].w*exp(-dot(o,o)*0.07); }
          float n=textureLod(tRock,q.xz*0.011+vec2(uTime*0.021,-uTime*0.009)+q.y*0.004,2.0).b*0.65+textureLod(tRock,q.zx*0.034+vec2(-uTime*0.05,uTime*0.03)+q.y*0.013,2.0).b*0.35, e=1.0-exp(-(0.0005+0.0044*smoothstep(0.40,0.72,n))*exp(-up*0.055)*dt*(1.0+1.6*here)-near*smoothstep(0.34,0.68,n)*1.6*dt); c+=T*e*(vec3(4.6,2.9,1.55)*uSunC*(1.0-0.72*here)*s*ph+mix(vec3(0.20,0.18,0.18),vec3(0.46,0.28,0.15),here)*uAmb); T*=1.0-e; }
        gl_FragColor=vec4(c*mix(vec3(1.0),uDust,0.5),1.0-T); }`, { ...U, tSh: { value: null }, mSh: { value: new THREE.Matrix4() }, shOn: { value: 0 }, puff: { value: Array.from({ length: SHAFT }, () => new THREE.Vector4()) } });
    this.mBlur = mk('uniform sampler2D t; uniform vec2 px; void main(){ vec4 c=vec4(0.0); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c+=texture2D(t,v+vec2(x,y)*px); gl_FragColor=c/9.0; }', { t: { value: this.fog.texture }, px: { value: new THREE.Vector2() } });
  }
  // x = een stap kleiner rekenen, voor heel grote beelden
  size(w, h, x = 0) {
    const s = (t, k) => t.setSize(Math.max(2, w >> (k + x)), Math.max(2, h >> (k + x))); s(this.raw, 1); s(this.aux, 1); s(this.fog, 2); s(this.vol, 2);
    this.u.res.value.set(w, h); this.mSoft.uniforms.px.value.set(1 / this.raw.width, 1 / this.raw.height); this.mBlur.uniforms.px.value.set(1 / this.fog.width, 1 / this.fog.height);
  }
  dispose() { for (const t of [this.raw, this.aux, this.fog, this.vol]) t.dispose(); for (const m of [this.mAux, this.mSoft, this.mVol, this.mBlur]) m.dispose(); }
  // Waar camera en wagens nu staan, en waar ze een beeld eerder stonden. dt = echte tijd sinds het vorige beeld, zodat 60 en 120 fps even veel vegen.
  track(cam, all, dt, cut) {
    // meer wagens dan plekken: alleen de dichtstbijzijnde tellen mee, en wie al een plek had houdt die, anders verspringt de beweging
    let cars = all; if (all.length > CARS) { const e = cam.position, near = all.map((c) => [(c.p[0] - e.x) ** 2 + (c.p[2] - e.z) ** 2, c]).sort((a, b) => a[0] - b[0]).slice(0, CARS).map((x) => x[1]), rest = near.filter((c) => !this.who.includes(c)); cars = this.who.map((c) => (near.includes(c) ? c : rest.shift())); }
    const u = this.u; u.pVP.value.copy(this.vp); if (cam.position.distanceToSquared(this.eye) > FAR * FAR) cut = true; this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); u.iVP.value.copy(this.vp).invert(); this.eye.copy(cam.position); this.cut = cut || this.fresh; if (this.cut) u.pVP.value.copy(this.vp); this.fresh = false;
    u.shut.value = Math.min(1.2, 0.0075 / Math.max(dt, 0.004));
    for (let i = 0; i < CARS; i++) {
      const c = cars[i], E = u.ext.value[i]; if (!c) { E.set(-1, -1, -1, 0); this.who[i] = null; continue; }
      const { x, u: y, f, p, spec: s } = c, N = this.now[i], O = this.old[i]; O.copy(N); N.set(x[0], y[0], f[0], p[0], x[1], y[1], f[1], p[1], x[2], y[2], f[2], p[2], 0, 0, 0, 1);
      const a = O.elements, b = N.elements; if (cut || this.who[i] !== c || Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) > FAR) O.copy(N); this.who[i] = c; u.inv.value[i].copy(N).invert(); u.prv.value[i].copy(O);
      let low = 9; for (const w of c.wheels) low = Math.min(low, (w.px - p[0]) * y[0] + (w.py - p[1]) * y[1] + (w.pz - p[2]) * y[2]); E.set(Math.max(1, s.hw + 0.45), 2.6, Math.max(s.hf, s.hr) + 1.35, -low - 0.1);
    }
  }
  // Zon en opgeworpen stof voor de derde pas. dry = hoe makkelijk de grond stuift, 0 in de regen
  air(sun, cars, dry, dt) {
    const u = this.mVol.uniforms, e = this.eye, map = sun.castShadow ? sun.shadow.map?.depthTexture : null; u.tSh.value = map?.compareFunction ? map : null; u.shOn.value = u.tSh.value ? 1 : 0; u.mSh.value = sun.shadow.matrix;
    const l = []; for (const c of cars) { const d = Math.hypot(c.p[0] - e.x, c.p[1] - e.y, c.p[2] - e.z); if (d > 70) continue; let m = 0; for (const w of c.wheels) m = Math.max(m, w.mud); const k = dry * 0.014 * smooth(7, 16, d) * (c.ground ? 1 : 0) * smooth(6, 28, Math.abs(c.speed)) * (1 - Math.min(1, m)) * (1 - Math.min(1, c.inWater || 0)) * smooth(70, 45, d); l.push([d, c, k]); }
    l.sort((a, b) => a[0] - b[0]); let n = 0; for (const [, c, k] of l) { if (n >= SHAFT) break; const o = (this.haze ??= new WeakMap()).get(c) ?? 0, v = o + (k - o) * (1 - Math.exp(-dt * 5)); this.haze.set(c, v); if (v < 5e-4) continue; u.puff.value[n++].set(c.p[0] - c.f[0] * 4.5, c.p[1] + 0.3, c.p[2] - c.f[2] * 4.5, v); } for (; n < SHAFT; n++) u.puff.value[n].w = 0;
  }
  // tekent wat aan staat en geeft terug wat de eindpas mag gebruiken
  render(pass, out) {
    const { blur, ao, light } = this.on; this.u.shade.value = ao ? 1 : 0; out.set(blur ? 1 : 0, ao ? 1 : 0, light ? 1 : 0);
    if (blur || ao) { pass(this.mAux, this.raw); pass(this.mSoft, this.aux); } if (light) { pass(this.mVol, this.fog); pass(this.mBlur, this.vol); }
  }
}
