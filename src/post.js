// Filmische nabewerking: HDR, gloed, zonnestralen, bewegingsonscherpte, kleurbewerking, modder op de lens.
import * as THREE from 'three';
import { Film, FILM_PARS, filmMain } from './film.js';
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    // R11G11B10: HDR in de helft van het geheugen, en dus van de bandbreedte, van een gewoon HDR-beeld
    const small = !!renderer.getContext().getExtension('EXT_color_buffer_float'), ty = small ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, fmt = small ? THREE.RGBFormat : THREE.RGBAFormat; this.lite = q.lite; this.n = q.lite ? 3 : 5; this.sh = q.lite ? 2 : 1; this.fx = 1;
    const o = { type: ty, format: fmt, depthBuffer: false }; this.main = new THREE.WebGLRenderTarget(4, 4, { type: ty, format: fmt, samples: q.msaa }); this.mips = Array.from({ length: this.n }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.ups = Array.from({ length: this.n - 1 }, () => new THREE.WebGLRenderTarget(4, 4, o)); this.ray = new THREE.WebGLRenderTarget(4, 4, o);
    // stof en rook: aparte laag op halve resolutie, met de diepte van het hoofdbeeld. Een kwart van de beeldpunten, dus ruimte voor dikkere wolken.
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.soft = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.softScene = new THREE.Scene(); renderer.setClearColor(0x000000, 0);
    this.film = q.film ? new Film(this.main.depthTexture, q.lite) : null;
    const M = (fragmentShader, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 v;\n' + fragmentShader, uniforms: Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { value: x }])), depthTest: false, depthWrite: false });
    this.down = M(`uniform sampler2D t,tD; uniform vec2 px; uniform float first; vec3 s(vec2 o){ return min(texture2D(t,v+o*px).rgb,vec3(24.0)); } void main(){ vec3 c=s(vec2(0))*4.0+s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1)); c/=8.0; if(first>0.5){ vec4 d=texture2D(tD,v); c=c*(1.0-d.a)+d.rgb; float l=max(c.r,max(c.g,c.b)); c*=smoothstep(0.9,2.6,l); } gl_FragColor=vec4(c,1.0); }`, { t: null, tD: this.soft.texture, px: new THREE.Vector2(), first: 0 });
    this.up = M(`uniform sampler2D t,t2; uniform vec2 px; vec3 s(vec2 o){ return texture2D(t,v+o*px).rgb; } void main(){ vec3 c=(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2))+2.0*(s(vec2(1,1))+s(vec2(-1,1))+s(vec2(1,-1))+s(vec2(-1,-1))))/12.0; gl_FragColor=vec4(c*0.9+texture2D(t2,v).rgb,1.0); }`, { t: null, t2: null, px: new THREE.Vector2() });
    const RI = q.lite ? 10 : 22, RT = RI + '.0', BI = q.lite ? 4 : 8, FX = q.msaa ? 0 : 1;
    this.rays = M(`uniform sampler2D t; uniform vec2 sun; uniform float amt,seed; void main(){ vec2 d=(sun-v)/${RT}*0.92; vec2 p=v+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); float w=1.0; vec3 c=vec3(0.0); for(int i=0;i<${RI};i++){ c+=min(texture2D(t,p).rgb,vec3(3.2))*w; w*=0.94; p+=d; } gl_FragColor=vec4(c*amt/${RT},1.0); }`, { t: null, sun: new THREE.Vector2(), amt: 0, seed: 0 });
    this.out = M(/* glsl */ `uniform sampler2D t,tB,tR,tN,tD; uniform vec2 res,ctr; uniform vec3 smear; uniform float expo,time,blur,mud,flash,sat,boost,storm; ${q.film ? FILM_PARS : ''}
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      float lu(vec3 c){ c=min(c,vec3(4.0)); float l=dot(c,vec3(0.3,0.6,0.1)); return l/(1.0+l); }
      // randverzachting in de nabewerking (naar FXAA), in plaats van dure MSAA
      vec3 soft(vec2 p){ vec2 px=1.0/res; vec3 m=texture2D(t,p).rgb; float a=lu(texture2D(t,p+vec2(-0.5,-0.5)*px).rgb), b=lu(texture2D(t,p+vec2(0.5,-0.5)*px).rgb), c=lu(texture2D(t,p+vec2(-0.5,0.5)*px).rgb), d=lu(texture2D(t,p+vec2(0.5,0.5)*px).rgb), k=lu(m); float lo=min(k,min(min(a,b),min(c,d))), hi=max(k,max(max(a,b),max(c,d))); if(hi-lo<max(0.03,hi*0.12)) return m; vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); g=clamp(g/(min(abs(g.x),abs(g.y))+0.03),-5.0,5.0)*px; return 0.5*(min(texture2D(t,p-g*0.167).rgb,vec3(20.0))+min(texture2D(t,p+g*0.167).rgb,vec3(20.0))); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
      void main(){ vec2 uv=v; vec2 as=vec2(res.x/res.y,1.0);
        vec4 md=vec4(0.0); if(mud>0.01){ vec2 q=uv*as*0.62; vec4 a=texture2D(tN,q*0.55+floor(mud*0.0)); float cell=texture2D(tN,q*0.23+0.31).b; float dr=smoothstep(1.02-mud*0.55,1.10-mud*0.55,a.b*0.62+cell*0.62); md=vec4(a.rg-0.5,dr,a.b); uv+=md.xy*dr*0.10; }
        vec2 d=(uv-ctr); float rr=length(d*as); float bl=blur*smoothstep(0.22,1.0,rr); vec3 c=vec3(0.0); float j=h(gl_FragCoord.xy*0.7); vec2 ca=d*0.0022*(1.0+boost*2.5)*rr;
        if(bl>0.002){ for(int i=0;i<${BI};i++){ float k=(float(i)+j)/${BI}.0; vec2 p=uv-d*bl*k; c+=min(vec3(texture2D(t,p-ca).r,texture2D(t,p).g,texture2D(t,p+ca).b),vec3(9.0)); } c/=${BI}.0; } else c=${FX ? 'soft(uv)' : 'vec3(texture2D(t,uv-ca).r,texture2D(t,uv).g,texture2D(t,uv+ca).b)'};
        ${q.film ? filmMain(q.lite ? 6 : 10) : ''}
        { vec4 dst=texture2D(tD,uv); c=min(c,vec3(40.0))*(1.0-dst.a)+dst.rgb; } c+=texture2D(tB,uv).rgb*0.085+texture2D(tR,uv).rgb;
        c=mix(c,smear*(0.6+md.w)+texture2D(tB,uv).rgb*0.05,md.z*0.88);
        c*=expo*mix(vec3(1.0),vec3(1.16,0.97,0.74),storm); c*=1.0-0.36*smoothstep(0.45,1.25,length((v-0.5)*vec2(1.25,1.1))*1.5); c+=flash*vec3(1.0,0.7,0.4);
        c=aces(c); float l=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(l),c,sat);
        c=mix(c,c*vec3(0.93,0.99,1.06)+vec3(0.006,0.005,0.007),(1.0-smoothstep(0.0,0.45,l))*0.75); c=mix(c,c*vec3(1.05,1.0,0.91),smoothstep(0.4,0.95,l)); c=mix(c,c*c*(3.0-2.0*c),0.28);
        c=mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(0.0031308,c)); c+=(h(gl_FragCoord.xy)-0.5)*0.028; gl_FragColor=vec4(c,1.0); }`, { t: null, tB: null, tR: null, tN: null, tD: this.soft.texture, expo: 0.8, res: new THREE.Vector2(), ctr: new THREE.Vector2(0.5, 0.45), time: 0, blur: 0, mud: 0, flash: 0, sat: 1, boost: 0, storm: 0, smear: new THREE.Color(0.075, 0.042, 0.026), ...(q.film && { tA: this.film.aux.texture, tV: this.film.vol.texture, film: new THREE.Vector3() }) });
  }
  look({ lens = [0.075, 0.042, 0.026] }) { this.out.uniforms.smear.value.setRGB(...lens); } // kleur van de spetters op de lens
  size(w, h) { w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.main.setSize(w, h); this.film?.size(w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + this.sh)), Math.max(2, h >> (i + this.sh)))); this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + this.sh)), Math.max(2, h >> (i + this.sh)))); this.soft.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); this.ray.setSize(Math.max(2, w >> (this.sh + 1)), Math.max(2, h >> (this.sh + 1))); this.out.uniforms.res.value.set(w, h); }
  pass(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, camera, sunDir, p) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, camera); let src = this.main; r.shadowMap.autoUpdate = false;
    if (this.softMat) { const u = this.softMat.uniforms; u.tDepth.value = this.main.depthTexture; u.uRes.value.set(this.soft.width, this.soft.height); } r.setRenderTarget(this.soft); r.render(this.softScene, camera);
    // onder druk (fx < 1) gaan de filmpassen uit
    if (this.film) { const on = this.out.uniforms.film.value; if (this.fx === 1) this.film.render((m, t) => this.pass(m, t), on); else on.set(0, 0, 0); }
    this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.pass(this.down, m); src = m; });
    for (let i = this.n - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = src.texture; u.t2.value = this.mips[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this.pass(this.up, this.ups[i]); src = this.ups[i]; }
    const s = sunDir.clone().multiplyScalar(1000).add(camera.position).project(camera), f = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir), u = this.rays.uniforms; u.t.value = this.mips[this.lite ? 0 : 1].texture; u.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); u.amt.value = Math.max(0, f - 0.25) * 0.55; if (f > 0.25) { this.pass(this.rays, this.ray); this.rayOn = true; } else if (this.rayOn !== false) { this.pass(this.rays, this.ray); this.rayOn = false; }
    const o = this.out.uniforms; o.t.value = this.main.texture; o.tB.value = this.ups[0].texture; o.tR.value = this.ray.texture; Object.keys(p).forEach((k) => (o[k].value = p[k])); this.pass(this.out, null); r.shadowMap.autoUpdate = true;
  }
}
