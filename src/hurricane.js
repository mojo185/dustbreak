// De orkaan in beeld: een waterhoos die in volle storm het strand op komt, met brokstukken erin, en rommel die door de lucht vliegt. Lucht, licht en nevel regelt weather.js, regen staat in rain.js, de ruige zee in sea.js, de palmen in palms.js.
// Sterkte: uSea.z = er is een orkaan te zien, uGale = je zit erin (xy = hoe ver de wind alles al heeft verplaatst, z = sterkte).
// Zuinig: de slurf wordt op halve resolutie gerekend, met minder stappen als hij ver weg is. Brokstukken zijn vaste voorraden waarvan de chip zelf de baan uitrekent; ver weg worden er minder getekend en buiten bereik geen.
import * as THREE from 'three';
import { FIRELIGHT, HAZE, U, BAKE_UV } from './shading.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, rng, smooth } from './noise.js';
import { gust, spoutAt } from './gale.js';
import { shore } from './coast.js';
import { SOFT } from './effects.js';
import { WIND, palmGeo } from './palms.js';
const TALL = 330, STEPS = [10, 10, 16, 26], BITS = [0.3, 0.3, 0.6, 1]; // stappen door de slurf en deel van de brokstukken, per stand van Wolken
// Vorm van de slurf: hij kronkelt, de voet blijft staan. Gelijk voor slurf, wolk en brokstukken
const FORM = /* glsl */ `
  vec2 axis(float y){ float k = y/${TALL.toFixed(1)}; return vec2(sin(k*3.1+uTime*0.23)*26.0+sin(k*7.0-uTime*0.5)*6.0, cos(k*2.6+uTime*0.17)*20.0-20.0)*k; }
  float wide(float y){ float h = clamp(y/${TALL.toFixed(1)},0.0,1.0); return 6.5+15.0*h+62.0*h*h*h+70.0*pow(h,9.0)+1.2*sin(h*23.0-uTime*2.1); }
  float skirt(float y){ return 39.0-17.0*smoothstep(0.0,30.0,y)+9.0*smoothstep(28.0,62.0,y); }`;

