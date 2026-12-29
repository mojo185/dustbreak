// Echte luchtverstrooiing: zonlicht dat op weg naar het oog op luchtdeeltjes botst (Rayleigh, blauw), op fijne nevel (Mie, wit en naar de zon toe) en door ozon gedempt wordt.
// De berg ligt op vier kilometer hoogte, dus boven je is minder lucht en is de hemel dieper blauw. Eenmaal per baan uitgerekend: in de shader voor de hemel (airS),
// en hier in JavaScript voor de nevel (airHaze), die daarna met vier kleuren na te doen is. Zo past alles wat in de verte ligt precies bij de lucht erachter.
const ALT = 4200, RG = 6360000, RT = 6440000, RAY = [5.802e-6, 13.558e-6, 33.1e-6], MIE = 3.996e-6, MIA = 4.4e-6, OZ = [0.65e-6, 1.881e-6, 0.085e-6], SQUASH = 0.72, G = 0.76;
// Bij zonsondergang staat de zon voor de schaduwen nog vrij hoog; voor de kleur van de lucht rekenen we haar lager
const MORE = [0.030, 0.038, 0.066], POWER = { dag: [21, 21, 21], avond: [46, 25, 42] }; // belichting per kleur; 's avonds met extra rood en blauw, voor het licht dat meer dan eens botst
export const AIRSUN = { dag: 0.36, avond: 0.018 };
const airSun = (sun, light) => { const y = AIRSUN[light], l = Math.hypot(sun[0], sun[2]), k = Math.sqrt(1 - y * y) / l; return [sun[0] * k, y, sun[2] * k]; };
const top = (r, mu, R) => { const d = r * r * (mu * mu - 1) + R * R; return -r * mu + Math.sqrt(Math.max(d, 0)); };
const dens = (h) => [Math.exp(-h / 8000), Math.exp(-h / 1200), Math.max(0, 1 - Math.abs(h - 25000) / 15000)];
const thick = (r, mu) => { const L = top(r, mu, RT), n = 16, o = [0, 0, 0]; for (let i = 0; i < n; i++) { const a = (i / n) ** 2 * L, b = ((i + 1) / n) ** 2 * L, t = (a + b) / 2, d = dens(Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG); for (let c = 0; c < 3; c++) o[c] += d[c] * (b - a); } return o; };
const ext = (o) => RAY.map((b, c) => b * o[0] + (MIE + MIA) * o[1] + OZ[c] * o[2]);
// Hoeveel licht er uit richting d komt. sun = waar de zon te zien is, low = waar ze voor de kleur staat
export function radiance(d, sun, low, E = POWER.dag) {
  const r0 = RG + ALT, dy = Math.max(d[1], 0.001), L = top(r0, dy, RT), n = 28, out = [0, 0, 0], sum = [0, 0, 0], s = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], pr = 0.0597 * (1 + s * s), pm = 0.1194 * (1 - G * G) * (1 + s * s) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * s, 1.5));
  for (let i = 0; i < n; i++) {
    const a = (i / n) ** 2 * L, b = ((i + 1) / n) ** 2 * L, t = (a + b) / 2, r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * dy), q = dens(r - RG), mu = (r0 * low[1] + t * (d[0] * low[0] + dy * low[1] + d[2] * low[2])) / r, S = ext(thick(r, mu)), step = b - a;
    for (let c = 0; c < 3; c++) { sum[c] += q[c] * step * 0.5; } const V = ext(sum);
    for (let c = 0; c < 3; c++) { const T = Math.exp(-S[c] - V[c]); out[c] += T * step * (RAY[c] * q[0] * (pr + MORE[c]) + MIE * q[1] * (pm + MORE[c])); sum[c] += q[c] * step * 0.5; } // MORE: licht dat van het wolkendek terugkaatst en nog eens botst
  }
  return out.map((v, c) => { v *= E[c]; return v / (1 + v * SQUASH); });
}
// Nevel als vier kleuren (naar de zon toe, van de zon af, brede en smalle gloed), zo gekozen dat hazeColor vlak boven de horizon hetzelfde geeft als de lucht: kleinste kwadraten over een rondje
export function airHaze(sun, light) {
  const low = airSun(sun, light), fl = Math.hypot(sun[0], sun[2]), A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]), B = [0, 1, 2, 3].map(() => [0, 0, 0]);
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, y = 0.012, d = [Math.cos(a), y, Math.sin(a)], s = Math.max(0, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2]), w = Math.min(1, Math.max(0, -(d[0] * sun[0] + d[2] * sun[2]) / fl * 0.6 + 0.35)), f = [1 - w, w, s ** 4, s ** 32], c = radiance(d, sun, low, POWER[light]); for (let p = 0; p < 4; p++) { for (let q = 0; q < 4; q++) A[p][q] += f[p] * f[q]; for (let k = 0; k < 3; k++) B[p][k] += f[p] * c[k]; } }
  for (let p = 0; p < 4; p++) A[p][p] += 1e-4;
  for (let p = 0; p < 4; p++) for (let r = 0; r < 4; r++) if (r !== p) { const f = A[r][p] / A[p][p]; for (let q = 0; q < 4; q++) A[r][q] -= f * A[p][q]; for (let k = 0; k < 3; k++) B[r][k] -= f * B[p][k]; }
  return B.map((b, p) => b.map((v) => Math.max(p < 2 ? 0.01 : 0, v / A[p][p])));
}
export const lowSun = (sun, light) => (AIRSUN[light] ? [...airSun(sun, light), ...POWER[light]] : null);
const v3 = (a) => `vec3(${a.map((x) => x.toExponential(4)).join(',')})`;
// Dezelfde som in de shader, met fijnere stappen en ijle windveren erbij. uLow = zon voor de kleur, uPow = belichting
export const AIR = /* glsl */ `
uniform vec3 uLow,uPow;
float airTop(float r, float mu){ return -r*mu+sqrt(max(r*r*(mu*mu-1.0)+${(RT / 1000).toFixed(1)}*${(RT / 1000).toFixed(1)},0.0)); } // in kilometers
vec3 airD(float h){ return vec3(exp(-h/8.0),exp(-h/1.2),max(0.0,1.0-abs(h-25.0)/15.0)); }
vec3 airE(vec3 o){ return (${v3(RAY)}*o.x+vec3(${(MIE + MIA).toExponential(4)})*o.y+${v3(OZ)}*o.z)*1000.0; }
float airH(float t, float mu){ const float r = ${((RG + ALT) / 1000).toFixed(1)}; return ${(ALT / 1000).toFixed(2)}+t*mu+t*t*(1.0-mu*mu)/(2.0*r); } // hoogte langs een straal, nauwkeurig met kleine getallen
vec3 airS(vec3 d, float disc){
  float y = max(d.y,0.001), s = dot(d,uSun), r0 = ${((RG + ALT) / 1000).toFixed(1)}, L = airTop(r0,y); vec3 more = ${v3(MORE)}, sum = vec3(0.0), o = vec3(0.0), dd = vec3(d.x,y,d.z);
  float pr = 0.0597*(1.0+s*s), pm = ${(0.1194 * (1 - G * G) / (2 + G * G)).toFixed(6)}*(1.0+s*s)/pow(${(1 + G * G).toFixed(4)}-${(2 * G).toFixed(3)}*s,1.5);
  for (int i=0;i<40;i++){ float a = float(i)/40.0, b = float(i+1)/40.0; a *= a*L; b *= b*L; float t = (a+b)*0.5, st = b-a, h = airH(t,y), r = ${(RG / 1000).toFixed(1)}+h, mu = (r0*uLow.y+t*dot(dd,uLow))/r; vec3 q = airD(h), S = vec3(0.0); float M = airTop(r,mu);
    for (int j=0;j<16;j++){ float e = float(j)/16.0, f = float(j+1)/16.0; e *= e*M; f *= f*M; float u = (e+f)*0.5; S += airD(h+u*mu+u*u*(1.0-mu*mu)/(2.0*r))*(f-e); }
    sum += q*st*0.5; vec3 T = exp(-airE(S)-airE(sum)); o += T*st*1000.0*(${v3(RAY)}*q.x*(pr+more)+${MIE.toExponential(4)}*q.y*(pm+more)); sum += q*st*0.5; }
  o *= uPow; o = o/(1.0+o*${SQUASH.toFixed(2)});
  vec3 sunT = exp(-airE(vec3(1.0,0.12,1.0)*vec3(${(8 * Math.exp(-ALT / 8000)).toFixed(3)},0.04,15.0)/max(uLow.y+0.06,0.08))); o += sunT*(pow(max(s,0.0),90.0)*0.5+pow(max(s,0.0),900.0)*1.4); // gloed vlak om de zon
  vec2 uv = d.xz/(y+0.14); float w = fb(uv*0.42+vec2(3.1,7.7)), ci = fb(vec2(uv.x*0.42+w*1.7,uv.y*1.9+w)*0.9), cl = smoothstep(0.50,0.86,ci*0.62+w*0.45)*smoothstep(0.05,0.30,y);
  return mix(o, (sunT*(0.85+1.2*pow(max(s,0.0),5.0))+vec3(0.10,0.14,0.20)), cl*0.42); }`;
