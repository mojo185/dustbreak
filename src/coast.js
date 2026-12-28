// De zee als gegevens: waar de kustlijn ligt, hoe het strand afloopt en hoe hoog het water nu staat. Geen three.js, zodat Node dit ook kan testen.
// Alles volgt uit de klok van de race (world.clock), dus iedereen in een kamer ziet en voelt dezelfde golven. De shaders rekenen met dezelfde formules (SURF): wijzig ze altijd samen.
import { clamp, lerp, smooth, vnoise } from './noise.js';

export const PERIOD = 8, GAP = 46, UP = 0.27, RUN = 0.62; // seconden tussen twee golven, meters tussen twee kammen, deel van de tijd dat het water oploopt, hoogte tot waar een gewone golf oploopt
export const HEIGHTS = [1, 0.62, 0.84, 1.18, 0.7]; // niet elke golf komt even ver

// Kustlijn: z van de waterlijn bij stilstaand water. De zee ligt aan de kant van de grotere z.
export const shore = (x) => 346 + 13 * Math.sin(x * 0.0085 + 0.6) + 5 * Math.sin(x * 0.021 + 2) + Math.min(700, x * x * 0.00006);
// Hoogte van strand en zeebodem op d meter landinwaarts (kleiner dan 0 = in zee)
export const beach = (d) => (d > 0 ? Math.min(d, 40) * 0.042 + Math.max(0, d - 40) * 0.055 : d > -30 ? d * 0.042 : Math.max(-9, -1.26 + (d + 30) * 0.075));
// Aandeel van het strand in de hoogtekaart: 1 op het strand, 0 in de duinen erachter
export const onBeach = (d) => smooth(78, 52, d);
const warp = (x) => 0.34 * Math.sin(x * 0.011) + 0.17 * Math.sin(x * 0.027 + 1.3); // golven komen niet overal tegelijk aan
const size = (n) => HEIGHTS[((n % 5) + 5) % 5];
// In een orkaan lopen de golven hoger het strand op: de helft van de baan aan de zeekant staat dan telkens blank. In de shaders is dit uSea.w
export const surge = (gale) => 1 + 0.6 * smooth(0.1, 1, gale || 0);
// Hoogte van het wateroppervlak op plek x, d meter landinwaarts, op tijdstip t. high = zie surge
export function level(x, d, t, high = 1) {
  const f = t / PERIOD + warp(x), n = Math.floor(f), p = f - n, run = size(n) * RUN * high * (p < UP ? smooth(0, UP, p) : 1 - smooth(UP, 1, p)) - 0.03;
  const s = -d; if (s <= 0) return run;
  const g = f + s / GAP, m = Math.round(g), u = g - m, a = 0.95 * smooth(1, 22, s) * smooth(210, 60, s) * (0.45 + 0.55 * size(m)) * smooth(130, 34, s) + 0.10 * smooth(1, 40, s);
  return run * smooth(26, 0, s) + a * Math.exp(-u * u * (u < 0 ? 420 : 60)) - a * 0.16;
}
export class Coast {
  constructor() { this.shore = shore; }
  d(x, z) { return shore(x) - z; }
  ground(x, z) { const d = this.d(x, z); return beach(d) + (vnoise(x * 0.045 + 3, z * 0.045) - 0.5) * 0.26 * smooth(-40, 0, d) + (vnoise(x * 0.016, z * 0.05 + 8) - 0.5) * 0.8 * smooth(-4, -40, d); }
  part(x, z) { return onBeach(this.d(x, z)); }
  water(x, z, t, gale = 0) { const d = this.d(x, z); return d > 42 ? -99 : level(x, d, t, surge(gale)); }
}

const f = (v) => { const s = String(+v.toFixed(6)); return s.includes('.') ? s : s + '.0'; };
// Dezelfde kust voor de shaders. uSea.x = de klok, uSea.y = 1: alle details, uSea.w = hoeveel hoger de golven oplopen
export const SURF = /* glsl */ `
uniform vec4 uSea;
float shoreZ(float x){ return 346.0+13.0*sin(x*0.0085+0.6)+5.0*sin(x*0.021+2.0)+min(700.0,x*x*0.00006); }
float beachY(float d){ return d > 0.0 ? min(d,40.0)*0.042+max(0.0,d-40.0)*0.055 : d > -30.0 ? d*0.042 : max(-9.0,-1.26+(d+30.0)*0.075); }
float waveSize(float n){ float k = mod(n,5.0); return k < 0.5 ? ${f(HEIGHTS[0])} : k < 1.5 ? ${f(HEIGHTS[1])} : k < 2.5 ? ${f(HEIGHTS[2])} : k < 3.5 ? ${f(HEIGHTS[3])} : ${f(HEIGHTS[4])}; }
float waveAt(float x){ return uSea.x/${f(PERIOD)}+0.34*sin(x*0.011)+0.17*sin(x*0.027+1.3); }
float runUp(float f){ float n = floor(f), p = f-n; return waveSize(n)*${f(RUN)}*uSea.w*(p < ${f(UP)} ? smoothstep(0.0,${f(UP)},p) : 1.0-smoothstep(${f(UP)},1.0,p))-0.03; }
float waveTall(float s, float m){ return 0.95*smoothstep(1.0,22.0,s)*(1.0-smoothstep(60.0,210.0,s))*(0.45+0.55*waveSize(m))*(1.0-smoothstep(34.0,130.0,s))+0.10*smoothstep(1.0,40.0,s); }
float seaLevel(float x, float d){ float f = waveAt(x), run = runUp(f), s = -d; if (s <= 0.0) return run;
  float g = f+s/${f(GAP)}, m = floor(g+0.5), u = g-m, a = waveTall(s,m); return run*(1.0-smoothstep(0.0,26.0,s))+a*exp(-u*u*(u < 0.0 ? 420.0 : 60.0))-a*0.16; }`;