// De slurf zelf: een straal door echte, draaiende nevel. Daardoor heeft hij diepte, verdwijnt wat erin vliegt half in de mist, en rijd je er echt doorheen.
function spout(at, dry) {
  const ring = 14, rows = 12, P = [], I = []; for (let j = 0; j <= rows; j++) for (let i = 0; i < ring; i++) { const a = (i / ring) * Math.PI * 2; P.push(Math.cos(a), (j / rows) ** 1.5, Math.sin(a)); } // ruime mal om de slurf heen
  for (let j = 0; j < rows; j++) for (let i = 0; i < ring; i++) { const o = j * ring + i, p = j * ring + (i + 1) % ring; I.push(o, o + ring, p, p, o + ring, p + ring); } const lo = P.length / 3; P.push(0, 0, 0); for (let i = 0; i < ring; i++) I.push(i, (i + 1) % ring, lo);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const uSteps = { value: 16 };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uAt: at, uDry: dry, uSteps, tDepth: SOFT.tDepth, uRes: SOFT.uRes }, vertexShader: /* glsl */ `uniform vec3 uAt; uniform float uTime; varying vec3 vP; ${FORM}
      void main(){ float y = position.y*${TALL.toFixed(1)}; vec3 p = vec3(position.x,0.0,position.z)*max(wide(y)*1.5+3.0,y < 75.0 ? skirt(y)*1.45 : 0.0)*1.04; p.y = y-2.0; p.xz += axis(y); vP = p+uAt; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vP; uniform sampler2D tRock; uniform highp sampler2D tDepth; uniform vec2 uRes; uniform vec3 uAt; uniform float uTime,uDry; uniform int uSteps; uniform vec4 uSea,uBolt; ${HAZE} ${FIRELIGHT} ${FORM}
      float reach(float y){ return max(wide(y)*1.35,y < 75.0 ? skirt(y)*1.3 : 0.0); }
      // waar de straal de slurf in of uit gaat (s = -1 of 1): een rechte buis, een paar keer bijgesteld naar de dikte en de plek op die hoogte
      vec2 cut(vec3 o, vec3 V, float t, float s){ float ok = 0.0, a = max(dot(V.xz,V.xz),0.02); for (int i=0;i<4;i++){ float y = clamp(o.y+V.y*t,0.0,${TALL.toFixed(1)}), R = reach(y); vec2 c = o.xz-axis(y); float b = dot(c,V.xz), q = b*b-a*(dot(c,c)-R*R); ok = q; t = (-b+s*sqrt(max(q,0.0)))/a; } return vec2(t,ok); }
      void main(){ vec3 o = cameraPosition-uAt, V = normalize(vP-cameraPosition), F = -vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        float zS = 0.6000225/(4000.15-(texture2D(tDepth,gl_FragCoord.xy/uRes).r*2.0-1.0)*3999.85)*2000.0, far = zS/max(dot(V,F),0.05), t2 = length(vP-cameraPosition), mid = max(-dot(o.xz,V.xz)/max(dot(V.xz,V.xz),0.02),0.0);
        vec2 A = cut(o,V,mid,-1.0), B = cut(o,V,mid,1.0); float t0 = A.y > 0.0 ? max(A.x,5.0) : max(mid-60.0,5.0), t1 = min(min(B.y > 0.0 ? B.x : t2,t2*1.02),far); if (V.y > 0.001) t1 = min(t1,(${TALL.toFixed(1)}-o.y)/V.y); else if (V.y < -0.001) t1 = min(t1,(-1.5-o.y)/V.y); if (t1 <= t0) discard;
        float n = float(uSteps), dt = (t1-t0)/n, j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))), T = 1.0, near = length(o.xz), sink = smoothstep(18.0,75.0,near); vec3 C = vec3(0.0), hz = hazeColor(normalize(vec3(V.x,0.12,V.z))); vec2 sun = normalize(uSun2().xz);
        float fineK = 1.0-smoothstep(90.0,260.0,near);
        for (int i=0;i<40;i++){ if (i >= uSteps || T < 0.03) break; float t = t0+(float(i)+j)*dt; vec3 p = o+V*t; float y = max(p.y,0.0), h = y/${TALL.toFixed(1)}; vec2 c = p.xz-axis(y); float r = length(c), R = wide(y), a = atan(c.y,c.x)/6.2831853;
          // schroefdraad van nevel. Hele getallen langs de omtrek, anders zie je een naad; textureLod omdat atan daar springt
          vec2 q = vec2(a*2.0+h*3.4+uTime*0.50,h*2.3-a+r*0.006-uTime*0.16); float n1 = textureLod(tRock,q*vec2(1.0,1.0),3.5).b, n2 = textureLod(tRock,vec2(q.x*3.0+uTime*0.35,h*7.0-a*2.0+r*0.02),2.0).b; float ns = n1*0.62+n2*0.38; if (fineK > 0.01) ns += fineK*(textureLod(tRock,vec2(a*9.0+h*11.0+uTime*1.3,h*17.0-a*3.0+r*0.05),1.0).b-0.5)*0.30; ns = clamp(0.5+(ns-0.5)*1.9,0.0,1.0);
          float e = r/R+(0.5-ns)*0.75, d = smoothstep(1.0,0.70,e)*0.30*smoothstep(0.0,0.012,h)*(1.0-smoothstep(0.90,1.0,h)); // de kern
          float low = 0.0; if (y < 75.0) { float S = skirt(y); low = smoothstep(1.0,0.45,r/S+(0.56-ns)*1.25)*smoothstep(0.15,0.5,r/S)*(1.0-smoothstep(12.0,72.0,y+(0.5-n2)*34.0))*mix(0.065,0.13,sink)*(1.0-0.25*uDry); } // opgezogen water of zand aan de voet
          float all = (d+low)*smoothstep(5.0,26.0,t); if (all < 0.0005) continue;
          float side = 0.5+0.5*dot(c/max(r,0.1),sun), lit = (0.20+0.80*side*side)*(0.45+0.85*ns)*mix(0.55,1.0,smoothstep(0.35,0.95,r/R)); vec3 sand = vec3(0.90,0.71,0.60);
          vec3 cd = hz*mix(vec3(0.19,0.20,0.215),vec3(1.14,1.15,1.14),clamp(lit,0.0,1.0))*mix(vec3(1.0),sand,uDry*(1.0-smoothstep(20.0,150.0,y))*0.8), cl = hz*mix(vec3(0.36),vec3(1.85),smoothstep(0.15,0.85,ns)*(0.45+0.55*side))*mix(vec3(1.0),sand*0.72,uDry);
          cd *= 1.0+uBolt.w*1.6*ns; float k = 1.0-exp(-all*dt); C += T*k*mix(cd,cl,low/(d+low+1e-4)); T *= 1.0-k; }
        float al = 1.0-T; if (al < 0.004) discard; C /= al; vec3 mp = cameraPosition+V*min(mid,far); C += fireLight(mp,-V)*0.10;
        float fog = 1.0-exp(-max(mid-60.0,0.0)*0.0010); C = mix(C,hazeColor(V),fog*0.6); al *= mix(0.80,1.0,sink)*(1.0-fog*0.12)*smoothstep(0.25,0.9,uSea.z); gl_FragColor = vec4(C*al,al); }`.replace('uSun2()', 'uHaze[0].xyz') }));
  m.frustumCulled = false; m.renderOrder = 2; return { m, uSteps };
}
// De wolk waar hij uit hangt: een laag, langzaam draaiend plafond met spiraalbanden
function mother(at) {
  const seg = 40, R = [1, 45, 95, 170, 300, 520], H = [272, 258, 262, 286, 312, 330], P = [], I = []; R.forEach((r, j) => { for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; P.push(Math.cos(a) * r, H[j], Math.sin(a) * r); } });
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < seg; i++) { const o = j * seg + i, p = j * seg + (i + 1) % seg; I.push(o, p, o + seg, p, p + seg, o + seg); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uAt: at, tDepth: SOFT.tDepth, uRes: SOFT.uRes }, vertexShader: /* glsl */ `uniform vec3 uAt; uniform float uTime; varying vec3 vP; varying vec2 vC; ${FORM} void main(){ vC = position.xz; vec3 p = position+uAt; p.xz += axis(300.0); vP = p; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vP; varying vec2 vC; uniform sampler2D tRock; uniform highp sampler2D tDepth; uniform vec2 uRes; uniform float uTime; uniform vec4 uSea,uBolt; ${HAZE}
      void main(){ float zS = 0.6000225/(4000.15-(texture2D(tDepth,gl_FragCoord.xy/uRes).r*2.0-1.0)*3999.85)*2000.0; if (zS < 1.0/gl_FragCoord.w) discard; vec3 v = vP-cameraPosition, V = normalize(v); float ds = length(v), r = length(vC), a = atan(vC.y,vC.x)/6.2831853, l = log(r+40.0)*0.55;
        float n1 = textureLod(tRock,vec2(a+l*1.1+uTime*0.030,l*0.7-a+uTime*0.010),3.5).b, n2 = textureLod(tRock,vec2(a*3.0+l*2.4+uTime*0.07,l*1.6-a+uTime*0.02),3.5).b, n = clamp(0.5+(n1*0.6+n2*0.4-0.5)*1.8,0.0,1.0);
        float al = smoothstep(0.10,0.70,n+0.70*(1.0-smoothstep(50.0,340.0,r)))*(1.0-smoothstep(130.0,500.0,r+(n-0.5)*190.0))*0.94; vec3 hz = hazeColor(normalize(vec3(V.x,0.12,V.z))); vec3 c = hz*mix(0.30,0.88,smoothstep(0.15,1.05,n*0.65+0.45*smoothstep(60.0,420.0,r)))*(1.0+uBolt.w*1.2*n);
        float fog = 1.0-exp(-ds*0.0010); al *= (1.0-fog*0.35)*smoothstep(0.25,0.9,uSea.z); gl_FragColor = vec4(mix(c,hazeColor(V),fog*0.6)*al,al); }` })); m.frustumCulled = false; m.renderOrder = 1; return m;
}

