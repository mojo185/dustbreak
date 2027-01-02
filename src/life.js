// Leven op de baan: waar publiek en tenten staan, wat er kapot kan, welke rotsen vallen en waar de helikopters vliegen.
// Geen three.js, zodat Node dit ook kan testen. Tekenen gebeurt in spectacle.js.
import { rng, clamp, lerp, smooth } from './noise.js';
import { G } from './vehicle.js';
import { inFalls } from './jungle.js';

export const PLANK = 0, BARREL = 1, TYRE = 2, CRATE = 3, SIGN = 4; // vormen van losse stukken
const WOOD = [0x8a6a48, 0x9b7a54, 0x77593c, 0xa58a66], PAINT = [0xb3200d, 0xd9890f, 0x1d5c63, 0xded0b4], DRUM = [0x1d5c63, 0xb3200d, 0xc98a16, 0x4c5a3a];
// hoeveel vaart een klap kost (bij een wagen van 1700 kg), en hoe ver je er vanaf moet blijven
const KINDS = { hek: { drag: 0.025, r: 0.12 }, tonnen: { drag: 0.07, r: 0.75 }, kratten: { drag: 0.055, r: 0.8 }, banden: { drag: 0.09, r: 0.75 }, poort: { drag: 0.09, r: 0.25 }, bord: { drag: 0.02, r: 0.1 } };
const yawQ = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
function spin(q, w, dt) { const h = dt * 0.5, [a, b, c, d] = q; q[0] += h * (w[0] * d + w[1] * c - w[2] * b); q[1] += h * (w[1] * d + w[2] * a - w[0] * c); q[2] += h * (w[2] * d + w[0] * b - w[1] * a); q[3] += h * (-w[0] * a - w[1] * b - w[2] * c); const l = Math.hypot(...q); for (let i = 0; i < 4; i++) q[i] /= l; }

export class Life {
  // w = de wereld in aanbouw; stevige dingen (tenten, busjes) komen als onzichtbare steen in w.rocks
  constructor(w) {
    this.w = w; this.r = rng(1717); this.crowd = []; this.camp = []; this.things = []; this.zones = []; this.boulders = []; this.events = []; this.n3 = [0, 1, 0]; this.active = false; this.fury = null; /* de uitbarsting, zie eruption.js */
    this.busy = []; // plekken langs de baan die al bezet zijn: [route, index, meters]
    const M = w.main; this.busy.push([M, 0, 75], [M, M.at(-Math.round(70 / M.step)), 75]); /* de aanloop blijft vrij voor de filmische start */ for (const j of w.jumps) this.busy.push([j.R, j.i, 34]); for (const f of w.fords) this.busy.push([f.R, f.i, 24]); for (const b of w.bridges || []) this.busy.push([b.R, b.i, 34]); for (const b of w.branches) if (b.path) this.busy.push([M, b.from + 14, 40], [M, b.to - 8, 34]); /* monding van een pad vrijhouden */ for (const o of [w.arch, w.belt, w.ruin, w.log, w.lift, w.pier]) if (o) this.busy.push([M, this.index(M, o.x, o.z), 26]);
    if (w.gap) this.busy.push([M, M.at(w.gap.i + Math.round(w.gap.len / M.step)), w.gap.len + 75]); // aanloop en landing van de grote sprong blijven vrij
    if (w.flight) { const F = w.flight, a = F.up.i - Math.round(90 / M.step), n = F.span(a, F.down.land) + Math.round(110 / M.step); this.busy.push([M, M.at(a + (n >> 1)), (n * M.step) / 2]); } // en alles op de bergrug
    if (w.cave) this.busy.push([M, M.at(w.cave.i0 + (w.cave.n >> 1)), w.cave.len / 2 + 30]); /* geen publiek, spullen of vallende rotsen in de grot */ this.planRocks(); this.planCrowd(); this.planThings(); this.heli = [0, 1].map((k) => ({ k, p: [0, 0, 0], v: [0, 0, 0], yaw: 0, pitch: 0, roll: 0, t: 0, new: true })); this.reset(1);
  }
  index(R, x, z) { let b = 0, bd = 1e9; for (let i = 0; i < R.n; i++) { const d = (R.x[i] - x) ** 2 + (R.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }
  gap(R, i, k) { const d = Math.abs(i - k); return (R.closed ? Math.min(d, R.n - d) : d) * R.step; }
  free(R, i, room = 0) { return !this.busy.some(([Q, k, m]) => Q === R && this.gap(R, i, k) < m + room); }
  side(R, i, s) { return [R.x[i] - R.tz[i] * s, R.z[i] + R.tx[i] * s]; } // s meter naar rechts van het midden
  clear(x, z, room) { if (this.w.bare?.(x, z, room) || (this.w.hotAt && this.w.hotAt(x, z) < 6 + room) || (this.w.isle !== undefined && this.w.height(x, z) < this.w.isle + 1.5)) return false; return !inFalls(this.w.falls, x, z, 9 + room) && !(this.w.log && Math.hypot(this.w.log.x - x, this.w.log.z - z) < this.w.log.half + room) && !this.w.rocks.some((k) => (k.x - x) ** 2 + (k.z - z) ** 2 < (k.r + room) ** 2) && !this.w.trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.trunk + room) ** 2); }

