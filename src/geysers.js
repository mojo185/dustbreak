// De hete bronnen in beeld: het meer, de monden van de geisers, en alle stoom en water dat eruit komt.
// Waar en wanneer iets spuit en hoe het meer ontploft, bepaalt shift.js. Alles hier volgt uit de klok van de race, dus er hoeft per beeld niets uitgerekend te worden: een tekenopdracht voor alle stoom.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rng, clamp } from './noise.js';
import { U, HAZE, propMaterial, waterMaterial } from './shading.js';
import { BLOW, WARN } from './shift.js';

const TAU = Math.PI * 2, pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), clock = { value: 0 };

// Soorten: 0 damp die altijd opstijgt, 1 straal water, 2 stoom van een geiser, 3 borrelen vooraf, 4 zuil van het ontploffende meer, 5 golf van stoom over de grond, 6 water dat bij de klap omhoog vliegt
class Steam {
  constructor(world, scene) {
    const r = rng(515), must = [], soft = [], sh = world.shift, add = (l, kind, x, y, z, size, life, rise, a = 0, b = 0, when = 0, c = 0) => l.push([x, y, z, size, kind, r(), life, rise, a, b, when, c]);
    for (const g of world.geysers.list) {
      for (let i = 0; i < 20; i++) add(must, 1, g.x, g.y, g.z, g.r * (0.36 + r() * 0.3), 1, g.high * (0.55 + 0.5 * r()), g.every, g.phase, g.when, i / 20);
      for (let i = 0; i < 5; i++) add(must, 3, g.x + (r() - 0.5) * g.r, g.y, g.z + (r() - 0.5) * g.r, g.r * 0.5, 0.5, 1.1 + r(), g.every, g.phase, g.when, i / 5);
      for (let i = 0; i < 18; i++) add(soft, 2, g.x, g.y, g.z, g.r * (1.5 + r() * 1.2) * Math.sqrt(g.high / 15), 3.6 + r() * 1.4, g.high * (0.35 + 0.85 * r()), g.every, g.phase, g.when, r());
      for (let i = 0; i < 2; i++) add(soft, 0, g.x + (r() - 0.5) * 3, g.y, g.z + (r() - 0.5) * 3, 1.6 + r() * 1.4, 5 + r() * 3, 4 + r() * 4, 0, 0, g.when);
    }
    for (const f of world.fords) for (let k = 0; k < 7; k++) add(soft, 0, f.x + (r() - 0.5) * 24, f.y, f.z + (r() - 0.5) * 24, 1.8 + r() * 1.6, 5 + r() * 3, 4 + r() * 3);
    for (const [X, Z, R] of world.track.terras || []) for (let k = 0; k < 5; k++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.7, x = X + Math.cos(a) * d, z = Z + Math.sin(a) * d; add(soft, 0, x, world.height(x, z), z, 2 + r() * 2, 6 + r() * 3, 5 + r() * 5); }
    if (sh) {
      for (let k = 0; k < 130; k++) { const a = r() * TAU, d = Math.sqrt(r()), x = sh.x + Math.cos(a) * d * sh.rx * 0.95, z = sh.z + Math.sin(a) * d * sh.rz * 0.95, late = k % 3 === 0; if (late && sh.neu && world.edgeLater(x, z) < 2) continue; add(soft, 0, x, late ? sh.later(x, z) : sh.top, z, 3.5 + r() * 4, 6 + r() * 4, 8 + r() * 9, 0, 0, late ? 2 : 1); }
      for (let k = 0; k < 64; k++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.55; add(k % 3 ? soft : must, 4, sh.x + Math.cos(a) * d * sh.rx, sh.top, sh.z + Math.sin(a) * d * sh.rz, 17 + r() * 15, 11 + r() * 8, 60 + r() * 95, Math.cos(a) * d, Math.sin(a) * d, 0, r()); }
      for (let k = 0; k < 46; k++) { const a = (k / 46) * TAU + r() * 0.2; add(soft, 5, sh.x + Math.cos(a) * sh.rx * 0.5, sh.top, sh.z + Math.sin(a) * sh.rz * 0.5, 9 + r() * 7, 6 + r() * 3, 70 + r() * 60, Math.cos(a), Math.sin(a), 0, r()); }
      for (let k = 0; k < 150; k++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.6; add(must, 6, sh.x + Math.cos(a) * d * sh.rx, sh.top, sh.z + Math.sin(a) * d * sh.rz, 0.9 + r() * 1.8, 4 + r() * 2.5, 20 + r() * 30, Math.cos(a) * (4 + r() * 16), Math.sin(a) * (4 + r() * 16), 0, r()); }
    }
    for (let i = soft.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [soft[i], soft[j]] = [soft[j], soft[i]]; } // door elkaar, dan blijft er bij "weinig" overal iets over
    const list = [...must, ...soft]; this.must = must.length; this.soft = soft.length; this.w = world;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); ['iA', 'iB', 'iC'].forEach((k, n) => g.setAttribute(k, new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(n * 4, n * 4 + 4))), 4)));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...pick('fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime', 'tRock', 'uShift'), uT: clock }, vertexShader: /* glsl */ `attribute vec4 iA,iB,iC; uniform float uTime,uShift,uT; varying vec2 vU; varying vec4 vC; varying vec3 vW;
      // wind blaast alles dezelfde kant op
      const vec2 WIND = vec2(-0.89,0.45);
      void main(){ float k = iB.x, sd = iB.y, h = fract(sd*17.3), h2 = fract(sd*91.7), life = iB.z, t = -1.0, al = 0.0, size = iA.w, tall = 1.0, turn = sd*40.0, near = 1.0; vec3 p = iA.xyz; vec2 lean = vec2(cos(h*6.283),sin(h*6.283));
        float open = step(1.5,uShift), on = iC.z < 0.5 ? 1.0 : iC.z < 1.5 ? 1.0-smoothstep(0.0,3.0,uShift) : smoothstep(2.5,7.0,uShift);
        if (k < 0.5) { t = fract(uTime/life+sd); float boil = iC.z > 0.5 && iC.z < 1.5 ? smoothstep(-3.2,0.0,uShift) : 0.0; p.y += iB.w*(1.0+boil)*(t*1.3-0.3*t*t); p.xz += WIND*iB.w*0.5*t*t+vec2(sin(uTime*0.4+sd*30.0),cos(uTime*0.33+sd*50.0))*size*0.12; size *= (0.35+1.25*t)*(1.0+0.9*boil); al = smoothstep(0.0,0.12,t)*(1.0-smoothstep(0.45,1.0,t))*on*(0.30+0.35*boil); turn += t*(h-0.5)*2.0; }
        else if (k < 3.5) { float every = iC.x, ph = mod(uT+iC.y,every); on = iC.z < 0.5 ? 1.0 : iC.z < 1.5 ? 1.0-open : open;
          if (k < 1.5) { float v = sqrt(27.0*iB.w), fly = 2.0*v/13.5, b = iC.w*${BLOW.toFixed(1)}-0.15, a = ph-b; /* losse stoten water na elkaar */ float up = v*a-6.75*a*a; t = a/fly; if (t > 0.0 && t < 1.0) { p.y += up; p.xz += lean*(0.25+1.5*h2)*a*0.9+WIND*a*a*0.35; float s = abs(v-13.5*a)/v; size *= 0.7+1.5*t; tall = 1.6+2.6*s; turn = (h-0.5)*0.12; al = (1.0-smoothstep(0.65,1.0,t))*smoothstep(0.0,0.05,t)*(1.0-0.75*smoothstep(${(BLOW - 0.9).toFixed(1)},${BLOW.toFixed(1)},b))*0.85*on; } }
          else if (k < 2.5) { float b = iC.w*${BLOW.toFixed(1)}, a = ph-b; if (a < 0.0) a += every; t = a/life; if (t < 1.0) { p.y += iB.w*(1.0-exp(-t*3.6))+t*3.0; p.xz += lean*(0.4+size*0.7*t)+WIND*(t*t*11.0+t*2.0); size *= 0.45+1.9*sqrt(t); turn += t*(h-0.5)*2.5; al = smoothstep(0.0,0.08,t)*pow(1.0-t,1.3)*0.62*on; } }
          else { float a = ph-(every-${WARN.toFixed(1)})-iC.w*${WARN.toFixed(1)}*0.7; t = fract(a/life); if (a > 0.0) { p.y += iB.w*(t*2.6-2.9*t*t); p.xz += lean*t*0.7; size *= 0.6+t; al = (1.0-t)*0.8*on; } } }
        else if (k < 4.5) { float a = uShift-iC.w*2.4; t = a/life; if (t > 0.0 && t < 1.0) { float e = 1.0-exp(-t*4.2); p.y += iB.w*e+t*12.0; p.xz += iC.xy*(26.0+48.0*e*(0.4+h))+WIND*t*t*70.0; size *= 0.55+1.5*sqrt(t); turn += t*(h-0.5)*1.6; al = smoothstep(0.0,0.03,t)*pow(1.0-t,1.15)*0.9; near = 2.0; } }
        else if (k < 5.5) { float a = uShift-iC.w*0.8; t = a/life; if (t > 0.0 && t < 1.0) { float e = 1.0-exp(-t*3.0); p.xz += iC.xy*iB.w*e+WIND*t*t*26.0; p.y += size*0.35+t*9.0; size *= 0.5+1.3*sqrt(t); turn += t*(h-0.5)*1.4; al = smoothstep(0.0,0.05,t)*pow(1.0-t,1.4)*0.55; near = 2.6; } }
        else { float a = uShift-iC.w*0.5; t = a/life; if (t > 0.0 && t < 1.0) { p.y += iB.w*a*0.95-6.75*a*a; p.xz += iC.xy*a; float s = abs(iB.w-13.5*a)/iB.w; size *= 0.8+1.1*t; tall = 1.8+2.4*min(s,1.4); turn = (h-0.5)*0.5; al = (1.0-smoothstep(0.6,1.0,t))*0.85; } }
        vec3 q = (viewMatrix*vec4(p,1.0)).xyz; float d = -q.z; al *= smoothstep(1.5,1.5+7.0*near+size*0.5,d); if (k < 0.5) al *= 1.0-smoothstep(260.0,380.0,d);
        float c = cos(turn), s = sin(turn); q.xy += mat2(c,s,-s,c)*(position.xy*vec2(1.0,tall))*size; vU = position.xy; vW = p+vec3(0.0,position.y*size*0.5,0.0); vC = vec4(k,sd,clamp(t,0.0,1.0),al); gl_Position = projectionMatrix*vec4(q,1.0); if (al <= 0.003) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vC; varying vec3 vW; uniform sampler2D tRock; uniform vec3 uSunC,uAmb,uSun; uniform float uTime; ${HAZE}
      void main(){ float d = length(vU); if (d > 1.0) discard; vec3 v = vW-cameraPosition, V = normalize(v); bool wet = vC.x > 0.5 && vC.x < 1.5 || vC.x > 2.5 && vC.x < 3.5 || vC.x > 5.5;
        vec2 u = vU*(wet ? vec2(0.34,0.13) : vec2(0.17))+vC.y*vec2(7.0,3.0); float n = texture2D(tRock,u-vec2(0.0,uTime*(wet ? 0.10 : 0.004))).b*0.55+texture2D(tRock,u*(wet ? 3.1 : 2.3)+0.4).b*0.45;
        float a = smoothstep(0.95,wet ? 0.45 : 0.25,d+(0.5-n)*(wet ? 2.1 : 1.5))*vC.w*smoothstep(1.0,0.70,d), top = 0.45+0.75*n+0.35*vU.y, back = pow(max(dot(V,uSun),0.0),4.0);
        vec3 alb = wet ? vec3(0.60,0.68,0.72) : vC.x < 3.5 ? vec3(0.70,0.72,0.74) : vec3(0.60,0.615,0.63), c = alb*(uAmb*(0.55+0.45*n)+uSunC*1.75*(0.30+0.70*top)*(0.7+0.9*back)); if (wet) c += uSunC*smoothstep(0.62,0.80,n)*0.9;
        float hz = hazeAmount(v,cameraPosition.y); gl_FragColor = vec4(mix(c,hazeColor(V),hz),a); }` });
    const m = (this.m = new THREE.Mesh(g, mat)); m.frustumCulled = false; m.renderOrder = 17; scene.add(m);
  }
  tune(q) { this.m.geometry.instanceCount = this.must + Math.round(this.soft * (q.steam ?? 1)); } // zonder stoom blijven het water en de klap te zien
  update() { clock.value = this.w.clock || 0; }
}

