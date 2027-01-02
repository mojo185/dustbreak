// Bandensporen op droge grond: afdruk van het profiel, een rand opgeworpen zand en schaduw in de geul.
// Het spoor wordt niet over de grond geschilderd maar vermenigvuldigd met wat er al ligt, zodat foto's, schaduwen en licht van de bodem blijven staan.
import * as THREE from 'three';
import { U, HAZE, BAKE_UV } from './shading.js';
import { clamp, lerp, smooth } from './noise.js';

const STEP = 0.8, FADE = 10, wide = (hw) => hw * 1.7 + 0.07; // lengte van een stukje (m), zoveel stukjes lopen aan het eind uit, halve breedte met de randen erbij

const VERT = /* glsl */ `attribute vec4 iq,iw; varying vec4 vq,vw; varying vec3 vC,vG; varying vec2 vP; uniform vec3 uDust,uSunC,uAmb; uniform float uSnow; uniform sampler2D tBake; ${BAKE_UV} ${HAZE}
void main(){ vq=iq; vw=iw; vP=position.xz; vec3 v=position-cameraPosition; vec4 b=texture2D(tBake,bakeUv(position.xz));
  vG=vec3(b.r*dot(uSunC,vec3(0.5,0.4,0.1))*2.6, 0.8*dot(uAmb,vec3(0.3,0.4,0.3)), 1.0-smoothstep(25.0,70.0,length(v)));
  vec3 lit=0.35*uAmb+1.5*b.r*uSunC; vC=mix(mix(vec3(0.17,0.085,0.045),vec3(0.05,0.026,0.015),iq.w)*uDust*lit,vec3(0.34,0.43,0.56)*(0.5*uAmb+1.5*b.r*uSunC),uSnow);
  vq.z*=(1.0-hazeAmount(v,cameraPosition.y))*(1.0-smoothstep(60.0,130.0,length(v)))*(1.0-smoothstep(0.40,0.68,b.b)); /* in de modder liggen echte geulen (soil.js): daar loopt dit spoor uit, anders zweeft het over de randen en over nieuwere sporen */
  gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`;

const FRAG = /* glsl */ `varying vec4 vq,vw; varying vec3 vC,vG; varying vec2 vP; uniform sampler2D tSand; uniform vec3 uSun; uniform float uSnow;
float hw, lugs, smear, soft;
// Blokken van het profiel: schuin naar buiten, links en rechts om en om. Een brede band heeft grotere blokken.
float lug(float x, float y){ float a=abs(x)/hw, p=0.085+hw*0.34, t=abs(fract(y/p+a*0.42+step(0.0,x)*0.5)-0.5)*2.0; return smoothstep(0.30,0.52,t)*smoothstep(0.04,0.14,a)*(1.0-smoothstep(0.86,0.98,a)); }
// Hoogte van de grond in en naast het spoor (m): x dwars, y langs het spoor
float high(float x, float y){ float a=abs(x), pit=1.0-smoothstep(hw*0.84,hw*1.08,a), rim=smoothstep(hw*0.92,hw*1.18,a)*(1.0-smoothstep(hw*1.15,hw*1.62+0.05,a));
  return soft*(-0.026*pit*(1.0+0.5*smear)+0.024*rim*(1.0+0.7*smear)+0.006*smear*pit*sin(x/hw*17.0))-(0.004+0.014*soft)*lugs*pit*lug(x,y); }
void main(){ if(vq.z<0.004) discard; hw=vw.x; smear=vw.y; soft=1.0-smoothstep(0.40,0.78,vw.z);
  float n=texture2D(tSand,vP*0.45).b, g=texture2D(tSand,vP*1.7+0.3).b, x=vq.x*(hw*1.7+0.07)+(n-0.45)*0.07+(g-0.45)*0.025, y=vq.y, p=0.085+hw*0.34, near=vG.z;
  lugs=(1.0-0.85*smear)*(1.0-smoothstep(0.22,0.60,fwidth(y)/p))*(0.35+0.65*smoothstep(0.25,0.55,g))*(0.30+0.70*smoothstep(0.28,0.52,texture2D(tSand,vP*0.13+0.7).b)); // los zand zakt hier en daar terug; te fijn om te tekenen: weg ermee, anders flikkert het
  float e=max(0.008,fwidth(x)*0.7), h=high(x,y), hx=(high(x+e,y)-h)/e, hy=(high(x,y+e)-h)/e;
  vec2 A=vec2(cos(vw.w),-sin(vw.w)), F=vec2(sin(vw.w),cos(vw.w)), L=vec2(dot(uSun.xz,A),dot(uSun.xz,F)); // dwars, langs en de zon daarin
  vec3 N=normalize(vec3(-hx,1.0,-hy)); float flatL=max(uSun.y,0.06), dif=max(dot(N,vec3(L.x,uSun.y,L.y)),0.0), up=uSun.y/max(length(L),0.05);
  float sh=1.0-0.75*clamp((high(x+L.x*0.055,y+L.y*0.055)-h-0.055*uSun.y)/0.012,0.0,1.0); // de rand werpt schaduw in de geul
  float rel=(vG.x*dif*sh+vG.y*(1.0+0.45*dot(N.xz,L))*(1.0+min(h,0.0)*6.0))/(vG.x*flatL+vG.y); rel=mix(1.0,clamp(rel,0.42,1.55),mix(0.55,1.0,near));
  float a=abs(x), pit=1.0-smoothstep(hw*0.80,hw*1.10,a), rim=smoothstep(hw*0.95,hw*1.2,a)*(1.0-smoothstep(hw*1.2,hw*1.62+0.05,a)), print=lugs*lug(x,y), rock=1.0-soft;
  float tone=1.0-pit*(0.10+0.10*print)*mix(1.0,0.9,rock)+rim*0.06*soft*(0.5+g);
  float k=pit*mix(0.20,0.10,rock)*(1.0+0.4*smear); k=max(k,pit*vq.w*0.75*smoothstep(0.62-0.5*vq.w,0.80-0.4*vq.w,g+0.35*print)); // meegenomen modder blijft in plakken achter
  float s=vq.z*(1.0-smoothstep(0.80,1.0,abs(vq.x))); rel=mix(1.0,rel*tone,s); k*=s; gl_FragColor=vec4(vC*k*rel,(1.0-k)*rel); }`;

