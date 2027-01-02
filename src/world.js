// De wereld: routes, hoogtekaart, gebakken zonlicht en stenen. Geen three.js, zodat Node dit ook kan testen.
import { LIGHTS, covered, sunOf } from './light.js';
import { fbm, vnoise, clamp, lerp, smooth, rng, gullies } from './noise.js';
import { TRACKS } from './tracks.js';
import { Soil } from './soil.js';
import { TREES, plantTrees, plantPalms, canopyShade, findFalls } from './jungle.js';
import { Life } from './life.js';
import { Coast } from './coast.js';
import { Eruption, rise } from './eruption.js';
import { Cargo, hasCargo } from './cargo.js';
import { Sky } from './flight.js';
import { Decks, along, LIFT } from './decks.js';
import { Shift, Geysers, terraces } from './shift.js';
import { Cave, River, LIP, bed, cliff } from './cave.js';

export const SIZE = 1024, N = 768, CELL = SIZE / N, W = N + 1, HALF = SIZE / 2;
export const SUN = sunOf('dag');

function cr(p0, p1, p2, p3, t) {
  // centripetale Catmull-Rom
  const d = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1]), 0.5));
  const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), u = t1 + (t2 - t1) * t, o = [];
  for (let k = 0; k < p0.length; k++) {
    const A1 = ((t1 - u) * p0[k] + u * p1[k]) / t1;
    const A2 = ((t2 - u) * p1[k] + (u - t1) * p2[k]) / (t2 - t1);
    const A3 = ((t3 - u) * p2[k] + (u - t2) * p3[k]) / (t3 - t2);
    const B1 = ((t2 - u) * A1 + u * A2) / t2, B2 = ((t3 - u) * A2 + (u - t1) * A3) / (t3 - t1);
    o.push(((t2 - u) * B1 + (u - t1) * B2) / (t2 - t1));
  }
  return o;
}
function sampleRoute(pts, closed) {
  const raw = [], n = pts.length, segs = closed ? n : n - 3;
  for (let s = 0; s < segs; s++) {
    const g = (i) => (closed ? pts[(i + n) % n] : pts[i]);
    const o = closed ? s : s + 1;
    for (let j = 0; j < 80; j++) raw.push(cr(g(o - 1), g(o), g(o + 1), g(o + 2), j / 80));
  }
  raw.push(closed ? raw[0].slice() : pts[n - 2].slice());
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const len = cum[cum.length - 1], cnt = Math.round(len / 2), out = [];
  let k = 0;
  for (let i = 0; i < cnt + (closed ? 0 : 1); i++) {
    const d = (i / cnt) * len;
    while (k < cum.length - 2 && cum[k + 1] < d) k++;
    const f = (d - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]);
    out.push(raw[k].map((v, q) => lerp(v, raw[k + 1][q], f)));
  }
  const R = { n: out.length, len, step: len / cnt, closed, x: [], z: [], y: [], w: [], c: [], tx: [], tz: [], k: [], prog: [], mud: [], v: [] };
  for (const p of out) { R.x.push(p[0]); R.z.push(p[1]); R.y.push(p[2]); R.w.push(p[3]); R.c.push(clamp(p[4])); R.mud.push(0); if (p.length > 5) (R.u ??= []).push(p[5]); }
  const at = (i) => (closed ? (i + R.n) % R.n : clamp(i, 0, R.n - 1));
  for (let i = 0; i < R.n; i++) {
    const a = at(i - 1), b = at(i + 1), dx = R.x[b] - R.x[a], dz = R.z[b] - R.z[a], l = Math.hypot(dx, dz) || 1;
    R.tx.push(dx / l); R.tz.push(dz / l); R.prog.push(i / R.n);
  }
  for (let i = 0; i < R.n; i++) {
    const a = at(i - 3), b = at(i + 3);
    const cross = R.tx[a] * R.tz[b] - R.tz[a] * R.tx[b];
    R.k.push(Math.asin(clamp(cross, -1, 1)) / (6 * R.step)); // + = bocht naar rechts (x->z)
  }
  R.at = at;
  return R;
}

// Binnen of buiten de lus van de baan, per plek van het raster (1 = binnen)
function insideOf(R) {
  const A = new Uint8Array(W * W); for (let j = 0; j < W; j++) { const z = j * CELL - HALF + 1e-3, X = []; for (let i = 0; i < R.n; i++) { const k = (i + 1) % R.n, a = R.z[i], b = R.z[k]; if (a > z !== b > z) X.push(R.x[i] + (R.x[k] - R.x[i]) * (z - a) / (b - a)); } X.sort((a, b) => a - b);
    for (let q = 0; q + 1 < X.length; q += 2) for (let i = Math.max(0, Math.ceil((X[q] + HALF) / CELL)); i <= Math.min(N, Math.floor((X[q + 1] + HALF) / CELL)); i++) A[j * W + i] = 1; }
  return A;
}
export const DEEP = 40; // zo ver onder de wolkenzee ligt de bodem