// De monden: een diepblauw gat met een ring van kalk eromheen
function vents(world, scene, culler) {
  const mat = propMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, { key: 'geiser', color: 'vec4 gv = texture2D(tRock, vWP.xz*0.23); diffuseColor.rgb *= 0.62+0.75*gv.b; puddle = step(diffuseColor.r, 0.12);' }), deep = new THREE.Color(0x03323f), blue = new THREE.Color(0x1a8ca0), rim = new THREE.Color(0xd8cfb8), rust = new THREE.Color(0xb07a3c);
  for (const g of world.geysers.list) {
    const R = g.r, rows = [[0, -0.30, deep], [0.55, -0.16, deep], [0.8, -0.02, blue], [0.96, 0.05, blue], [1.0, 0.16, rim], [1.25, 0.19, rim], [1.7, 0.08, rim], [2.2, -0.12, rust]], n = 22, P = [], C = [], I = [];
    const y = (x, z) => (g.when === 2 ? world.shift.later(x, z) : world.height(x, z)); rows.forEach(([q, h, c], j) => { for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, w = q < 0.9 ? 1 : 1 + 0.10 * Math.sin(a * 3 + g.k) + 0.06 * Math.sin(a * 7 + g.k * 2), x = g.x + Math.cos(a) * q * R * w, z = g.z + Math.sin(a) * q * R * w; P.push(x, (q < 1 ? g.y : y(x, z)) + h + (q < 1 ? 0.3 : 0.02), z); C.push(c.r, c.g, c.b); } if (j) for (let i = 0; i < n; i++) { const o = (j - 1) * (n + 1) + i, p = o + n + 1; I.push(o, o + 1, p, o + 1, p + 1, p); } });
    const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); e.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); e.setIndex(I); e.computeVertexNormals(); const m = new THREE.Mesh(e, mat); m.receiveShadow = true; scene.add(m); culler.prop(m, 260, g.when);
  }
}

export function buildSprings(world, scene, q, culler) {
  const steam = new Steam(world, scene), sh = world.shift; steam.tune(q); vents(world, scene, culler); if (!sh) return [steam];
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2).scale(sh.rx * 1.22, 1, sh.rz * 1.22), waterMaterial()); lake.position.set(sh.x, sh.top, sh.z); lake.renderOrder = 3; lake.frustumCulled = false; scene.add(lake);
  return [steam, { update(cu) { lake.visible = cu.inView(sh.x, sh.level, sh.z, sh.rx * 1.22); lake.matrixWorld.elements[13] = sh.level; } }];
}
