// Deeltjes (stof, modder, vuur, vonken) en bandensporen.
import * as THREE from 'three';
import { U, HAZE, FIRELIGHT, BAKE_UV, SOIL } from './shading.js';
import { HALF } from './world.js';
import { TILE, CELLS } from './soil.js';
import { rng, clamp, lerp, smooth } from './noise.js';

function smokeTex() {
  const n = 256, h = n / 2, d = new Uint8Array(n * n * 4), r = rng(3); // 2x2 atlas van rookpluimen: r = dichtheid, gb = helling
  const den = new Float32Array(n * n);
  for (let t = 0; t < 4; t++) { const ox = (t & 1) * h, oy = (t >> 1) * h; for (let k = 0; k < 46; k++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.27 * n / 2, cx = h / 2 + Math.cos(a) * q, cy = h / 2 + Math.sin(a) * q, R = (0.08 + r() * 0.14) * h, w = 0.25 + r() * 0.5; for (let y = Math.max(0, cy - R | 0); y < Math.min(h, cy + R); y++) for (let x = Math.max(0, cx - R | 0); x < Math.min(h, cx + R); x++) { const e = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (R * R); if (e > 0) den[(y + oy) * n + x + ox] += e * e * w; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const e = Math.hypot(x - h / 2, y - h / 2) / (h / 2), o = (y + oy) * n + x + ox; den[o] = (1 - Math.exp(-den[o] * 1.25)) * clamp((0.97 - e) * 2.6); } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = y * n + x, g = (a, b) => den[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)]; d[o * 4] = den[o] * 255; d[o * 4 + 1] = clamp(0.5 - (g(x + 2, y) - g(x - 2, y)) * 1.6) * 255; d[o * 4 + 2] = clamp(0.5 - (g(x, y + 2) - g(x, y - 2)) * 1.6) * 255; d[o * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export const DUST = 0, MUD = 1, FIRE = 2, SPARK = 3, SMOKE = 4, WATER = 5, PLUME = 6, SHEET = 1.2, SILT = 1.4, MIST = 5.2; // MIST = dunne nevel boven water, SHEET = vellen en druppels helder water, SILT = hetzelfde met modder erin; ze vliegen als modder
export const HARD = new Set([MUD, SPARK, SHEET, SILT]); // PLUME = zware zwarte rook van een brand, stijgt hoog op
export class Particles {
  constructor(scene, max, soft) { // soft = stof, rook en vuur op halve resolutie; anders modderspetters en vonken in het gewone beeld
    this.soft = soft; this.max = max; this.i = 0; this.fresh = 0; const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = ['iP', 'iV', 'iS'].map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; }); for (let i = 0; i < max; i++) this.a[0].array[i * 4 + 3] = -99; g.instanceCount = max;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthTest: !soft, defines: soft ? { SOFT: 1 } : {}, uniforms: { ...U, tS: { value: soft ? smokeTex() : null }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: /* glsl */ `attribute vec4 iP,iV,iS; uniform float uTime,uNight; uniform sampler2D tBake,tGround; varying vec2 vU,vA; varying float vT,vK,vSun,vAo; varying vec3 vW,vR,vUp; varying float vSeed; varying vec4 vH; varying vec3 vFl; ${BAKE_UV} ${HAZE} ${FIRELIGHT}
      void main(){ float age=uTime-iP.w, life=iV.w, t=age/life; float k=iS.z; vK=k; vT=t; vSeed=iS.w; vA=vec2(0.0); if(t<0.0||t>1.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
        vec3 p; float sz, drag = k<0.5?1.9:k>3.5?0.9:k<2.5&&k>1.5?2.2:0.25; float e=(1.0-exp(-drag*age))/drag; p=iP.xyz+iV.xyz*e;
        if(k<0.5){ p.y+=age*0.42; p.xz+=vec2(-0.7,0.35)*age*age*0.20; sz=mix(iS.x,iS.y,1.0-exp(-t*3.0)); }
        else if(k<1.5){ p.y-=6.75*age*age; sz=mix(iS.x,iS.y,t); }
        else if(k<2.5){ p.y+=age*age*2.2; sz=mix(iS.x,iS.y,sqrt(t)); }
        else if(k<3.5){ p.y-=6.0*age*age; sz=iS.x; }
        else if(k>5.5){ p.y+=age*(1.1+iS.w*1.3); p.xz+=vec2(-0.55,0.25)*age*(1.0+age*0.45); sz=mix(iS.x,iS.y,1.0-exp(-t*2.6)); }
        else if(k>4.5){ p.y-=5.2*age*age; sz=mix(iS.x,iS.y,sqrt(t)); }
        else { p.y+=age*1.5; p.xz+=vec2(-0.9,0.4)*age; sz=mix(iS.x,iS.y,sqrt(t)); }
        float a=iS.w*6.28+(k<0.5||k>3.5?(iS.w-0.5)*age*0.9:0.0); vec2 q=position.xy; vec2 r=vec2(q.x*cos(a)-q.y*sin(a), q.x*sin(a)+q.y*cos(a));
        vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        if(k>2.5&&k<3.5||k>0.5&&k<1.5){ vec3 v=(iV.xyz*exp(-drag*age)-vec3(0.0,(k<1.5?13.5:12.0)*age,0.0)); vec3 vv=(viewMatrix*vec4(v,0.0)).xyz; vec2 dir=normalize(vv.xy+1e-4); float st=1.0+length(vv.xy)*(k<1.5?0.13:0.35); if(k>1.1&&k<1.5) { float fine=1.0-smoothstep(0.05,0.14,iS.y); st*=1.0+1.3*fine; q.x*=1.0-0.45*fine; } /* losse druppels worden dunne streepjes */ r=dir*q.y*st+vec2(dir.y,-dir.x)*q.x; /* zo blijft de voorkant naar de camera, anders wordt hij weggelaten */ }
        vec3 w=p+(R*r.x+Up*r.y)*sz; vW=w; vR=R*cos(a)+Up*sin(a); vUp=Up*cos(a)-R*sin(a); vU=q*0.5+0.5; vec4 b=texture2D(tBake,bakeUv(p.xz)); float hh=texture2D(tGround,bakeUv(p.xz)).r; vSun=mix(b.r,1.0,smoothstep(3.0,16.0,p.y-hh)); vAo=b.g; vFl=k<0.5||k>3.5?fireLight(p,vec3(0.0,-1.0,0.0))*1.6:vec3(0.0); vFl/=1.0+vFl.r*(0.22+0.55*uNight); /* dicht bij het vuur niet uitbijten */ vec3 cv=w-cameraPosition; vH=vec4(hazeColor(normalize(cv)),hazeAmount(cv,cameraPosition.y)); vA=vec2(sz,distance(cameraPosition,p));
        if(vA.y<sz*0.35+0.45){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } // te dicht op de camera: vult het hele scherm
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vU,vA; varying float vT,vK,vSun,vAo,vSeed; varying vec3 vW,vR,vUp; uniform sampler2D tS,tGround,tRock; uniform vec3 uSun,uDust,uSunC,uAmb; uniform float uSnow,uRain; varying vec4 vH; varying vec3 vFl; uniform highp sampler2D tDepth; uniform vec2 uRes; ${BAKE_UV}
      float h1(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4375.5); } float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f*=f*(3.0-2.0*f); return mix(mix(h1(i),h1(i+vec2(1.0,0.0)),f.x),mix(h1(i+vec2(0.0,1.0)),h1(i+vec2(1.0,1.0)),f.x),f.y); }
      void main(){ vec2 cell=vec2(step(0.5,vSeed),step(0.5,fract(vSeed*7.0)))*0.5; vec4 s=texture2D(tS,cell+vU*0.5); vec3 V=normalize(vW-cameraPosition); vec3 c; float a;
        #ifdef SOFT // zacht overgaan in alles wat er staat: grond, rots en auto's
        float zS=0.6000225/(4000.15-(texture2D(tDepth,gl_FragCoord.xy/uRes).r*2.0-1.0)*3999.85)*2000.0, zP=1.0/gl_FragCoord.w; float soft=clamp((zS-zP)/(vA.x*0.45)+0.25,0.0,1.0)*smoothstep(0.4,3.2,vA.y-vA.x*0.35); if(soft<=0.0||zS<zP-vA.x*0.3) discard;
        #else
        float soft=1.0;
        #endif
        if(vK<0.5||vK>3.5){ float wn=texture2D(tRock,(vU-0.5)*(0.30+0.25*vT)+vSeed*vec2(7.3,3.1)+vT*0.05).b; s.r=smoothstep(0.0,1.0,s.r*1.35-(1.0-wn)*(0.62+0.55*vT)); /* rafelen, zodat het geen bolletjes zijn */
          vec3 n=normalize(vR*(s.g-0.5)*1.1+vUp*((s.b-0.5)*1.1+(wn-0.5)*0.9)-V*0.6); float dif=clamp(dot(n,uSun)*0.42+0.58,0.0,1.0); float ph=0.62+1.75*pow(max(dot(V,uSun),0.0),4.0)*(1.15-s.r*0.65);
          vec3 al=vK>5.5?mix(vec3(0.018,0.016,0.015),vec3(0.105,0.095,0.090),vT):vK>4.5?vec3(0.62,0.60,0.56):vK<0.5?mix(vec3(0.56,0.37,0.235),vec3(0.68,0.49,0.335),vSeed)*uDust:mix(vec3(0.05),vec3(0.20,0.18,0.17),vT); c=al*(vec3(3.2,2.2,1.35)*uSunC*dif*ph*vSun + mix(vec3(0.74,0.60,0.50),vec3(0.42,0.58,0.80),uSnow)*uAmb*vAo*(0.75+0.35*s.r) + vFl*(0.55+0.45*s.b)); if(vK>5.5) c+=vFl*0.02*s.r; float fade=smoothstep(0.0,vK>5.5?0.06:0.14,vT)*pow(1.0-vT,vK>5.5?0.9:1.4)*mix(0.30,1.0,smoothstep(3.0,12.0,vA.y)); /* dun tussen camera en eigen auto, dik daarachter */ a=s.r*fade*soft*(vK<0.5?0.58:vK>5.5?0.86:0.65-0.38*uRain-0.33*step(5.1,vK)*step(vK,5.5)*(1.0-0.6*uRain)); }
        else if(vK>1.1&&vK<1.5){ /* opgespat water: een vel dat uitrekt, scheurt en in druppels uiteenvalt */ vec2 p=(vU-0.5)*2.0; p.x+=sin(p.y*1.7+vSeed*40.0)*0.13; float big=smoothstep(0.06,0.22,vA.x); vec2 q0=vec2(p.x,p.y*0.36)+vSeed*vec2(71.0,37.0); float n=vn(q0*2.4)*0.36+vn(q0*vec2(8.0,6.5))*0.34+vn(q0*vec2(21.0,17.0))*0.30, sp=smoothstep(0.70,0.86,vn(vec2(p.x*13.0,p.y*7.0)+vSeed*93.0))*big*smoothstep(1.0,0.5,length(p)); n=clamp(0.5+(n-0.5)*mix(0.9,2.3,big),0.0,1.0); float d=length(p*vec2(1.25,1.0)), h=(n*1.25-0.17-d*0.42-vT*0.42)*smoothstep(1.0,0.45,d), silt=step(1.3,vK), edge=smoothstep(0.02,0.16,h)-smoothstep(0.16,0.55,h);
          a=max(smoothstep(0.02,0.38,h),sp*0.75)*(1.0-smoothstep(0.55,1.0,vT))*mix(0.42,0.72,silt)*(0.45+0.55*max(vSun,0.25))*mix(0.35,1.0,smoothstep(1.5,5.0,vA.y)); float back=pow(max(dot(V,uSun),0.0),3.0); vec3 sky=mix(vec3(0.72,0.74,0.76),vec3(0.55,0.72,0.95),uSnow)*uAmb*(0.35+0.65*vAo), sn=vec3(1.0,0.84,0.64)*uSunC*vSun;
          vec3 clear=vec3(0.36,0.35,0.32)*(sky+sn*0.85), mudw=vec3(0.215,0.128,0.074)*mix(vec3(1.0),uDust,0.6)*(sky*1.05+sn*1.25); mudw=mix(mudw,clear,uSnow*0.7); c=mix(clear,mudw,silt)*(0.75+0.5*n)+(sky*0.45+sn*(0.55+2.2*back))*edge*mix(0.34,0.16,silt)+sn*smoothstep(0.72,0.95,n)*0.40*mix(1.0,0.45,silt); }
        else if(vK<1.5){ /* natte klodders: gerafelde slierten en losse druppels, geen bolletjes */ float d=length(vU-0.5)*2.0, n=vn(vec2(vU.x*4.2,vU.y*2.6)+vSeed*vec2(77.0,39.0))*0.62+vn(vU*vec2(11.0,7.0)+vSeed*vec2(23.0,91.0))*0.38, h=n*1.55-d*0.80-vT*0.22; a=smoothstep(0.14,0.26,h)*(1.0-smoothstep(0.8,1.0,vT))*0.94; c=vec3(0.12,0.062,0.034)*uDust*(vec3(1.0,0.74,0.52)*uSunC*vSun*(0.25+0.75*smoothstep(0.75,0.25,h+0.35*(0.5-vU.y)))+0.42*uAmb)+vec3(1.0,0.8,0.55)*uSunC*smoothstep(0.72,0.85,n)*vSun*0.10; if(uSnow>0.5) { a=smoothstep(0.10,0.55,h)*(1.0-smoothstep(0.6,1.0,vT))*0.85; c=vec3(0.80,0.86,0.94)*(vec3(2.6,1.9,1.25)*uSunC*vSun*(0.45+0.55*n)+vec3(0.72,0.90,1.15)*uAmb*vAo)*(0.55+0.65*n); } /* brokken sneeuw */ }
        else if(vK<2.5){ float wn=texture2D(tRock,(vU-0.5)*0.55+vSeed*vec2(5.1,9.7)-vec2(0.0,vT*0.25)).b*0.62+texture2D(tRock,(vU-0.5)*1.7+vSeed*vec2(9.1,2.7)-vec2(0.0,vT*0.6)).b*0.38, h=clamp(s.r*1.75-(1.0-wn)*1.05-vT*0.85,0.0,1.0); /* vlammen: witheet hart, rode rafels, roet aan het eind */ float ht=clamp(h*(1.15-vT*0.75)+(wn-0.55)*0.55,0.0,1.0); c=mix(mix(mix(vec3(0.14,0.012,0.002),vec3(1.15,0.13,0.008),smoothstep(0.05,0.38,ht)),vec3(2.5,0.62,0.05),smoothstep(0.32,0.72,ht)),vec3(4.4,1.75,0.32),smoothstep(0.80,1.0,ht)*(1.0-smoothstep(0.1,0.45,vT)))*smoothstep(0.0,0.25,h)*1.25; a=smoothstep(0.0,0.55,h)*0.92*(1.0-vT*0.5)*mix(0.35,1.0,smoothstep(2.0,11.0,vA.y)); c*=mix(0.35,1.0,smoothstep(2.0,11.0,vA.y)); c*=smoothstep(0.0,0.05,vT); }
        else { a=(1.0-smoothstep(0.0,1.0,length(vU-0.5)*2.0))*(1.0-vT); c=vec3(14.0,6.5,1.6)*a; a*=0.2; gl_FragColor=vec4(c,a); return; }
        if(vK<1.5||vK>3.5){ c=mix(c,vH.rgb,vH.a); c*=a; } gl_FragColor=vec4(c,a); }` });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 20; scene.add(m);
  }
  add(k, x, y, z, vx, vy, vz, life, s0, s1, delay = 0) { if (!this.soft && !HARD.has(k)) return this.other.add(k, x, y, z, vx, vy, vz, life, s0, s1, delay); const i = this.i * 4, [P, Q, S] = this.a; P.array[i] = x; P.array[i + 1] = y; P.array[i + 2] = z; P.array[i + 3] = U.uTime.value + delay; Q.array[i] = vx; Q.array[i + 1] = vy; Q.array[i + 2] = vz; Q.array[i + 3] = life; S.array[i] = s0; S.array[i + 1] = s1; S.array[i + 2] = k; S.array[i + 3] = Math.random(); this.i = (this.i + 1) % this.max; this.fresh++; }
  limit(n, other = 0) { this.max = Math.min(n, this.cap ??= this.max); this.geo.instanceCount = this.max; if (this.other) this.other.limit(other); this.clear(); }
  flush() { if (this.other) this.other.flush(); // alleen de nieuwe deeltjes naar de grafische chip sturen
    const n = Math.min(this.fresh, this.max); this.fresh = 0; if (!n) return; const s = (this.i - n + this.max) % this.max; for (const a of this.a) { a.clearUpdateRanges(); if (s + n <= this.max) a.addUpdateRange(s * 4, n * 4); else { a.addUpdateRange(s * 4, (this.max - s) * 4); a.addUpdateRange(0, (s + n - this.max) * 4); } a.needsUpdate = true; }
  }
  clear() { this.i = this.fresh = 0; this.a[0].array.fill(-99); this.a[0].clearUpdateRanges(); this.a[0].needsUpdate = true; this.other?.clear(); }
  boom(x, y, z, v, q = 1) { const R = () => Math.random() - 0.5; for (let i = 0; i < 15 * q; i++) this.add(FIRE, x + R(), y + R(), z + R(), v[0] * 0.4 + R() * 13, 2 + Math.random() * 7, v[2] * 0.4 + R() * 13, 0.35 + Math.random() * 0.6, 0.5, 2 + Math.random() * 2.4, Math.random() * 0.12); for (let i = 0; i < 20 * q; i++) this.add(SMOKE, x + R() * 2, y + R(), z + R() * 2, v[0] * 0.35 + R() * 8, 2 + Math.random() * 6, v[2] * 0.35 + R() * 8, 1.6 + Math.random() * 1.8, 0.8, 3.5 + Math.random() * 2.5, 0.08 + Math.random() * 0.3); for (let i = 0; i < 46 * q; i++) this.add(SPARK, x, y, z, v[0] * 0.5 + R() * 26, Math.random() * 14, v[2] * 0.5 + R() * 26, 0.5 + Math.random() * 0.9, 0.035, 0); for (let i = 0; i < 13 * q; i++) this.add(DUST, x + R() * 2, y - 0.4, z + R() * 2, R() * 18, Math.random() * 3, R() * 18, 1.6 + Math.random() * 1.6, 0.8, 4.5); }
}

