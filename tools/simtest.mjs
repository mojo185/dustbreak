// Rijdt hele races zonder beeld: komen alle auto's rond, en hoe vaak gaat het mis?
import { buildWorld, bakeLight, worldHash } from '../src/world.js';
import { PVS } from '../src/pvs.js';
import { Race } from '../src/race.js';
import { Cup, RACES, ROUNDS, POINTS } from '../src/cup.js';
import { LIGHTS } from '../src/light.js';
import { Garage, MODELS, PRIZES, botModels } from '../src/garage.js';
const LIGHT_OF = (i) => { const c = new Cup(); c.log = Array(i).fill([]); return Object.hasOwn(LIGHTS, c.light) ? c.light : 'onbekend'; };
import { readBots, botTypes } from '../src/bots.js';
import { LEVELS, cleanLevel } from '../src/driver.js';
import { TRACKS } from '../src/tracks.js';
import { CORE, full, gust, span, spoutAt, swell } from '../src/gale.js';
import { Car, SPECS, collideCars } from '../src/vehicle.js';
import { COIL, MOST, bikeGear, carGear } from '../src/axles.js';
const w = buildWorld(); for (const _ of bakeLight(w)); let bad = 0; const verbose = process.argv.includes('-v');
const worlds = Object.keys(TRACKS).map((id) => { if (id === w.id) return w; const o = buildWorld(id); for (const _ of bakeLight(o)); return o; });
for (const o of worlds) if (worldHash(o) !== PVS[o.id]?.hash) { bad++; console.log(o.id, 'zichtbaarheidsdata verouderd: draai node tools/build-pvs.mjs FOUT'); }
for (const type of Object.keys(SPECS)) { // stilstaan op de startlijn: de auto moet rustig blijven staan
  const c = new Car(type, w); c.place(w.main.x[5], w.main.z[5], w.main.tx[5], w.main.tz[5]); for (let i = 0; i < 600; i++) c.step(1 / 120);
  const sp = Math.hypot(...c.v), ok = sp < 0.3 && c.u[1] > 0.95; if (!ok) bad++; console.log(type, 'rust', sp.toFixed(3), c.u[1].toFixed(3), ok ? 'ok' : 'FOUT');
}
const check = (name, ok) => { if (!ok) bad++; console.log(name, ok ? 'ok' : 'FOUT'); }, put = (type, i, v) => { const c = new Car(type, w), R = w.main; c.place(R.x[i], R.z[i], R.tx[i], R.tz[i]); c.v = [R.tx[i] * v, 0, R.tz[i] * v]; return c; };
{ // ophanging: past altijd in de voorraad (anders verdwijnen de draagarmen van wie als laatste getekend wordt) en komt bij elk wiel uit, van uitgeveerd tot ingedrukt
  let most = 0, coils = 0, off = 0; for (const [type, s] of Object.entries(SPECS)) for (const k of [0, 0.3, 1]) for (const turn of [-s.steer, 0, s.steer]) { let n = 0, m = 0; for (const h of new Car(type, w).wheels) { if (h.twin) continue; const y = h.y - s.L * (1 - k), X = s.bike ? 0 : h.x; let near = 9; const set = (kind, r, ...p) => { if (kind === COIL) m++; else n++; if (!p.every(Number.isFinite)) near = NaN; for (const i of [0, 3]) near = Math.min(near, Math.hypot(p[i] - X, p[i + 1] - y, p[i + 2] - h.z)); }; if (s.bike) bikeGear(set, h, y, h.front ? turn : 0, (q) => [q, 0.6, h.z - 0.345], 5); else carGear(set, type, s, h, y, h.front ? turn : 0, 0.4, 5); if (!(near < 0.2)) off++; } most = Math.max(most, n); coils = Math.max(coils, m); }
  check(`wielen zitten vast, hoogstens ${most} stangen`, !off && most <= MOST && coils <= 4);
}
{ // van achteren rammen: alleen fataal bij veel schade of een veel zwaardere voorligger
  const ram = (mine, other, damage) => { const a = put(mine, 30, 55), b = put(other, 37, 15); a.damage = damage; a.input.gas = 1; for (let t = 0; t < 240; t++) { a.step(1 / 120); b.step(1 / 120); collideCars(a, b); } return !!a.wrecked; };
  check('rammen zonder schade', !ram('pickup', 'pickup', 0) && !ram('buggy', 'pickup', 0)); check('rammen met veel schade', ram('pickup', 'pickup', 0.8)); check('rammen van een veel zwaardere', ram('buggy', 'kolos', 0) && ram('super', 'monster', 0));
}
{ // botsen op een vlakke proefbaan: schuren en aantikken mag, een echte ram niet
  const flat = { height: () => 0, normal: (x, z, n) => { n[0] = 0; n[1] = 1; n[2] = 0; }, mudAt: () => 0, rocksNear: () => [] }, car = (type, x, z, v, vx = 0) => { const c = new Car(type, flat); c.place(x, z, 0, 1); c.v = [vx, 0, v]; c.hold0 = v; return c; };
  const crash = (a, b) => { for (let t = 0; t < 300; t++) { for (const c of [a, b]) { c.input.gas = c.speed < c.hold0 ? 1 : 0; c.step(1 / 120); } collideCars(a, b); } return (a.wrecked ? 'a' : '') + (b.wrecked ? 'b' : ''); };
  const behind = (a, b, dv) => crash(car(a, 0, 0, 20 + dv), car(b, 0.3, 8, 20)), beside = (a, b, dv) => crash(car(a, 0, 0, 28, dv), car(b, SPECS[a].box[0] + SPECS[b].box[0] + 1, 0, 28)), small = Object.keys(SPECS).filter((t) => SPECS[t].mass < 3000), cars = small.filter((t) => t !== 'motor');
  check('langs een monstertruck schuren maakt niets stuk', cars.every((t) => beside('monster', t, 6) === '' && beside(t, 'monster', 6) === '')); check('achterop een monstertruck rijden maakt niets stuk', cars.every((t) => behind(t, 'monster', 11) === ''));
  check('een echte ram van een monstertruck wel', small.every((t) => behind('monster', t, 18) === 'b')); check('vol met de motor op een monstertruck is einde rit', behind('motor', 'monster', 18) === 'a');
  check('een motor verdraagt lichte stootjes', Object.keys(SPECS).every((t) => beside(t, 'motor', 4) === '' && behind(t, 'motor', 5) === '' && behind('motor', t, 5) === '')); check('een motor is het kwetsbaarst', behind('pickup', 'motor', 11) === 'b' && cars.every((t) => t === 'buggy' || behind('pickup', t, 11) === ''));
  // sturen: de motor volgt het stuur zonder weg te glijden, hangt de goede kant op en komt vlot weer recht
  { // op een echte baan draait de motor sneller dan elk ander voertuig, en met een half ingedrukte stick al ruim
    const R = w.main, turn = (type, v, steer) => { let a = 0, n = 0; for (let i = 7; i < R.n; i += Math.ceil(R.n / 12)) { const c = put(type, i, 0); for (let t = 0; t < 50; t++) c.step(1 / 120); c.v = c.f.map((q) => q * v); const h = Math.atan2(c.v[0], c.v[2]); for (let t = 0; t < 100; t++) { c.input.steer = Math.min(steer, t / 25); c.input.gas = c.speed < v ? 1 : 0; c.step(1 / 120); } if (c.wrecked) continue; const d = h - Math.atan2(c.v[0], c.v[2]); a += Math.atan2(Math.sin(d), Math.cos(d)); n++; } return a / n; };
    for (const v of [14, 24, 34]) { const m = turn('motor', v, 1); check(`motor draait het scherpst bij ${v} m/s`, Object.keys(SPECS).every((t) => t === 'motor' || turn(t, v, 1) < m) && turn('motor', v, 0.5) > 0.45 * m); }
  }
  for (const v of [15, 30, 42]) { const c = car('motor', 0, 0, v); let slip = 0, bank = 0, late = 0; for (let t = 0; t < 360; t++) { c.input.steer = t > 60 && t < 180 ? 1 : 0; c.input.gas = c.speed < v ? 1 : 0; c.step(1 / 120); slip = Math.max(slip, Math.abs(c.v[0] * c.x[0] + c.v[2] * c.x[2]) / v); bank = Math.max(bank, c.bank); if (t > 180 && Math.abs(c.w[1]) > 0.05) late = (t - 180) / 120; } check(`motor stuurt strak bij ${v} m/s`, slip < 0.35 && bank > 0.35 && bank < 0.65 && late < 0.6 && c.v[0] < -v * 0.4 && !c.wrecked); }
}
{ const c = put('pickup', 5, 0); c.q = [0, 0, 1, 0]; c.p[1] += 1; for (let i = 0; i < 240 && !c.wrecked; i++) c.step(1 / 120); check('op zijn dak is total loss', c.why === 'dak'); }
{ // barrelroll: alleen door een scheve afzet, nooit door remmen en sturen
  const hop = (lat, steer, brake, type = 'pickup') => { const j = w.jumps.find((q) => q.side), R = j.R, k = R.at(j.i - Math.round(24 / R.step)), s = lat * R.w[j.i] * j.side, c = new Car(type, w); let n = 0, m = 0, flew = 0; c.place(R.x[k] - R.tz[k] * s, R.z[k] + R.tx[k] * s, R.tx[k], R.tz[k]); c.v = [R.tx[k] * 32, 0, R.tz[k] * 32]; for (let t = 0; t < 420 && !c.wrecked; t++) { const up = c.air > 0.1; c.input.gas = up && brake ? 0 : 0.6; c.input.brake = up ? brake : 0; c.input.steer = up ? steer : 0; c.step(1 / 120); if (!flew && c.air > 0.4) flew = 1; else if (flew === 1 && !c.air) flew = 2; if (flew < 2) m = Math.max(m, Math.abs(c.roll)); /* alleen de sprong zelf, niet wat er na de landing gebeurt */ for (const e of c.events) if (e.t === 'roll') n++; c.events.length = 0; } return [n, m]; };
  check('scheve schans laat de auto rollen', hop(0.8, 0, 0)[0] > 0); check('zonder schouder onder de wielen geen rol', [-0.4, -0.2, 0, 0.2, 0.35].every((l) => Object.keys(SPECS).every((t) => hop(l, 0, 0, t)[1] < 1.2))); check('remmen en sturen in de lucht rolt niet', [-1, 1].every((s) => hop(0, s, 1)[1] < 1.2));
  { // een motor maakt nooit een barrelroll: een scheve sprong trekt de rijder recht, een heel hevige zwaai wordt een val
    const fly = (tilt, swing) => { const c = put('motor', 5, 25); for (let t = 0; t < 40; t++) c.step(1 / 120); c.p[1] += 1.5; c.v[1] = 7; const h = tilt / 2, [x, y, z, q] = c.q, s = Math.sin(h), k = Math.cos(h); c.q = [x * k + y * s, y * k - x * s, z * k + q * s, q * k - z * s]; for (let i = 0; i < 3; i++) c.w[i] = c.f[i] * swing; let flip = 0, up = 0; for (let t = 0; t < 260 && !c.wrecked; t++) { c.step(1 / 120); if (c.air > 0.7) up = c.u[1]; for (const e of c.events) if (e.t === 'roll') flip++; c.events.length = 0; } return [c.why && c.wrecked ? c.why : '', flip, up]; };
    const ok = [-0.5, -0.25, 0.25, 0.5].map((t) => fly(t, t * 2)), bad = [-1, 1].map((d) => fly(d * 0.6, d * 5)); check('de rijder trekt een scheve motor recht', ok.every(([why, n, up]) => why === '' && !n && up > 0.97)); check('een heel hevige zwaai met de motor wordt een val', bad.every(([why, n]) => (why === 'val' || why === 'dak') && !n));
    check('een scheve schans geeft de motor geen barrelroll', [0.5, 0.65, 0.8, 0.9].every((l) => hop(l, 0, 0, 'motor')[0] === 0));
  }
  check('ook een motor rolt niet door remmen en sturen', [-1, 0, 1].every((s) => hop(0, s, 1, 'motor')[1] < 1.2 && hop(0, s, 0, 'motor')[1] < 1.2));
}
{ // op een ander landen: de onderste is total loss, de bovenste rijdt door
  const drop = (up, low, side = 0, dy = 3.6) => { const b = put(low, 5, 20), a = put(up, 5, 20); a.p[0] += w.main.tz[5] * side; a.p[2] -= w.main.tx[5] * side; a.p[1] += dy; for (let i = 0; i < 100; i++) { a.step(1 / 120); b.step(1 / 120); collideCars(a, b); } return [a.why && a.wrecked ? a.why : '', b.wrecked ? b.why : '']; };
  for (const [u, l] of [['pickup', 'pickup'], ['buggy', 'kolos'], ['kolos', 'buggy'], ['motor', 'pickup'], ['monster', 'super'], ['super', 'monster'], ['quad', 'kolos']]) { const r = drop(u, l); check(`${u} landt op ${l}`, r[0] === '' && r[1] === 'geplet'); }
  check('naast elkaar rijden plet niemand', drop('pickup', 'pickup', 2.1, 0).join('') === '' && drop('monster', 'quad', 2.2, 0.3).join('') === '');
}
{ // ijs is glad, maar blijft te besturen; het meer is vlak
  const s = worlds.find((o) => o.id === 'sneeuw'), L = s.lake, slide = (o, x, z) => { const c = new Car('pickup', o); c.place(x, z, 1, 0); c.v = [0, 0, 12]; let n = 0; while (Math.hypot(...c.v) > 3 && n < 1200) { c.step(1 / 120); n++; } return n; };
  check('ijs is gladder dan zand', slide(s, L.x, L.z) > 1.3 * slide(w, w.main.x[5], w.main.z[5])); check('het meer is vlak', [[-40, 0], [40, 0], [0, 30], [0, -30]].every(([a, b]) => Math.abs(s.height(L.x + a, L.z + b) - L.y) < 0.05)); check('geen stenen of bomen op het ijs', !s.rocks.some((k) => L.at(k.x, k.z) < 1) && !s.trees.some((k) => L.at(k.x, k.z) < 1));
}
{ // water koelt sneller dan modder of lucht
  const f = w.fords[0], cool = (i) => { const c = put('pickup', i, 0); c.heat = 0.9; for (let t = 0; t < 60; t++) c.step(1 / 120); return 0.9 - c.heat; }; check('water koelt de boost', cool(f.i) > 3 * cool(5));
  // boosten in het water: de meter blijft staan, ook bij regen; op het droge loopt hij op
  const push = (i, h, secs = 0.25) => { const c = put('pickup', i, 0); c.input.gas = 1; c.input.boost = true; c.heat = h; for (let t = 0; t < 30; t++) c.step(1 / 120); c.heat = h; for (let t = 0; t < secs * 120; t++) c.step(1 / 120); return [c.heat - h, c]; }, [still, sc] = push(f.i, 0.5); check('boosten in water houdt de meter gelijk', still === 0 && sc.boosting && sc.inWater > 0.25, `${still.toFixed(4)} bij ${sc.inWater.toFixed(2)} water`); check('boosten op het droge warmt op', push(5, 0.5)[0] > 0.04);
  const go = (h) => { const c = put('pickup', 5, 25); c.input.gas = 1; c.input.boost = true; c.heat = h; for (let t = 0; t < 90; t++) c.step(1 / 120); return JSON.stringify([c.p, c.q, c.v, c.w]); }; check('de blauwe vlam verandert het rijden niet', go(0.7) === go(0.1));
  // regen koelt ook, en tijdens de boost loopt de hitte trager op; een sneeuwstorm doet niets
  const dry = cool(5), boost = () => { const c = put('pickup', 5, 25); c.input.gas = 1; c.input.boost = true; let t = 0; while (!c.wrecked && t < 10) { c.step(1 / 120); t += 1 / 120; c.damage = 0; if (c.heat > 0.4) break; } return t; }, b0 = boost(); w.rain = 1; const rainy = cool(5), b1 = boost(); w.rain = 0; check('regen koelt de boost', rainy > 1.7 * dry && rainy < cool(f.i) && b1 > 1.2 * b0 && b1 < 1.3 * b0);
  const rain = (id, light) => { const o = worlds.find((x) => x.id === id), was = o.light; bakeLight(o, light).next(); const r = o.rain; for (const _ of bakeLight(o, was)); return r; }; check('alleen in de regen', rain('zout', 'onweer') === 1 && rain('zout', 'nacht') === 0 && rain('sneeuw', 'onweer') === 0); }
{ // nevelwoud: een grot met genoeg hoogte, achter een waterval langs en onder het water door naar buiten
  const o = worlds.find((x) => x.id === 'nevel'), R = o.main, C = o.cave, idx = [...Array(R.n).keys()]; check('alleen Nevelwoud heeft een grot', worlds.every((x) => !!x.cave === (x === o)));
  let low = 99, inside = 0; for (let a = 3; a < C.len - 3; a += 2) for (let s = -0.9; s <= 0.9; s += 0.3) { const f = C.frame(a, 0), p = C.frame(a, s * f.w); low = Math.min(low, C.roof(p.x, p.z) - o.height(p.x, p.z)); if (C.cover(p.x, p.z) > 0.9) inside++; } check('het dak van de grot hangt hoog genoeg', low > 5.5 && inside > 400);
  const at = (a, v, up = 0) => { const f = C.frame(a, 0), c = new Car('pickup', o); c.place(f.x, f.z, f.tx, f.tz); c.v = [f.tx * v, up, f.tz * v]; return c; }, fly = at(40, 20, 30); let top = -99, stuck = false; for (let t = 0; t < 300; t++) { fly.step(1 / 120); top = Math.max(top, fly.p[1] - C.roof(fly.p[0], fly.p[2])); stuck ||= !Number.isFinite(fly.p[1]); } check('wie te hoog springt blijft onder het dak', top < 0 && !stuck);
  const wet = idx.filter((i) => o.sprayAt(R.x[i], R.z[i]) > 2), out = o.cascades.find((f) => f.uitgang); check('een keer per ronde rijd je onder het water door', wet.length > 0 && wet.every((i) => Math.hypot(R.x[i] - out.x, R.z[i] - out.z) < 12));
  const cool = (x, z) => { const c = new Car('pickup', o); c.place(x, z, 0, 1); c.heat = 0.9; for (let t = 0; t < 60; t++) { c.p[0] = x; c.p[2] = z; c.step(1 / 120); } return 0.9 - c.heat; }, dry = C.frame(20, 0), w0 = wet[wet.length >> 1]; check('het watergordijn koelt de motor', cool(R.x[w0], R.z[w0]) > cool(dry.x, dry.z) * 1.3);
  check('er ligt geen steen op de weg in de grot', !o.rocks.some((k) => !k.hidden && C.cover(k.x, k.z) > 0.5 && o.edgeAt(k.x, k.z) < 0)); check('de rivierbedding is een open stuk met veel ruimte', idx.filter((i) => R.w[i] > 18).length * R.step > 180);
}
{ // hemelvlucht: twee sprongen door het wolkendek, een rug met aan twee kanten een afgrond, en wie valt staat aan de overkant weer op de weg
  const o = worlds.find((x) => x.id === 'vlucht'), R = o.main, F = o.flight, U = F.up, D = F.down; check('alleen Hemelvlucht gaat door de wolken', worlds.every((x) => !!x.flight === (x === o)));
  const leap = (f, type, v) => { const c = new Car(type, o), i = R.at(f.i - Math.round(40 / R.step)); c.place(R.x[i], R.z[i], R.tx[i], R.tz[i]); c.v = [R.tx[i] * v, 0, R.tz[i] * v]; let side = c.p[1] > F.hi, crossed = 0, up = 1; for (let t = 0; t < 1400; t++) { c.input.gas = 1; c.step(1 / 120); if ((c.p[1] > F.hi) !== side) { side = !side; crossed++; } const { a } = F.local(f, c.p[0], c.p[2]); if (a > 0 && a < f.len) up = Math.min(up, c.u[1]); if (c.wrecked) return `${c.why} op ${a | 0} m`; if (a > f.len + 14 && c.air < 0.05) return crossed === 1 && up > 0.6 ? '' : `${crossed} keer door de wolken, scheef ${up.toFixed(2)}`; } return 'niet geland'; };
  for (const [f, n] of [[U, 'omhoog'], [D, 'omlaag']]) { const fail = Object.keys(SPECS).flatMap((type) => [20, 34, 48].map((v) => [type, v, leap(f, type, v)])).filter((x) => x[2]); check(`elk voertuig haalt de sprong ${n} en blijft rechtop`, !fail.length, fail.join(' | ')); }
  const ridge = [...Array(R.n).keys()].filter((i) => F.part(i) === 2 && F.span(U.land, i) * R.step > 6), low = [...Array(R.n).keys()].filter((i) => F.part(i) === 0); check('de hele rug ligt boven de wolken, de rest eronder', ridge.length * R.step > 300 && ridge.every((i) => o.height(R.x[i], R.z[i]) > F.hi + 8) && low.every((i) => o.height(R.x[i], R.z[i]) < F.lo - 4));
  const mid = ridge.filter((i) => F.span(U.land, i) * R.step > 40 && F.span(i, D.i) * R.step > 40); check('aan twee kanten van de rug is een afgrond', mid.every((i) => [-1, 1].every((s) => o.height(R.x[i] + R.tz[i] * s * 30, R.z[i] - R.tx[i] * s * 30) < F.hi - 6)));
  const fall = (i, y) => { const r = new Race(o, 'pickup', 1), p = r.player; r.time = 5; p.route = R; p.idx = i; p.p = [R.x[i] + R.tz[i] * 34, y, R.z[i] - R.tx[i] * 34]; p.v = [0, -20, 0]; for (let t = 0; t < 3; t++) r.step(1 / 120); return [p.falls, F.part(p.idx), p.p[1], F.span(D.i, p.idx) * R.step]; };
  const a = fall(R.at(U.i + Math.round(40 / R.step)), U.y - 12), b = fall(mid[mid.length >> 1], F.lo - 4); check('wie bij de eerste sprong of van de rug valt, staat weer op de rug', [a, b].every((q) => q[0] === 1 && q[1] === 2 && q[2] > F.hi), [a, b].join(' | '));
  check('geen publiek onder de sprongen of midden in de wolken', !o.life.crowd.some((k) => F.over(k.x, k.z)) && !o.life.crowd.some((k) => { const h = o.height(k.x, k.z); return h > F.lo + 2 && h < F.hi + 6; }));
}
{ // hemelkam: een ravijn dat je met vaart haalt, een veilige weg eromheen, en wie valt staat aan de overkant weer op de weg
  const o = worlds.find((x) => x.id === 'hemel'), R = o.main, G = o.gap; check('alleen Hemelkam heeft een ravijn', worlds.every((x) => !!x.gap === (x === o)));
  const leap = (type, v) => { const c = new Car(type, o), i = (G.i - Math.round(30 / R.step) + R.n) % R.n; c.place(R.x[i], R.z[i], R.tx[i], R.tz[i]); c.v = [R.tx[i] * v, 0, R.tz[i] * v]; for (let t = 0; t < 900; t++) { c.input.gas = 1; c.step(1 / 120); const { a } = G.local(c.p[0], c.p[2]); if (c.wrecked || c.p[1] < o.abyss) return false; if (a > G.len + 12 && c.air < 0.05) return true; } return false; };
  check('elk voertuig haalt de overkant met vaart', Object.keys(SPECS).every((t) => leap(t, 40)), Object.keys(SPECS).filter((t) => !leap(t, 40))); check('wie te langzaam is haalt het niet', Object.keys(SPECS).every((t) => !leap(t, 22)));
  check('het ravijn is echt diep', o.height(...((p) => [p[0], p[1]])([G.x + G.tx * G.len / 2, G.z + G.tz * G.len / 2])) < o.abyss - 20); const B = o.branch; check('het pad eromheen blijft op de rots', [...Array(B.n).keys()].every((i) => o.height(B.x[i], B.z[i]) > 15));
  const r = new Race(o, 'pickup', 1), p = r.player; r.time = 5; p.route = R; p.idx = G.i; p.p = [G.x + G.tx * 20, o.abyss - 9, G.z + G.tz * 20]; p.v = [0, -20, 0]; r.step(1 / 120); const { a } = G.local(p.p[0], p.p[2]); check('na een val sta je aan de overkant', p.falls === 1 && p.p[1] > 20 && a > G.len, [p.falls, a]);
  let high = 0, open = 0; for (let i = 0; i < R.n; i++) { if (R.y[i] > 40) high++; if (R.w[i] > 18) open++; } check('hoog boven de wolken, met een breed stuk', high > R.n * 0.35 && open * R.step > 180, [high / R.n, open * R.step]); check('geen publiek in de afgrond', !o.life.crowd.some((k) => o.height(k.x, k.z) < 5));
}
{ // vulkaan: bij lava loopt de boost sneller op en koelt hij trager, in de bron koelt hij gewoon, en na een val in de lava sta je weer op de weg
  const o = worlds.find((x) => x.id === 'vulkaan'), R = o.main, at = (i, v) => { const c = new Car('pickup', o); c.place(R.x[i], R.z[i], R.tx[i], R.tz[i]); c.v = [R.tx[i] * v, 0, R.tz[i] * v]; return c; }, idx = [...Array(R.n).keys()], heat = (i) => o.heatAt(R.x[i], R.z[i]), lava = (i) => o.lavaAt(R.x[i], R.z[i]);
  const flat = (i) => R.mud[i] < 0.1 && o.waterAt(R.x[i], R.z[i]) === 0, cold = idx.find((i) => heat(i) === 0 && flat(i)), hot = idx.find((i) => heat(i) > 0.6 && lava(i) === 0 && flat(i) && o.hotAt(R.x[i], R.z[i]) > 5);
  const cool = (i) => { const c = at(i, 0); c.heat = 0.9; for (let t = 0; t < 60; t++) c.step(1 / 120); return 0.9 - c.heat; }, boost = (i) => { const c = at(i, 5), h = c.heat; c.input.gas = 1; c.input.boost = true; for (let t = 0; t < 40; t++) c.step(1 / 120); return c.heat - h; };
  check('bij lava koelt de boost trager', cool(hot) < 0.75 * cool(cold)); check('bij lava loopt de boost sneller op', boost(hot) > 1.25 * boost(cold));
  check('de weg is overal vrij van lava', o.routes.every((Q) => [...Array(Q.n).keys()].every((i) => [-1, -0.5, 0, 0.5, 1].every((k) => { const deck = o.bridges.some((b) => { const q = b.at(Q.x[i], Q.z[i]); return b.R === Q && q && Math.abs(q.a) < b.rail; }), l = k * (Q.w[i] + (deck ? 0.5 : 3)); return o.lavaAt(Q.x[i] + Q.tz[i] * l, Q.z[i] - Q.tx[i] * l) === 0; }))));
  // schuin tegen de leuning rijden: elke wagen blijft op het dek en ligt niet in de lava
  check('de leuning houdt elke wagen op de brug', o.bridges.length === 3 && o.bridges.every((b) => Object.keys(SPECS).every((type) => [-1, 1].every((side) => { const Q = b.R, i = Q.at(b.i - Math.round(b.half / Q.step)), c = new Car(type, o), x = Q.tx[i] - Q.tz[i] * side * 0.45, z = Q.tz[i] + Q.tx[i] * side * 0.45, n = Math.hypot(x, z); c.place(Q.x[i], Q.z[i], x / n, z / n); c.v = [x / n * 26, 0, z / n * 26]; let wet = 0; for (let t = 0; t < 180; t++) { c.input.gas = 1; c.step(1 / 120); const q = b.at(c.p[0], c.p[2]); if (q && Math.abs(q.a) < b.half && (Math.abs(q.s) > b.w || c.inLava > 0)) wet++; } return wet === 0; }))));
  const cross = idx.filter((i) => o.flows.some(({ pts }) => [...Array(pts.n).keys()].some((k) => Math.hypot(pts.x[k] - R.x[i], pts.z[k] - R.z[i]) < 1.5))); check('na elke lavastroom komt een bron', cross.length > 1 && cross.every((i) => o.fords.some((f) => { const d = ((f.i - i + R.n) % R.n) * R.step; return d > 0 && d < 130; }))); check('een bron koelt ook bij de vulkaan goed', o.fords.every((f) => cool(f.i) > 3 * cool(cold)));
  const r = new Race(o, 'pickup', 1); check('nooit terug in de lava', cross.every((i) => { r.player.route = R; r.player.idx = i; r.respawn(r.player); return o.lavaAt(r.player.p[0], r.player.p[2]) === 0; }));
  check('geen stenen of publiek in de lava', !o.rocks.some((k) => o.lavaAt(k.x, k.z) > 0.2) && !o.life.crowd.some((k) => o.lavaAt(k.x, k.z) > 0.1)); check('water ligt nergens boven de weg', o.fords.every((f) => [-f.l, f.l].every((a) => [-6, 0, 6].every((b) => o.height(f.x + a * f.tx - b * f.tz, f.z + a * f.tz + b * f.tx) > f.y))));
}
{ // de zee: golven volgen de klok, spoelen soms wel en soms niet over de baan, en koelen de boost
  const s = worlds.find((o) => o.id === 'strand'), R = s.main, C = s.coast, at = (t) => C.water(60, C.shore(60) - 6, t), l = Array.from({ length: 200 }, (_, i) => at(i * 0.2)); check('golven zijn altijd hetzelfde', l.every((v, i) => v === at(i * 0.2)));
  const g = s.height(60, C.shore(60) - 6), wet = l.filter((v) => v > g).length; check('de branding komt en gaat', wet > 30 && wet < 170, wet); let wide = 0, open = 0, dry = 0; for (let i = 0; i < R.n; i++) { const d = C.d(R.x[i], R.z[i]); if (R.w[i] > 20) { open++; wide = Math.max(wide, R.w[i] * 2); if (d - R.w[i] < 8 && d > 14) dry++; } } check('open stuk strand is breed en raakt de zee', wide >= 44 && open * 0.5 > 60 && dry / open > 0.6, [wide.toFixed(0), open, dry].join());
  check('geen stenen op het strand', !s.rocks.some((k) => !k.hidden && C.d(k.x, k.z) < 55)); const heat = (z) => { const c = new Car('pickup', s); c.place(60, z, 1, 0); c.heat = 0.9; for (let i = 0; i < 120; i++) c.step(1 / 120); return c.heat; }; s.clock = 0; check('de zee koelt de boost', heat(C.shore(60) + 8) < heat(C.shore(60) - 40) - 0.05); }
{ // orkaan: komt en gaat binnen de race, voor iedereen even hard, en hindert het rijden zonder het kapot te maken
  const s = worlds.find((o) => o.id === 'strand'), g = s.track.gale, f = [0, 0.2, 0.4, 0.55, 0.7, 0.9, 1].map((x) => full(swell(g, x))); check('de orkaan komt op en is voor de finish voorbij', f[0] === 0 && f[1] === 0 && f[3] === 1 && f[5] === 0 && f[6] === 0 && swell(g, 0.5) === 1);
  check('bij elk aantal ronden rijd je minstens een keer in volle storm over het strand', [1, 2, 3, 4, 5].every((n) => Array.from({ length: n }, (_, k) => swell(span(s.track, n), (k + 0.97) / n)).some((v) => v === 1)));
  { const P = s.palms, hard = P.filter((t) => s.edgeAt(t.x, t.z) < 14); check('palmen staan op Schuimkust, naast de weg, buiten het water en niet in het publiek', P.length > 120 && worlds.every((o) => o === s || !o.palms.length) && P.every((t) => s.edgeAt(t.x, t.z) > 3 && s.coast.d(t.x, t.z) >= 40 && s.life.crowd.every((p) => Math.hypot(p.x - t.x, p.z - t.z) > 1.5)));
    check('palmen dicht bij de weg zijn hard', hard.length > 20 && hard.every((t) => s.rocksNear(t.x, t.z).some((k) => k.hidden && k.x === t.x && k.z === t.z))); }
  check('andere banen hebben geen orkaan', worlds.every((o) => o === s || (!o.track.gale && !o.gale)));
  const dist = (gale) => { let near = 1e9; for (let t = 0; t < 600; t += 0.5) { const [x, z] = spoutAt(t, gale); for (const R of s.routes) for (let i = 0; i < R.n; i += 4) near = Math.min(near, Math.hypot(R.x[i] - x, R.z[i] - z)); } return near; }; check('de waterhoos blijft op zee tot de storm op volle kracht is, en steekt dan de baan over', dist(0.4) > 60 && dist(1) < CORE);
  const race = (on) => { const r = new Race(s, 'pickup', 5, 2, null, null, 1); r.windy = on; r.time = 1; r.cars[0].total = 1.1; r.track = () => {}; for (let i = 0; i < 1300; i++) { r.cars[0].total = 1.1; r.step(1 / 120); } return r; }; { const r = race(true); check('de koploper bepaalt de orkaan voor iedereen', s.gale === 1 && r.cars.every((c) => c.rain === 1)); race(false); check('uitgezet doet de orkaan niets', s.gale === 0); }
  const cool = (rain) => { const c = new Car('pickup', s); c.place(s.main.x[200], s.main.z[200], s.main.tx[200], s.main.tz[200]); c.rain = rain; c.heat = 0.9; for (let i = 0; i < 60; i++) c.step(1 / 120); return 0.9 - c.heat; }; check('regen van de orkaan koelt de boost', cool(1) > 1.3 * cool(0));
  { // op een vlakke proefbaan ver van de waterhoos: een lichte wagen waait verder opzij dan een zware, en niemand slaat om
    const flat = { height: () => 0, normal: (x, z, n) => { n[0] = 0; n[1] = 1; n[2] = 0; }, mudAt: () => 0, rocksNear: () => [], clock: 0, gale: 0 }, blow = (type, gale) => { const c = new Car(type, flat); c.place(0, -5000, 1, 0); flat.gale = 0; for (let i = 0; i < 60; i++) c.step(1 / 120); c.v = [34, 0, 0]; flat.gale = gale; flat.clock = 0; for (let i = 0; i < 360; i++) { flat.clock += 1 / 120; c.input.gas = c.speed < 34 ? 1 : 0; c.step(1 / 120); } return [Math.abs(c.p[2] + 5000), !c.wrecked && c.u[1] > 0.95]; };
    const T = Object.keys(SPECS), d = Object.fromEntries(T.map((t) => [t, blow(t, 1)])); check('een rukwind duwt je opzij, maar gooit niemand om', T.every((t) => d[t][0] > 1 && d[t][0] < 9 && d[t][1] && blow(t, 0)[0] < 0.2)); check('een motor vangt meer wind dan een monstertruck', d.motor[0] > d.monster[0] * 1.2);
  }
  check('tussen de rukwinden is het even stil', [0, 7.5, 15, 22.5].every((t) => gust(t + 1.2) >= 0.5 && gust(t + 5) === 0));
  { // recht door de waterhoos: opgetild en weer op de wielen, geen barrelroll
    const R = s.main, out = []; for (const type of Object.keys(SPECS)) for (let k = 0; k < 12; k++) { const T0 = 80 + k * 2.1, [x, z] = spoutAt(T0 + 1.2, 1); let i = 0, d = 1e9; for (let j = 0; j < R.n; j++) { const e = (R.x[j] - x) ** 2 + (R.z[j] - z) ** 2; if (e < d) { d = e; i = j; } } if (d > 300) continue;
      const c = new Car(type, s); s.gale = 0; c.place(x - R.tx[i] * 41, z - R.tz[i] * 41, R.tx[i], R.tz[i]); for (let q = 0; q < 40; q++) c.step(1 / 120); c.v = [R.tx[i] * 34, 0, R.tz[i] * 34]; s.gale = 1; s.clock = T0; const seen = new Set(); let air = 0; for (let q = 0; q < 480; q++) { s.clock += 1 / 120; c.input.gas = 1; c.step(1 / 120); air = Math.max(air, c.air); for (const e of c.events) if (seen.has('hoos') || e.t === 'hoos') seen.add(e.t); c.events.length = 0; } if (seen.has('hoos')) out.push([type, air, seen.has('roll'), seen.has('wreck')]); }
    s.gale = 0; s.clock = 0; check('de waterhoos tilt je op en zet je weer op je wielen', out.length > 20 && out.every(([, a, roll]) => a > 0.7 && !roll) && out.filter((o) => o[3]).length < out.length * 0.25);
  }
  check('in de orkaan lopen de golven hoger op, maar de landkant blijft droog', (() => { let a = 0, b = 0, c = 0; for (let t = 0; t < 120; t += 0.1) { a = Math.max(a, s.coast.water(0, s.coast.shore(0) - 5, t, 0)); b = Math.max(b, s.coast.water(0, s.coast.shore(0) - 5, t, 1)); c = Math.max(c, s.coast.water(0, s.coast.shore(0) - 32, t, 1) - s.height(0, s.coast.shore(0) - 32)); } return b > a * 1.4 && c < 0.05; })());
}
{ // modder: sporen blijven liggen, zwaar drukt dieper, een nieuwe race is weer glad, en de rand van een spoor geeft geen klap
  const R = w.main, i0 = R.mud.findIndex((m, i) => m > 0.95 && R.mud[R.at(i + 14)] > 0.95), S = w.soil, X = R.x[i0 + 6], Z = R.z[i0 + 6];
  const pass = (type, n) => { S.reset(); for (let k = 0; k < n; k++) { const c = put(type, i0, 20); c.input.gas = 1; for (let t = 0; t < 110; t++) c.step(1 / 120); } let lo = 9, hi = 0; for (let l = -2.5; l <= 2.5; l += 0.1) { const h = S.at(X - R.tz[i0 + 6] * l, Z + R.tx[i0 + 6] * l); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo, hi]; };
  S.reset(); const vers = S.at(X, Z), licht = pass('buggy', 1), diep = pass('buggy', 6), zwaar = pass('kolos', 1);
  check('banden drukken een spoor in de modder', licht[0] < vers - 0.05 && licht[1] > vers); check('elke ronde wordt het spoor dieper', diep[0] < licht[0] - 0.03); check('een zware truck drukt dieper', zwaar[0] < licht[0] - 0.02);
  S.reset(); check('nieuwe race begint met verse modder', Math.abs(S.at(X, Z) - vers) < 1e-6);
  { const c = put('pickup', i0 + 3, 0); c.input.gas = 1; for (let t = 0; t < 360; t++) c.step(1 / 120); check('wegrijden uit diepe modder lukt', c.speed > 8); }
}
{ // alle routes zijn te rijden: wie de zijroutes kiest, komt daar ook echt op en verliest daar geen tijd aan de rotswand
  for (const w of worlds) for (const type of Object.keys(SPECS)) for (const high of [true, false]) {
    const r = new Race(w, type, 3, 1), p = r.player; r.demo = true; r.cars = [p]; p.ai.chooseRoute = () => { p.ai.go = high; }; p.ai.maybeErr = () => {}; const seen = new Set();
    while (p.lap < 1 && r.time < 170) { r.time += 1 / 120; if (r.time > 0) p.ai.drive(1 / 120); p.step(1 / 120); r.track(p); if (!p.route.closed && p.idx > 25 && p.idx < p.route.n - 25) seen.add(p.route); } // vlak voor het samenkomen lopen de routes al in elkaar over
    check(`${w.id}: ${type} neemt ${high ? 'elke zijroute' : 'de hoofdbaan'} (${seen.size})`, (high ? seen.size === w.branches.length : seen.size < 2 && !seen.has(w.branch)) && p.lap === 1 && !p.wrecked);
  }
}
for (const o of worlds) { // naast elk modderstuk ligt een droge weg, en bots kiezen wat bij hun wagen past
  check(`${o.id}: de paden zijn droog en los van de baan`, o.paths.length >= 2 && o.paths.every((R) => { let n = 0, wet = 0; for (let i = 0; i < R.n; i++) { if (o.mudAt(R.x[i], R.z[i]) > 0.3) wet++; if (i > R.n * 0.35 && i < R.n * 0.65 && o.height(R.x[i], R.z[i]) > o.main.y[o.main.at(Math.round(R.from + (R.to - R.from) * i / R.n))] + 1) n++; } return wet < R.n * 0.08 && n > R.n * 0.2; }));
  check(`${o.id}: elk modderstuk is te omzeilen`, o.track.mud.every(([a, b]) => { const M = o.main, k = o.life.index(M, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); return o.branches.some((B) => k > B.from && k < B.to); }));
  const pick = (type) => { let n = 0; const r = new Race(o, type, 2, 1), a = r.player.ai; for (let k = 0; k < 200; k++) { a.chooseRoute(o.paths[0]); n += a.go; } return n / 200; }; check(`${o.id}: een motor kiest het pad, een monstertruck de modder`, pick('motor') > 0.7 && pick('monster') < 0.3);
}
{ // een aanvaller raakt zijn doel, en wie geraakt wordt onthoudt dat
  const r = new Race(w, 'pickup', 4, 1), a = r.cars[1], v = r.cars[5]; r.demo = true; r.time = 20; r.cars.forEach((c, i) => { const j = i === 1 ? 60 : i === 5 ? 64 : 300 + i * 25; c.place(w.main.x[j], w.main.z[j], w.main.tx[j], w.main.tz[j]); c.idx = j; c.v = [w.main.tx[j] * 25, 0, w.main.tz[j] * 25]; r.track(c); });
  a.ai.target = v; a.ai.ram = 5; a.ai.maybeErr = v.ai.maybeErr = () => {}; let hit = false; for (let t = 0; t < 480 && !hit; t++) { r.step(1 / 120); hit = r.contact(v, a); } check('een aanvaller raakt zijn doel', hit);
  v.ai.wreckedBy(a); check('wie wordt uitgeschakeld is uit op wraak', v.ai.grudge.get(a) > 1);
  r.demo = false; r.hunter = a; for (const c of r.cars) if (c !== a) { c.ai.rest = 0; c.ai.pickTarget(); } check('hooguit een aanvaller tegelijk op de speler', !r.cars.some((c) => c !== a && c.ai.target?.isPlayer));
}
{ // uitbarsting: een keer per race, blokken op tijd te zien, altijd een vrije helft, en over een krater rijden sloopt niets
  const o = worlds.find((x) => x.id === 'vulkaan'), F = o.life.fury, R = o.main, L = o.life; check('alleen Vuureiland barst uit', worlds.every((x) => !!x.life.fury === (x === o)));
  check('genoeg inslagen, met een nieuwe schans', F.sites.length >= 6 && F.sites.filter((s) => s.ramp).length === 1); check('geen inslag in lava, water of bij publiek', F.sites.every((s) => o.lavaAt(s.x, s.z) === 0 && !o.waterAt(s.x, s.z) && L.crowd.every((p) => Math.hypot(p.x - s.x, p.z - s.z) > 11)));
  const race = (on, n) => { F.on = on; const r = new Race(o, 'pickup', n); r.demo = true; let wake = 0, bang = 0, close = 1e9, early = 99; const fell = []; for (let t = 0; t < 120 * 120 && !(on && fell.length === F.sites.length); t++) { r.step(1 / 120); for (const e of L.events) { if (e.t === 'gerommel') wake++; if (e.t === 'uitbarsting') bang++; if (e.t === 'inslag') { fell.push(e.k); early = Math.min(early, r.time - F.boom); for (const c of r.cars) if (c.isPlayer && !c.wrecked) close = Math.min(close, Math.hypot(c.p[0] - e.x, c.p[2] - e.z)); } } L.events.length = 0; for (const c of r.cars) c.events.length = 0; } return { wake, bang, fell, close, early }; };
  const a = race(true, 31), h1 = F.sites.map((s) => o.height(s.x + (s.ramp ? 0 : s.r), s.z)); check('een uitbarsting per race, elke plek een keer', a.wake === 1 && a.bang === 1 && new Set(a.fell).size === F.sites.length && a.fell.length === F.sites.length); check('de speler krijgt tijd om uit te wijken', a.close > 12 && a.early > 4);
  check('de andere helft van de weg blijft vrij', F.sites.every((s) => { const R = s.R, side = Math.sign(s.lat); return [1, 3, 5, 7].filter((u) => u < R.w[s.i] - 1).every((u) => { const x = R.x[s.i] + R.tz[s.i] * u * side, z = R.z[s.i] - R.tx[s.i] * u * side; return !L.near(x, z, 1.2); }); }));
  const b = race(false, 31); check('uitgezet gebeurt er niets', !b.wake && !b.fell.length && !F.bumps.length); check('de weg is echt veranderd', F.sites.every((s, k) => h1[k] - o.height(s.x + (s.ramp ? 0 : s.r), s.z) > 0.25)); F.on = true;
  let hurt = 0; for (const s of F.sites.filter((s) => R.v[s.i] > 45)) for (const type of Object.keys(SPECS)) { F.reset(1); F.bumps.push(s); const c = new Car(type, o), i = R.at(s.i - 12); c.place(R.x[i] - R.tz[i] * s.lat, R.z[i] + R.tx[i] * s.lat, R.tx[i], R.tz[i]); for (let t = 0; t < 60; t++) c.step(1 / 120); c.v = c.f.map((q) => q * 34); for (let t = 0; t < 130; t++) c.step(1 / 120); if (c.wrecked) hurt++; } check('over een krater of de nieuwe schans rijden sloopt niets', hurt === 0); F.reset(1);
}
for (const o of worlds) { // leven op de baan: publiek staat veilig, spullen breken zonder de wagen te slopen, rotsen halen de baan en laten ruimte over
  const L = o.life, R = o.main, solo = (type) => { const r = new Race(o, type, 7, 1); r.cars = [r.player]; r.time = 10; return r; };
  check(`${o.id}: publiek staat naast de baan`, L.crowd.length > 300 && L.crowd.every((p) => o.edgeAt(p.x, p.z) > 3)); check(`${o.id}: de aanloop naar de start is vrij`, L.things.every((t) => t.kind === 'hek' || L.gap(R, L.index(R, t.x, t.z), R.at(-Math.round(64 / R.step))) > 64));
  for (const type of Object.keys(SPECS)) for (const kind of ['hek', 'tonnen', 'kratten', 'banden', 'poort']) {
    const r = solo(type), c = r.player, t = L.things.find((x) => x.kind === kind), [ax, az, bx, bz] = t.lines[0], X = (ax + bx) / 2, Z = (az + bz) / 2, Q = o.routes.map((q) => [q, L.index(q, X, Z)]).sort((a, b) => Math.hypot(a[0].x[a[1]] - X, a[0].z[a[1]] - Z) - Math.hypot(b[0].x[b[1]] - X, b[0].z[b[1]] - Z))[0], [q, i] = Q; c.place(X - q.tx[i] * 5, Z - q.tz[i] * 5, q.tx[i], q.tz[i]); c.v = [q.tx[i] * 22, 0, q.tz[i] * 22];
    for (let k = 0; k < 50 && !t.broken; k++) { c.step(1 / 120); L.step(1 / 120, r); } const ok = t.broken && !c.wrecked && c.speed > 15; if (!ok) check(`${o.id}: ${type} rijdt door ${kind}`, false); L.reset(1); if (t.broken || t.pieces.some((p) => p.awake || p.p[1] !== p.home[1])) check(`${o.id}: ${kind} staat na een herstart weer overeind`, false);
  }
  for (const z of L.zones) { const r = solo('pickup'); r.player.p[1] += 500; L.drop(z); let hit = 0; for (let t = 0; t < 1200; t++) { L.step(1 / 120, r); hit = Math.max(hit, L.boulders.filter((b) => b.zone === z && o.edgeAt(b.p[0], b.p[2]) < 0).length); } const big = L.boulders.filter((b) => b.zone === z && b.r >= 0.7 && o.edgeAt(b.p[0], b.p[2]) < -1), ok = hit > 0 && big.length <= 1; check(`${o.id}: rotsen vallen op de baan en laten ruimte over`, ok); }
  check(`${o.id}: genoeg plekken met steenslag`, L.zones.length >= 3); L.reset(1);
}
{ // kampioenschap: punten, stand, startopstelling en opslag
  const names = new Race(w, 'motor', 1).cars.map((c) => c.name), back = [...names].reverse(), g = new Garage(), cup = new Cup(); check('eerste race: gewone opstelling', cup.grid() === null); cup.finish(back, g); cup.finish(names, g); cup.finish(back, g);
  const st = cup.standings(); check('punten tellen op', st[0].name === 'Jij' && st[0].points === 10 + 1 + 10 && st[0].won === 10 && st.reduce((a, x) => a + x.points, 0) === 3 * POINTS.reduce((a, b) => a + b)); check('de leider start achteraan', cup.grid()[7] === 'Jij');
  const r = new Race(w, 'motor', 1, 2, cup.grid()), prog = (c) => c.total; check('de opstelling klopt op de baan', [...r.cars].sort((a, b) => prog(b) - prog(a)).slice(6).some((c) => c.isPlayer) && new Set(r.cars.map((c) => c.p[0].toFixed(1) + c.p[2].toFixed(1))).size === 8);
  check('elke race heeft zijn licht', new Set(ROUNDS.map((t, i) => t + LIGHT_OF(i))).size === ROUNDS.length); check('opslaan en laden', Cup.load(cup.save()).save() === cup.save() && Cup.load('{kapot').round === 0 && Cup.load('[["Jij"]]').round === 0 && Cup.load(null).round === 0); while (!cup.done) cup.finish(names, g); check('klaar na alle races', cup.done && cup.round === ROUNDS.length);
}
{ // de garage: gekozen model onthouden, niets kiezen wat je niet hebt, en onzin in de opslag weigeren
  const g = new Garage(), m = MODELS.quad[2]; check('veertien modellen om vrij te spelen', PRIZES.length === 14 && new Set(PRIZES.map((p) => p.id)).size === 14 && Object.values(MODELS).every((l) => l.length === 3)); check('een model dat je niet hebt kun je niet kiezen', !g.choose('quad', 2) && g.model('quad') === 0);
  g.add(m); check('gewonnen model is nieuw en te kiezen', g.fresh.has(m.id) && g.choose('quad', 2) && g.model('quad') === 2 && !g.fresh.has(m.id)); check('garage opslaan en laden', (({ own, fresh }, l) => l.model('quad') === 2 && [...l.own].join() === [...own].join() && l.fresh.size === fresh.size)(g, Garage.load(g.save())));
  const q = Garage.load('{"own":["vuurmier","tank",3],"fresh":["wesp"],"pick":{"quad":2,"motor":1,"kolos":"x"}}'); check('onzin in de garage telt niet', q.own.size === 1 && !q.fresh.size && q.model('quad') === 2 && q.model('motor') === 0 && q.model('kolos') === 0 && ['{kapot', 'null', '[]', null].every((t) => Garage.load(t).own.size === 0));
}
{ // prijzen: soms bekend, soms een raadsel, soms zonder aankondiging
  const names = new Cup().standings().map((x) => x.name).filter((n) => n !== 'Jij'), order = (place) => [...names.slice(0, place - 1), 'Jij', ...names.slice(place - 1)]; let ok = true, own = true, seasons = 0, kinds = true;
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Garage(); let cup = new Cup([], seed), n = 0; const seen = new Set();
    while (g.missing.length && n < 5) { while (!cup.done) { const p = cup.prize(g), had = g.own.size, t = cup.types; if (!n) seen.add(cup.kind(cup.round)); if (p && t && !n && !t.includes(p.item.type)) own = false; if (JSON.stringify(cup.prize(g)) !== JSON.stringify(p)) ok = false; const won = cup.finish(order(1), g); if ((p && won[0] !== p.item) || g.own.size !== had + won.length) ok = false; } n++; cup = new Cup([], seed * 100 + n); }
    seasons = Math.max(seasons, n); if (seen.size !== 3) kinds = false;
  }
  check('elke prijs komt in de garage, nooit dubbel', ok); check('in een race met vaste soort win je zo\'n model', own); check('elk seizoen heeft bekende, geheime en stille prijzen', kinds); check('wie alles wint, ook de titel, heeft na een seizoen alles', seasons === 1, seasons);
  let place = true; for (let seed = 1; seed <= 40; seed++) for (const at of [1, 2, 3, 4, 8]) { const g = new Garage(), cup = new Cup([], seed); while (cup.round < RACES.length - 1) { const p = cup.prize(g), won = cup.finish(order(at), g); if (p && (won.length > 0) !== at <= (p.kind === 'bekend' ? 1 : 3)) place = false; } } check('bekende prijs alleen voor de winnaar, de rest voor de eerste drie', place);
  const full = new Garage(PRIZES.map((p) => p.id)); check('volle garage: geen prijs meer', new Cup([], 3).prize(full) === null && new Cup([], 3).finish(order(1), full).length === 0);
  const old = new Cup([], 1); check('een kampioenschap uit de vorige versie gaat verder', Cup.load(JSON.stringify([order(1), order(2)])).round === 2 && old.round === 0);
}
for (const [i, R] of RACES.entries()) if (R.types) { // races met een vaste soort: iedereen rijdt daarin, en iedereen komt rond
  const cup = new Cup(Array(i).fill(new Cup().standings().map((x) => x.name)), 1), W = worlds.find((o) => o.id === cup.track), r = new Race(W, R.types.at(-1), i + 1, 2, cup.grid(), null, 7, cup.botTypes(), { me: 2, bots: botModels(7) }); r.demo = true; while (r.finishOrder.length < 8 && r.time < 400) { r.step(1 / 120); for (const c of r.cars) c.events.length = 0; }
  const t = r.finishOrder.map((c) => c.finished); check(R.name, r.finishOrder.length === 8 && r.cars.every((c) => R.types.includes(c.type)) && r.player.model === 2); console.log(`  ${t[0]?.toFixed(0)} tot ${t.at(-1)?.toFixed(0)} s, ${r.finishOrder.map((c) => c.type).join(' ')}`);
}
{ // elk soort voertuig rijdt mee, en de opstelling telt nog steeds acht wagens
{ // moeilijkheidsgraden: tegen dezelfde speler ligt het veld telkens verder naar voren, en onbekende waarden zijn normaal
  // de speler is hier een vast tempo in plaats van een wagen, anders beslist een toevallige crash de uitkomst
  const field = Object.keys(LEVELS).map((level) => { let m = 0, n = 0; for (const seed of [7, 14]) { const r = new Race(w, 'buggy', seed, 9); r.level = level; r.player.ghost = 1e9; Object.defineProperty(r, 'pace', { get: () => Math.max(0, r.time) * 31 / w.main.len }); while (r.time < 75) { r.step(1 / 120); for (const c of r.cars) { c.events.length = 0; if (!c.isPlayer && r.time > 40) { m += (c.total - r.pace) * w.main.len; n++; } } } } return Math.round(m / n); });
  check(`niveau van de bots: veld ${field.join(', ')} m voor een vast tempo`, field[0] < field[1] - 15 && field[1] < field[2] - 15 && cleanLevel('x') === 'normaal' && cleanLevel('toString') === 'normaal' && cleanLevel('moeilijk') === 'moeilijk' && new Race(w).level === 'normaal');
}
{ // gekozen voertuigen voor de bots, ook als de opslag onzin bevat
  const l = readBots(JSON.stringify(['kolos', 'wissel', 'raket', 3])), t = botTypes(l, () => 0.999), r = new Race(w, 'quad', 1, 1, null, null, 4, t), last = Object.keys(SPECS).at(-1);
  check('bots rijden in het gekozen voertuig', r.cars.map((c) => c.type).join() === ['kolos', last, 'monster', 'quad', 'quad'].join() && readBots('{kapot').length === 11 && readBots('{kapot').every((x) => x === ''));
}
for (const n of [0, 1, 11]) { // zelf gekozen aantal bots: iedereen staat vrij op de startlijn, en ook een vol veld komt rond
  const r = new Race(w, 'pickup', 3, 1, null, null, n); let near = 99; for (const a of r.cars) for (const b of r.cars) if (a !== b) near = Math.min(near, Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2])); r.demo = true;
  while (r.finishOrder.length < n + 1 && r.time < 200) r.step(1 / 120); check(`race met ${n} bots`, r.cars.length === n + 1 && r.player.isPlayer && near > 5 && r.finishOrder.length === n + 1 && new Set(r.cars.map((c) => c.look)).size === n + 1);
}
  const r = new Race(w, 'monster', 1); check('alle soorten op de baan', r.cars.length === 8 && Object.keys(SPECS).every((t) => r.cars.slice(0, 7).some((c) => c.type === t)));
}
const only = process.argv.find((a) => a.startsWith('--baan='))?.slice(7);
for (const w of worlds.filter((o) => !only || o.id === only)) for (const seed of Object.keys(SPECS).map((_, i) => i + 1)) {
  const r = new Race(w, Object.keys(SPECS)[seed - 1], seed, 2); r.demo = true; const st = {}, wr = {}, wh = {}; let air = 0, maxv = 0, t = 0; const t0 = Date.now();
  while (r.finishOrder.length < 8 && r.time < 400) { r.step(1 / 120); t++; for (const c of r.cars) { maxv = Math.max(maxv, c.speed); air = Math.max(air, c.air); if (!Number.isFinite(c.p[0])) throw new Error('NaN'); for (const e of c.events) { if (e.t === 'wreck') wr[e.why] = (wr[e.why] || 0) + 1; if (e.t === 'respawn') { st[c.name] = (st[c.name] || 0) + 1; const k = (c.route === w.main ? 'm' : 'b') + Math.round(c.idx / 20) * 20; wh[k] = (wh[k] || 0) + 1; } } c.events.length = 0; } }
  const ok = r.finishOrder.length === 8; if (!ok) bad++;
  console.log(w.id, 'race', seed, ok ? 'ok' : 'FOUT', r.finishOrder.map((c) => `${c.name}(${c.type}) ${c.finished.toFixed(0)}`).join(' '), '| crashes', JSON.stringify(wr), 'herstarts', JSON.stringify(st), '| vmax', maxv.toFixed(1), 'lucht', air.toFixed(2), '| ms/stap', ((Date.now() - t0) / t).toFixed(3)); if (verbose) console.log(wh);
}
process.exit(bad ? 1 : 0);
