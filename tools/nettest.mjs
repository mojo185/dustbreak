// Samen racen zonder internet: drie toestellen op een nagebootste lijn met vertraging, haperingen en verlies.
import { buildWorld, bakeLight } from '../src/world.js';
import { Race } from '../src/race.js';
import { Room, pack, unpack, cleanCode, newCode } from '../src/net.js';
import { rng } from '../src/noise.js';
let bad = 0; const check = (name, ok, info = '') => { if (!ok) bad++; console.log('net', name, info, ok ? 'ok' : 'FOUT'); };

let clock = 0; const r = rng(9), queue = [];
function network(delay, jitter, loss, gap = 0) { // gap: via het tussenstation (src/relay.js), dat minder vaak stuurt en bundelt
  const lines = {}, make = (id, host, skew) => { const l = { host, id, skew, send(to, data, fast) { if (fast && r() < loss) return; if (fast && gap && !host) { if (clock - (l.sent ?? -1e9) < gap) return; l.sent = clock; } const hold = fast && gap && host ? gap - (clock % gap) : 0; const key = `${id}>${to}`; let at = clock + hold + delay + r() * jitter; if (!fast || gap) at = l.last = Math.max(at, l.last || 0); const d = typeof data === 'string' ? data : data.slice(0); queue.push({ at, to: lines[to], from: id, d, key }); l.bytes += d.byteLength ?? d.length; }, close() { this.dead = true; for (const o of Object.values(lines)) if (o !== this) o.shut?.(id); }, bytes: 0 }; return (lines[id] = l); };
  return { make, join(l) { l.open('host'); lines.host.open(l.id); } };
}
const deliver = () => { for (let i = 0; i < queue.length; ) { const m = queue[i]; if (m.at > clock) { i++; continue; } queue.splice(i, 1); if (m.to && !m.to.dead) m.to.data(m.from, m.d); } };
const world = () => { const w = buildWorld(); for (const _ of bakeLight(w)); return w; };
const worlds = [world(), world(), world()];

