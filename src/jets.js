// Steekvlammen uit de uitlaten tijdens de boost: per pijp een vlam die aan de monding vastzit en door de rijwind naar achteren buigt.
// Staat de meter in het rood, dan kleurt hij blauw en slaat hij wild heen en weer (hot). Dat gebeurt in de shader, zonder extra deeltjes of tekenopdrachten.
// Een holle druppelvorm die in het midden dekt en naar de rand vervaagt, zodat hij ook recht van achteren klopt. Alle vlammen samen zijn een tekenopdracht.
import * as THREE from 'three';
import { U } from './shading.js';
function drop() { // twee lagen: 0 = oranje mantel, 1 = lichte kern; y = 0 bij de pijp, 1 bij de punt
  const n = 10, m = 9, P = [], I = []; for (const k of [0, 1]) { const b = P.length / 3; for (let i = 0; i <= m; i++) for (let j = 0; j < n; j++) P.push((j / n) * Math.PI * 2, i / m, k); for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = b + i * n + j, c = b + i * n + ((j + 1) % n); I.push(a, c, a + n, c, c + n, a + n); } }
  return { p: new THREE.Float32BufferAttribute(P, 3), i: I };
}
export class Jets {
  constructor(scene, max) {
    const shape = drop(); this.max = max; this.n = 0; const g = (this.geo = new THREE.InstancedBufferGeometry()); g.setAttribute('position', shape.p); g.setIndex(shape.i); g.instanceCount = 0;
    this.a = ['iP', 'iD', 'iW'].map((k) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, /* alfa blijft zoals hij is: daar staat de afstand in, voor de spiegelingen */ uniforms: U,
      vertexShader: /* glsl */ `attribute vec4 iP,iD,iW; uniform float uTime; varying float vT,vK,vS,vH; varying vec3 vN,vV; varying float vA;
      vec3 whip(float t){ float s=iD.w, q=uTime; return vec3(sin(q*31.0+s*3.0-t*5.0)+0.6*sin(q*53.0+s-t*9.0), sin(q*27.0+s*7.0-t*6.0)+0.6*sin(q*47.0-s-t*8.0), sin(q*23.0+s*5.0-t*4.0))*length(iD.xyz)*0.28*iW.w; } // zwiepen: niets bij de pijp, het meest aan de punt
      vec3 mid(float t){ return iP.xyz+iD.xyz*t+(iW.xyz+whip(t))*t*t; }
      void main(){ float t=position.y, k=position.z, s=iD.w; vT=t; vK=k; vS=s; vH=iW.w; vA=position.x; float fl=0.86+0.14*sin(uTime*61.0+s*5.0)*sin(uTime*37.0+s*3.0), u=t*fl*mix(1.0,0.55,k)*(1.0+iW.w*(0.60+0.50*sin(uTime*19.0+s*2.0)*sin(uTime*33.0+s*4.0)));
        float R=iP.w, w=mix(R*0.92,(R+0.055),smoothstep(0.0,0.30,t))*pow(max(0.0,1.0-t),0.62)*mix(1.0,0.55,k); w*=1.0+iW.w*(0.15+0.75*t+0.60*t*sin(position.x*3.0-uTime*57.0+t*13.0+s))+0.22*t*sin(position.x*2.0+uTime*48.0-t*9.0+s)+0.10*sin(uTime*73.0-t*14.0+s*2.0);
        vec3 a=normalize(iD.xyz+2.0*u*(iW.xyz+whip(u))), h=abs(a.y)<0.9?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0), x=normalize(cross(a,h)), y=cross(x,a); vec3 o=x*cos(position.x)+y*sin(position.x);
        float L=length(iD.xyz)+0.001; vec3 c=mid(u); vN=normalize(o+a*(R+0.045)/L*mix(0.5,2.6,t*t)); c+=o*w; vV=cameraPosition-c; gl_Position=projectionMatrix*viewMatrix*vec4(c,1.0); }`,
      fragmentShader: /* glsl */ `uniform float uTime; varying float vT,vK,vS,vA,vH; varying vec3 vN,vV;
      void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float lick=0.75+0.25*sin(vA*3.0+vT*11.0-uTime*55.0+vS*4.0); lick*=1.0-vH*smoothstep(0.15,0.6,vT)*(0.35+0.35*sin(vA*2.0-vT*17.0+uTime*71.0+vS)); /* scheurt open */ float a=f*f*(1.0-smoothstep(0.35,1.0,vT))*lick;
        vec3 c=vK<0.5?mix(vec3(2.6,1.05,0.22),vec3(2.4,0.40,0.03),smoothstep(0.05,0.65,vT)):mix(vec3(0.55,1.0,2.6),vec3(2.8,1.9,1.0),smoothstep(0.0,0.35,vT));
        vec3 b=vK<0.5?mix(vec3(0.12,1.25,3.6),vec3(0.03,0.38,2.9),smoothstep(0.05,0.65,vT)):mix(vec3(1.5,2.2,3.4),vec3(0.5,1.3,3.2),smoothstep(0.0,0.45,vT)); c=mix(c,b,smoothstep(0.05,0.35,vH)); gl_FragColor=vec4(c*a,a*(vK<0.5?0.75+0.2*vH:0.3)); }` }); // dekt deels, anders verbleekt hij tegen licht zand
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 15; this.mesh.visible = false; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  // p = monding, d = blaasrichting, r = straal van de pijp, v = snelheid van de wagen, k = kracht 0 tot 1, hot = 0 gewoon, tot 1 = bijna ontploft
  add(p, d, r, v, k, seed, hot = 0) {
    if (this.n >= this.max) return; const i = this.n++ * 4, L = (0.50 + r * 8) * k, s = Math.hypot(...v), w = s > 0.1 ? (-L * Math.min(1, s / 30) * 0.9) / s : 0, [P, D, W] = this.a.map((a) => a.array);
    P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; P[i + 3] = r * (0.6 + 0.4 * k); D[i] = d.x * L; D[i + 1] = d.y * L; D[i + 2] = d.z * L; D[i + 3] = seed; W[i] = v[0] * w; W[i + 1] = v[1] * w; W[i + 2] = v[2] * w; W[i + 3] = hot;
  }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}
