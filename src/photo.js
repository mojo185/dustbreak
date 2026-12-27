// Portret van een model, voor als je het vrijspeelt: een keer getekend naast de baan om, met dezelfde lampen en shaders als de race.
import * as THREE from 'three';
import { Fleet } from './carmodels.js';
import { Car } from './vehicle.js';

const ALL = { x: 0, y: 0, z: 0, seesAt: () => true, inView: () => true };
// Geeft een canvas met doorzichtige achtergrond. drop(groep, fleet) ruimt de wagen weer op.
export function photo(renderer, scene, world, q, { type, model }, drop, w = 640, h = 360) {
  const R = world.main, c = new Car(type, world), g = new THREE.Group(), out = document.createElement('canvas'); Object.assign(c, { model, look: 7, human: true, isPlayer: true, id: 0 }); c.place(R.x[2], R.z[2], R.tx[2], R.tz[2]); for (let i = 0; i < 90; i++) c.step(1 / 120); c.steer = -0.32; c.events.length = 0;
  const f = new Fleet(g, [c], q), race = { cars: [c], player: c, time: 0, world }, hid = []; f.views[0].dust = 0.02; f.update(0, race, { ...ALL, x: c.p[0], y: c.p[1], z: c.p[2] }, true); f.blob.visible = false;
  for (const o of scene.children) if (!o.isLight && o.visible) { hid.push(o); o.visible = false; } scene.add(g);
  // schuin van voren, aan de kant waar de zon staat
  const s = c.spec, big = Math.max(s.box[2], s.view.big > 1 ? s.box[2] * 1.28 : 0, 1.25), top = s.open ? 0.25 : s.view.big > 1 ? 0.55 : 0.15, sun = scene.children.find((o) => o.isDirectionalLight), sd = sun && (sun.position.x - sun.target.position.x) * c.x[0] + (sun.position.z - sun.target.position.z) * c.x[2] < 0 ? -1 : 1, cam = new THREE.PerspectiveCamera(s.open ? 26 : s.view.big > 1 ? 20 : type === 'super' ? 18 : 21, w / h, 0.5, 60), at = (x, y, z) => [0, 1, 2].map((i) => c.p[i] + c.x[i] * x + c.u[i] * y + c.f[i] * z);
  cam.position.set(...at(sd * big * 3.0, top + big * 0.75, big * 3.5)); cam.lookAt(...at(0, top * 0.9, 0)); cam.updateMatrixWorld();
  const T = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: 4 }), px = new Float32Array(w * h * 4), bg = scene.background, old = renderer.getClearAlpha(), fog = [scene.fog.near, scene.fog.far]; scene.background = null; scene.fog.near = 0; scene.fog.far = 1e4; /* dit is de zandstorm, zie weather.js */ renderer.setClearAlpha(0);
  try { renderer.setRenderTarget(T); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(T, 0, 0, w, h, px); } finally { renderer.setRenderTarget(null); renderer.setClearAlpha(old); scene.background = bg; [scene.fog.near, scene.fog.far] = fog; T.dispose(); g.removeFromParent(); for (const o of hid) o.visible = true; drop(g, f); }
  // belichting: het lichtste stuk van de wagen bijna wit, zodat hij er ook 's nachts goed op staat
  const L = []; for (let i = 0; i < px.length; i += 28) if (px[i + 3] > 0.9) L.push(Math.max(px[i], px[i + 1], px[i + 2])); L.sort((a, b) => a - b); const k = 0.95 / Math.max(1e-3, L[Math.floor(L.length * 0.9)] || 1), tone = (v) => { v *= k; v = v / (1 + v * 0.35); return 255 * Math.min(1, v) ** (1 / 2.2); };
  out.width = w; out.height = h; const x = out.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const a = ((h - 1 - y) * w + i) * 4, b = (y * w + i) * 4, al = px[a + 3]; for (let n = 0; n < 3; n++) im.data[b + n] = al > 0 ? tone(px[a + n] / al) : 0; im.data[b + 3] = al * 255; } x.putImageData(im, 0, 0); return out;
}