  // ---------- vallende rotsen ----------
  // Zoek steile wanden waar een losse steen vanzelf op de baan terechtkomt, en laat hem voor de zekerheid proefrollen.
  planRocks() {
    const { w, r } = this, found = [];
    for (const R of w.routes) if (!R.path) for (let i = 0; i < R.n; i += 5) for (const s of [-1, 1]) { // een smal pad kan geen groot blok hebben
      if (!this.free(R, i, 12) || (!R.closed && (i < 12 || i > R.n - 12)) || Math.abs(R.k[i]) > 0.02) continue; let best = null;
      for (let u = R.w[i] + 7; u < R.w[i] + 34; u += 1.5) { const [x, z] = this.side(R, i, u * s), rise = w.height(x, z) - R.y[i]; if (rise > 10 && rise < 34 && w.edgeAt(x, z) > 5) { const c = rise / (u - R.w[i] + 4); if (!best || c > best.c) best = { c, u, x, z }; } }
      if (best && best.c > 0.62) found.push({ R, i, s, ...best });
    }
    found.sort((a, b) => b.c - a.c);
    for (const f of found) {
      if (this.zones.length >= 5) break; if (this.zones.some((o) => o.R === f.R && this.gap(f.R, f.i, o.i) < 110) || this.zones.some((o) => Math.hypot(o.x - f.x, o.z - f.z) < 60)) continue;
      f.trees = w.trees.filter((t) => Math.hypot(t.x - f.x, t.z - f.z) < 42); f.stones = Array.from({ length: 5 }, (_, k) => { const a = (k - 2) * 2.1 + (r() - 0.5), size = [1.25, 0.95, 1.05, 0.55, 0.5][k], x = f.x + f.R.tx[f.i] * a, z = f.z + f.R.tz[f.i] * a; return { x, z, y: w.height(x, z) + size * 0.8, r: size * (0.9 + r() * 0.2), q: yawQ(r() * 6.28), v: k % 3 }; });
      // proef: hoeveel stenen halen de baan, en na hoeveel tijd?
      let first = 99, hits = 0, stay = 0; for (const o of f.stones) { const b = this.stone(o, f); this.push(b, f, 0.5); let on = false; for (let t = 0; t < 7 && !b.still; t += 1 / 60) { this.roll(b, 1 / 60); if (!on && w.edgeAt(b.p[0], b.p[2]) < -1) { on = true; hits++; first = Math.min(first, t); } } if (b.r >= 0.7 && w.edgeAt(b.p[0], b.p[2]) < 0) stay++; }
      this.events.length = 0; if (hits < 2 || first > 5 || (w.gap && stay > 1) || (stay && w.routes.some((R) => R.firm && R.x.some((x, k) => Math.hypot(x - f.x, R.z[k] - f.z) < 30)))) continue; /* naast een pad mag niets blijven liggen */ f.time = first; this.zones.push(f); this.busy.push([f.R, f.i, 30]);
    }
  }
  stone(o, zone) { return { p: [o.x, o.y, o.z], q: [...o.q], v: [0, 0, 0], w: [0, 0, 0], r: o.r, shape: o.v, zone, on: false, still: false, rest: 0, dust: 0, mass: 11000 * o.r ** 3 * (o.r < 0.7 ? 0.35 : 1) }; }
  push(b, z, k) { const { R, i, s } = z, a = 3.2 + k * 2.4; b.on = true; b.v = [R.tz[i] * s * a + R.tx[i] * (k - 0.5) * 2, 1.6 + k, -R.tx[i] * s * a + R.tz[i] * (k - 0.5) * 2]; }
  roll(b, dt) {
    const { w, n3 } = this, { p, v } = b; v[1] -= G * dt; for (let k = 0; k < 3; k++) p[k] += v[k] * dt;
    const pen = w.height(p[0], p[2]) + b.r * 0.86 - p[1]; if (b.zone.trees.length) for (const t of b.zone.trees) { const dx = p[0] - t.x, dz = p[2] - t.z, d = Math.hypot(dx, dz) || 1, m = t.trunk + b.r * 0.9; if (d < m) { const nx = dx / d, nz = dz / d, vn = v[0] * nx + v[2] * nz; p[0] += nx * (m - d); p[2] += nz * (m - d); if (vn < 0) { v[0] -= 1.4 * vn * nx; v[2] -= 1.4 * vn * nz; } } }
    if (pen > 0) {
      w.normal(p[0], p[2], n3); const vn = v[0] * n3[0] + v[1] * n3[1] + v[2] * n3[2]; for (let k = 0; k < 3; k++) p[k] += n3[k] * pen * n3[1];
      if (vn < 0) { const e = vn < -2 ? 1.3 : 1; for (let k = 0; k < 3; k++) v[k] -= n3[k] * vn * e; if (vn < -3) { const f = 1 - Math.min(0.3, -vn * 0.016); for (let k = 0; k < 3; k++) v[k] *= f; this.events.push({ t: 'dreun', a: -vn, r: b.r, x: p[0], y: p[1] - b.r * 0.7, z: p[2], v: [...v] }); } }
      const sp = Math.hypot(...v), slow = Math.max(0, sp - dt * (n3[1] > 0.9 ? 4.2 : 1.2)) / (sp || 1); for (let k = 0; k < 3; k++) v[k] *= slow;
      b.w = [(n3[1] * v[2] - n3[2] * v[1]) / b.r, (n3[2] * v[0] - n3[0] * v[2]) / b.r, (n3[0] * v[1] - n3[1] * v[0]) / b.r];
      b.rest = sp < 0.7 && n3[1] > 0.8 ? b.rest + dt : 0; if (b.rest > 0.35) { b.still = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }
    }
    spin(b.q, b.w, dt);
  }
  // Een zone laten vallen. De speler hoort en ziet het aankomen.
  drop(z) { z.done = true; this.active = true; for (const b of this.boulders) if (b.zone === z) { b.wait = b.r < 0.7 ? this.rr() * 0.25 : 0.15 + this.rr() * 0.7; } const s = z.stones[0]; this.events.push({ t: 'steenslag', x: s.x, y: s.y, z: s.z, zone: z }); }
  // Hoogstens een groot blok blijft op de baan liggen, de rest valt uiteen in kleine stenen waar je overheen kunt.
  crumble(b) {
    const { R, i } = b.zone, on = this.w.edgeAt(b.p[0], b.p[2]) < 1.2; if (!on || b.r < 0.7) return; if (!this.boulders.some((o) => o !== b && o.keep && o.zone === b.zone) && this.w.edgeAt(b.p[0], b.p[2]) > -R.w[i] * 0.45) { b.keep = true; return; }
    this.shatter(b);
  }
  shatter(b) {
    this.events.push({ t: 'breekt', r: b.r, x: b.p[0], y: b.p[1], z: b.p[2], v: [...b.v] }); this.boulders.splice(this.boulders.indexOf(b), 1);
    for (let k = 0; k < 3 && this.boulders.length < 70; k++) { const a = this.rr() * 6.28, o = this.stone({ x: b.p[0] + Math.cos(a) * b.r * 0.5, y: b.p[1], z: b.p[2] + Math.sin(a) * b.r * 0.5, r: b.r * (0.28 + this.rr() * 0.12), q: yawQ(a), v: k }, b.zone); o.on = true; o.v = [b.v[0] * 0.6 + Math.cos(a) * 3, 2 + this.rr() * 2, b.v[2] * 0.6 + Math.sin(a) * 3]; this.boulders.push(o); }
  }
  // Liggende en rollende stenen in de buurt, voor rijders die eromheen willen sturen
  near(x, z, room) { let n = 0; if (this.active) for (const b of this.boulders) if (b.on && !b.fly && b.p[1] - this.w.height(b.p[0], b.p[2]) < 4 && (b.p[0] - x) ** 2 + (b.p[2] - z) ** 2 < (b.r + room) ** 2) n = Math.max(n, b.r); return this.fury ? Math.max(n, this.fury.near(x, z, room)) : n; }