export function buildWorld(id = 'ravijn') {
  const T = TRACKS[id], MAIN = T.main, BRANCH = T.branch, FORK = T.fork, MERGE = T.merge, land = T.land;
  const main = sampleRoute(MAIN, true);
  const near = (R, p) => { let b = 0, bd = 1e9; for (let i = 0; i < R.n; i++) { const d = (R.x[i] - p[0]) ** 2 + (R.z[i] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const iF = near(main, MAIN[FORK]), iM = near(main, MAIN[MERGE]);
  const branch = sampleRoute([MAIN[FORK - 1], MAIN[FORK], ...BRANCH, MAIN[MERGE], MAIN[MERGE + 1]], false);
  for (let i = 0; i < branch.n; i++) branch.prog[i] = lerp(main.prog[iF], main.prog[iM], i / (branch.n - 1));
  branch.from = iF; branch.to = iM;
  const world = { clock: 0, gale: 0 }, routes = [main, branch], flat = main.y.slice(); // flat: het verloop van de baan zonder schansen, plassen en meer; clock: tijd van de race, voor de golven

  // Bevroren meer: overal even hoog, ook waar de baan eroverheen gaat. at = 1 op de oever, kleiner is op het ijs.
  const lake = T.lake && { x: T.lake[0], z: T.lake[1], rx: T.lake[2], rz: T.lake[3], y: 0, at(x, z) { const a = (x - this.x) / this.rx, b = (z - this.z) / this.rz; return Math.hypot(a, b) + (fbm(x * 0.02 + 60, z * 0.02 + 15, 3) - 0.5) * 0.34; } };
  if (lake) { let s = 0, n = 0; for (let i = 0; i < main.n; i++) if (lake.at(main.x[i], main.z[i]) < 1) { s += main.y[i]; n++; } lake.y = s / n; for (let i = 0; i < main.n; i++) main.y[i] = lerp(main.y[i], lake.y, smooth(1.5, 1.05, lake.at(main.x[i], main.z[i]))); }


  // Strand en zee: de baan ligt daar op het strand zelf, dat schuin de zee in loopt
  const coast = T.sea ? new Coast() : null;
  if (coast) for (let i = 0; i < main.n; i++) main.y[i] = lerp(main.y[i], coast.ground(main.x[i], main.z[i]), coast.part(main.x[i], main.z[i]));

  // Schansen: oploop, scherpe rand, daarna een lager landingsvlak.
  const jumps = [];
  const jump = (R, p, h, up = 26, down = 7, side = 0, half = 0) => { // side: rand met een scheve schouder (-1 of 1), wie daar afzet kan omrollen
    const i0 = near(R, p); jumps.push({ R, i: i0, h, up, down, side, half, from: 0.6 }); // from: vanaf dit deel van de baanhelft begint de schouder
    for (let i = -Math.ceil(up / R.step); i <= Math.ceil(down / R.step); i++) {
      const d = i * R.step, j = R.at(i0 + i);
      const a = d <= 0 ? h * Math.pow(clamp(1 + d / up), 1.7) : h * (1 - smooth(0, down, d)); if (half) (R.kick ??= new Float32Array(R.n))[j] += a; else R.y[j] += a; // een halve schans komt pas in de hoogtekaart, zie kick
    }
  };
  for (const [k, ...a] of T.jumps) jump(routes[k], ...a);

  // De grote sprong: een gewone schans op de rand van een ravijn, met de overkant lager. Het ravijn zelf wordt uit de hoogtekaart gehakt.
  // a = meters voorbij de rand, s = dwars, + is de kant waar het ravijn doodloopt (binnen de lus)
  const gap = T.gap ? { ...T.gap, R: main } : null;
  if (gap) {
    jump(main, gap.at, gap.h, gap.up, 7); const i = (gap.i = jumps.at(-1).i); jumps.at(-1).big = true; Object.assign(gap, { x: main.x[i], z: main.z[i], tx: main.tx[i], tz: main.tz[i], y: main.y[i], w: main.w[i] });
    for (let d = 2; d < gap.len + 130; d += main.step) main.y[main.at(i + Math.round(d / main.step))] -= gap.drop * smooth(0, 6, d) * smooth(gap.len + 130, gap.len + 20, d);
    gap.local = (x, z) => ({ a: (x - gap.x) * gap.tx + (z - gap.z) * gap.tz, s: (x - gap.x) * gap.tz - (z - gap.z) * gap.tx });
    gap.depth = (x, z, n) => { const { a, s } = gap.local(x, z); if (a < -30 || a > gap.len + 40 || s > gap.head + 4) return 0; const off = smooth(gap.w + 3, gap.w + 16, Math.abs(s)), r = (n - 0.5) * 9 * off, close = smooth(gap.head * 0.45, gap.head, s) * gap.len * 0.42; return smooth(0.7 + close + r, 2.2 + close + r + off * 5, a) * smooth(gap.len - close + r, gap.len - 1.6 - close + r - off * 5, a) * smooth(gap.head + 3, gap.head - 5, s); };
    gap.ahead = (R, i) => { if (R !== main) return 1e9; const d = ((gap.i - i + main.n) % main.n) * main.step; return d > main.len / 2 ? d - main.len : d; }; // meters tot de rand, onder nul = erover
  }

  // Hemelvlucht: twee sprongen door het wolkendek, met een bergrug ertussen, zie flight.js
  const flight = T.sky ? new Sky(main, near, jump, T.sky) : null; if (flight) for (const f of [flight.up, flight.down]) jumps.find((j) => j.i === f.i).big = true;

  // Ketelvallei: het meer dat ontploft en de weg verlegt, zie shift.js
  const shift = T.ketel ? new Shift(T.ketel, main, branch) : null, geysers = T.geisers ? new Geysers(T.geisers, world) : null;

  const mudZone = (R, a, b) => { for (let i = near(R, a), e = near(R, b); ; i = R.at(i + 1)) { R.mud[i] = 1; if (i === e) break; } };
  for (const [a, b] of T.mud) mudZone(main, a, b);
  for (const R of routes) { // zachte overgang
    const m = R.mud.slice();
    for (let i = 0; i < R.n; i++) { let s = 0; for (let j = -5; j <= 5; j++) s += m[R.at(i + j)]; R.mud[i] = s / 11; }
  }

  // Doorwaadbare plassen: een kom in de baan met een vlak wateroppervlak. Water koelt de boost.
  const fords = [];
  const ford = (R, p, half = 13, side = 14) => { // side: zo ver loopt het water naast de baan door
    const i0 = near(R, p); let lo = 1e9;
    for (let i = -Math.ceil((half + 14) / R.step); i <= Math.ceil((half + 14) / R.step); i++) { const j = R.at(i0 + i), d = Math.abs(i * R.step), k = 1 - smooth(half * 0.5, half + 14, d); R.y[j] -= 1.15 * k; if (d < half) R.mud[j] *= 0.2; if (d < 3) lo = Math.min(lo, R.y[j]); }
    // Waar de weg achter de plas doorloopt naar beneden, komt er een drempel, anders steekt het water boven de weg uit.
    if (T.lava) for (let i = -Math.ceil((half + 48) / R.step); i <= Math.ceil((half + 48) / R.step); i++) { const j = R.at(i0 + i), d = Math.abs(i * R.step); if (d > half) R.y[j] = Math.max(R.y[j], lo + 0.52 + 0.4 * smooth(half, half + 11, d) - (d > half + 22 ? (d - half - 22) * 0.12 : 0)); }
    fords.push({ R, i: i0, x: R.x[i0], z: R.z[i0], tx: R.tx[i0], tz: R.tz[i0], y: lo + 0.52, l: half + 15, w: R.w[i0] + side });
  };
  for (const a of T.fords) ford(main, ...a);
  // In de modder loopt de weg vloeiend: geen bult waar je van loskomt, sprongen horen op droge grond
  for (const R of [main, branch]) { const y = R.y.slice(); for (let i = 0; i < R.n; i++) if (R.mud[i] > 0) { let s = 0, n = 0; for (let k = -12; k <= 12; k++) { const g = Math.exp(-k * k / 50); s += g * y[R.at(i + k)]; n += g; } R.y[i] = lerp(y[i], s / n, R.mud[i]); } }

  // Bruggen over lava: een vlak dek dat iets hoger ligt dan de weg ervoor en erna. at geeft de plek langs (a) en dwars op (s) de brug, null = te ver weg.
  const LONG = 16, RAIL = 9, bridges = (T.bridges || []).map(([k, p]) => {
    const R = routes[k], i0 = near(R, p), n = Math.ceil((LONG + RAIL + 6) / R.step), y = R.y[i0] + 0.8;
    for (let i = -Math.ceil(50 / R.step); i <= Math.ceil(50 / R.step); i++) { const j = R.at(i0 + i); R.y[j] = lerp(R.y[j], y, smooth(50, LONG + 3, Math.abs(i * R.step))); }
    return { R, i: i0, x: R.x[i0], z: R.z[i0], y, half: LONG, rail: LONG + RAIL, w: R.w[i0] + 1, at(x, z) {
      if (Math.hypot(x - this.x, z - this.z) > LONG + RAIL + 30) return null; let b = 0, bd = 1e9; for (let i = -n; i <= n; i++) { const j = R.at(i0 + i), d = (R.x[j] - x) ** 2 + (R.z[j] - z) ** 2; if (d < bd) { bd = d; b = i; } }
      const j = R.at(i0 + b), dx = x - R.x[j], dz = z - R.z[j]; return { a: b * R.step + dx * R.tx[j] + dz * R.tz[j], s: dz * R.tx[j] - dx * R.tz[j], nx: -R.tz[j], nz: R.tx[j] };
    } };
  });

  // Grot, watervallen en rivier, zie cave.js. f = waterval: rand (x, z), valrichting (dx, dz), halve breedte, hoogte van de rand en van het water eronder
  const cave = T.cave ? new Cave(main, near, T.cave) : null, river = T.river ? new River(T.river) : null, cascades = (T.cascades || []).map((c) => {
    const out = (o, d) => ({ dx: -o.tz * d * (cave?.side ?? 1), dz: o.tx * d * (cave?.side ?? 1) });
    if (c.raam) { const o = cave.frame(cave.mid, 0), p = cave.frame(cave.mid, o.w + LIP + 0.4); return { ...out(o, 1), x: p.x, z: p.z, half: c.half, top: o.y + cave.top(cave.mid) - 0.4, base: river.pools[0].y, speed: 2.6, raam: true }; }
    if (c.uitgang) { const o = cave.frame(cave.len + 1.6, 0), f = fords.reduce((a, b) => (Math.hypot(a.x - o.x, a.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? a : b)); return { dx: o.tx, dz: o.tz, x: o.x, z: o.z, half: c.half, top: o.y + cave.top(cave.len) - 0.6, base: f.y, speed: 1.6, uitgang: true }; }
    const i = near(main, c.at), side = c.side, off = c.off ?? 7, u = (main.w[i] + off) * side, f = fords.find((q) => Math.hypot(q.x - main.x[i], q.z - main.z[i]) < 9), base = f ? f.y : main.y[i] - 0.4; return { dx: main.tz[i] * side, dz: -main.tx[i] * side, x: main.x[i] - main.tz[i] * u, z: main.z[i] + main.tx[i] * u, half: c.half, top: base + c.high, base, speed: 2, droog: !f };
  }), lone = cascades.filter((f) => !f.raam && !f.uitgang);

  const finish = (R, i0, n) => { R.path = true; R.from = main.at(i0); R.to = main.at(i0 + n); for (let i = 0; i < R.n; i++) R.prog[i] = lerp(main.prog[R.from], main.prog[R.to], i / (R.n - 1)); routes.push(R); return R; };
  // Droge paden met een eigen idee, zie paths in tracks.js: een klim met een sprong terug, heuvels, een beek of een dek op palen over de weg
  const special = ({ i0, n, side, w, line, hoog, hops, plas, dek, bord, ijs }) => {
    const pts = [], seg = Math.round(n / 5), off = (u) => along(line, u, true) * side, rise = (u) => { let s = 0; for (let k = -4; k <= 4; k++) s += along(hoog, clamp(u + k * 2.2 / (n * main.step))); return s / 9; };
    for (let q = -1; q <= seg + 1; q++) { const u = q / seg, i = main.at(i0 + Math.round(u * n)), d = Math.min(u, 1 - u) * n * main.step, s = off(clamp(u)); pts.push([main.x[i] - main.tz[i] * s, main.z[i] + main.tx[i] * s, 0, lerp(main.w[i] * 0.7, w, smooth(0, 50, d)), main.c[i], u]); }
    const R = sampleRoute(pts, false), at = (u) => { let b = 0; for (let i = 0; i < R.n; i++) if (Math.abs(R.u[i] - u) < Math.abs(R.u[b] - u)) b = i; return b; }, mi = (i) => main.at(i0 + Math.round(clamp(R.u[i]) * n)); R.firm = true; R.bord = bord; R.ijs = !!ijs;
    for (let i = 0; i < R.n; i++) { const u = clamp(R.u[i]), m = clamp(u) * n, a = main.at(i0 + Math.floor(m)), b = main.at(a + 1), d = Math.min(u, 1 - u) * n * main.step; R.y[i] = lerp(lerp(main.y[a], main.y[b], m % 1), lerp(flat[a], flat[b], m % 1), smooth(8, 36, d)) + rise(u); }
    for (const [u, h, up, down, drop = 0, scheef = 0] of hops) { const i = at(u); jump(R, [R.x[i], R.z[i]], h, up, down, scheef); for (let j = i + 1; j < R.n; j++) R.y[j] -= drop * smooth(0, down, (j - i) * R.step); }
    for (const [u, half] of plas) { const i = at(u), y = R.y[i]; for (let j = 0; j < R.n; j++) R.y[j] = lerp(R.y[j], y, smooth(half + 34, half + 12, Math.abs(j - i) * R.step)); ford(R, [R.x[i], R.z[i]], half, 2.5); }
    if (dek) { const free = (i) => Math.abs(off(R.u[i])) > main.w[mi(i)] + R.w[i] + 1; let a = 0, b = R.n - 1; while (!free(a)) a++; while (!free(b)) b--; R.dek = [a, b]; R.soort = dek; } // het dek begint waar het pad los is van de weg
    return finish(R, i0, n);
  };
  // Droge paden: smalle richels naast een modderstuk. Ze volgen de baan op afstand, iets hoger, en komen er verderop weer op uit.
  const paths = (T.paths || []).map(({ mud: k, at, side, pre = 62, post = 62, off = 19, rise = 4, w = 4.6, ease = 84, line, hoog = [[0, 0], [1, 0]], hops = [], plas = [], dek, bord, ijs }) => {
    const [a, b] = at || T.mud[k], i0 = near(main, a) - Math.round(pre / main.step), n = near(main, b) + Math.round(post / main.step) - i0; if (line) return special({ i0, n, side, w, line, hoog, hops, plas, dek, bord, ijs }); const seg = Math.round(n / 8), pts = [];
    for (let q = -1; q <= seg + 1; q++) {
      const u = (q / seg) * n, i = main.at(i0 + Math.round(u)), d = Math.min(u, n - u) * main.step, s = smooth(0, ease, d) * off * side, h = smooth(ease * 0.25, ease, d);
      pts.push([main.x[i] - main.tz[i] * s, main.z[i] + main.tx[i] * s, lerp(main.y[i], flat[i] + rise, h), lerp(main.w[i] * 0.7, w, smooth(0, ease * 0.6, d)), main.c[i]]);
    }
    return finish(sampleRoute(pts, false), i0, n);
  });
  const branches = [branch, ...paths].sort((a, b) => a.from - b.from); // alle zijroutes, op volgorde langs de baan

  const decks = paths.some((R) => R.dek) ? new Decks(paths.filter((R) => R.dek)) : null;

  // Streefsnelheid per punt (bochten, met remafstand).
  for (const R of routes) {
    for (let i = 0; i < R.n; i++) R.v[i] = Math.min(60, Math.sqrt(12.5 * (land.grip ?? 1) * (R.ijs && Math.abs(R.u[i] - 0.5) < 0.24 ? 1 - land.slick * 0.9 : lake && lake.at(R.x[i], R.z[i]) < 1.05 ? 1 - land.slick * 0.9 : 1) / Math.max(0.0015, Math.abs(R.k[i]))));
    for (let pass = 0; pass < 2; pass++) for (let i = R.n - 1; i >= 0; i--) { const j = R.at(i + 1); R.v[i] = Math.min(R.v[i], Math.sqrt(R.v[j] ** 2 + 2 * 9 * R.step)); }
  }

  // Grove basishoogte: gewogen gemiddelde van de routes, zodat het land meeloopt met de baan.
  const G = 65, base = new Float32Array(G * G), can = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = (i / (G - 1) - 0.5) * SIZE, z = (j / (G - 1) - 0.5) * SIZE; let s = 0, y = 0, c = 0;
    for (const R of routes) for (let q = 0; q < R.n; q += 4) {
      if (flight && R === main && flight.part(q)) continue; // de bergrug telt niet mee voor het dal
      const d2 = (R.x[q] - x) ** 2 + (R.z[q] - z) ** 2, w = 1 / (d2 * d2 + 9e4); s += w; y += w * R.y[q]; c += w * R.c[q];
    }
    base[j * G + i] = y / s; can[j * G + i] = c / s;
  }
  const coarse = (A, x, z) => {
    const u = clamp(x / SIZE + 0.5, 0, 0.9999) * (G - 1), v = clamp(z / SIZE + 0.5, 0, 0.9999) * (G - 1), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * G + i;
    return lerp(lerp(A[o], A[o + 1], a), lerp(A[o + G], A[o + G + 1], a), b);
  };

  // Afstand en hoogte van de dichtstbijzijnde baan stempelen in het raster.
  const M = W * W, H = new Float32Array(M), dist = new Float32Array(M).fill(99), side = new Float32Array(M), mud = new Float32Array(M);
  const wSum = new Float32Array(M), ySum = new Float32Array(M), edge = new Float32Array(M).fill(99), eMain = new Float32Array(M).fill(99), ePath = new Float32Array(M).fill(99), kick = new Float32Array(M), eFirm = paths.some((R) => R.firm) && new Float32Array(M).fill(99), yFirm = eFirm && new Float32Array(M), two = shift && { eOld: eMain, iOld: new Int16Array(M).fill(-1), sOld: new Float32Array(M), eNew: new Float32Array(M).fill(99), sNew: new Float32Array(M) }; // eFirm, yFirm: paden waarvan het wegdek precies op hoogte ligt, ook hoog op een richel. eMain, ePath: afstand tot de rand van de hoofdbaan en van het dichtstbijzijnde pad
  let low = null; const eRidge = flight && new Float32Array(M).fill(99), yRidge = flight && new Float32Array(M); // low = edge zonder de bergrug
  for (const R of flight ? [...routes, null] : routes) stamp(R || main, !R);
  function stamp(R, up) {
    if (up) low = edge.slice();
    const d2 = new Float32Array(M).fill(1e9), idx = new Int32Array(M).fill(-1), rad = Math.ceil((T.abyss === undefined && !up ? 52 : 100) / CELL);
    for (let i = 0; i < R.n; i++) {
      if (flight && R === main && flight.part(i) !== (up ? 2 : 0)) continue;
      if (R.dek && i > R.dek[0] + 2 && i < R.dek[1] - 2) continue; // onder een dek blijft het land zoals het is
      const cx = Math.round((R.x[i] + HALF) / CELL), cz = Math.round((R.z[i] + HALF) / CELL);
      for (let b = Math.max(0, cz - rad); b <= Math.min(N, cz + rad); b++) for (let a = Math.max(0, cx - rad); a <= Math.min(N, cx + rad); a++) {
        const e = (a * CELL - HALF - R.x[i]) ** 2 + (b * CELL - HALF - R.z[i]) ** 2, o = b * W + a;
        if (e < d2[o]) { d2[o] = e; idx[o] = i; }
      }
    }
    for (let o = 0; o < M; o++) {
      const i = idx[o]; if (i < 0) continue;
      const x = (o % W) * CELL - HALF, z = ((o / W) | 0) * CELL - HALF;
      const along = (x - R.x[i]) * R.tx[i] + (z - R.z[i]) * R.tz[i];
      const lat = Math.abs((x - R.x[i]) * -R.tz[i] + (z - R.z[i]) * R.tx[i]);
      const d = Math.max(lat, Math.sqrt(d2[o]) - R.step), f = clamp(Math.abs(along) / R.step), q = R.at(i + Math.sign(along));
      const y = lerp(R.y[i], R.y[q], f), wd = lerp(R.w[i], R.w[q], f), e = d - wd;
      if (up) { eRidge[o] = e; yRidge[o] = y; } else { const w = Math.pow(1 - smooth(-3, 34, e), 3) * (R.firm && !R.dek ? smooth(-1, 5, eMain[o]) : 1) + 1e-5; /* een richel of bult naast de weg tilt de weg zelf niet op */ wSum[o] += w; ySum[o] += w * y; }
      if (R.kick) kick[o] = lerp(R.kick[i], R.kick[q], f) * smooth(4, -3, (x - R.x[i]) * -R.tz[i] + (z - R.z[i]) * R.tx[i]) * (1 - smooth(1, 6, e));
      if (two && (R === main || R === branch)) { const s = (x - R.x[i]) * -R.tz[i] + (z - R.z[i]) * R.tx[i]; if (R === main) { two.iOld[o] = i; two.sOld[o] = s; } else { two.eNew[o] = e; two.sNew[o] = s; } }
      if (R === main) eMain[o] = Math.min(eMain[o], e); else if (R.firm) { if (e < eFirm[o]) { eFirm[o] = e; yFirm[o] = y; } } else if (R.path) ePath[o] = Math.min(ePath[o], e);
      if (e < edge[o]) { edge[o] = e; dist[o] = d; side[o] = (x - R.x[i]) * -R.tz[i] + (z - R.z[i]) * R.tx[i]; }
      mud[o] = Math.max(mud[o], lerp(R.mud[i], R.mud[q], f) * (1 - smooth(-2.5, 2, e + (vnoise(x * 0.2, z * 0.2) - 0.5) * 5)));
    }
  }
  // Extra rotsruggen langs een lijn van punten, zodat je een bocht niet over open terrein kunt afsnijden
  const ridges = []; for (const { line, wide, high } of T.ridges || []) for (let i = 1; i < line.length; i++) ridges.push([...line[i - 1], ...line[i], wide, high]);
  const ridgeAt = (x, z) => { let m = 0; for (const [ax, az, bx, bz, wide, high] of ridges) { const ux = bx - ax, uz = bz - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)), d = Math.hypot(ax + ux * t - x, az + uz * t - z); if (d < wide) m = Math.max(m, high * smooth(wide, wide * 0.45, d)); } return m; };
  // Vulkaan: een kegel met geulen in de flank en een krater. Lava: per plek de afstand tot de rand van de dichtstbijzijnde stroom of het dichtstbijzijnde meer (onder nul = erin).
  const coneAt = T.cone ? (x, z) => {
    const [X, Z, R, high, C] = T.cone, dx = x - X, dz = z - Z, d = Math.hypot(dx, dz) + (fbm(x * 0.03 + 5, z * 0.03 + 2, 3) - 0.5) * 9; if (d > R) return 0; if (d < C) return high - 15 * smooth(C, C - 9, d);
    const u = 1 - (d - C) / (R - C), g = fbm(dx / d * 6 + 20, dz / d * 6 + d * 0.004, 3) - 0.5; return high * Math.pow(u, 1.75) + g * 22 * smooth(0, 0.3, u) * smooth(1, 0.75, u);
  } : null;
  const flows = (T.lava || []).map((l) => ({ ...l, pts: l.line ? sampleRoute([l.line[0].map((v, k) => 2 * v - l.line[1][k]), ...l.line, l.line.at(-1).map((v, k) => 2 * v - l.line.at(-2)[k])].map((p) => [...p, 0, 0, 0]), false) : { n: 1, x: [l.at[0]], z: [l.at[1]] } }));
  const hot = flows.length ? new Float32Array(M).fill(99) : null;
  const pour = (hot, list) => { for (const { pts, w: w0, up = 0 } of list) for (let i = 0; i < pts.n; i++) { const w = w0 + up * (coneAt ? smooth(5, 45, coneAt(pts.x[i], pts.z[i])) : 0), rad = Math.ceil((w + 40) / CELL), cx = Math.round((pts.x[i] + HALF) / CELL), cz = Math.round((pts.z[i] + HALF) / CELL); for (let b = Math.max(0, cz - rad); b <= Math.min(N, cz + rad); b++) for (let a = Math.max(0, cx - rad); a <= Math.min(N, cx + rad); a++) { const d = Math.hypot(a * CELL - HALF - pts.x[i], b * CELL - HALF - pts.z[i]) - w, o = b * W + a; if (d < hot[o]) hot[o] = d; } } };
  if (hot) pour(hot, flows.filter((l) => !l.ditch));
  if (hot) for (let o = 0; o < M; o++) if (hot[o] < 90) { const x = (o % W) * CELL - HALF, z = ((o / W) | 0) * CELL - HALF; hot[o] += (vnoise(x * 0.11 + 4, z * 0.11) - 0.5) * 4.5 * smooth(-1, 4, edge[o]) + (vnoise(x * 0.4, z * 0.4) - 0.5) * 1.2; } // grillige oever
  // Nooit lava op de weg: ernaast blijft een berm vrij en waar een stroom kruist ligt een brug. under: wat je onder het dek ziet, de auto's rijden op hot en H
  const under = bridges.length ? { hot: hot.slice(), cells: [] } : null;
  if (under) { for (const b of bridges) { const c = (v) => clamp(Math.round((v + HALF) / CELL), 0, N), rad = b.half + 20; for (let j = c(b.z - rad); j <= c(b.z + rad); j++) for (let i = c(b.x - rad); i <= c(b.x + rad); i++) { const q = b.at(i * CELL - HALF, j * CELL - HALF); if (q && Math.abs(q.a) < b.half && Math.abs(q.s) < b.w + 14) under.cells.push({ o: j * W + i, b, s: Math.abs(q.s) }); } }
    pour(hot, flows.filter((l) => l.ditch)); }
  if (hot) { const open = new Set(under?.cells.filter((c) => c.s > c.b.w + 0.4).map((c) => c.o)); for (let o = 0; o < M; o++) if (hot[o] < 8 && !open.has(o)) hot[o] = Math.max(hot[o], Math.min(8, 6.5 - edge[o])); }
  const inside = T.abyss === undefined ? null : insideOf(main);
  const wet = river ? new Float32Array(M).fill(-99) : null; // peil van de rivier per plek
  if (cave) cave.posts = [-17, 5, 20].map((d) => cave.mid + d); // pilaren in het open raam
  // Na al het andere: het wegdek van een eigen pad op de juiste hoogte, met een rafelige rand, en geen heuvel door een dek heen
  const firm = (h, o, x, z, n3) => {
    if (eFirm && eFirm[o] < 7.5) h = lerp(h, yFirm[o] + (vnoise(x * 0.22 + 7, z * 0.22) - 0.5) * 0.18 + (n3 - 0.5) * 0.06, smooth(5.6 + n3 * 1.6, 2, eFirm[o]) * smooth(-0.5, 3.5, eMain[o]));
    const d = decks?.over(x, z, 4); if (d && eMain[o] > -0.5) { const R = d.R, end = Math.min(d.i - R.dek[0], R.dek[1] - d.i) * R.step; h = Math.min(h, d.y - LIFT - 0.02 - 1.5 * smooth(4, 16, end)); } return h;
  };
  const terrace = (h, s) => { const t = h / s, f = Math.floor(t); return (f + smooth(0.42, 0.95, t - f) * 0.86 + (t - f) * 0.14) * s; };
  for (let o = 0; o < M; o++) {
    const x = (o % W) * CELL - HALF, z = ((o / W) | 0) * CELL - HALF;
    const b = coarse(base, x, z), c = coarse(can, x, z);
    const n1 = fbm(x * 0.0085 + 3, z * 0.0085 + 9, 4), n2 = fbm(x * 0.045 + 50, z * 0.045, 4), n3 = vnoise(x * 0.35, z * 0.35);
    const mesa = smooth(0.62 - c * 0.42, 0.74 - c * 0.34, n1 + (n2 - 0.5) * 0.12 + land.mesa);
    const tall = land.tall * (20 + 46 * smooth(0.3, 0.7, fbm(x * 0.006 + 40, z * 0.006 + 70, 2)) * (0.45 + 0.55 * c));
    const dune = (n2 - 0.42) * 9 * land.dune + (n3 - 0.5) * 0.7;
    const cone = coneAt ? coneAt(x, z) : 0, foot = cone > 0 ? smooth(0, 9, cone) : 0, shore = T.isle === undefined ? 0 : Math.pow(x ** 4 + z ** 4, 0.25) + (fbm(x * 0.007 + 90, z * 0.007, 3) - 0.5) * 84; // eiland: ronde hoeken en een grillige kust
    let rel = mesa * tall * (1 - foot) * (1 - 0.9 * smooth(HALF - 105, HALF - 68, shore)) + dune + cone;
    const e = low ? low[o] : edge[o];
    if (inside) { // bergkam: buiten de lus de afgrond in, binnen de lus toppen
      const y0 = wSum[o] > 0 ? ySum[o] / wSum[o] : b, floor = T.abyss - DEEP; let h;
      if (inside[o]) { const rid = 1 - Math.abs(2 * fbm(x * 0.011 + 13, z * 0.011 + 4, 4) - 1), up = (5 + 58 * Math.pow(rid, 1.6) * (0.35 + 0.65 * c)) * smooth(0, 26 + 46 * (1 - c), e + (n2 - 0.5) * 9 - 1.5) * lerp(1, 0.55, smooth(60, 30, e)) + dune * 0.5 * smooth(0, 8, e); h = lerp(y0, b, smooth(20, 60, e)) + clamp(e, 0, 9) * 0.1 + up; if (up > 4) h = lerp(h, h - up + 4 + terrace(up - 4 + (n2 - 0.5) * 6, land.step), 0.6 * smooth(4, 9, up)); }
      else {
        const i0 = Math.hypot(x - main.x[0] + 10, z - main.z[0]), calmer = Math.max(smooth(120, 60, i0), ...fords.map((f) => smooth(46, 26, Math.hypot(f.x - x, f.z - z)))), m = 3.2 + 5.5 * smooth(0.40, 0.70, vnoise(x * 0.028 + 5, z * 0.028)) + 17 * calmer + (n2 - 0.5) * 5, d = e - m;
        h = y0 - clamp(e - 1.5, 0, 9) * 0.10 + 0.75 * smooth(0.52, 0.66, vnoise(x * 0.05 + 40, z * 0.05)) * smooth(1.5, 4, e) * smooth(1, -1.5, d) * (0.4 + n3) * (1 - calmer);
        if (d > 0) { const drop = d * (1.15 + 1.3 * smooth(3, 12, d)) + (n1 - 0.5) * 10 * smooth(4, 20, d); h = y0 - drop; h = lerp(h, y0 - terrace(drop + (n2 - 0.5) * 7, 13), 0.75 * smooth(3, 9, d)); h = Math.max(h + (n2 - 0.5) * 7 * smooth(2, 10, d), floor); }
        if (e > 60) h = Math.min(h, lerp(b, floor, smooth(20, 60, e)));
      }
      if (ePath[o] > 0 && eMain[o] > 0 && ePath[o] + eMain[o] < 13) h += smooth(0.1, 2, Math.min(ePath[o], eMain[o])) * (1 - smooth(10.5, 13, ePath[o] + eMain[o])) * (1.1 + 2.2 * smooth(0.3, 0.75, n3));
      h += smooth(0, 6, e) * ((n3 - 0.5) * 1.1 + (vnoise(x * 0.75, z * 0.75) - 0.5) * 0.8) + (1 - smooth(-1, 3, e)) * ((vnoise(x * 0.22 + 7, z * 0.22) - 0.5) * 0.24 + (n3 - 0.5) * 0.07) - mud[o] * (0.28 + 0.24 * smooth(0.45, 0.75, vnoise(x * 0.16 + 31, z * 0.16)));
      h = firm(h, o, x, z, n3); if (gap) h = lerp(h, Math.min(h, floor), gap.depth(x, z, n2));
      H[o] = lerp(h, floor, smooth(HALF - 40, HALF - 12, Math.max(Math.abs(x), Math.abs(z)))); continue;
    }
    const wall = smooth(0, 15, e + (n2 - 0.5) * 9 - 1.5);
    const y0 = wSum[o] > 0 ? ySum[o] / wSum[o] : b;
    let h = lerp(y0 + clamp(e, 0, 9) * 0.10, b + rel, wall);
    const up = h - y0;
    if (up > 3) h = lerp(h, y0 + 3 + terrace(up - 3 + (n2 - 0.5) * 5, land.step), smooth(3, 7, up) * (1 - foot * 0.75));
    if (wall > 0.02) h += (n3 - 0.5) * 1.1 * wall + (vnoise(x * 0.75, z * 0.75) - 0.5) * 0.8 * wall;
    if (ridges.length && e > 0.5) { const r = ridgeAt(x, z); if (r > 0) h += r * smooth(0.5, 7, e) * (0.75 + 0.5 * n3); }
    if (coast) { const k = coast.part(x, z), d = coast.d(x, z); h = lerp(d < 200 ? Math.max(h, 2.6) : h, coast.ground(x, z) + kick[o], k); }
    // rotsrand tussen de baan en een droog pad, zodat je ziet waar het pad loopt
    if (ePath[o] > 0 && eMain[o] > 0 && ePath[o] + eMain[o] < 13 && !(hot && hot[o] < 4)) h += smooth(0.1, 2, Math.min(ePath[o], eMain[o])) * (1 - smooth(10.5, 13, ePath[o] + eMain[o])) * (1.1 + 2.2 * smooth(0.3, 0.75, n3));
    // hobbels, sporen en modderkuilen op de baan
    const on = 1 - smooth(-1, 3, e);
    h += on * ((vnoise(x * 0.22 + 7, z * 0.22) - 0.5) * 0.24 + (n3 - 0.5) * 0.07);
    h -= mud[o] * (0.28 + 0.24 * smooth(0.45, 0.75, vnoise(x * 0.16 + 31, z * 0.16)));
    h = firm(h, o, x, z, n3);
    if (flight) { if (h > 40 && e > 0) h = lerp(h, Math.max(y0, 40 + 13 * (1 - Math.exp((40 - h) / 13))), smooth(0, 20, e)); h = flight.carve(flight.shape(h, x, z, eRidge[o], yRidge[o], n2, n3), x, z, n2); }
    if (lake) h = lerp(h, lake.y, smooth(1.16, 1.0, lake.at(x, z)));
    if (shift) { const m = terraces(T.terras, x, z); if (m > 0) h = lerp(h, Math.max(h, y0 + m), smooth(1, 7, e)); h = shift.carve(h, x, z, n2, n3, eMain[o], two.eNew[o]); }
    if (cave) h = cave.carve(h, x, z, n3 * 0.5 + n2 * 0.5);
    if (e > 0.5) for (const f of lone) h = lerp(h, cliff(f, h, x, z, n3 * 0.5 + n2 * 0.5), smooth(0.5, 4, e));
    if (river) { const q = river.at(x, z); if (q.d < 9) { h = bed(h, q, e); if (q.d < 3) wet[o] = q.y; } }
    // de lava ligt verzonken in een bedding die het gladde verloop van het land volgt, met een lage wal ernaast
    if (hot && hot[o] < 12) { const d = hot[o], bed = lerp(y0, b + cone, wall); h = lerp(h, bed + 0.5 * smooth(0, 3, d) * wall, smooth(10, 1.5, d) * wall); h -= 1.35 * smooth(1.4, -1.6, d); }
    const rim = T.isle === undefined ? smooth(HALF - 60, HALF - 12, Math.max(Math.abs(x), Math.abs(z))) : smooth(HALF - 66, HALF - 14, shore);
    H[o] = lerp(h, T.isle === undefined ? (coast ? lerp(4, coast.ground(x, z), coast.part(x, z)) : 4) : T.isle - 9, rim);
  }
  // Erosie: regen slijt geulen in de hellingen en schuift steile wanden plaatselijk naar achteren. Naast de weg, bij water, bij de grot en rond de watervallen blijft alles zoals het is.
  if (land.erode) {
    const old = H.slice(), take = (u, v) => { u = clamp(u, 0, N - 0.001); v = clamp(v, 0, N - 0.001); const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i; return lerp(lerp(old[o], old[o + 1], a), lerp(old[o + W], old[o + W + 1], a), b); };
    for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) {
      const o = j * W + i, e = edge[o]; if (e < 5) continue; const x = i * CELL - HALF, z = j * CELL - HALF, sx = (old[o + 3] - old[o - 3]) / (6 * CELL), sz = (old[o + 3 * W] - old[o - 3 * W]) / (6 * CELL), steep = Math.hypot(sx, sz); if (steep < 0.12) continue;
      let k = smooth(5, 11, e) * smooth(0.12, 0.7, steep) * land.erode; if (river) k *= smooth(4, 12, river.at(x, z).d); for (const f of cascades) k *= smooth(f.half + 3, f.half + 12, Math.hypot(x - f.x, z - f.z)); if (cave && k > 0) { const q = cave.local(x, z, 20); if (q) k *= Math.max(smooth(12, 26, Math.abs(q.s) - main.w[q.i]), smooth(4, 20, Math.max(-q.a, q.a - cave.len))); } if (k < 0.01) continue;
      const g = gullies(x, z, sx, sz, 0.055), back = (g - 0.25) * 3.4 * k * smooth(0.5, 1.6, steep) / CELL; H[o] = take(i + (sx / steep) * back, j + (sz / steep) * back) + (g - 0.3) * 1.7 * k;
    }
  }
  // De geul onder een brug: diep onder het dek, en verderop weer gelijk met de rest van de stroom
  const seen = under ? { H: H.slice(), kind: null } : null;
  if (under) for (const { o, b, s } of under.cells) { const deck = s <= b.w + 0.4, g = lerp(H[o], Math.min(H[o], b.y - 3.6 * smooth(5, -0.5, under.hot[o])), smooth(b.w + 14, b.w + 4, s)); seen.H[o] = g; H[o] = deck ? b.y : g; }
  // Een warme bron en een beek langs een pad liggen in een kom: naast de baan komt de oever overal boven het water uit
  for (const f of fords) if (hot || f.R.path) for (let o = 0; o < M; o++) { const x = (o % W) * CELL - HALF - f.x, z = ((o / W) | 0) * CELL - HALF - f.z, a = Math.abs(x * f.tx + z * f.tz), b = Math.abs(z * f.tx - x * f.tz); if (a > f.l + 5 || b > f.w + 5 || edge[o] < 1) continue; const k = Math.max(smooth(f.w - 9, f.w - 3, b), smooth(f.l - 8, f.l - 2, a)) * smooth(1, 5, edge[o]), berm = f.R.path ? smooth(8, 5, eMain[o]) * smooth(1, 3, eMain[o]) * smooth(0.3, 2, edge[o]) : 0; H[o] = Math.max(H[o], lerp(H[o], f.y + 0.4 + vnoise(x * 0.3, z * 0.3) * 0.5, berm)); /* wal tussen de beek en de weg */ H[o] = Math.max(H[o], lerp(H[o], f.y + 0.5 + vnoise(x * 0.3, z * 0.3) * 0.8, k)); }
  // Scheve schouders: aan een kant loopt de schans naar de rand toe op, zodat de auto daar scheef loskomt.
  for (const { R, i, up, down, side, from } of jumps) if (side) {
    const wd = R.w[i], rad = Math.ceil((up + wd + 8) / CELL), cx = Math.round((R.x[i] + HALF) / CELL), cz = Math.round((R.z[i] + HALF) / CELL);
    for (let b = Math.max(0, cz - rad); b <= Math.min(N, cz + rad); b++) for (let a = Math.max(0, cx - rad); a <= Math.min(N, cx + rad); a++) {
      const dx = a * CELL - HALF - R.x[i], dz = b * CELL - HALF - R.z[i], d = dx * R.tx[i] + dz * R.tz[i], l = (dz * R.tx[i] - dx * R.tz[i]) * side;
      if (d < -up || d > down) continue;
      H[b * W + a] += clamp((l - wd * from) * 0.42, 0, wd * (1 - from) * 0.42) * (1 - smooth(wd, wd + 6, l)) * (d <= 0 ? Math.pow(1 + d / up, 1.7) : 1 - smooth(0, down, d));
    }
  }

  if (shift) shift.split(H, W, CELL, HALF, { ...two, ePath: ePath.map((e, o) => Math.min(e, eFirm ? eFirm[o] : 99)), edge, side }); // van hier af is H de grond van voor de klap
  const bumps = []; // inslagen van de uitbarsting, zie eruption.js
  const height = (x, z) => {
    const u = clamp((x + HALF) / CELL, 0, N - 0.001), v = clamp((z + HALF) / CELL, 0, N - 0.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i;
    const p = H[o] + (H[o + 1] - H[o]) * a, q = H[o + W] + (H[o + W + 1] - H[o + W]) * a; let h = p + (q - p) * b; for (let k = 0; k < bumps.length; k++) h += rise(bumps[k], x, z); if (shift) h += shift.drop(x, z); return h;
  };
  const sampler = (A) => (x, z) => {
    const u = clamp((x + HALF) / CELL, 0, N - 0.001), v = clamp((z + HALF) / CELL, 0, N - 0.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i;
    return lerp(lerp(A[o], A[o + 1], a), lerp(A[o + W], A[o + W + 1], a), b);
  };
  const normal = (x, z, out) => {
    const e = 0.7, dx = height(x + e, z) - height(x - e, z), dz = height(x, z + e) - height(x, z - e), l = Math.hypot(dx, 2 * e, dz);
    out[0] = -dx / l; out[1] = (2 * e) / l; out[2] = -dz / l; return out;
  };

  // Een beek langs een pad houdt op bij de wal langs de hoofdbaan
  const offMain = sampler(eMain); for (const f of fords) if (f.R.path) f.dry = (x, z) => offMain(x, z) < 3;
  // diepte van het water op een plek (0 = droog)
  const waterAt = (x, z) => { for (const f of fords) { const a = (x - f.x) * f.tx + (z - f.z) * f.tz, b = (z - f.z) * f.tx - (x - f.x) * f.tz; if (Math.abs(a) < f.l && Math.abs(b) < f.w) return f.dry?.(x, z) ? 0 : Math.max(0, f.y - height(x, z)); } if (wet) { const l = wet[clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N)]; return l > -90 ? Math.max(0, l - height(x, z)) : 0; } if (shift) return shift.depth(x, z, height(x, z)); return coast ? Math.max(0, coast.water(x, z, world.clock, world.gale) - height(x, z)) : 0; };

  // Berghutten: zo vlak mogelijk naast de baan, met de voorkant naar de baan. De grond eronder wordt afgevlakt.
  const huts = []; for (const p of T.huts || []) {
    const i0 = near(main, p), far = sampler(edge); let best = null;
    for (let k = -20; k <= 20; k += 2) for (const s of [-1, 1]) for (const e of [10, 13, 17, 22]) {
      const i = main.at(i0 + k), u = (main.w[i] + e) * s, x = main.x[i] - main.tz[i] * u, z = main.z[i] + main.tx[i] * u, h = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].map(([a, b]) => height(x + a, z + b)), lo = Math.min(...h), c = Math.max(...h) - lo + Math.abs(lo - main.y[i]) * 0.4 + e * 0.04;
      if (far(x, z) < 9 || (lake && lake.at(x, z) < 1.1) || huts.some((o) => Math.hypot(o.x - x, o.z - z) < 24) || fords.some((f) => Math.hypot(f.x - x, f.z - z) < f.w + 6)) continue;
      if (!best || c < best.c) best = { c, x, z, y: h.reduce((a, b) => a + b) / 5, yaw: Math.atan2(main.tz[i] * s, -main.tx[i] * s) };
    }
    if (!best || best.c > 13) continue; huts.push(best);
    for (let b = -10; b <= 10; b++) for (let a = -10; a <= 10; a++) { const i = Math.round((best.x + HALF) / CELL) + a, j = Math.round((best.z + HALF) / CELL) + b, o = j * W + i; H[o] = lerp(best.y, H[o], Math.max(smooth(5.5, 12, Math.hypot(i * CELL - HALF - best.x, j * CELL - HALF - best.z)), smooth(5, 2, edge[o]))); }
  }

  // Onder het dak van de grot, in de rivier of onder een waterval groeit en staat niets. room = extra ruimte
  const bare = gap ? (x, z, room = 0) => { const { a, s } = gap.local(x, z); return (a > -6 - room && a < gap.len + 6 + room && s < gap.head + 4 + room) || height(x, z) < T.abyss + 4; } : cave || cascades.length ? (x, z, room = 0) => { if (cave) { const q = cave.local(x, z, 40); if (q && q.a > -3 - room && q.a < cave.len + 3 + room && Math.abs(q.s) < main.w[q.i] + 15 + room) return true; } for (const f of cascades) { const px = x - f.x, pz = z - f.z, a = px * f.dx + pz * f.dz, s = Math.abs(px * f.dz - pz * f.dx); if (a > -14 - room && a < 13 + room && s < f.half + 2 + room) return true; } return !!wet && waterAt(x, z) > 0; } : null;
  const empty = shift ? (x, z, room = 0) => shift.moves(x, z, Math.max(0, room)) || shift.at(x, z) < 1.04 || geysers.list.some((g) => (g.x - x) ** 2 + (g.z - z) ** 2 < (g.r + 3 + Math.max(0, room)) ** 2) : bare; // waar de grond gaat zakken, in het meer en bij een geiser
  const bareAll = decks ? (x, z, room = 0) => !!decks.over(x, z, 1.5 + Math.max(0, Math.min(5, room))) || (empty ? empty(x, z, room) : false) : empty; // op en onder een dek evenmin
  // Stenen: groot langs de wanden, een paar kleinere op de baan.
  const rocks = [], r = rng(77);
  for (let t = 0; t < 5200 && rocks.length < land.rocks; t++) {
    const x = (r() - 0.5) * (SIZE - 130), z = (r() - 0.5) * (SIZE - 130), u = clamp(Math.round((x + HALF) / CELL), 0, N), v = clamp(Math.round((z + HALF) / CELL), 0, N), e = edge[v * W + u];
    if (shift && (shift.moves(x, z, 3) || geysers.list.some((g) => Math.hypot(g.x - x, g.z - z) < g.r + 3))) continue;
    if (coast && coast.d(x, z) < 62) continue; // het strand blijft schoon
    if (e > 45 && r() > 0.25) continue;
    const big = r(), rad = 0.35 + 2.6 * big * big * big * big + (e > 8 ? 0.8 * r() * r() : 0);
    if (e < rad + 0.8) { if (e < -2.5 || rad > 0.6 || r() > 0.2) continue; }
    if ((bare && bare(x, z, rad - 8) && (e < 1 || cave?.cover(x, z) > 0)) || huts.some((o) => Math.hypot(o.x - x, o.z - z) < 9 + rad) || (lake && lake.at(x, z) < 1.04) || (hot && hot[v * W + u] < 1 + rad) || (T.isle !== undefined && height(x, z) < T.isle)) continue; // niet in een hut, op het ijs, in de lava of in zee
    const dk = decks?.over(x, z, rad + 0.5); if (dk && height(x, z) + rad * 1.4 > dk.y - 0.8) continue; // steekt niet door een dek
    rocks.push({ x, z, y: height(x, z) + rad * 0.1, r: rad, rot: r() * 6.28, sq: 0.6 + r() * 0.5, v: (r() * 3) | 0 });
  }
  if (cave) for (const a of cave.posts) { const f = cave.frame(a, 0), q = cave.frame(a, f.w + 3.1); rocks.push({ x: q.x, z: q.z, y: f.y + 1, r: 1.5, hidden: true }); }
  // Verkoolde bomen: dode stammen op de as, dicht bij de baan zijn ze hard
  const stumps = []; for (let t = 0; t < 6000 && stumps.length < (land.stumps || 0); t++) {
    const R = routes[r() < 0.75 ? 0 : 1], i = (r() * R.n) | 0, s = (r() < 0.5 ? -1 : 1) * (R.w[i] + 4 + r() * r() * 48), x = R.x[i] - R.tz[i] * s, z = R.z[i] + R.tx[i] * s, o = clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N), n = [0, 1, 0];
    if (edge[o] < 4 || (hot && hot[o] < 3) || normal(x, z, n)[1] < 0.84 || (T.isle !== undefined && height(x, z) < T.isle + 2) || vnoise(x * 0.02 + 7, z * 0.02) < 0.42 || rocks.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 1.5) || stumps.some((k) => Math.hypot(k.x - x, k.z - z) < 4)) continue;
    stumps.push({ x, z, y: height(x, z), s: 0.7 + r() * 0.7, rot: r() * 6.28, tilt: (r() - 0.5) * 0.3, v: (r() * 2) | 0, near: edge[o] < 14 });
  }
  // Een stam is een paal: hard over zijn hele hoogte, zie rocks() in vehicle.js. Dicht bij de baan telt hij ook mee bij het neerzetten van publiek en spullen, verderop alleen bij het botsen.
  const far = [], stam = (t, dik, hoog, near, r = 0.72) => (near ? rocks : far).push({ x: t.x, z: t.z, y: t.y + 0.9, r, hidden: true, dik, top: t.y + hoog });
  for (const k of stumps) stam(k, 0.26 * k.s, 5 * k.s, k.near);
  // Bouwwerk over de baan: een natuurlijke boog of een lopende band, met poten waar je tegenaan kunt rijden
  const over = (p, extra) => { const i = near(main, p), o = { x: main.x[i], z: main.z[i], y: main.y[i], tx: main.tx[i], tz: main.tz[i], half: main.w[i] + extra }; return o; }, arch = T.arch && over(T.arch, 7), pier = T.pier && over(T.pier, 3), belt = T.belt && over(T.belt, 3.5), ruin = T.ruin && over(T.ruin, 2.6), log = T.log && over(T.log, 9);
  for (const [o, rad, up] of [[arch, 4.2, 2], [belt, 1.1, 1], [ruin, 1.5, 1]]) if (o) for (const s of [-1, 1]) rocks.push({ x: o.x - o.tz * o.half * s, z: o.z + o.tx * o.half * s, y: o.y + up, r: rad, hidden: true });
  for (const h of huts) rocks.push({ x: h.x, z: h.z, y: h.y + 1.4, r: 4.4, hidden: true });
  const lift = T.lift && over(T.lift, 7); if (lift) for (const s of [-1, 1]) rocks.push({ x: lift.x - lift.tz * lift.half * s, z: lift.z + lift.tx * lift.half * s, y: lift.y + 1, r: 1.1, hidden: true });
  // Pier: rijen palen in het strand, met een brede doorgang in het midden. Het wrak ligt net buiten de baan in de branding.
  if (pier) { pier.posts = [-4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => Math.sign(k) * (10 + (Math.abs(k) - 1) * 8)); for (const u of pier.posts) for (const v of [-2, 2]) { const x = pier.x - pier.tz * u + pier.tx * v, z = pier.z + pier.tx * u + pier.tz * v; rocks.push({ x, z, y: height(x, z) + 0.9, r: 0.72, hidden: true }); } }
  const wreck = T.wreck && { x: T.wreck[0], z: T.wreck[1], y: height(...T.wreck), yaw: 1.32, long: 44 }, tower = T.tower && { x: T.tower[0], z: T.tower[1], y: height(...T.tower) };
  if (wreck) for (let k = -4; k <= 4; k++) rocks.push({ x: wreck.x + Math.sin(wreck.yaw) * k * 5, z: wreck.z + Math.cos(wreck.yaw) * k * 5, y: wreck.y + 1, r: Math.abs(k) === 4 ? 2.6 : 4.4, hidden: true });
  if (tower) rocks.push({ x: tower.x, z: tower.z, y: tower.y + 1, r: 4, hidden: true });
  // Palen onder de dekken, nooit op de weg eronder. Wie ertegenaan rijdt, merkt het
  if (decks) for (const R of decks.list) { R.posts = []; for (let i = R.dek[0] + 3; i < R.dek[1] - 2; i += 4) for (const s of [-1, 1]) { const u = s * (R.w[i] - 0.35), x = R.x[i] - R.tz[i] * u, z = R.z[i] + R.tx[i] * u, g = height(x, z); if (R.y[i] - g < 0.5 || sampler(eMain)(x, z) < 1.2) continue; R.posts.push({ i, s, x, z, g }); if (R.y[i] - g > 2.6) rocks.push({ x, z, y: g + 0.9, r: 0.72, hidden: true }); } }
  // Bomen: stammen dicht bij de baan zijn hard, met een onzichtbare steen als botsvorm
  const falls = T.falls ? findFalls(fords.filter((f) => f.R === main), height) : null, trees = land.plants ? plantTrees({ routes, edgeAt: sampler(edge), height, normal, rocks, spots: [ruin, log, lift].filter(Boolean), fords, falls, lake, wood: land.wood, bare: bareAll }, land.plants) : [];
  for (const t of trees) stam(t, Math.max(0.3, t.trunk * 1.25), TREES[t.k].top * t.s, edge[clamp(Math.round((t.z + HALF) / CELL), 0, N) * W + clamp(Math.round((t.x + HALF) / CELL), 0, N)] < 14, Math.max(0.72, t.trunk * 1.25));
  // Publiek, breekbare spullen en losse rotsen. Tenten en busjes komen ook als onzichtbare steen in de lijst.
  const life = new Life({ id, routes, main, branches, jumps, fords, bridges, waterAt: coast ? (x, z) => (coast.d(x, z) < 17 ? 1 : waterAt(x, z)) : waterAt, height, normal, mudAt: sampler(mud), edgeAt: sampler(edge), rocks, trees, arch, belt, ruin, log, lift, pier, falls, cave, gap, flight, bare: bareAll, shift, hotAt: hot ? sampler(hot) : null, isle: T.isle });
  if (T.cone) life.fury = new Eruption({ main, jumps, height, mudAt: sampler(mud), hotAt: sampler(hot), cone: T.cone }, life, bumps);
  if (T.gale && hasCargo(id)) life.cargo = new Cargo({ main, height, coast }, life, id);
  const palms = land.palms ? plantPalms({ routes, edgeAt: sampler(edge), height, normal, rocks, coast, life, mudAt: sampler(mud), jumps }, land.palms) : []; for (const t of palms) stam(t, 0.3 * t.s, 8 * t.s, sampler(edge)(t.x, t.z) < 14);
  if (shift) { life.shift = shift; for (const g of geysers.list) g.y = (g.when === 2 ? shift.after[clamp(Math.round((g.z + HALF) / CELL), 0, N) * W + clamp(Math.round((g.x + HALF) / CELL), 0, N)] : height(g.x, g.z)); shift.plan(life, T.ketel.stenen, T.ketel.veld); }
  const grid = new Map(), key = (x, z) => (Math.floor(x / 8) + 200) * 1000 + Math.floor(z / 8) + 200;
  for (const k of [...rocks, ...far]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = key(k.x + a * 8, k.z + b * 8); (grid.get(q) || grid.set(q, []).get(q)).push(k); }
  // Bomen die pas bij het tekenen een plek krijgen (wild.js en foliage.js) komen er hier bij. null = weer weg, als het landschap opnieuw wordt opgebouwd
  const was = new Map(), plant = (l) => { if (!l) { for (const [q, o] of was) if (o) grid.set(q, o); else grid.delete(q); return was.clear(); }
    for (const t of l) { const k = { x: t.x, z: t.z, y: t.y + 0.9, r: 0.72, hidden: true, dik: t.dik, top: t.y + t.hoog }; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = key(k.x + a * 8, k.z + b * 8), o = grid.get(q); if (!was.has(q)) { was.set(q, o); grid.set(q, o ? o.slice() : []); } grid.get(q).push(k); } } };
  const rocksNear = (x, z) => grid.get(key(x, z)) || [];

  // Ondergrond op en langs de baan: 0 = los zand, midden = aangereden aarde, 0,65 = grind, 1 = kale rots
  const kind = new Float32Array(M).fill(0.45);
  for (let o = 0; o < M; o++) if (edge[o] < 12) { const x = (o % W) * CELL - HALF, z = ((o / W) | 0) * CELL - HALF; kind[o] = clamp(0.47 + (coarse(can, x, z) - 0.58) * 0.8 + (fbm(x * 0.013 + 80, z * 0.013 + 20, 3) - 0.5) * 2.3); if (land.kinds) kind[o] = lerp(0.47, kind[o], land.kinds); if (land.slick) kind[o] = Math.min(kind[o], lerp(1, 0.6, smooth(-2, 1, edge[o]))); }
  if (coast) for (let o = 0; o < M; o++) kind[o] = lerp(kind[o], 0.36, coast.part((o % W) * CELL - HALF, ((o / W) | 0) * CELL - HALF)); // vast zand
  if (lake) for (let o = 0; o < M; o++) kind[o] = lerp(kind[o], 1, smooth(1.05, 0.98, lake.at((o % W) * CELL - HALF, ((o / W) | 0) * CELL - HALF))); // 1 = ijs op een baan met slick

  for (const R of paths) if (R.ijs) for (let i = 0; i < R.n; i++) { const k = smooth(0.30, 0.20, Math.abs(R.u[i] - 0.5)), c = Math.ceil((R.w[i] + 2) / CELL), a = Math.round((R.x[i] + HALF) / CELL), b = Math.round((R.z[i] + HALF) / CELL); if (k > 0) for (let q = -c; q <= c; q++) for (let p = -c; p <= c; p++) { const o = (b + q) * W + a + p, x = (a + p) * CELL - HALF, z = (b + q) * CELL - HALF; kind[o] = Math.max(kind[o], k * smooth(R.w[i] + 0.8, R.w[i] - 1, Math.hypot(x - R.x[i], z - R.z[i]) + (vnoise(x * 0.3, z * 0.3) - 0.5) * 2)); } } // blauw ijs in een geul
  // Lava is kind boven de 1 (tot 2), met kale rots als oever. heat: hoe heet de lucht is, 1 = vlak naast de lava, 0 = ver weg
  if (hot) for (let o = 0; o < M; o++) if (hot[o] < 3) kind[o] = Math.max(kind[o], smooth(3, 1.5, hot[o])) + smooth(0.9, -0.9, hot[o]);
  if (seen) { const own = new Set(under.cells.map((c) => c.o)); for (let o = 0; o < M; o++) if (!own.has(o)) seen.H[o] = H[o]; seen.kind = kind.slice(); for (const { o } of under.cells) if (under.hot[o] < 3) seen.kind[o] = Math.max(Math.min(kind[o], 1), smooth(3, 1.5, under.hot[o])) + smooth(0.9, -0.9, under.hot[o]); }
  const heat = hot ? hot.map((d) => smooth(34, 9, d)) : null, kindAt = sampler(kind);

  Object.assign(world, { id, track: T, routes, main, branch, paths, branches, jumps, fords, waterAt, H, dist, side, edge, mud, kind, height, normal, mudAt: sampler(mud), edgeAt: shift ? ((a, b) => (x, z) => (shift.open ? b : a)(x, z))(sampler(shift.edge0), sampler(shift.edge1)) : sampler(edge), shift, geysers, edgeLater: shift ? sampler(shift.edge1) : null, kindAt, heatAt: heat ? sampler(heat) : null, lavaAt: hot ? (x, z) => clamp((kindAt(x, z) - 1) * 1.6) : null, flows, bridges, seen, hotAt: hot ? sampler(hot) : null, isle: T.isle, stumps, rocks, rocksNear, plant, arch, belt, ruin, log, falls, lake, lift, huts, trees, palms, life, slick: land.slick || 0, grip: land.grip ?? 1, suck: land.suck ?? 1, coast, pier, wreck, tower, cave, cascades, river, bare: bareAll, decks, gap, flight, abyss: T.abyss });
  // Nevel en water van een waterval koelen de motor, zie vehicle.js: 1 = net zo goed als regen, 3 = recht onder het vallende water
  world.sprayAt = cascades.length ? (x, z) => { let m = 0; for (const f of cascades) { const px = x - f.x, pz = z - f.z, a = px * f.dx + pz * f.dz, s = Math.abs(px * f.dz - pz * f.dx) - f.half; if (f.uitgang) { if (s < 6) m = Math.max(m, 3 * smooth(2.5, 1, Math.abs(a - 2.6)), smooth(16, 6, Math.abs(a - 2.6))); continue; } m = Math.max(m, smooth(16, 4, s) * smooth(-18, -8, a) * smooth(f.raam ? 52 : 24, 10, a)); } return m; } : null;
  world.soil = new Soil(world, SIZE); // modderlaag waar de wielen sporen in drukken
  world.top = (x, z) => height(x, z) + world.soil.at(x, z); // bovenkant van wat je ziet: grond plus modder
  world.floor = decks ? (x, z, y) => decks.under(x, z, y)?.y ?? world.top(x, z) : (x, z) => world.top(x, z); // waar iets op hoogte y op terechtkomt: het dek, of de grond met modder
  return world;
}