export class Tracks {
  // Een vaste voorraad stukjes in een geometrie: een tekenopdracht, het oudste stukje wordt steeds hergebruikt, en per frame gaan alleen de nieuwe naar de grafische chip
  constructor(scene, cars, len) {
    this.n = len; this.list = cars.flatMap((c) => c.wheels.filter((w) => !w.front && !w.twin).map((w) => ({ c, w, k: 0, d: 0, lx: 1e9, lz: 0, on: 0, has: false, mud: 0, slip: 0, kind: 0, e: new Float32Array(6) })));
    const tot = this.list.length * len, I = new Uint32Array(tot * 6), g = (this.g = new THREE.BufferGeometry()), mk = (k, n) => { const b = new THREE.BufferAttribute(new Float32Array(tot * 4 * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; };
    // elk stukje heeft eigen hoekpunten, zodat de ring zonder verschuiven kan doorlopen
    for (let i = 0; i < tot; i++) { const o = i * 6, v = i * 4; I[o] = v; I[o + 1] = I[o + 3] = v + 1; I[o + 2] = I[o + 5] = v + 2; I[o + 4] = v + 3; }
    g.setIndex(new THREE.BufferAttribute(I, 1)); this.P = mk('position', 3); this.Q = mk('iq', 4); this.W = mk('iw', 4); // iq = kant, afstand, sterkte, modder; iw = halve bandbreedte, slippen, soort grond, richting
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: U, vertexShader: VERT, fragmentShader: FRAG });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  }
  // Andere wagens volgen, in dezelfde volgorde (voor de herhaling)
  follow(cars) { let i = 0; for (const c of cars) for (const w of c.wheels) if (!w.front && !w.twin) { const t = this.list[i++]; t.c = c; t.w = w; t.lx = 1e9; t.has = false; t.on = 0; } }
  update(world) { for (let i = 0; i < this.list.length; i++) this.roll(this.list[i], i * this.n, world); }
  roll(t, base, world) {
    const { c, w } = t, dx = w.px - t.lx, dz = w.pz - t.lz, l = Math.hypot(dx, dz); if (l < STEP) return;
    const jump = l > 6, P = this.P.array, Q = this.Q.array, W = this.W.array, was = t.on, d0 = t.d, m0 = t.mud, s0 = t.slip, k0 = t.kind, had = t.has; t.lx = w.px; t.lz = w.pz; t.d += Math.min(l, 6);
    const kind = (t.kind = clamp(world.kindAt(w.px, w.pz))), a = (t.on = w.ground && !jump && !c.wrecked ? Math.min(1, 0.75 + w.slip * 0.08 + w.mud * 0.3 + w.carry * 0.3) * lerp(1, 0.5, smooth(0.6, 0.85, kind) * (1 - Math.max(w.mud, w.carry))) : 0);
    t.mud = smooth(0.05, 0.6, w.carry); t.slip = smooth(1.2, 6, w.slip); t.has = !jump;
    const hw = c.spec.tread ?? 0.18, b = wide(hw) / l, nx = dz * b, nz = -dx * b, draw = had && !jump && (a > 0 || was > 0), e = t.e, i = base + t.k, o = i * 12, O = i * 16;
    if (draw) for (let q = 0; q < 6; q++) P[o + q] = e[q];
    for (let s = -1, q = 0; s < 2; s += 2, q += 3) { const x = w.px + nx * s, z = w.pz + nz * s; e[q] = x; e[q + 1] = world.floor(x, z, w.py) + 0.035; e[q + 2] = z; }
    if (!draw) return;
    for (let q = 0; q < 6; q++) P[o + 6 + q] = e[q];
    const ang = Math.atan2(dx, dz);
    for (let v = 0; v < 4; v++) { const f = v > 1, r = O + v * 4; Q[r] = v & 1 ? 1 : -1; Q[r + 1] = f ? t.d : d0; Q[r + 2] = f ? a : was; Q[r + 3] = f ? t.mud : m0; W[r] = hw; W[r + 1] = f ? t.slip : s0; W[r + 2] = f ? kind : k0; W[r + 3] = ang; }
    // het oudste eind loopt zacht uit in plaats van te verspringen
    for (let j = 1; j <= FADE; j++) { const r = (base + ((t.k + j) % this.n)) * 16, f = (j - 1) / FADE, h = j / FADE; Q[r + 2] = Math.min(Q[r + 2], f); Q[r + 6] = Math.min(Q[r + 6], f); Q[r + 10] = Math.min(Q[r + 10], h); Q[r + 14] = Math.min(Q[r + 14], h); }
    const end = Math.min(this.n, t.k + FADE + 1); this.P.addUpdateRange(o, 12); this.W.addUpdateRange(O, 16); this.Q.addUpdateRange(O, (end - t.k) * 16); if (t.k + FADE + 1 > this.n) this.Q.addUpdateRange(base * 16, (t.k + FADE + 1 - this.n) * 16);
    t.k = (t.k + 1) % this.n; this.P.needsUpdate = this.Q.needsUpdate = this.W.needsUpdate = true;
  }
}