  // ---------- publiek ----------
  planCrowd() {
    const { w, r } = this, M = w.main, spots = [[M, M.at(-14), 46, 1.7], [M, M.at(22), 30, 1]]; for (const j of w.jumps) spots.push([j.R, j.R.at(j.i + 4), 20, j.R === M ? 0.8 : 0.45]);
    for (const o of [w.arch, w.belt, w.ruin]) if (o) spots.push([M, this.index(M, o.x, o.z), 24, 0.6]); for (const f of w.fords) spots.push([f.R, f.i, 20, 0.6]);
    const grid = new Map(), key = (x, z) => Math.floor(x) * 4096 + Math.floor(z), nn = [0, 1, 0]; this.spots = [];
    const ok = (x, z, y0, lo, hi, flat) => { const e = w.edgeAt(x, z); return e > lo && e < hi && Math.abs(x) < 480 && Math.abs(z) < 480 && Math.abs(w.height(x, z) - y0) < 11 && w.normal(x, z, nn)[1] > flat && !w.waterAt(x, z) && w.mudAt(x, z) < 0.3; };
    for (const [R, i0, len, k] of spots) {
      const want = Math.round(66 * k), from = this.crowd.length; let sx = 0, sz = 0, sy = 0;
      // tenten en busjes eerst, daar gaan de mensen omheen staan
      for (let t = 0, n = 0; t < 90 && n < (k > 0.7 ? 6 : 2); t++) { const i = R.at(i0 + Math.round((r() * 2 - 1) * len / R.step)), s = (r() < 0.5 ? -1 : 1) * (R.w[i] + 10 + r() * 17), [x, z] = this.side(R, i, s), kind = r() < 0.6 ? 'tent' : 'bus', rad = kind === 'bus' ? 2.0 : 1.7; if (!ok(x, z, R.y[i], 8.5, 30, 0.93) || !this.clear(x, z, rad + 1)) continue; this.camp.push({ kind, x, z, y: w.height(x, z), yaw: Math.atan2(R.tx[i], R.tz[i]) + (r() - 0.5) * 1.2, c: (r() * 4) | 0 }); w.rocks.push({ x, z, y: w.height(x, z) + 0.9, r: rad, hidden: true }); n++; }
      for (let t = 0; t < want * 7 && this.crowd.length - from < want; t++) { // groepjes van een tot zeven
        const i = R.at(i0 + Math.round((r() * 2 - 1) * len / R.step)), s = (r() < 0.5 ? -1 : 1) * (R.w[i] + 3.6 + r() ** 1.7 * 15), [gx, gz] = this.side(R, i, s), n = 1 + ((r() * 7) | 0);
        for (let q = 0; q < n; q++) { const x = gx + (r() - 0.5) * 4.4, z = gz + (r() - 0.5) * 2.6; if (!ok(x, z, R.y[i], 3.1, 20, 0.84) || !this.clear(x, z, 0.45) || (w.flight && w.flight.cloudAt(x, w.height(x, z) + 1, z) > 0.2)) continue; let near = false; const a = Math.floor(x), b = Math.floor(z); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const o = grid.get(key(a + u, b + v)); if (o && Math.hypot(o.x - x, o.z - z) < 0.62) near = true; } if (near) continue; const p = { x, z, y: w.height(x, z), yaw: Math.atan2(R.x[i] - x, R.z[i] - z) + (r() - 0.5) * 0.7, s: 0.9 + r() * 0.18, flag: r() < 0.09 }; grid.set(key(x, z), p); this.crowd.push(p); sx += x; sz += z; sy += p.y; }
      }
      const n = this.crowd.length - from; if (n > 4) this.spots.push({ x: sx / n, y: sy / n, z: sz / n, n, R, i: i0, len });
    }
    for (let i = this.crowd.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [this.crowd[i], this.crowd[j]] = [this.crowd[j], this.crowd[i]]; } // door elkaar, zodat een lagere beeldkwaliteit overal evenveel weglaat
  }

  // ---------- breekbare spullen ----------
  // lijn van (ax, az) naar (bx, bz) die je kunt raken; pieces = losse stukken met plek ten opzichte van het midden
  thing(kind, x, z, yaw, half, pieces, posts = null) {
    const y = this.w.height(x, z), c = Math.cos(yaw), s = Math.sin(yaw), at = (l, f) => [x + c * l + s * f, z - s * l + c * f], P = pieces.map(({ g, s: size, at: [l, h, f], c: col, q = [0, 0, 0, 1], ground = false }) => { const [px, pz] = at(l, f), base = ground ? this.w.height(px, pz) : y; return { g, s: size, c: col, home: [px, base + h, pz], hq: mulQ(yawQ(yaw), q), p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], awake: false, low: Math.min(...size) * 0.5 }; });
    const lines = (posts || [[-half, half]]).map(([a, b]) => [...at(a, 0), ...at(b, 0)]); let rad = 1; for (const p of P) rad = Math.max(rad, Math.hypot(p.home[0] - x, p.home[1] - y, p.home[2] - z) + Math.max(...p.s) / 2);
    const o = { kind, x, y, z, rad, lines, pieces: P, broken: false, awake: 0, ...KINDS[kind] }; this.things.push(o); return o;
  }
  planThings() {
    const { w, r } = this, wood = () => WOOD[(r() * 4) | 0], face = (R, i) => Math.atan2(R.tx[i], R.tz[i]), roll = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
    // hekken tussen baan en publiek
    for (const s of this.spots) for (const side of [-1, 1]) for (let m = -s.len; m < s.len; m += 3.1) {
      const i = s.R.at(s.i + Math.round(m / s.R.step)), [x, z] = this.side(s.R, i, side * (s.R.w[i] + 1.9)), e = w.edgeAt(x, z); if (e < 1.4 || e > 2.6 || r() < 0.12 || w.waterAt(x, z) || w.mudAt(x, z) > 0.4 || !this.clear(x, z, 1.4) || this.things.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 8.4) || !this.crowd.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 90)) continue;
      const paint = r() < 0.3 ? PAINT[(r() * 4) | 0] : 0, tilt = () => roll((r() - 0.5) * 0.06); this.thing('hek', x, z, face(s.R, i) + Math.PI / 2, 1.45, [-1.3, 1.3].map((l) => ({ g: PLANK, s: [0.11, 1.35, 0.11], at: [l, 0.55, 0], c: wood(), ground: true })).concat([0.42, 0.78, 1.12].map((h) => ({ g: PLANK, s: [2.95, 0.17, 0.045], at: [0, h, 0.07], c: h > 1 && paint ? paint : wood(), q: tilt() }))));
    }
    // stapels op en langs de baan, op rechte stukken waar je ze op tijd ziet
    const spot = (R, i, lat, room) => { const [x, z] = this.side(R, i, lat); return w.mudAt(x, z) < 0.2 && this.clear(x, z, room) && !this.things.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 60) && w.normal(x, z, this.n3)[1] > 0.93 ? [x, z] : null; };
    for (let t = 0, n = 0; t < 900 && n < 15; t++) {
      const R = w.routes[r() < 0.8 ? 0 : 1], i = (r() * R.n) | 0; if (Math.abs(R.k[i]) > 0.007 || !this.free(R, i, 14) || (!R.closed && (i < 14 || i > R.n - 14))) continue; const lat = (r() < 0.5 ? -1 : 1) * R.w[i] * (0.62 + r() * 0.42), at = spot(R, i, lat, 1.4); if (!at) continue; n++; this.busy.push([R, i, 26]); const yaw = face(R, i) + Math.PI / 2 + (r() - 0.5) * 0.3, q = n % 3, P = [];
      if (q === 0) { const c = DRUM[(r() * 4) | 0]; for (const [l, h] of [[-0.68, 0], [0, 0], [0.68, 0], [-0.34, 1], [0.34, 1]]) P.push({ g: BARREL, s: [0.62, 0.92, 0.62], at: [l, 0.46 + h * 0.92, (r() - 0.5) * 0.1], c: r() < 0.75 ? c : DRUM[(r() * 4) | 0], q: yawQ(r() * 6) }); }
      else if (q === 1) { for (const [l, h, f] of [[-0.52, 0, 0], [0.52, 0, 0], [0.02, 1, 0], [-0.4, 0, 0.98]]) P.push({ g: CRATE, s: [0.94, 0.94, 0.94], at: [l, 0.47 + h * 0.94, f], c: wood(), q: yawQ((r() - 0.5) * 0.35) }); }
      else for (const l of [-0.88, 0, 0.88]) for (let h = 0; h < 4; h++) P.push({ g: TYRE, s: [0.84, 0.25, 0.84], at: [l + (r() - 0.5) * 0.06, 0.125 + h * 0.25, (r() - 0.5) * 0.06], c: h === 3 || (h === 1 && l) ? 0xded0b4 : 0x1b1a19, q: yawQ(r() * 6) });
      this.thing(['tonnen', 'kratten', 'banden'][q], at[0], at[1], yaw, 0.7, P);
    }
    // houten poorten over de baan: raak je een poot, dan komt alles naar beneden
    for (let t = 0, n = 0; t < 900 && n < 3; t++) {
      const R = w.main, i = (r() * R.n) | 0, half = R.w[i] + 1.1; if (Math.abs(R.k[i]) > 0.006 || !this.free(R, i, 22)) continue; const a = this.side(R, i, half), b = this.side(R, i, -half); if (![a, b].every(([x, z]) => w.edgeAt(x, z) > 0.4 && w.edgeAt(x, z) < 2 && Math.abs(w.height(x, z) - R.y[i]) < 1.6 && this.clear(x, z, 1.2)) || this.things.some((o) => Math.hypot(o.x - R.x[i], o.z - R.z[i]) < half + 8)) continue;
      n++; this.busy.push([R, i, 40]); const P = [], c = PAINT[n % 4]; for (const s of [-1, 1]) { for (const f of [-0.45, 0.45]) P.push({ g: PLANK, s: [0.26, 6.9, 0.26], at: [s * half, 3.0, f], c: wood(), ground: true }); for (const h of [1.6, 3.6, 5.4]) P.push({ g: PLANK, s: [0.12, 0.2, 1.15], at: [s * half, h, 0], c: wood(), ground: true }); }
      for (let k = 0; k < 6; k++) { const l = (k - 2.5) * (half * 2 + 0.6) / 6, len = (half * 2 + 0.6) / 6; P.push({ g: PLANK, s: [len, 0.26, 0.26], at: [l, 6.0, -0.45], c: wood() }, { g: PLANK, s: [len, 0.26, 0.26], at: [l, 6.0, 0.45], c: wood() }, { g: PLANK, s: [len * 0.97, 1.05, 0.07], at: [l, 5.35, -0.62], c: k & 1 ? c : 0xded0b4 }); }
      this.thing('poort', R.x[i], R.z[i], face(R, i), half, P, [[-half, -half], [half, half]]);
    }
    // waarschuwing voor vallend gesteente, een stuk voor de plek zelf
    for (const z of this.zones) for (const s of [-1, 1]) { const i = z.R.at(z.i - Math.round(62 / z.R.step)); let at = null; for (const o of [1.1, 0.7, 1.6]) if ((at = spot(z.R, i, s * (z.R.w[i] + o), 0.8))) break; if (at) this.thing('bord', at[0], at[1], face(z.R, i), 0.3, [{ g: PLANK, s: [0.09, 2.3, 0.09], at: [0, 1.0, 0.06], c: 0x6b6258 }, { g: SIGN, s: [1.2, 1.2, 0.05], at: [0, 2.0, 0], c: 0xffffff }]); }
  }
  // Nieuwe race: alles staat weer overeind
  reset(seed) {
    this.rr = rng(seed * 7919 + 3); this.events.length = 0; this.active = false; for (const z of this.zones) { z.done = false; z.seen = -1; } this.boulders = this.zones.flatMap((z) => z.stones.map((s) => this.stone(s, z)));
    for (const o of this.things) this.stand(o); for (const h of this.heli) h.new = true; this.fury?.reset(seed);
  }
  stand(o) { o.broken = false; o.awake = 0; for (const p of o.pieces) { p.p = [...p.home]; p.q = [...p.hq]; p.v = [0, 0, 0]; p.w = [0, 0, 0]; p.awake = false; } } // weer overeind
  smash(o, c) {
    const r = this.rr, sp = Math.hypot(c.v[0], c.v[2]), gate = o.kind === 'poort'; o.broken = true; o.awake = 9; this.events.push({ t: 'kapot', kind: o.kind, a: sp, x: c.p[0] + c.f[0] * 1.5, y: c.p[1] + 0.2, z: c.p[2] + c.f[2] * 1.5, car: c });
    for (const p of o.pieces) { const near = gate ? clamp(1 - Math.hypot(p.p[0] - c.p[0], p.p[1] - c.p[1], p.p[2] - c.p[2]) / 6) : 1, k = near * (0.45 + r() * 0.75), out = (r() - 0.5) * sp * 0.35 * near; p.awake = true; p.v = [c.v[0] * k + c.x[0] * out + (r() - 0.5) * 2, (0.12 + r() * 0.22) * sp * near + (r() - 0.3) * 1.5, c.v[2] * k + c.x[2] * out + (r() - 0.5) * 2]; const s = (1 + sp * 0.3) * (gate ? 0.25 + near : 1); p.w = [(r() - 0.5) * s, (r() - 0.5) * s, (r() - 0.5) * s]; }
    const k = Math.min(0.15, o.drag * (1700 / c.spec.mass) ** 0.6); for (let i = 0; i < 3; i += 2) c.v[i] *= 1 - k; c.damage = Math.min(1, c.damage + 0.01); c.hit = Math.max(c.hit, 0.35);
  }
  fall(p, dt) { // losse stukken: vallen, stuiteren en plat blijven liggen
    p.v[1] -= G * dt; for (let k = 0; k < 3; k++) p.p[k] += p.v[k] * dt; spin(p.q, p.w, dt); const h = this.w.height(p.p[0], p.p[2]) + p.low; if (p.p[1] > h) return; p.p[1] = h; const sp = Math.hypot(p.v[0], p.v[2]); p.v[1] = p.v[1] < -2 ? p.v[1] * -0.32 : 0; const f = Math.max(0, 1 - dt * 5 - 0.05); p.v[0] *= f; p.v[2] *= f; for (let k = 0; k < 3; k++) p.w[k] *= 0.86;
    if (p.g !== BARREL && p.g !== CRATE) { const [a, b, c, d] = p.q, long = p.g === TYRE ? 1 : p.s[0] < p.s[1] && p.s[2] < p.s[1] ? 1 : 2, ax = long === 1 ? [2 * (a * b - c * d), 1 - 2 * (a * a + c * c), 2 * (b * c + a * d)] : [2 * (a * c + b * d), 2 * (b * c - a * d), 1 - 2 * (a * a + b * b)], up = p.g === TYRE || long === 2; // een plank of band kantelt naar zijn platte kant
      if (up) { const s = ax[1] < 0 ? -1 : 1; p.w[0] += -ax[2] * s * 9 * dt * 4; p.w[2] += ax[0] * s * 9 * dt * 4; } else { const l = Math.hypot(ax[0], ax[2]) || 1, s = (ax[1] < 0 ? -1 : 1) * Math.min(1, Math.abs(ax[1]) * 4); p.w[0] += (ax[2] / l) * s * 9 * dt * 4; p.w[2] -= (ax[0] / l) * s * 9 * dt * 4; } }
    if (sp < 0.4 && p.v[1] === 0 && Math.hypot(...p.w) < 0.6) p.awake = false;
  }

  // ---------- elke stap ----------
  step(dt, race) {
    const pl = race.player;
    // rotsen: los zodra de speler er precies op tijd bij is. Per keer dat hij langskomt een kans, en elke plek hooguit een keer per race.
    if (race.time > 5 && !pl.wrecked && !pl.finished) for (const z of this.zones) if (!z.done && z.seen !== pl.lap && pl.route === z.R && pl.speed > 9) { const d = ((z.i - pl.idx + z.R.n) % z.R.n) * z.R.step; if (d > 25 && d < 160 && d / pl.speed < z.time + 0.75) { z.seen = pl.lap; if (d / pl.speed > z.time * 0.6 && this.rr() < 0.62) this.drop(z); } }
    this.fury?.step(dt, race);
    if (this.active) for (let i = this.boulders.length; i--; ) {
      const b = this.boulders[i]; if (!b) continue; if (b.wait > 0 && (b.wait -= dt) <= 0) this.push(b, b.zone, this.rr()); if (!b.on || b.fly) continue; if (!b.still) { this.roll(b, dt); if (b.still) { this.crumble(b); continue; } }
      for (const c of race.cars) this.bump(c, b);
    }
    for (const c of race.cars) { const sp = Math.abs(c.speed); if (sp < 3 && !c.wrecked) continue; const { p, f, spec: s } = c, L = this.things, x = p[0], z = p[2]; for (let i = 0; i < L.length; i++) { const o = L[i]; if (o.broken) continue; const dx = o.x - x, dz = o.z - z, m = 4 + (o.kind === 'poort' ? o.rad : 2); if (dx * dx + dz * dz > m * m || Math.abs(p[1] - o.y) > (o.kind === 'poort' ? 5 : 2.6)) continue; if (this.touches(o, p, f, s.box)) this.smash(o, c); } }
    this.settle(dt);
  }
  settle(dt) { // losse stukken laten vallen
    for (const o of this.things) if (o.awake > 0) { o.awake -= dt; let n = 0; for (const p of o.pieces) if (p.awake) { this.fall(p, dt); n++; } if (!n) o.awake = 0; }
  }
  touches(o, p, f, box) { for (const e of [-1, -0.33, 0.33, 1]) { const x = p[0] + f[0] * e * box[2] * 0.75, z = p[2] + f[2] * e * box[2] * 0.75; for (const [ax, az, bx, bz] of o.lines) { const ux = bx - ax, uz = bz - az, l = ux * ux + uz * uz, t = l ? clamp(((x - ax) * ux + (z - az) * uz) / l) : 0; if ((ax + ux * t - x) ** 2 + (az + uz * t - z) ** 2 < (o.r + box[0]) ** 2) return true; } } return false; }
  bump(c, b) {
    const { p, f, v, w, spec: s } = c, d2 = (p[0] - b.p[0]) ** 2 + (p[1] - b.p[1]) ** 2 + (p[2] - b.p[2]) ** 2; if (d2 > 30) return;
    for (const o of [-1, 0, 1]) {
      const k = o * s.box[2] * 0.62, cx = p[0] + f[0] * k, cy = p[1] + 0.1 + f[1] * k, cz = p[2] + f[2] * k; let nx = cx - b.p[0], ny = cy - b.p[1], nz = cz - b.p[2]; const d = Math.hypot(nx, ny, nz) || 1, pen = b.r * 0.9 + s.box[0] * 0.85 - d; if (pen <= 0) continue; nx /= d; ny /= d; nz /= d; if (b.r < 0.7) { ny += 0.8; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
      const rx = cx - nx * s.box[0] * 0.8 - p[0], ry = cy - ny * 0.4 - p[1], rz = cz - nz * s.box[0] * 0.8 - p[2], a = Math.min(pen, 0.6) * 0.3; p[0] += nx * a; p[1] += ny * a; p[2] += nz * a; b.p[0] -= nx * a * 0.5; b.p[2] -= nz * a * 0.5;
      const vn = (v[0] + w[1] * rz - w[2] * ry - b.v[0]) * nx + (v[1] + w[2] * rx - w[0] * rz - b.v[1]) * ny + (v[2] + w[0] * ry - w[1] * rx - b.v[2]) * nz; if (vn >= 0) continue;
      const J = (-1.2 * vn) / (c.invMass(rx, ry, rz, nx, ny, nz) + 1 / b.mass); c.impulse(rx, ry, rz, nx * J, ny * J, nz * J); b.v[0] -= (nx * J) / b.mass; b.v[1] -= (ny * J) / b.mass; b.v[2] -= (nz * J) / b.mass; b.still = false; b.rest = 0;
      if (vn < -3) { c.hit = Math.max(c.hit, Math.min(1, -vn / 16)); c.events.push({ t: 'hit', a: -vn, x: cx - nx * s.box[0], y: cy - ny * s.box[0], z: cz - nz * s.box[0], n: [nx, ny, nz] }); if (b.r >= 0.7) { c.damage = Math.min(1, c.damage + Math.max(0, -vn - 5) * 0.022); if (-vn > (s.mass > 3000 ? 21 : 15) * (1 - 0.3 * c.damage)) c.wreck('steen'); else if (-vn > 9) c.topple(-vn * 0.05); } }
    }
  }

  // ---------- helikopters ----------
  // De eerste hangt rond de speler en scheert soms over hem heen, de tweede volgt de koploper. Bij bouwwerken over de baan klimmen ze op tijd.
  fly(dt, race) {
    const { w } = this, high = w.trees.length ? 25 : 15; if (!(dt > 0)) return;
    for (const h of this.heli) {
      h.t += dt; const lead = race.order[0], c = h.k ? ((lead.isPlayer && race.order[1]) || lead) : race.player, R = c.route, off = h.k ? 30 + 26 * Math.sin(h.t * 0.17 + 2) : 32 + 46 * Math.sin(h.t * 0.23 + 0.6), sp = c.wrecked ? 0 : Math.max(0, c.speed), i = R.at(c.idx + Math.round((off + sp * 1.05) / R.step)), j = R.at(i + 6), lat = (h.k ? 9 : 6.5) * Math.sin(h.t * 0.31 + h.k * 3);
      let y = R.y[i] + high + (h.k ? 9 : 0) + 2.5 * Math.sin(h.t * 0.4); for (const o of [w.arch, w.belt, w.ruin, w.log, w.lift, w.pier]) if (o) { const d = Math.hypot(o.x - h.p[0], o.z - h.p[2]); y = Math.max(y, lerp(o.y + 36, y, smooth(40, 95, d))); } if (w.cave && !w.cave.far(h.p[0], h.p[2], 95)) y = Math.max(y, w.cave.R.y[w.cave.i0] + w.cave.high + 14); { const g = w.main, d = Math.hypot(g.x[0] - h.p[0], g.z[0] - h.p[2]); y = Math.max(y, lerp(g.y[0] + 17, y, smooth(8, 40, d))); }
      const T = [R.x[i] - R.tz[i] * lat, y, R.z[i] + R.tx[i] * lat], om = 1.9; if (h.new) { h.p = [...T]; h.v = [0, 0, 0]; h.yaw = Math.atan2(R.tx[i], R.tz[i]); h.pitch = h.roll = 0; h.new = false; }
      const a = [0, 1, 2].map((k) => clamp((T[k] - h.p[k]) * om * om - 2 * om * h.v[k], -38, 38)); for (let k = 0; k < 3; k++) { h.v[k] += a[k] * dt; h.p[k] += h.v[k] * dt; } let g = -99; for (const q of [0, 0.5, 1]) g = Math.max(g, w.height(h.p[0] + h.v[0] * q, h.p[2] + h.v[2] * q)); if (h.p[1] < g + 9) { h.p[1] += (g + 9 - h.p[1]) * Math.min(1, dt * 4); h.v[1] = Math.max(h.v[1], 0); }
      const vh = Math.hypot(h.v[0], h.v[2]), yaw = vh > 5 ? Math.atan2(h.v[0], h.v[2]) : Math.atan2(c.p[0] - h.p[0], c.p[2] - h.p[2]), d = Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw)); h.yaw += clamp(d, -1.6, 1.6) * Math.min(1, dt * 1.8); const s = Math.sin(h.yaw), q = Math.cos(h.yaw), af = a[0] * s + a[2] * q, al = a[0] * q - a[2] * s, e = Math.min(1, dt * 3); h.pitch += (clamp(vh * 0.005 + af * 0.013, -0.35, 0.45) - h.pitch) * e; h.roll += (clamp(-al * 0.022, -0.5, 0.5) - h.roll) * e;
    }
  }
}
