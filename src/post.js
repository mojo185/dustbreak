// Filmische nabewerking: HDR, gloed, zonnestralen, bewegingsonscherpte, kleurbewerking, modder en water op de lens.
import * as THREE from 'three';
import { U } from './shading.js';
import { Film, FILM_PARS, filmMain } from './film.js';
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
export class Post {
  // wat er in de shaders vastligt; verandert dit, dan moet er een nieuwe Post komen
  static kind(q) { return [q.msaa, q.blur === 2 || q.ao || q.light].join(); }
  constructor(renderer, q) {
    const FILM = q.blur === 2 || q.ao || q.light; this.made = Post.kind(q); this.k = 1; this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.r = renderer; this.q = q; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    // R11G11B10: HDR in de helft van het geheugen, en dus van de bandbreedte, van een gewoon HDR-beeld
    const small = !!renderer.getContext().getExtension('EXT_color_buffer_float'), ty = small ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, fmt = small ? THREE.RGBFormat : THREE.RGBAFormat; this.lite = q.lite; this.n = q.lite ? 3 : 5; this.sh = q.lite ? 2 : 1; this.fx = 1;
    const o = { type: ty, format: fmt, depthBuffer: false }; this.main = new THREE.WebGLRenderTarget(4, 4, { type: ty, format: fmt, samples: q.msaa }); this.mips = Array.from({ length: this.n }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.ups = Array.from({ length: this.n - 1 }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.ray = new THREE.WebGLRenderTarget(4, 4, o);
    // stof en rook: aparte laag op halve resolutie, met de diepte van het hoofdbeeld. Een kwart van de beeldpunten, dus ruimte voor dikkere wolken.
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.soft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.softScene = new THREE.Scene(); renderer.setClearColor(0x000000, 0);
    this.film = FILM ? new Film(this.main.depthTexture, q.lite) : null;
    const M = (fragmentShader, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fragmentShader, uniforms: Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { value: x }])), depthTest: false, depthWrite: false });
    this.down = M(`uniform sampler2D t,tD; uniform vec2 px; uniform float first; vec3 s(vec2 o){ return min(texture2D(t,v+o*px).rgb,vec3(24.0)); } void main(){ vec3 c=s(vec2(0))*4.0+s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)); c/=8.0; if(first>0.5){ vec4 d=texture2D(tD,v); c=c*(1.0-d.a)+d.rgb; float l=max(c.r,max(c.g,c.b)); c*=smoothstep(0.9,2.6,l); } gl_FragColor=vec4(c,1.0); }`, { t: null, tD: this.soft.texture, px: new THREE.Vector2(), first: 0 });
    this.up = M(`uniform sampler2D t,t2; uniform vec2 px; vec3 s(vec2 o){ return texture2D(t,v+o*px).rgb; } void main(){ vec3 c=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2))+2.0*(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1))))/12.0; gl_FragColor=vec4(c*0.9+texture2D(t2,v).rgb,1.0); }`, { t: null, t2: null, px: new THREE.Vector2() });
    // het beeld voor de spiegelingen in het volgende beeld: halve resolutie, met rook en vuur erin en de afstand in alfa
    this.mir = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.keep = M(`uniform sampler2D t,tD; uniform highp sampler2D tZ; void main(){ vec4 d=texture2D(tD,v); gl_FragColor=vec4(min(texture2D(t,v).rgb,vec3(12.0))*(1.0-d.a)+d.rgb, 0.6000225/(4000.15-(texture2D(tZ,v).r*2.0-1.0)*3999.85)*2000.0); }`, { t: this.main.texture, tD: this.soft.texture, tZ: this.main.depthTexture });
    const RI = q.lite ? 10 : 22, RT = RI + '.0', BI = q.lite ? 4 : 8, FX = q.msaa ? 0 : 1;
    this.rays = M(`uniform sampler2D t; uniform vec2 sun; uniform float amt,seed; void main(){ vec2 d=(sun-v)/${RT}*0.92; vec2 p=v+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); float w=1.0; vec3 c=vec3(0.0); for(int i=0;i<${RI};i++){ vec3 s=texture2D(t,p).rgb; /* vuur geeft geen zonnestralen */ c+=min(s,vec3(3.2))*w*smoothstep(0.10,0.22,s.b/max(s.r,1e-3)); w*=0.94; p+=d; } gl_FragColor=vec4(c*amt/${RT},1.0); }`, { t: null, sun: new THREE.Vector2(), amt: 0, seed: 0 });
    this.out = M(/* glsl */ `uniform sampler2D t,tB,tR,tL,tD; uniform vec2 res,ctr; uniform float expo,time,blur,lens,flash,sat,boost,storm; uniform vec3 smear,uAmb; uniform vec2 src,lpx; uniform float sharp; ${FILM ? FILM_PARS : ''}
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      float lu(vec3 c){ c=min(c,vec3(4.0)); float l=dot(c,vec3(0.3,0.6,0.1)); return l/(1.0+l); }
      // randverzachting in de nabewerking (naar FXAA), in plaats van dure MSAA. Is het 3D-beeld kleiner dan het scherm (sharp > 0), dan worden vlakken met dezelfde metingen meteen verscherpt
      vec3 soft(vec2 p){ vec2 px=1.0/src; vec3 m=texture2D(t,p).rgb, A=texture2D(t,p+vec2(-0.5,-0.5)*px).rgb, B=texture2D(t,p+vec2(0.5,-0.5)*px).rgb, C=texture2D(t,p+vec2(-0.5,0.5)*px).rgb, D=texture2D(t,p+vec2(0.5,0.5)*px).rgb; float a=lu(A), b=lu(B), c=lu(C), d=lu(D), k=lu(m); float lo=min(k,min(min(a,b),min(c,d))), hi=max(k,max(max(a,b),max(c,d))); if(hi-lo<max(0.03,hi*0.12)) return sharp>0.0 ? clamp(m+(m-0.25*(A+B+C+D))*sharp, m*0.7, m*1.4) : m; vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); g=clamp(g/(min(abs(g.x),abs(g.y))+0.03),-5.0,5.0)*px; return 0.5*(min(texture2D(t,p-g*0.167).rgb,vec3(20.0))+min(texture2D(t,p+g*0.167).rgb,vec3(20.0))); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
      void main(){ vec2 uv=v; vec2 as=vec2(res.x/res.y,1.0);
        // spatten op de lens: water breekt het beeld ondersteboven, modder dekt af en vangt licht op de bovenrand
        float mo=0.0, wa=0.0, gl=0.0, th=0.0; if(lens>0.5){ vec4 L=texture2D(tL,v); if(L.r+L.g>0.02){ vec2 e=lpx*1.2; vec2 X=texture2D(tL,v+vec2(e.x,0.0)).rg-texture2D(tL,v-vec2(e.x,0.0)).rg, Y=texture2D(tL,v+vec2(0.0,e.y)).rg-texture2D(tL,v-vec2(0.0,e.y)).rg; vec2 g=vec2(X.g,Y.g), gm=vec2(X.r,Y.r);
          mo=smoothstep(0.06,0.52,L.r); wa=smoothstep(0.06,0.34,L.g)*(1.0-mo); th=min(L.r,1.0); gl=mo>wa?clamp(-gm.y*1.5+gm.x*0.6,-0.4,0.7):-g.y; vec2 o=g*0.34*wa; uv=clamp(uv+o*min(1.0,0.17/max(length(o),1e-4)),0.002,0.998); } }
        vec2 d=(uv-ctr); float rr=length(d*as); float bl=blur*smoothstep(0.22,1.0,rr); vec3 c=vec3(0.0); float j=h(gl_FragCoord.xy*0.7); vec2 ca=d*0.0022*(1.0+boost*2.5)*rr;
        if(bl>0.002){ for(int i=0;i<${BI};i++){ float k=(float(i)+j)/${BI}.0; vec2 p=uv-d*bl*k; c+=min(vec3(texture2D(t,p-ca).r,texture2D(t,p).g,texture2D(t,p+ca).b),vec3(9.0)); } c/=${BI}.0; } else c=${FX ? 'soft(uv)' : 'sharp>0.0 ? soft(uv) : vec3(texture2D(t,uv-ca).r,texture2D(t,uv).g,texture2D(t,uv+ca).b)'};
        ${FILM ? filmMain(q.lite ? 6 : 10) : ''}
        { vec4 dst=texture2D(tD,uv); c=min(c,vec3(40.0))*(1.0-dst.a)+dst.rgb; } { vec2 e=1.5/vec2(textureSize(tR,0)), f=vec2(e.x,-e.y); c+=texture2D(tB,uv).rgb*0.085+(texture2D(tR,uv+e).rgb+texture2D(tR,uv-e).rgb+texture2D(tR,uv+f).rgb+texture2D(tR,uv-f).rgb)*0.25; } /* stralen gladgestreken, anders korrelig */
        if(mo+wa>0.0){ vec3 G=texture2D(tB,v).rgb; c*=1.0-wa*0.30*smoothstep(0.02,0.30,gl); c+=wa*smoothstep(0.10,0.42,-gl)*(uAmb*0.10+G*0.10); c=mix(c,smear*uAmb*(0.60+0.20*th+0.6*gl)*min(1.0,1.0/expo)+c*(1.0-th)*0.22+min(G,vec3(1.5))*0.018,mo*0.93); }
        c*=expo*mix(vec3(1.0),vec3(1.16,0.97,0.74),storm); c*=1.0-0.36*smoothstep(0.45,1.25,length((v-0.5)*vec2(1.25,1.1))*1.5); c+=flash*vec3(1.0,0.7,0.4);
        c=aces(c); float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,sat);
        c=mix(c,c*vec3(0.93,0.99,1.06)+vec3(0.006,0.005,0.007),(1.0-smoothstep(0.0,0.45,l))*0.75); c=mix(c,c*vec3(1.05,1.0,0.91),smoothstep(0.4,0.95,l)); c=mix(c,c*c*(3.0-2.0*c),0.28);
        c=mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(0.0031308,c)); c+=(h(gl_FragCoord.xy)-0.5)*0.028; gl_FragColor=vec4(c,1.0); }`, { t: null, tB: null, tR: null, tL: null, tD: this.soft.texture, expo: 0.8, res: new THREE.Vector2(), ctr: new THREE.Vector2(0.5, 0.45), time: 0, blur: 0, lens: 0, lpx: new THREE.Vector2(), uAmb: U.uAmb.value, flash: 0, sat: 1, boost: 0, storm: 0, smear: new THREE.Color(0.075, 0.042, 0.026), src: new THREE.Vector2(), sharp: 0, ...(FILM && { tA: this.film.aux.texture, tV: this.film.vol.texture, film: new THREE.Vector3() }) });
  }
  look({ lens = [0.075, 0.042, 0.026] }) { this.out.uniforms.smear.value.setRGB(...lens); } // kleur van de spetters op de lens
  // w en h = maat van het canvas, k = deel daarvan waarop het 3D-beeld wordt gerekend; de laatste pas schaalt op
  size(w, h, k = 1) { const W = Math.max(2, w | 0), H = Math.max(2, h | 0); w = Math.max(2, Math.round(W * k)); h = Math.max(2, Math.round(H * k)); this.k = k; { const o = this.out.uniforms; o.res.value.set(W, H); o.src.value.set(w, h); o.sharp.value = k > 0.99 ? 0 : Math.min(1.6, (1 / k - 1) * 2.2 + 0.3); } if (w === this.w && h === this.h && this.q.mirror > 0 === this.mir.width > 2) return; this.w = w; this.h = h; this.main.setSize(w, h); this.film?.size(w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + this.sh)), Math.max(2, h >> (i + this.sh)))); this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + this.sh)), Math.max(2, h >> (i + this.sh)))); this.soft.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.mir.setSize(this.q.mirror ? Math.max(2, w >> 1) : 2, this.q.mirror ? Math.max(2, h >> 1) : 2); this.ray.setSize(Math.max(2, w >> (this.sh + 1)), Math.max(2, h >> (this.sh + 1))); }
  dispose() { if (U.tMir.value === this.mir.texture) U.tMir.value = null; for (const t of [this.mir, this.main, this.soft, this.ray, ...this.mips, ...this.ups]) t.dispose(); this.main.depthTexture.dispose(); this.black.dispose(); this.film?.dispose(); for (const m of [this.keep, this.down, this.up, this.rays, this.out]) m.dispose(); this.quad.geometry.dispose(); }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, camera, sunDir, p) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, camera); /* render wist zelf al; vooraf wissen kost een telefoon een extra ronde door het geheugen, omdat de schaduwkaart er nog tussen komt */ let src = this.main; r.shadowMap.autoUpdate = false;
    if (this.softMat) { const u = this.softMat.uniforms; u.tDepth.value = this.main.depthTexture; u.uRes.value.set(this.soft.width, this.soft.height); } r.setRenderTarget(this.soft); r.render(this.softScene, camera);
    // onder druk (fx < 1) gaan de filmpassen uit
    if (this.film) { const on = this.out.uniforms.film.value; Object.assign(this.film.on, { blur: this.q.blur === 2, ao: this.q.ao, light: this.q.light }); if (this.fx === 1) this.film.render((m, t) => this.pass(m, t), on); else on.set(0, 0, 0); }
    // spiegelbeeld bewaren; onder druk (fx < 1) spiegelt weer alleen de geschilderde lucht
    if (this.q.mirror && this.fx === 1) { this.pass(this.keep, this.mir); U.tMir.value = this.mir.texture; U.uMirVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); U.uMirror.value.set(1, this.lite ? 11 : 17, this.lite ? 1.85 : 1.55, this.q.mirror > 1 ? 1 : 0); } else U.uMirror.value.set(0, 0, 2, 0);
    if (this.q.glow) this.glow(camera, sunDir, src);
    const o = this.out.uniforms, g = this.q.glow; o.t.value = this.main.texture; o.tB.value = g ? this.ups[0].texture : this.black; o.tR.value = g ? this.ray.texture : this.black; Object.keys(p).forEach((k) => (o[k].value = p[k])); this.pass(this.out, null); r.shadowMap.autoUpdate = true;
  }
  // gloed om wat fel is, en stralen vanaf de zon
  glow(camera, sunDir, src) {
    this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.pass(this.down, m); src = m; });
    for (let i = this.n - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.t2.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    const s = sunDir.clone().multiplyScalar(1000).add(camera.position).project(camera), f = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir), u = this.rays.uniforms; u.t.value = this.mips[this.lite ? 1 : 2].texture; u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); u.amt.value = Math.max(0, f - 0.25) * 0.55; if (f > 0.25) { this.pass(this.rays, this.ray); this.rayOn = true; } else if (this.rayOn !== false) { this.pass(this.rays, this.ray); this.rayOn = false; }
  }
}
