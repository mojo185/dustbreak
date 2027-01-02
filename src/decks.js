// Dekken: houten of stalen banen op palen, boven de grond en soms over de weg heen. Een tweede laag naast de hoogtekaart,
// dus eronder rijd je gewoon door. Geen three.js, zodat Node dit ook kan testen. Hoe ze eruitzien staat in walkway.js.
import { clamp, lerp, smooth } from './noise.js';

const TILE = 8, REACH = 1.0; // REACH = zo ver onder het dek telt een wiel nog als erop, wie lager zit rijdt eronderdoor
export const LIFT = 0.06; // de planken liggen iets boven de helling waar ze op aansluiten

// Loopt van punt naar punt langs een lijst van [deel van de route, waarde]; zacht = met vloeiende overgangen
export function along(line, u, zacht = false) { let i = 1; while (i < line.length - 1 && line[i][0] < u) i++; const a = line[i - 1], b = line[i], t = clamp((u - a[0]) / (b[0] - a[0])); return lerp(a[1], b[1], zacht ? smooth(0, 1, t) : t); }

export class Decks {
  // routes met dek = [eerste, laatste] punt van het dek
  constructor(routes) {
    this.list = routes; this.grid = new Map(); this.hit = { y: 0, n: [0, 1, 0], R: null, i: 0 };
    for (const R of routes) for (let i = R.dek[0]; i <= R.dek[1]; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = this.key(R.x[i] + a * TILE, R.z[i] + b * TILE), l = this.grid.get(q) || this.grid.set(q, []).get(q); l.push(R, i); }
  }
  key(x, z) { return (Math.floor(x / TILE) + 200) * 1000 + Math.floor(z / TILE) + 200; }
  // Dek op deze plek; room = ook zoveel meter naast de planken. Het antwoord wordt hergebruikt, dus meteen uitlezen
  over(x, z, room = 0) {
    const l = this.grid.get(this.key(x, z)); if (!l) return null; let R = null, i = 0, bd = 1e9;
    for (let k = 0; k < l.length; k += 2) { const q = l[k], j = l[k + 1], d = (q.x[j] - x) ** 2 + (q.z[j] - z) ** 2; if (d < bd) { bd = d; R = q; i = j; } }
    const dx = x - R.x[i], dz = z - R.z[i], a = dx * R.tx[i] + dz * R.tz[i], s = dz * R.tx[i] - dx * R.tz[i]; if (Math.abs(s) > R.w[i] + room || (i === R.dek[0] && a < -R.step * 0.5) || (i === R.dek[1] && a > R.step * 0.5)) return null;
    const j = clamp(i + Math.sign(a), 0, R.n - 1), o = this.hit, g = (R.y[Math.min(R.n - 1, i + 1)] - R.y[Math.max(0, i - 1)]) / (2 * R.step), m = Math.hypot(g, 1);
    o.y = lerp(R.y[i], R.y[j], Math.min(1, Math.abs(a) / R.step)) + LIFT; o.n[0] = -g * R.tx[i] / m; o.n[1] = 1 / m; o.n[2] = -g * R.tz[i] / m; o.R = R; o.i = i; return o;
  }
  // Ligt er vlak boven deze grond een dek? Dan past er geen plant onder
  low(x, z, ground) { const o = this.over(x, z, 1); return !!o && o.y - ground < 4; }
  // Het dek waar iets op hoogte y op staat of boven hangt, anders null
  under(x, z, y) { const o = this.over(x, z); return o && y > o.y - REACH ? o : null; }
}
