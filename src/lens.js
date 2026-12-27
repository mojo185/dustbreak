// Tekent de spatten uit drops.js als een klein hoogtekaartje: rood = modder, groen = water. Druppels die elkaar raken vloeien daardoor vanzelf samen.
// De eindpas in post.js maakt er breking en modder van. Zonder spatten wordt er niets getekend.
import * as THREE from 'three';
import { U } from './shading.js';
import { Drops, MAX } from './drops.js';

export class Lens extends Drops {
  constructor() {
    super(); this.on = 0; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.px = new THREE.Vector2(); this.warm = false;
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    [this.A, this.B] = ['iA', 'iB'].map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; }); g.instanceCount = 0;
    // iA = x, y, straal, lengte van het spoor; iB = soort, toeval, sterkte
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { tRock: U.tRock, dim: { value: new THREE.Vector2(1, 1) } },
      vertexShader: `attribute vec4 iA,iB; uniform vec2 dim; varying vec3 vP; varying vec4 vK; void main(){ float R=iA.z*1.35; vP=vec3(position.x*1.35, position.y*(2.7+iA.w/iA.z)-1.35, iA.w/iA.z); vK=vec4(iB.xyz,iA.z); gl_Position=vec4((iA.xy+vP.xy*iA.z)/dim*2.0-1.0,0.0,1.0); }`,
      fragmentShader: `varying vec3 vP; varying vec4 vK; uniform sampler2D tRock; void main(){
        float k=clamp(vP.y/max(vP.z,0.01),0.0,1.0), t=vP.z>0.05?step(0.0,vP.y)*(1.0-k):0.0, h;
        if(vK.x<0.5){ /* platgeslagen klodder met rafelrand; kleine spetters blijven ronder */ float an=vK.y*6.28, big=smoothstep(0.008,0.030,vK.w); vec2 p=mat2(cos(an),sin(an),-sin(an),cos(an))*vP.xy*vec2(1.0,1.0+0.7*fract(vK.y*7.0)), o=vK.y*vec2(7.7,3.9); float r=length(p), n=texture2D(tRock,p*0.10+o).b, m=texture2D(tRock,p*0.30+o.yx).b; h=(1.0-smoothstep(0.12,0.95,r+(0.55-n)*mix(0.5,1.7,big)+(0.5-m)*0.55*big))*(0.70+0.5*m)*smoothstep(1.35,1.05,length(vP.xy));
          h=max(h, sqrt(t)*0.55*smoothstep(0.70,0.10,abs(vP.x+(m-0.5)*0.35))*(0.55+0.6*m)); gl_FragColor=vec4(min(h,1.0)*vK.z,0.0,0.0,1.0); }
        else { vec2 q=vP.xy*vec2(1.0,vP.y>0.0?0.80:1.0)*(1.0+(vK.y-0.5)*vec2(0.3,-0.2)); h=max(1.0-dot(q,q),0.0); float w=mix(0.62,0.22,k); h=max(h, t*0.42*max(1.0-vP.x*vP.x/(w*w),0.0)); gl_FragColor=vec4(0.0,h*vK.z,0.0,1.0); } }` });
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  size(w, h, high) { super.size(w, h); const k = Math.min(1, (high ? 540 : 360) / Math.min(w, h)); this.rt.setSize(Math.max(2, w * k | 0), Math.max(2, h * k | 0)); this.px.set(1 / this.rt.width, 1 / this.rt.height); this.mat.uniforms.dim.value.set(this.W, this.H); }
  draw(r) {
    const n = this.l.length; this.on = n ? 1 : 0; if (!n && this.warm) return; this.warm = true; // de eerste keer ook leeg, zodat de shader al klaarstaat
    const a = this.A.array, b = this.B.array; this.l.forEach((d, i) => { i *= 4; a[i] = d.x; a[i + 1] = d.y; a[i + 2] = d.r; a[i + 3] = d.len; b[i] = d.k; b[i + 1] = d.s; b[i + 2] = Math.min(1, d.a) * Math.min(1, 0.4 + d.t * 12); });
    if (!n) b[2] = 0, a[2] = 0.01; for (const x of [this.A, this.B]) { x.clearUpdateRanges(); x.addUpdateRange(0, Math.max(1, n) * 4); x.needsUpdate = true; } this.g.instanceCount = Math.max(1, n); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(null);
  }
}