export class Tracks {
  constructor(scene, cars, len) { // alle sporen in een geometrie: een tekenopdracht, en per frame alleen de nieuwe stukjes uploaden
    this.n = len; const L = cars.flatMap((c) => c.wheels.filter((w) => !w.front && !w.twin).map((w) => ({ c, w, k: 0, d: 0, lx: 1e9, lz: 0, on: 0, full: false }))); this.list = L; const g = (this.g = new THREE.BufferGeometry()), I = [], tot = L.length * len;
    // elk stukje heeft eigen hoekpunten, zodat de ring zonder verschuiven kan doorlopen
    for (let i = 0; i < tot; i++) I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); this.P = new THREE.BufferAttribute(new Float32Array(tot * 12), 3).setUsage(THREE.DynamicDrawUsage); this.Q = new THREE.BufferAttribute(new Float32Array(tot * 16), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.P); g.setAttribute('iq', this.Q); g.setIndex(I);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: U, vertexShader: `attribute vec4 iq; varying vec3 vq; varying vec3 vC; uniform vec3 uDust,uSunC,uAmb; uniform float uSnow; uniform sampler2D tBake,tGround,tSoil,tSoilIx; ${BAKE_UV} ${SOIL} ${HAZE} void main(){ vq=iq.xyz; vec3 wp=position; vec3 v=position-cameraPosition; vec4 b=texture2D(tBake,bakeUv(position.xz)); vC=mix(vec3(0.17,0.085,0.045),vec3(0.05,0.026,0.015),max(smoothstep(0.3,0.7,b.b),iq.w))*uDust*(0.35*uAmb+1.5*b.r*uSunC); vC=mix(vC,vec3(0.34,0.43,0.56)*(0.5*uAmb+1.5*b.r*uSunC),uSnow); vq.z*=0.62*(1.0-hazeAmount(v,cameraPosition.y))*(1.0-smoothstep(60.0,130.0,length(v))); vec2 tp=(wp.xz+${HALF.toFixed(1)})/${TILE.toFixed(1)}; vec4 ix=texelFetch(tSoilIx,ivec2(tp),0); /* in de modder zakt het profiel mee met de bodem van het spoor */ if(ix.b>0.5){ float sh=soilH(soilPx(floor(ix.rg*255.0+0.5),fract(tp)*${CELLS.toFixed(1)})); if(sh>0.0) wp.y=texture2D(tGround,bakeUv(wp.xz)).r+sh+0.03; }
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.0); }`, fragmentShader: `varying vec3 vq,vC; void main(){ float e=1.0-smoothstep(0.55,1.0,abs(vq.x)); float tread=0.72+0.28*step(0.42,fract(vq.y*4.5+abs(vq.x)*0.6)); gl_FragColor=vec4(vC,e*tread*vq.z*0.72); }` });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
  }
  // Andere wagens volgen, in dezelfde volgorde (voor de herhaling)
  follow(cars) { let i = 0; for (const c of cars) for (const w of c.wheels) if (!w.front && !w.twin) { const t = this.list[i++]; t.c = c; t.w = w; t.lx = 1e9; t.e = null; t.on = 0; } }
  update(world) {
    const P = this.P.array, Q = this.Q.array;
    this.list.forEach((t, li) => { const { c, w } = t, dx = w.px - t.lx, dz = w.pz - t.lz, l = Math.hypot(dx, dz); if (l < 0.8) return; const jump = l > 6; t.lx = w.px; t.lz = w.pz; const d0 = t.d; t.d += Math.min(l, 2); const a = w.ground && !jump && !c.wrecked ? Math.min(1, 0.55 + w.slip * 0.12 + w.mud * 0.4 + w.carry * 0.4) * lerp(1, 0.4, smooth(0.6, 0.85, world.kindAt(w.px, w.pz)) * (1 - Math.max(w.mud, w.carry))) : 0, was = t.on, old = t.e; t.on = a;
      const hw = c.spec.tread ?? 0.18, nx = (dz / l) * hw, nz = (-dx / l) * hw, e = (t.e = []); for (const s of [-1, 1]) { const x = w.px + nx * s, z = w.pz + nz * s; e.push(x, world.top(x, z) + 0.035, z); } const cw = t.c0 ?? 0, c1 = (t.c0 = smooth(0.05, 0.6, w.carry));
      if (jump || !old || (a === 0 && was === 0)) return; const o = (li * this.n + t.k) * 12, O = o / 3 * 4; for (let q = 0; q < 6; q++) { P[o + q] = old[q]; P[o + 6 + q] = e[q]; } for (const [q, s, d, v, m] of [[0, -1, d0, was, cw], [4, 1, d0, was, cw], [8, -1, t.d, a, c1], [12, 1, t.d, a, c1]]) { Q[O + q] = s; Q[O + q + 1] = d; Q[O + q + 2] = v; Q[O + q + 3] = m; }
      t.k = (t.k + 1) % this.n; this.P.addUpdateRange(o, 12); this.Q.addUpdateRange(O, 16); this.P.needsUpdate = this.Q.needsUpdate = true; });
  }
}