// ---------- brokstukken ----------
const tint = (g, c) => { const n = g.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function parasol() { const g = new THREE.ConeGeometry(1.35, 0.6, 8, 1, true).toNonIndexed(); g.translate(0, 1, 0); const n = g.attributes.position.count, a = new Float32Array(n * 3), A = new THREE.Color(0xc23a22), B = new THREE.Color(0xe9dfc8); for (let i = 0; i < n; i++) { const k = (i / 6 | 0) & 1 ? A : B; a.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return [g, tint(new THREE.CylinderGeometry(0.035, 0.035, 2.4, 4).toNonIndexed(), 0xb9b1a0)]; }
function boat() { // een losgeslagen roeiboot
  const P = [], I = [], C = [], n = 8, sec = [[1, 0.34], [0.72, -0.12], [0, -0.3], [-0.72, -0.12], [-1, 0.34]], k = [new THREE.Color(0x2f6f7a), new THREE.Color(0xd8cfb8)]; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1, b = 0.78 * (1 - Math.max(0, t) ** 2.4) * (t < 0 ? 1 - 0.25 * t * t : 1) + 0.02; for (const [x, y] of sec) { P.push(x * b, y + 0.22 * t * t * (y > 0 ? 1 : 0.6), t * 2); C.push(...k[y > 0 ? 1 : 0].toArray()); } } for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const o = i * 5 + j; I.push(o, o + 5, o + 1, o + 1, o + 5, o + 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Een vaste voorraad van een soort. Elk stuk wordt aan de voet opgezogen, draait omhoog rond de slurf en wordt boven weggeslingerd; daarna begint het onderaan opnieuw. kind 1 = balken, kratten en golfplaat uit een kubus
function pool(scene, at, geo, n, seed, { kind = 0, high = 90, size = 1, map = null }) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed), a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (const k of ['position', 'normal', 'color', 'uv']) if (geo.attributes[k] && (k !== 'uv' || map)) g.setAttribute(k, geo.attributes[k]); if (geo.index) g.setIndex(geo.index); for (let i = 0; i < n * 4; i++) { a[i] = r(); b[i] = r(); } g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uAt: at, map: { value: map } }, defines: { KIND: kind, ...(map && { LEAF: 1 }) }, vertexShader: /* glsl */ `attribute vec4 iA,iB; attribute vec3 color; uniform float uTime; uniform vec3 uAt,uAmb; uniform vec4 uSea; uniform sampler2D tGround; varying vec3 vC,vN,vW; varying vec4 vH; varying vec2 vU; ${BAKE_UV} ${HAZE} ${FORM}
      vec3 turn(vec3 v, vec3 k, float a){ return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.0-cos(a)); }
      void main(){ float ph = fract(uTime/(9.0+9.0*iA.y)+iA.x), y = (4.0+${high.toFixed(1)}*(0.35+0.65*iB.y))*pow(ph,1.35), R = mix(27.0+8.0*iA.z,wide(y)+2.0+7.0*iB.w,smoothstep(0.0,0.30,ph))+32.0*smoothstep(0.66,1.0,ph);
        float an = iA.z*6.2831853-uTime*(1.15+0.55*iA.w)-ph*2.0; vec3 at = uAt+vec3(cos(an)*R,y,sin(an)*R); at.xz += axis(y); float gr = max(texture2D(tGround,bakeUv(at.xz)).r,uAt.y); at.y = max(at.y,gr+0.7);
        float ds = distance(at,cameraPosition), s = ${size.toFixed(2)}*smoothstep(0.0,0.05,ph)*(1.0-smoothstep(0.90,1.0,ph))*smoothstep(3.5,8.0,ds)*smoothstep(0.5,0.9,uSea.z); vec3 q = position, c = color, n = normal;
        #if KIND == 1
        float k = iB.x; vec3 z = k < 0.45 ? vec3(0.30,0.07,2.6) : k < 0.62 ? vec3(0.24,0.24,4.2) : k < 0.78 ? vec3(0.95) : vec3(1.6,0.05,2.6); z *= 0.75+0.5*iB.y; q *= z; n = normalize(n/z); c = k < 0.62 ? mix(vec3(0.17,0.12,0.075),vec3(0.34,0.27,0.19),iA.w) : k < 0.78 ? vec3(0.30,0.19,0.09) : mix(vec3(0.34,0.36,0.37),vec3(0.28,0.10,0.05),step(0.5,iA.w));
        #endif
        vec3 ax = normalize(iB.xzw-0.45); float ro = uTime*(1.6+3.2*iA.w)+iA.x*20.0; vW = at+turn(q*s*(0.8+0.5*iB.z),ax,ro); vN = turn(n,ax,ro); vC = c; vU = uv; vec3 v = vW-cameraPosition; vH = vec4(hazeColor(normalize(v)),hazeAmount(v,cameraPosition.y)*0.8); gl_Position = s < 0.01 ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vC,vN,vW; varying vec4 vH; varying vec2 vU; uniform vec3 uAmb,uSunC,uSun; uniform sampler2D map; ${FIRELIGHT} void main(){ vec3 n = normalize(vN), c = vC; if (!gl_FrontFacing) n = -n;
        #ifdef LEAF
        vec4 t = texture2D(map,vU); if (t.a < 0.35) discard; c *= t.rgb;
        #endif
        c = c*(uAmb*(0.62+0.38*n.y)+uSunC*max(dot(n,uSun),0.0)*0.8)+fireLight(vW,n)*c; gl_FragColor = vec4(mix(c,vH.rgb,vH.a),1.0); }` })); m.frustumCulled = false; m.visible = false; scene.add(m); return { m, g, n };
}
// Zeewier, bladeren en stukjes hout die met de wind langs de camera jagen, in een vak om de camera heen
function litter(scene, n) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(47), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -0.6, 0.35, 0.8, 1, 0, -0.7, 0.8, -0.3], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: /* glsl */ `attribute vec4 iF; uniform float uTime; uniform vec3 uGale,uAmb,uSunC; uniform sampler2D tGround; varying vec3 vC; varying vec4 vH; ${HAZE}
      vec3 turn(vec3 v, vec3 k, float a){ return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.0-cos(a)); }
      void main(){ vec3 box = vec3(70.0,11.0,70.0), p = iF.xyz*box; p.xz += uGale.xy*(0.8+0.4*iF.w); p.xz = mod(p.xz-cameraPosition.xz,box.xz)-box.xz*0.5; p.y += sin(uTime*(1.1+iF.w)+iF.x*30.0)*1.6; p.xz += cameraPosition.xz;
        float d = distance(p.xz,cameraPosition.xz); p.y += cameraPosition.y-3.5; float s = (0.035+0.13*iF.w*iF.w)*smoothstep(iF.z*0.6,iF.z*0.6+0.35,uGale.z)*smoothstep(3.0,7.0,d)*smoothstep(35.0,27.0,d);
        vec3 ax = normalize(iF.zxy-0.45), q = turn(position*vec3(1.0,0.35+0.5*iF.y,1.0)*s,ax,uTime*(5.0+9.0*iF.w)+iF.x*20.0), w = p+q, v = w-cameraPosition; vC = mix(vec3(0.10,0.075,0.045),vec3(0.06,0.085,0.035),step(0.5,iF.y))*(uAmb*0.9+uSunC); vH = vec4(hazeColor(normalize(v)),hazeAmount(v,cameraPosition.y)); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); if (s < 0.002) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
  fragmentShader: 'varying vec3 vC; varying vec4 vH; void main(){ gl_FragColor = vec4(mix(vC,vH.rgb,vH.a),1.0); }' })); m.frustumCulled = false; scene.add(m); return m;
}
export class Hurricane {
  constructor(world, scene, q) {
    this.world = world; this.at = { value: new THREE.Vector3(0, 0, 1e4) }; this.dry = { value: 0 }; this.warm = 3; this.bits = litter(scene, q.high ? 260 : 130);
    const s = spout(this.at, this.dry), top = mother(this.at); this.spout = s; this.soft = [top, s.m]; SOFT.group.add(...this.soft);
    const box = tint(new THREE.BoxGeometry(1, 1, 1), 0xffffff), P = (...a) => pool(scene, this.at, ...a); this.pools = [P(box, q.high ? 130 : 80, 51, { kind: 1, high: 120 }), P(mergeGeometries(parasol()), 9, 52, { high: 105 }), P(boat(), 4, 53, { high: 60, size: 1.1 })];
    if (world.palms.length) { this.leaf = P(palmGeo(true).translate(-0.4, -5, 0), 8, 54, { high: 75, size: 0.8, map: U.tRock.value }); this.pools.push(this.leaf); } this.tune(q);
  }
  set map(t) { if (this.leaf) this.leaf.m.material.uniforms.map.value = t; } // de ontwortelde palmen lenen de bladeren van de echte
  tune(q) { this.tier = clamp(q.cloud ?? 2, 0, 3); }
  update(cu) {
    const W = this.world, U4 = U.uSea.value, [x, z] = spoutAt(W.clock, W.gale), d = shore(x) - z, D = Math.hypot(x - cu.x, z - cu.z), on = U4.z > 0.25, g = U.uGale.value.z, warm = this.warm > 0 && this.warm--; // de eerste beelden tekent alles een keer mee, zodat de shaders klaarstaan voor de storm
    this.at.value.set(x, Math.max(-0.5, W.height(x, z) - 0.8), z); this.dry.value = smooth(4, 34, d); for (const m of this.soft) m.visible = on || !!warm; this.bits.visible = g > 0.02;
    const near = clamp(1.25 - D / 620); this.spout.uSteps.value = Math.round(STEPS[this.tier] * (D > 320 ? 0.6 : D > 160 ? 0.8 : 1)); for (const p of this.pools) { p.m.visible = !!warm || (on && near > 0.02); p.g.instanceCount = Math.max(1, Math.ceil(p.n * BITS[this.tier] * Math.min(1, near))); }
    WIND.uWind.value.z = 0.10 + 0.20 * smooth(0, 1, U4.z) + g * (0.42 + 0.42 * gust(W.clock)); WIND.uSpout.value.set(x, z, 1.25 * smooth(0.3, 0.9, U4.z)); // de palmen
  }
  dispose() { for (const m of this.soft) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } }
}
