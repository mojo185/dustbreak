// Model van de filmhelikopter: een afgeleefde machine uit de vorige eeuw. Verschoten lak, een deur in een andere kleur, kaal metaal langs de naden, roet achter de uitlaat en stof op de buik.
// Alles in een vorm en een tekenopdracht; ruiten, naden, klinknagels en slijtage rekent de shader uit. Hoe hij vliegt, staat in heli.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { propMaterial } from './shading.js';
import { box, loft, oval, part, pipe } from './loft.js';

const TAIL = [0.16, 1.12, -6.55]; // as van de staartrotor
// aK: 0 romp, 1 kap en staart, 2 donker staal, 3 uitlaat, 4 lamp, 5 zwaailicht, 6 hoofdrotor, 7 staartrotor, 8 glas van de camera
function shape() {
  const out = [], add = (g) => out.push(g), PAINT = 0xffffff, STEEL = 0x2b2a28;
  add(part(loft([[-2.75, 0.42, 0.28, 0.30], [-2.35, 0.34, 0.44, 0.46], [-1.9, 0.22, 0.66, 0.68], [-1.35, 0.08, 0.86, 0.90], [-0.7, 0.0, 0.96, 1.02], [0, 0, 0.98, 1.04], [0.7, 0, 0.97, 1.03], [1.25, -0.03, 0.91, 0.97], [1.7, -0.11, 0.80, 0.85], [2.1, -0.20, 0.66, 0.68], [2.45, -0.30, 0.48, 0.50], [2.72, -0.37, 0.30, 0.32], [2.86, -0.41, 0.12, 0.14]].map(([z, y, a, b]) => oval(z, y, a, b, 2.7, 28, 0.9))), PAINT, 0));
  // motorkap met luchtinlaat, tandwielkast en twee uitlaten
  add(part(loft([[-2.6, 0.78, 0.16, 0.12], [-2.1, 0.92, 0.32, 0.26], [-1.5, 1.06, 0.44, 0.34], [-0.8, 1.15, 0.49, 0.40], [-0.1, 1.17, 0.48, 0.41], [0.45, 1.12, 0.42, 0.34], [0.8, 1.02, 0.34, 0.24]].map(([z, y, a, b]) => oval(z, y, a, b, 3, 18))), PAINT, 1));
  for (const s of [-1, 1]) { add(box(0.05, 0.26, 0.42, s * 0.455, 1.18, 0.1, 0x0c0b0a, 2)); add(pipe([[s * 0.28, 1.25, -1.25], [s * 0.36, 1.5, -1.45], [s * 0.42, 1.62, -1.85]], 0.13, 0x3a2c24, 3, 10)); add(part(new THREE.CircleGeometry(0.115, 10).rotateX(-0.55).rotateY(Math.PI).translate(s * 0.425, 1.63, -1.86), 0x040303, 2)); }
  // staartboom, kielvlak, stabilo en staartsteun
  add(part(loft([[-2.4, 0.40, 0.30, 0.33], [-3.4, 0.52, 0.235, 0.26], [-4.6, 0.64, 0.185, 0.20], [-5.8, 0.76, 0.14, 0.16], [-6.35, 0.81, 0.10, 0.13]].map(([z, y, a, b]) => oval(z, y, a, b, 2.1, 14))), PAINT, 1));
  const fin = (y0, y1, z0, z1, c0, c1, w = 0.055) => part(loft([0, 1].map((t) => { const y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t, c = c0 + (c1 - c0) * t; return [[0, y, z + c / 2], [w, y, z + c * 0.15], [w * 0.7, y, z - c * 0.3], [0, y, z - c / 2], [-w * 0.7, y, z - c * 0.3], [-w, y, z + c * 0.15]]; })), PAINT, 1); add(fin(0.72, 2.15, -6.0, -6.75, 0.95, 0.55)); add(fin(0.72, 0.02, -5.95, -6.3, 0.8, 0.42));
  for (const s of [-1, 1]) { const g = fin(0, 1.15, 0, -0.06, 0.52, 0.42, 0.035); g.rotateZ(-s * Math.PI / 2).translate(s * 0.14, 0.63, -4.55); add(g); } add(pipe([[0, 0.05, -6.2], [0, -0.28, -6.5], [0, -0.3, -6.85]], 0.028, STEEL, 2, 5));
  // onderstel: gebogen dwarsbuizen en sleeën met een opgewipte neus
  for (const z of [-0.95, 1.05]) add(pipe([[-1.18, -1.72, z], [-1.02, -1.42, z], [-0.5, -0.94, z], [0.5, -0.94, z], [1.02, -1.42, z], [1.18, -1.72, z]], 0.048, 0x3b3833, 2, 6));
  for (const s of [-1, 1]) { add(pipe([[s * 1.18, -1.74, -1.75], [s * 1.18, -1.76, 0], [s * 1.18, -1.75, 1.6], [s * 1.18, -1.62, 2.05], [s * 1.18, -1.38, 2.3]], 0.055, 0x3b3833, 2, 7)); add(box(0.22, 0.03, 0.9, s * 1.14, -1.4, 0.05, 0x46423b, 2)); }
  // rotorkop met stabilisatorstang, en twee brede bladen die wat doorhangen
  add(part(new THREE.CylinderGeometry(0.075, 0.11, 0.85, 9).translate(0, 1.85, 0), 0x55524c, 2)); add(part(new THREE.CylinderGeometry(0.24, 0.27, 0.09, 12).translate(0, 1.68, 0), STEEL, 2)); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; add(pipe([[Math.cos(a) * 0.23, 1.7, Math.sin(a) * 0.23], [Math.cos(a + 0.25) * 0.2, 2.18, Math.sin(a + 0.25) * 0.2]], 0.018, 0x77736a, 2, 4)); }
  add(box(0.95, 0.13, 0.24, 0, 2.28, 0, 0x4a4741, 6)); add(box(0.07, 0.05, 2.7, 0, 2.42, 0, STEEL, 6)); for (const s of [-1, 1]) add(box(0.09, 0.07, 0.24, 0, 2.42, s * 1.35, 0x6a675f, 6));
  for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(4.85, 0.05, 0.38, 8, 1, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i) + 2.43, z = P.getZ(i); P.setXYZ(i, s * (x + 0.45), P.getY(i) * (z > 0 ? 1 : 0.35) + 2.28 - 0.012 * x * x * 0.35 + s * z * 0.10, z); } if (s < 0) { const I = g.index.array; for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; } g.computeVertexNormals(); add(part(g, 0x24231f, 6)); add(box(0.24, 0.056, 0.39, s * 5.15, 2.14, 0, 0xb59a3c, 6)); }
  add(part(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 7).rotateZ(Math.PI / 2).translate(0.09, TAIL[1], TAIL[2]), STEEL, 2)); for (const s of [-1, 1]) { add(box(0.03, 0.82, 0.15, 0.2, TAIL[1] + s * 0.47, TAIL[2], 0x2c2a26, 7)); add(box(0.034, 0.12, 0.152, 0.2, TAIL[1] + s * 0.85, TAIL[2], 0x9c3322, 7)); }
  // camera in een bol onder de neus, landingslicht, zwaailicht, antennes en ruitenwisser
  add(part(new THREE.SphereGeometry(0.25, 14, 10).translate(0, -1.22, 1.72), 0x55544f, 2)); add(box(0.16, 0.24, 0.16, 0, -0.98, 1.72, STEEL, 2)); add(part(new THREE.SphereGeometry(0.12, 10, 8).translate(0, -1.27, 1.9), 0x050607, 8));
  add(part(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 10).rotateX(Math.PI / 2 - 0.5).translate(0.3, -0.93, 1.45), 0xfff1d0, 4)); add(part(new THREE.SphereGeometry(0.075, 8, 6).translate(0, 2.2, -6.78), 0x5a0f08, 5)); add(part(new THREE.SphereGeometry(0.07, 8, 6).translate(0, -0.97, -0.3), 0x5a0f08, 5));
  add(pipe([[0, 1.0, 1.0], [0, 1.42, 0.82]], 0.012, STEEL, 2, 4)); add(pipe([[0.2, 0.9, -3.0], [0.34, 1.05, -4.0], [0.2, 0.86, -5.2]], 0.008, STEEL, 2, 3)); for (const s of [-1, 1]) add(pipe([[s * 0.12, 0.05, 2.2], [s * 0.34, 0.42, 1.83]], 0.014, 0x0c0b0a, 2, 4));
  return mergeGeometries(out);
}
const LOOK = /* glsl */ `
  float k = floor(vK+0.5), dist = length(vWP-cameraPosition), fineK = 1.0-smoothstep(30.0,75.0,dist), glass = 0.0, line = 0.0, gloss = 0.10; vec3 p = vLP, c = diffuseColor.rgb; float sx = abs(p.x), eh = fwidth(p.y)+fwidth(p.z)+0.002; vec2 bu = abs(normalize(vWN).y) > 0.8 ? p.xz : p.zy;
  float r1 = texture2D(tRock,bu*0.11+0.2).b, r2 = texture2D(tRock,bu*0.42+0.6).b, r3 = texture2D(tCliff,p.zy*vec2(0.9,0.14)).b, fine = texture2D(tRock,bu*1.7).b;
  if (k < 1.5) {
    c = mix(vec3(0.150,0.152,0.098),vec3(0.225,0.220,0.155),r1); // verschoten olijfgroen
    c = mix(c,vec3(0.50,0.46,0.37)*(0.85+0.3*r2),smoothstep(-eh,eh,0.13-abs(p.y+0.34-0.16*max(0.0,-p.z-0.4)-0.10*max(0.0,p.z-0.8)))*step(-5.2,p.z)); // vuilwitte band
    if (k > 0.5) c = mix(c,vec3(0.47,0.25,0.10)*(0.8+0.4*r2),smoothstep(-eh,eh,0.34-abs(p.z+5.25))*step(0.3,p.y)*(1.0-step(1.2,p.y))); // oude oranje ring om de staart
  }
  if (k < 0.5) {
    vec2 q = p.zy; 
    float front = bx(q-vec2(0.98,0.0),vec2(0.44,0.78),0.14), back = bx(q-vec2(-0.14,0.0),vec2(0.56,0.78),0.12), side = smoothstep(0.50,0.56,sx);
    c = mix(c,vec3(0.36,0.33,0.27)*(0.85+0.3*r1),smoothstep(eh,-eh,front)*side*step(0.0,p.x)); // vervangen deur, nooit overgespoten
    line = max(line,smoothstep(0.016+eh,0.006,abs(front))*side); line = max(line,smoothstep(0.016+eh,0.006,abs(back))*side);
    for (int i=0;i<3;i++) line = max(line,smoothstep(0.012+eh,0.004,abs(p.z+1.05+0.52*float(i))));
    float w1 = bx(q-vec2(0.98,0.36),vec2(0.34,0.32),0.12), w2 = bx(q-vec2(-0.14,0.36),vec2(0.44,0.32),0.10), ws = max(max(1.46-p.z-0.18*p.y,-0.10-p.y+0.16*(p.z-1.5)),p.y-0.78), ch = max(max(2.02-p.z,p.y+0.42),0.14-sx);
    float win = min(mix(9.0,min(w1,w2),side),max(min(ws,ch),0.035-sx)); glass = smoothstep(eh,-eh,win); line = max(line,smoothstep(0.045+eh,0.03,abs(win-0.03))*0.9);
    if (p.x < 0.0) { float hole = smoothstep(eh,-eh,back+0.03)*side; glass *= 1.0-hole; c = mix(c,mix(vec3(0.030,0.027,0.022),vec3(0.085,0.060,0.038),smoothstep(-0.25,-0.32,p.y)*step(-0.5,p.z)),hole); line *= 1.0-hole; k = hole > 0.5 ? 9.0 : k; } // schuifdeur eruit voor de cameraman
  }
  if (k < 1.5) {
    if (k > 0.5) for (int i=0;i<4;i++) line = max(line,smoothstep(0.010+eh,0.003,abs(p.z+2.95+0.85*float(i)))*0.8);
    vec2 rv = fract(vec2(p.z,p.y)*9.0)-0.5; float riv = smoothstep(0.16,0.08,length(rv))*fineK, near = smoothstep(0.10,0.02,min(abs(fract(p.z*1.92+0.02)-0.5)*0.52,abs(p.y+0.86)));
    float edge = max(line,0.55*near), chip = smoothstep(0.69-0.23*edge,0.74-0.23*edge,r2*0.55+fine*0.35+r1*0.18), bare = smoothstep(0.77-0.22*edge,0.81-0.22*edge,r2*0.55+fine*0.35+r1*0.18);
    c = mix(c,vec3(0.25,0.235,0.10),chip*0.75*(1.0-glass)); c = mix(c,vec3(0.34,0.335,0.32)*(0.7+0.6*fine),bare*(1.0-glass)); gloss = mix(gloss,0.35,bare); // primer en kaal aluminium
    c *= 1.0-0.28*riv*near; c *= 1.0-0.72*line; c *= 0.80+0.36*r1;
    float soot = smoothstep(-1.0,-2.2,p.z)*smoothstep(0.15,0.95,p.y+0.10*min(0.0,p.z+2.5)*-0.6+0.25*r3)*(1.0-0.55*smoothstep(-3.0,-6.0,p.z)); c = mix(c,vec3(0.022,0.020,0.018),soot*(0.55+0.4*r2)*(1.0-glass));
    float oil = smoothstep(0.50,0.72,r3)*smoothstep(0.95,0.55,p.y)*smoothstep(-0.35,0.5,p.y)*smoothstep(0.6,-0.2,p.z); c = mix(c,vec3(0.035,0.026,0.018),oil*0.65*(1.0-glass)); // olie die uit de kap langs de flank liep
    float dirt = smoothstep(-0.15,-0.95,p.y+(r2-0.5)*0.6); c = mix(c,vec3(0.30,0.215,0.145)*uDust*(0.7+0.5*fine),dirt*0.62*(1.0-0.6*glass));
  } else if (k < 3.5) { c *= 0.7+0.6*r2; c = mix(c,vec3(0.20,0.085,0.035),smoothstep(0.52,0.66,r2*0.6+fine*0.4)*(k > 2.5 ? 0.8 : 0.5)); gloss = 0.07; }
  vec3 V = normalize(cameraPosition-vWP); float fr = pow(1.0-max(dot(newN,V),0.0),4.0), sun = max(dot(reflect(-V,newN),uSun),0.0); if (glass > 0.0) { c = mix(c,vec3(0.018,0.022,0.024)+vec3(0.05,0.045,0.035)*smoothstep(0.45,0.75,r1),glass); gloss = mix(gloss,0.34,glass); }
  diffuseColor.rgb = c; bake = vec4(1.0,1.0,0.0,1.0); extra = hazeColor(reflect(-V,newN))*gloss*(0.30+2.0*fr)+vec3(1.0,0.72,0.45)*uSunC*(pow(sun,26.0)*gloss*2.2+pow(sun,240.0)*glass*3.0);
  if (k > 3.5 && k < 4.5) extra = vec3(1.6,1.35,0.95)*(0.35+uNight); if (k > 4.5 && k < 5.5) extra = vec3(3.0,0.14,0.04)*pow(max(0.0,sin(uTime*5.2)),14.0)*(0.6+uNight);`;