// Zonlicht en omgevingsschaduw vooraf berekenen. Rij voor rij, zodat de laadbalk kan bewegen.
export function* bakeLight(world, light = 'dag') {
  const SUN = sunOf(light, world.track); world.light = light; world.rain = world.track.look.snow ? 0 : LIGHTS[light].rain; // regen koelt de motor, in een sneeuwstorm niet
  const { H } = world, sun = new Float32Array(W * W), ao = new Float32Array(W * W);
  const hx = SUN[0] / Math.hypot(SUN[0], SUN[2]), hz = SUN[2] / Math.hypot(SUN[0], SUN[2]), sl = (SUN[1] / Math.hypot(SUN[0], SUN[2])) * CELL * LIGHTS[light].lift; // schaduw van wanden iets korter dan echt, anders ligt de hele canyon in het donker
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      let vis = 1; const h0 = H[j * W + i] + 0.25;
      for (let s = 1.5; s < 130; s += s < 16 ? 1 : 2.5) {
        const a = Math.round(i + hx * s), b = Math.round(j + hz * s); if (a < 0 || b < 0 || a > N || b > N) break;
        const c = (h0 + sl * s - H[b * W + a]) / (s * 0.05 + 0.5) + 0.6; if (c < vis) { vis = c; if (vis <= 0) break; }
      }
      sun[j * W + i] = clamp(vis);
    }
    if (j % 48 === 0) yield j / W * 0.8;
  }
  // omgevingsschaduw: hoogte vergeleken met een vervaagde kopie op twee schalen
  const blur = (src, r) => {
    let A = src;
    for (let p = 0; p < 2; p++) for (const [st, ln] of [[1, W], [W, 1]]) {
      const O = new Float32Array(W * W);
      for (let q = 0; q < W; q++) { let s = 0; const g = (i) => A[q * ln + clamp(i, 0, N) * st]; for (let i = -r; i <= r; i++) s += g(i); for (let i = 0; i < W; i++) { O[q * ln + i * st] = s / (2 * r + 1); s += g(i + r + 1) - g(i - r); } }
      A = O;
    }
    return A;
  };
  const b1 = blur(H, 3), b2 = blur(H, 14); yield 0.95;
  for (let o = 0; o < W * W; o++) ao[o] = clamp(1 - Math.max(0, b1[o] - H[o]) * 0.2 - Math.max(0, b2[o] - H[o]) * 0.028, 0.18, 1);
  if (world.trees.length || world.palms.length) canopyShade(world.trees.length ? world : { trees: world.palms }, sun, ao, W, CELL, HALF, SUN); // gevlekte schaduw onder het bladerdak
  if (world.decks) for (const R of world.decks.list) for (let i = R.dek[0]; i <= R.dek[1]; i++) for (let u = -R.w[i]; u <= R.w[i]; u += 0.7) for (let v = 0; v < 2; v++) { // schaduw van een dek op de grond, in de richting van de zon
    const x = R.x[i] + R.tx[i] * v - R.tz[i] * u, z = R.z[i] + R.tz[i] * v + R.tx[i] * u, up = R.y[i] - world.height(x, z); if (up < 1.2) continue; const d = up * Math.hypot(SUN[0], SUN[2]) / SUN[1] * 0.72, a = Math.round((x - hx * d + HALF) / CELL), b = Math.round((z - hz * d + HALF) / CELL); if (a < 0 || b < 0 || a > N || b > N || world.decks.over(a * CELL - HALF, b * CELL - HALF)) continue; sun[b * W + a] = Math.min(sun[b * W + a], 0.22); }
  // In de grot komt geen zon. Bij de uiteinden en achter het open raam valt nog hemellicht naar binnen.
  if (world.cave) { const c = world.cave; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = i * CELL - HALF, z = j * CELL - HALF; if (c.far(x, z, 30)) continue; const k = c.cover(x, z); if (k <= 0) continue; const o = j * W + i; sun[o] = lerp(sun[o], 0.42 * smooth(0.62, 1, c.glow(x, z)), k); ao[o] = lerp(ao[o], c.glow(x, z), k); } }
  // Onder het wolkendek vallen geen scherpe schaduwen, en in de lucht boven de kloven staat een wagen in de volle zon
  if (world.flight) for (let o = 0; o < W * W; o++) { if (covered(light) && H[o] < world.flight.lid((o % W) * CELL - HALF, ((o / W) | 0) * CELL - HALF)) sun[o] = lerp(sun[o], 0.85, 0.8); if (world.flight.over((o % W) * CELL - HALF, ((o / W) | 0) * CELL - HALF)) { sun[o] = 1; ao[o] = 1; } }
  world.sun = sun; world.ao = ao;
  if (world.shift) { const S = world.shift, o = Object.create(world); o.shift = null; o.H = S.after; for (const _ of bakeLight(o, light)); S.sun = o.sun; S.ao = o.ao; world.sunAt = (x, z) => (S.open ? S.sun : sun)[clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N)]; return; }
  world.sunAt = (x, z) => sun[clamp(Math.round((z + HALF) / CELL), 0, N) * W + clamp(Math.round((x + HALF) / CELL), 0, N)];
}
// Korte controlesom van de hoogtekaart, zodat verouderde zichtbaarheidsdata opvalt.
export function worldHash(world) { let h = 7; for (let o = 0; o < W * W; o += 37) h = (Math.imul(h, 31) + Math.round(world.H[o] * 20)) | 0; return (h >>> 0).toString(16); }