async function race(delay, jitter, loss, secs, drop = null, gap = 0) {
  clock = 0; queue.length = 0; const N = network(delay, jitter, loss, gap), skews = [0, 5000, -3200], names = ['Joris', 'Noor', 'Noor'], types = ['pickup', 'buggy', 'kolos'], games = [];
  const rooms = names.map((name, i) => { const l = N.make(i ? `g${i}` : 'host', !i, 0); return new Room(l, { name, type: types[i], model: i }, { start(plan) { const R = new Race(worlds[i], plan.crew.find((c) => c.me).type, plan.seed, plan.laps, null, plan.crew); R.demo = true; games[i] = this.room.play.attach(R); } }, () => clock + skews[i]); });
  rooms.forEach((o) => (o.on.room = o)); for (const o of rooms.slice(1)) N.join(o.line);
  const run = (ms, step) => { for (let t = 0; t < ms; t += 10) { clock += 10; deliver(); for (const o of rooms) o.tick(); step?.(); } }; run(1500);
  const lobby = rooms.every((o) => o.players.map((p) => p.name).join() === 'Joris,Noor,Noor 2') && rooms.every((o) => o.synced), sync = Math.max(...rooms.map((o) => Math.abs(o.now() - clock)));
  rooms[0].start(4000, 5); run(delay + jitter + 50); if (games.filter(Boolean).length !== 3) return { lobby, sync, started: false };
  const err = [], jumps = []; let gone = false, posSame = 0, posAll = 0, wreckGap = 0; const was = new Map(), dt = 1 / 100;
  run((4 + secs) * 1000, () => {
    if (drop && !gone && games[0].time > drop.at) { gone = true; rooms[drop.who].line.close(); rooms[drop.who].closed = true; rooms[drop.who].dead = true; }
    games.forEach((g, i) => { if (!rooms[i].dead) g.step(dt); });
    if (games[0].time < 3) return; const live = games.filter((_, i) => !rooms[i].dead);
    for (let id = 0; id < games[0].cars.length; id++) {
      const own = live.find((g) => !g.cars[id].remote); if (!own) continue; const a = own.cars[id];
      for (const g of live) if (g !== own) { const b = g.cars[id], key = live.indexOf(g) * 10 + id, d = Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]); if (!!a.wrecked !== !!b.wrecked) wreckGap += dt; if (!a.wrecked && !b.wrecked && a.ghost <= 0 && b.ghost <= 0) err.push(d);
        const p = was.get(key); if (p && b.respawns === p.n) { const e = Math.hypot(b.p[0] - p.p[0], b.p[1] - p.p[1], b.p[2] - p.p[2]) - Math.hypot(...b.v) * dt; jumps.push(e); } was.set(key, { p: [...b.p], n: b.respawns }); }
    }
    if (live.length > 1) { posAll++; if (live.every((g) => g.order[0].id === live[0].order[0].id)) posSame++; }
  });
  err.sort((a, b) => a - b); jumps.sort((a, b) => a - b); const q = (l, p) => l[Math.floor((l.length - 1) * p)];
  return { lobby, sync, started: true, rooms, games, med: q(err, 0.5), p95: q(err, 0.95), jump: q(jumps, 0.999), lead: posSame / posAll, wreckGap, up: rooms.map((o) => (o.line.bytes / (secs + 5) / 1024).toFixed(1)) };
}
{ // berichten
  const car = { id: 3, wrecked: 0, why: 'dak', input: { steer: -0.5, gas: 1, brake: 0, boost: true, hand: false }, ground: 4, respawns: 2, p: [10.5, 3, -200.25], q: [0, 0.6, 0, 0.8], v: [30, -2, 12], w: [0.5, 1, -2], heat: 0.4, damage: 0.2, lap: 1, finished: 0 }, b = pack([car], 12.5), u = unpack(b), c = u.cars[0];
  check('auto heen en terug', u.time === 12.5 && c.id === 3 && c.p[2] === -200.25 && Math.abs(c.q[1] - 0.6) < 1e-3 && Math.abs(c.v[0] - 30) < 0.01 && Math.abs(c.steer + 0.5) < 0.01 && c.flags === 10 && c.why === 'dak' && c.lap === 1);
  const nan = b.slice(0); new DataView(nan).setFloat32(9, NaN, true); const who = b.slice(0); new DataView(who).setUint8(5, 12); check('rommel wordt geweigerd', [nan, who, b.slice(0, 20), new ArrayBuffer(0), 'x', new ArrayBuffer(4000)].every((x) => unpack(x) === null)); check('kamercode', /^[A-HJ-NP-Z]{8}$/.test(newCode()) && cleanCode(' ab-cd ef9ghij') === 'ABCDEFGH');
}
{ // toelating, en alleen je eigen auto besturen
  const N = network(5, 0, 0), h = new Room(N.make('host', true), { name: 'A', type: 'pickup' }, {}, () => clock), g = N.make('g1', false), G1 = new Room(g, { name: '<b>x</b>', type: 'tank', model: 9 }, {}, () => clock); N.join(g); for (let i = 0; i < 100; i++) { clock += 10; deliver(); G1.tick(); }
  check('naam en auto worden opgeschoond', h.players[1].name === 'bxb' && h.players[1].type === 'pickup' && h.players[1].model === 0);
  for (const junk of ['{', '[]', 'null', '{"t":"hoi"}', '{"t":"klap","car":"x"}', '{"t":"start","crew":[]}']) { h.receive('g1', junk); G1.receive('host', junk); h.receive('vreemd', junk); }
  h.start(1000, 1); const R = h.play.attach(new Race(worlds[0], 'pickup', 1, 1, null, h.plan.crew)), other = R.cars[0], mine = R.cars[7]; R.step(0.01); h.receive('g1', pack([other], R.time)); const no = h.play.inbox.length; h.receive('g1', pack([mine], R.time)); check('een gast stuurt alleen zijn eigen auto', no === 0 && h.play.inbox.length === 1);
  const late = N.make('g2', false); let msg = ''; new Room(late, { name: 'B', type: 'pickup' }, { error: (t) => (msg = t) }, () => clock); N.join(late); for (let i = 0; i < 10; i++) { clock += 10; deliver(); } check('te laat voor de race', /al begonnen/.test(msg)); h.back();
}
for (const [name, d, j, l, gap] of [['tussenstation', 50, 25, 0, 95], ['goede lijn', 20, 8, 0], ['mobiel', 60, 30, 0.03], ['slecht', 130, 70, 0.1]]) {
  const o = await race(d, j, l, 45, null, gap); if (!o.started) { check(name + ' start', false, JSON.stringify(o)); continue; }
  check(name + ' modellen', o.games.every((g) => g.cars.map((c) => c.type + c.model).join() === o.games[0].cars.map((c) => c.type + c.model).join()) && ['pickup0', 'buggy1', 'kolos2'].every((k) => o.games[0].cars.some((c) => c.type + c.model === k)));
  check(name, o.lobby && o.sync < 5 + j && o.p95 < (d < 50 ? 1 : d < 100 ? 2.2 : 5) && o.lead > 0.9, `klok ${o.sync.toFixed(0)} ms, afwijking ${o.med.toFixed(2)} m, 95% onder ${o.p95.toFixed(2)} m, schok ${o.jump.toFixed(2)} m, zelfde koploper ${(o.lead * 100).toFixed(0)}%, wrak verschilt ${o.wreckGap.toFixed(1)} s, upload ${o.up.join('/')} kB/s`); for (const R of o.rooms) R.play?.detach();
}
{ const o = await race(40, 20, 0.02, 25, { who: 1, at: 10 }), g = o.games[0], n = o.rooms[0].plan.crew.findIndex((m) => m.own === o.rooms[1].me.id) /* wie van de twee gasten het eerst binnen is, wisselt */, c = g.cars[n]; check('vriend valt weg, computer neemt over', !c.remote && c.speed !== 0 && c.own === 'host' && o.rooms[0].players.length === 2 && o.games[2].cars[n].own === 'host' && Math.hypot(c.p[0] - o.games[2].cars[n].p[0], c.p[2] - o.games[2].cars[n].p[2]) < 8); for (const R of o.rooms) R.play?.detach(); }
{ const o = await race(40, 20, 0.02, 25, { who: 0, at: 10 }), g = o.games[1]; check('host valt weg, race gaat door', g.cars.every((c) => !c.remote) && g.time > 20 && g.cars.filter((c) => c.speed > 3).length >= 5, `${g.cars.filter((c) => c.speed > 3).length} rijden`); }
{ // een vriend van opzij rammen: op beide toestellen dezelfde afloop, en wie ramt krijgt het te horen
  clock = 0; queue.length = 0; const N = network(50, 20, 0.02), games = [], rooms = ['kolos', 'motor'].map((type, i) => { const l = N.make(i ? 'g1' : 'host', !i); return new Room(l, { name: 'R' + i, type }, { start(plan) { games[i] = this.room.play.attach(new Race(worlds[i], type, 1, 2, null, plan.crew)); } }, () => clock + i * 700); }); rooms.forEach((o) => (o.on.room = o)); N.join(rooms[1].line);
  for (let i = 0; i < 100; i++) { clock += 10; deliver(); rooms[1].tick(); } rooms[0].start(1000, 1); for (let i = 0; i < 12; i++) { clock += 10; deliver(); }
  const W = worlds[0].main, put = (c, side, v) => { c.place(W.x[60] + W.tz[60] * side, W.z[60] - W.tx[60] * side, side ? -W.tz[60] : W.tx[60], side ? W.tx[60] : W.tz[60]); c.idx = 60; c.lat = side; c.v = side ? [-W.tz[60] * v, 0, W.tx[60] * v] : [0, 0, 0]; };
  const [h, g] = games, seen = [[], []]; let n = 0; for (let i = 0; i < 500; i++) { clock += 10; deliver(); games.forEach((x) => { for (const c of x.cars) if (!c.isPlayer && !c.remote) c.input.gas = 0; x.step(0.01); }); if (i === 250) { for (const c of h.cars) if (!c.human) c.p[0] += 300; put(g.player, 0, 0); g.player.respawns++; } if (i === 300) { put(h.player, 9, 26); h.player.respawns++; h.player.ghost = g.player.ghost = 0; } games.forEach((x, k) => { for (const c of x.cars) { for (const e of c.events) if (e.t === 'wreck' && c.id === 7) seen[k].push(e.why); c.events.length = 0; if (i > 300) c.ghost = c.wrecked ? c.ghost : 0; } }); }
  check('vriend rammen', seen[0].join() === 'door jou' && seen[1].join() === 'geramd' && !h.player.wrecked, `${seen[0]} | ${seen[1]}`);
}
{ // plekken: bots vullen aan tot twaalf, en iedereen ziet dezelfde opstelling
  const N = network(5, 0, 0), plans = [], rooms = Array.from({ length: 13 }, (_, i) => new Room(N.make(i ? `g${i}` : 'host', !i), { name: 'V' + i, type: 'pickup' }, { start: (p) => (plans[i] = p) }, () => clock)), step = () => { for (let i = 0; i < 80; i++) { clock += 10; deliver(); for (const o of rooms) o.tick(); } };
  const field = () => { plans.length = 0; rooms[0].start(1000, 1); step(); const c = plans[0].crew, got = [c.length, c.filter((x) => x.human).length, new Set(c.map((x) => x.look)).size, plans.filter(Boolean).every((p) => p.crew.map((x) => x.name + x.look).join() === c.map((x) => x.name + x.look).join() && p.crew.filter((x) => x.me).length === 1)].join(); rooms[0].back(); step(); return got; };
  rooms[0].setBots(11); for (const o of rooms.slice(1, 4)) N.join(o.line); step(); const a = field(); rooms[0].setBots(2); const b = field(); rooms[0].setBots(0); const c = field(); rooms[0].setBots(5); for (const o of rooms.slice(4)) N.join(o.line); step(); const d = field();
  check('bots vullen aan tot twaalf', a === '12,4,12,true' && b === '6,4,6,true' && c === '4,4,4,true' && d === '12,12,12,true' && rooms[0].players.length === 12, [a, b, c, d].join(' | '));
}
{ // licht en weer: iedereen in de kamer krijgt wat de host kiest, en pas wie dat geladen heeft is klaar
  const N = network(5, 0, 0), plans = [], rooms = [0, 1].map((i) => new Room(N.make(i ? 'g1' : 'host', !i), { name: 'L' + i, type: 'pickup' }, { start: (p) => (plans[i] = p) }, () => clock)), step = () => { for (let i = 0; i < 80; i++) { clock += 10; deliver(); for (const o of rooms) o.tick(); } }, [h, g] = rooms; N.join(g.line); step();
  h.setLight('onweer'); step(); const same = g.light === 'onweer'; g.setLight('dag'); step(); const only = h.light === 'onweer' && g.light === 'onweer'; for (const o of rooms) o.loaded(o.track, 'onweer'); step(); const ready = rooms.every((o) => o.players.every((p) => o.isReady(p)));
  h.setLight('nacht'); step(); const again = !h.isReady(h.players[1]); h.setLight('zomaar'); step(); const clean = g.light === 'dag'; h.setLight('avond'); h.windy = () => false; h.setLevel('moeilijk'); g.setLevel('makkelijk'); step(); const lv = [g.level]; h.setLevel('zomaar'); step(); lv.push(g.level); h.setLevel('makkelijk'); h.start(1000, 7); step(); check('de host kiest het niveau van de bots', lv.join() === 'moeilijk,normaal' && plans.length === 2 && plans.every((p) => p.level === 'makkelijk')); check('de host beslist over de orkaan', plans.length === 2 && plans.every((p) => p.windy === false)); check('zelfde licht en weer voor iedereen', same && only && ready && again && clean && plans.length === 2 && plans.every((p) => p.light === 'avond'), [same, only, ready, again, clean].join());
}
{ // uitbarsting: de host beslist, en bij iedereen vallen dezelfde blokken op hetzelfde moment
  const vul = () => { const w = buildWorld('vulkaan'); for (const _ of bakeLight(w)); return w; }, W = [vul(), vul()], N = network(60, 30, 0.02), games = [], rooms = [0, 1].map((i) => new Room(N.make(i ? 'g1' : 'host', !i), { name: 'V' + i, type: 'pickup' }, { start(plan) { const R = new Race(W[i], 'pickup', plan.seed, plan.laps, null, plan.crew); R.demo = true; games[i] = this.room.play.attach(R); W[i].life.fury.begin = 0.02; W[i].life.fury.on = !i; } }, () => clock)); rooms.forEach((o) => (o.on.room = o)); N.join(rooms[1].line);
  const run = (ms, step) => { for (let t = 0; t < ms; t += 10) { clock += 10; deliver(); for (const o of rooms) o.tick(); step?.(); } }; run(1500); rooms[0].setBots(3); rooms[0].setTrack('vulkaan', 2); run(500); rooms[0].start(1000, 5); run(200); run(75000, () => games.forEach((g) => { g.step(1 / 100); g.world.life.events.length = 0; }));
  const [a, b] = W.map((w) => w.life.fury), n = a.sites.filter((s) => s.done).length; check('uitbarsting is voor iedereen gelijk', a.t0 !== null && Math.abs(a.t0 - b.t0) < 0.1 && n > 3 && a.sites.every((s, k) => s.done === b.sites[k].done && s.hit === b.sites[k].hit), `${n} inslagen`);
}
{ // lading uit zee: de host beslist, en bij iedereen valt alles op hetzelfde moment op dezelfde plek
  const kust = () => { const w = buildWorld('strand'); for (const _ of bakeLight(w)); return w; }, W = [kust(), kust()], N = network(60, 30, 0.02), games = [], rooms = [0, 1].map((i) => new Room(N.make(i ? 'g1' : 'host', !i), { name: 'L' + i, type: 'pickup' }, { start(plan) { const R = new Race(W[i], 'pickup', plan.seed, plan.laps, null, plan.crew); R.demo = true; games[i] = this.room.play.attach(R); } }, () => clock)); rooms.forEach((o) => (o.on.room = o)); N.join(rooms[1].line);
  const run = (ms, step) => { for (let t = 0; t < ms; t += 10) { clock += 10; deliver(); for (const o of rooms) o.tick(); step?.(); } }; run(1500); rooms[0].setBots(3); rooms[0].setTrack('strand', 1); run(500); rooms[0].start(1000, 5); run(200);
  let own = 0; const C = W.map((w) => w.life.cargo), step = () => games.forEach((g, i) => { g.step(1 / 100); if (i && !own && C[1].items.some((s, k) => s.hit !== null && C[0].items[k].hit === null)) own = 1; W[i].life.events.length = 0; }); run(130000, step);
  const n = C[0].items.filter((s) => s.hit !== null).length, late = Math.max(...C[0].items.map((s, k) => (s.hit === null ? 0 : Math.abs(s.hit - (C[1].items[k].hit ?? 1e9))))), T = games[0].time, far = Math.max(...C[0].items.map((s, k) => { const a = C[0].pose(s, T - s.hit).p, b = C[1].pose(C[1].items[k], T - C[1].items[k].hit).p; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }));
  const was = C[1].items[0].hit; rooms[1].receive('vreemd', JSON.stringify({ t: 'goed', k: 0, at: 1 })); for (const at of ['x', null, 1e99]) rooms[1].receive('host', JSON.stringify({ t: 'goed', k: 99, at })); check('boten en containers vallen voor iedereen gelijk', !own && n >= 6 && late < 0.01 && far < 0.01 && C[1].items[0].hit === was, `${n} stukken, ${late.toFixed(3)} s, ${far.toFixed(3)} m`);
}
{ // het meer van de Ketelvallei: de host beslist, en bij iedereen verandert de baan op hetzelfde moment
  const dal = () => { const w = buildWorld('ketel'); for (const _ of bakeLight(w)); return w; }, W = [dal(), dal()], N = network(60, 30, 0.02), games = [], rooms = [0, 1].map((i) => new Room(N.make(i ? 'g1' : 'host', !i), { name: 'K' + i, type: 'pickup' }, { start(plan) { const R = new Race(W[i], 'pickup', plan.seed, plan.laps, null, plan.crew); R.demo = true; games[i] = this.room.play.attach(R); } }, () => clock)); rooms.forEach((o) => (o.on.room = o)); N.join(rooms[1].line);
  const run = (ms, step) => { for (let t = 0; t < ms; t += 10) { clock += 10; deliver(); for (const o of rooms) o.tick(); step?.(); } }; run(1500); rooms[0].setBots(3); rooms[0].setTrack('ketel', 1); run(500); rooms[0].start(1000, 5); run(200); run(75000, () => games.forEach((g, i) => { g.step(1 / 100); W[i].life.events.length = 0; }));
  const [a, b] = W.map((w) => w.shift), was = b.t0; for (const at of ['x', null, 1e99]) rooms[1].receive('host', JSON.stringify({ t: 'ketel', k: -1, at })); rooms[1].receive('vreemd', JSON.stringify({ t: 'ketel', k: -1, at: 1 })); check('het meer ontploft voor iedereen op hetzelfde moment', a.open && b.open && a.t0 === b.t0 && a.threw === b.threw && a.threw !== null && b.t0 === was, `${a.t0?.toFixed(2)} ${b.t0?.toFixed(2)}`);
}
process.exit(bad ? 1 : 0);
