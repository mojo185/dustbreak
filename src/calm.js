// Rustig beeld (TAA): elk beeld wordt een fractie van een beeldpunt verschoven getekend en opgeteld bij wat er al stond. Randen worden glad en fijne dingen in de verte,
// zoals takken, hekken en glinsterende rots, flikkeren minder. Wat bewoog wordt eerst teruggezocht op de oude plek: de wereld via de camera, elke wagen via zijn eigen beweging (film.js houdt beide bij).
// Wat daar niet past bij de beeldpunten eromheen, wordt bijgeknipt. Zo blijven er geen schimmen achter.
import * as THREE from 'three';
const CARS = 12, STEPS = 8, NEAR = 170; // NEAR: verder weg telt de eigen beweging van een wagen niet meer
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const SPOTS = Array.from({ length: STEPS }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
export class Calm {
  constructor(depth, film) {
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.a = rt(); this.b = rt(); this.i = 0; this.fresh = true; this.film = film; this.keep = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.m = new THREE.Matrix4();
    const m4 = () => Array.from({ length: CARS }, () => new THREE.Matrix4()), v4 = () => Array.from({ length: CARS }, () => new THREE.Vector4());
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }',
      // R = van dit beeld naar het vorige voor alles wat stilstaat, uitgerekend buiten de shader omdat het daar nauwkeuriger kan. M = naar de maat van een wagen, P = vandaar naar het vorige beeld.
      uniforms: { t: { value: null }, tH: { value: null }, tZ: { value: depth }, tA: { value: film.aux.texture }, tV: { value: film.vol.texture }, px: { value: new THREE.Vector2() }, on: { value: new THREE.Vector2() }, mixIn: { value: 1 }, n: { value: 0 }, R: { value: new THREE.Matrix4() }, M: { value: m4() }, P: { value: m4() }, ext: { value: v4() } },
      fragmentShader: /* glsl */ `varying vec2 v; uniform sampler2D t,tH,tA,tV; uniform highp sampler2D tZ; uniform vec2 px,on; uniform float mixIn; uniform int n; uniform mat4 R,M[${CARS}],P[${CARS}]; uniform vec4 ext[${CARS}];
      vec3 sq(vec3 c){ return c/(1.0+max(c.r,max(c.g,c.b))); } // fel licht samengedrukt, anders wint een enkele glinstering het van alles eromheen
      vec3 un(vec3 c){ return c/max(1.0-max(c.r,max(c.g,c.b)),0.004); }
      vec3 old(vec2 p){ // vloeiend tussen de beeldpunten in, zonder dat het bij elke stap waziger wordt (Catmull-Rom in vijf metingen)
        vec2 s=p/px, c=floor(s-0.5)+0.5, f=s-c, w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f), w=w1+w2, a=(c-1.0)*px, b=(c+w2/w)*px, d=(c+2.0)*px;
        vec4 r=vec4(texture2D(tH,vec2(b.x,a.y)).rgb,1.0)*w.x*w0.y+vec4(texture2D(tH,vec2(a.x,b.y)).rgb,1.0)*w0.x*w.y+vec4(texture2D(tH,b).rgb,1.0)*w.x*w.y+vec4(texture2D(tH,vec2(d.x,b.y)).rgb,1.0)*w3.x*w.y+vec4(texture2D(tH,vec2(b.x,d.y)).rgb,1.0)*w.x*w3.y; return max(r.rgb/r.a,vec3(0.0)); }
      void main(){
        // gemiddelde en spreiding van de beeldpunten eromheen, en welke daarvan het dichtst bij de camera ligt: de rand van een wagen hoort bij de wagen
        vec3 c=vec3(0.0), m=vec3(0.0), s=vec3(0.0); float z=1.0; vec2 q=v;
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 p=v+vec2(x,y)*px; vec3 k=sq(min(texture2D(t,p).rgb,vec3(40.0))); if(x==0&&y==0) c=k; m+=k; s+=k*k; float d=texture2D(tZ,p).r; if(d<z){ z=d; q=p; } } m/=9.0; s=sqrt(max(s/9.0-m*m,vec3(0.0)));
        vec4 h=vec4(vec3(q,z)*2.0-1.0,1.0), o=R*h;
        for(int i=0;i<${CARS};i++){ if(i>=n) break; vec4 l=M[i]*h; vec3 a=l.xyz/l.w; if(abs(a.x)<ext[i].x&&a.y>-ext[i].w&&a.y<ext[i].y&&abs(a.z)<ext[i].z){ o=P[i]*vec4(a,1.0); break; } }
        vec2 from=v+(o.xy/o.w*0.5+0.5-q);
        // hoekschaduw en stoflicht horen er nu al bij, want ook die verspringen mee met het verschoven beeld
        vec3 lo=m-s*1.1, hi=m+s*1.1; c=un(c); lo=un(max(lo,vec3(0.0))); hi=un(min(hi,vec3(0.99)));
        if(on.x>0.5){ vec2 e=px*1.5; float A=texture2D(tA,v).z, A1=texture2D(tA,v+e).z, A2=texture2D(tA,v-e).z, A3=texture2D(tA,v+vec2(e.x,-e.y)).z, A4=texture2D(tA,v+vec2(-e.x,e.y)).z; vec3 w=vec3(0.16,0.09,0.05); c*=mix(vec3(A),vec3(1.0),w); lo*=mix(vec3(min(A,min(min(A1,A2),min(A3,A4)))),vec3(1.0),w); hi*=mix(vec3(max(A,max(max(A1,A2),max(A3,A4)))),vec3(1.0),w); }
        if(on.y>0.5){ vec4 V=texture2D(tV,v); c=c*(1.0-V.a)+V.rgb; lo=lo*(1.0-V.a)+V.rgb; hi=hi*(1.0-V.a)+V.rgb; }
        // wat hard langsschuift telt het nieuwe beeld zwaarder, anders wordt de weg wazig; juist daar zie je geflikker het minst
        c=sq(c); if(mixIn<1.0&&o.w>0.0&&from.x>0.0&&from.y>0.0&&from.x<1.0&&from.y<1.0){ lo=sq(lo); hi=sq(hi); vec3 g=sq(old(from)), mid=(lo+hi)*0.5, half_=(hi-lo)*0.5+1e-4, d=g-mid, e=abs(d/half_); g=mid+d/max(1.0,max(e.x,max(e.y,e.z))); c=mix(g,c,mix(mixIn,0.25,smoothstep(1.0,14.0,length((from-v)/px)))); }
        gl_FragColor=vec4(un(c),1.0); }` });
  }
  get texture() { return this.a.texture; }
  size(w, h) { this.w = w; this.h = h; this.a.setSize(w, h); this.b.setSize(w, h); this.mat.uniforms.px.value.set(1 / w, 1 / h); this.fresh = true; }
  // het beeld een fractie van een beeldpunt verschuiven, en weer terug: de rest van het spel merkt er niets van
  shift(cam) { const [x, y] = SPOTS[(this.i = (this.i + 1) % STEPS)], e = cam.projectionMatrix.elements; this.keep.copy(cam.projectionMatrix); this.inv.copy(cam.projectionMatrixInverse); e[8] += (2 * x) / this.w; e[9] += (2 * y) / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); }
  unshift(cam) { cam.projectionMatrix.copy(this.keep); cam.projectionMatrixInverse.copy(this.inv); }
  // telt het nieuwe beeld bij het vorige op. ao en light = hoekschaduw en stoflicht staan aan
  render(pass, main, ao, light) {
    const F = this.film.u, u = this.mat.uniforms, eye = F.eye.value; let n = 0; u.R.value.multiplyMatrices(F.pVP.value, F.iVP.value);
    for (let i = 0; i < CARS; i++) { const E = F.ext.value[i], N = this.film.now[i].elements; if (E.x < 0 || Math.hypot(N[12] - eye.x, N[13] - eye.y, N[14] - eye.z) > NEAR) continue; u.M.value[n].multiplyMatrices(F.inv.value[i], F.iVP.value); u.P.value[n].multiplyMatrices(F.pVP.value, F.prv.value[i]); u.ext.value[n++].copy(E); }
    u.n.value = n; u.on.value.set(ao ? 1 : 0, light ? 1 : 0); u.mixIn.value = this.fresh || this.film.cut ? 1 : 0.1; this.fresh = false; [this.a, this.b] = [this.b, this.a]; u.t.value = main.texture; u.tH.value = this.b.texture; pass(this.mat, this.a);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.mat.dispose(); }
}
