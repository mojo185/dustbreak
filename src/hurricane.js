// De orkaan in beeld: een waterhoos, die in volle storm het strand op komt, en rommel die door de lucht vliegt. Lucht, licht en nevel regelt weather.js, regen staat in rain.js, de ruige zee in sea.js.
// Sterkte: uSea.z = er is een orkaan te zien, uGale = je zit erin (xy = hoe ver de wind alles al heeft verplaatst, z = sterkte).
import * as THREE from 'three';
import { FIRELIGHT, HAZE, U } from './shading.js';
import { rng, smooth } from './noise.js';
import { spoutAt } from './gale.js';
import { shore } from './coast.js';
const TALL = 330;

function spout(scene) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 46, true).translate(0, 0.5, 0), at = { value: new THREE.Vector3() }, dry = { value: 0 }; // dry = hij staat op het land en zuigt zand op
  // soort 0 = de slurf, 1 = losse flarden eromheen, 2 = opgezogen water aan de voet
  const make = (kind) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: kind ? THREE.DoubleSide : THREE.FrontSide, uniforms: { ...U, uAt: at, uDry: dry }, defines: { KIND: kind }, vertexShader: /* glsl */ `uniform vec3 uAt; uniform float uTime; varying vec3 vP,vN; varying vec2 vU;
      void main(){ float h = position.y, y, r;
        #if KIND == 2
        y = h*44.0; r = 40.0-25.0*pow(h,0.45);
        #else
        y = h*${TALL.toFixed(1)}; r = 7.0+12.0*h+85.0*pow(h,3.0)+1.4*sin(h*23.0-uTime*2.1); r *= KIND == 1 ? 1.45 : 1.0;
        #endif
        float k = y/${TALL.toFixed(1)}; vec2 bend = vec2(sin(k*3.1+uTime*0.23)*26.0+sin(k*7.0-uTime*0.5)*6.0, cos(k*2.6+uTime*0.17)*20.0-20.0)*k; // hij kronkelt, de voet blijft staan
        vec3 p = vec3(position.x*r,y,position.z*r); p.xz += bend; p += uAt; vP = p; vN = vec3(position.x,-0.15,position.z); vU = vec2(atan(position.z,position.x)/6.2831853,h); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vP,vN; varying vec2 vU; uniform sampler2D tRock; uniform vec3 uAmb; uniform float uTime,uDry; uniform vec4 uSea; ${HAZE} ${FIRELIGHT}
      void main(){ float a = atan(vN.z,vN.x)/6.2831853, h = vU.y; vec3 v = vP-cameraPosition, V = normalize(v); float ds = length(v), face = abs(dot(normalize(vN),V));
        // schroefdraad van nevel. Hele getallen langs de omtrek, anders zie je een naad; textureLod omdat atan daar springt
        vec2 q = vec2(a*2.0+h*3.0+uTime*0.55, h*2.6-a*2.0-uTime*0.20); float n = textureLod(tRock,q*vec2(1.0,0.5),4.0).b*0.55+textureLod(tRock,q*vec2(2.0,0.5)+vec2(uTime*0.4,0.3),3.0).b*0.30+textureLod(tRock,q*vec2(4.0,0.7)+0.6,2.0).b*0.15, o; n = clamp(0.5+(n-0.5)*1.7,0.0,1.0); vec3 c; float by = 1.0-smoothstep(25.0,110.0,ds); // vlakbij: fijnere draden, en doorzichtiger zodat je erdoorheen rijdt en niet tegen een wand
        if (by > 0.0) n = clamp(n+by*((textureLod(tRock,q*vec2(9.0,2.2)+vec2(uTime*0.9,0.1),1.0).b-0.5)*1.1+(textureLod(tRock,q*vec2(23.0,3.0)-vec2(0.2,uTime*0.5),0.0).b-0.5)*0.6),0.0,1.0);
        #if KIND == 0
        o = smoothstep(0.02,0.42,face)*(0.85+0.4*smoothstep(0.35,0.65,n))*(1.0-smoothstep(0.80,1.0,h)); c = mix(vec3(0.040,0.046,0.048),vec3(0.36,0.37,0.36),smoothstep(0.30,0.72,n+0.14*(1.0-h)))*(0.72+0.45*vN.x*-0.6);
        #elif KIND == 1
        o = smoothstep(0.52,0.78,n)*0.42*smoothstep(0.0,0.5,face)*(1.0-smoothstep(0.75,1.0,h))*smoothstep(0.0,0.06,h); c = vec3(0.15,0.17,0.18);
        #else
        o = smoothstep(0.25+0.50*h,0.80+0.45*h,n)*smoothstep(0.0,0.7,face)*(1.0-h)*0.9*smoothstep(0.0,0.16,h); c = mix(vec3(0.80,0.84,0.85),vec3(0.50,0.43,0.34),uDry);
        #endif
        o *= smoothstep(KIND == 2 ? 3.0 : 6.0,KIND == 2 ? 26.0 : 60.0,ds)*mix(1.0,smoothstep(0.35,0.75,n),by*0.8); if (KIND < 2) o *= smoothstep(0.0,0.03,h); c = c*uAmb*1.25+fireLight(vP,vec3(0.0,1.0,0.0))*0.2; float fog = 1.0-exp(-ds*0.0011); // dunnere nevel dan de rest, zodat hij boven de duinen zichtbaar blijft
        gl_FragColor = vec4(mix(c,hazeColor(V),fog*0.7), clamp(o,0.0,1.0)*(1.0-fog*0.15)*smoothstep(0.25,0.9,uSea.z)); }` })); m.frustumCulled = false; m.renderOrder = 6 + kind; scene.add(m); return m; };
  return { at: at.value, dry, m: [make(1), make(0), make(2)] };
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
  constructor(world, scene, q) { this.world = world; this.spout = spout(scene); this.bits = litter(scene, q.high ? 260 : 130); }
  update() { const W = this.world, [x, z] = spoutAt(W.clock, W.gale), d = shore(x) - z; this.spout.at.set(x, Math.max(-0.5, W.height(x, z) - 0.8), z); this.spout.dry.value = smooth(4, 34, d); for (const m of this.spout.m) m.visible = U.uSea.value.z > 0.25; this.bits.visible = U.uGale.value.z > 0.02; }
}
