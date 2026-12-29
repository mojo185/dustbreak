// Rondkijken met de rechterstick. De stand van de stick is de kijkrichting: naar rechts is rechts naast je, naar je toe is achterom, en omhoog kijkt wat hoger.
// Laat je los, dan draait de camera vanzelf terug achter de wagen. a = hoek in radialen (rechts is positief), up = 0 tot 1.
import { clamp, smooth } from './noise.js';
const TAU = Math.PI * 2, REST = 0.18; // REST: zo ver mag een stick in rust uit het midden staan
export class Look {
  constructor() { this.a = 0; this.up = 0; }
  clear() { this.a = this.up = 0; }
  step(dt, x, y) {
    const m = Math.hypot(x, y), w = smooth(REST, 0.85, m); let want = 0;
    // Van twee kanten kun je achterom kijken: neem de kant waar de camera al is, anders springt hij heen en weer als de stick recht naar achteren staat
    if (w) { const d = Math.atan2(x, -y); want = (d + Math.round((this.a - d) / TAU) * TAU) * w; }
    this.a += (want - this.a) * (1 - Math.exp(-dt * (w ? 9 : 6))); this.up += (w * smooth(0.6, 0.95, m ? -y / m : 0) - this.up) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.a) > Math.PI + 0.3) this.a -= Math.sign(this.a) * TAU; // rondje gedraaid: langs de kortste kant terug
    if (!w && Math.abs(this.a) < 0.002) this.a = 0; if (!w && this.up < 0.002) this.up = 0;
  }
}
// Welk deel van de afstand tussen wagen en camera vrij is, zodat de camera niet in een rotswand of achter een grote steen belandt
export function room(world, x, y, z, X, Y, Z) {
  for (let i = 1; i <= 10; i++) { const t = i / 10, px = x + (X - x) * t, pz = z + (Z - z) * t, py = y + (Y - y) * t; if (world.height(px, pz) + 0.35 > py || world.rocksNear(px, pz).some((r) => Math.hypot(r.x - px, r.z - pz) < r.r + 0.3 && py < world.height(r.x, r.z) + r.r)) return clamp(t - 0.1, 0.3, 1); }
  return 1;
}