export function chopper(scene) {
  const g = shape(), spin = `if (aK > 5.5 && aK < 7.5) { float w = uTime*(aK < 6.5 ? 31.0 : 47.0), ca = cos(w), sa = sin(w); if (aK < 6.5) { transformed.xz = mat2(ca,-sa,sa,ca)*transformed.xz; objectNormal.xz = mat2(ca,-sa,sa,ca)*objectNormal.xz; } else transformed.yz = vec2(${TAIL[1]},${TAIL[2]})+mat2(ca,-sa,sa,ca)*(transformed.yz-vec2(${TAIL[1]},${TAIL[2]})); }`;
  const body = new THREE.Mesh(g, propMaterial({ vertexColors: true }, { key: 'heli2', vpars: 'attribute float aK;', vary: 'varying float vK;', vert: `vK = aK; ${spin}`, pars: 'float bx(vec2 p, vec2 b, float r){ vec2 d = abs(p)-b+r; return length(max(d,0.0))+min(max(d.x,d.y),0.0)-r; }', color: LOOK }));
  const blur = new THREE.MeshBasicMaterial({ color: 0x1a1714, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), disc = new THREE.Mesh(new THREE.RingGeometry(0.5, 5.25, 30).rotateX(-Math.PI / 2).translate(0, 2.24, 0), blur), small = new THREE.Mesh(new THREE.CircleGeometry(0.92, 18).rotateY(Math.PI / 2).translate(0.2, TAIL[1], TAIL[2]), blur);
  disc.renderOrder = small.renderOrder = 12; const o = new THREE.Group(); o.add(body, disc, small); o.rotation.order = 'YXZ'; scene.add(o); return o;
}
