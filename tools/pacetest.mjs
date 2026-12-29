// Controleert de tempobewaker (src/pace.js) en de beeldinstellingen (src/settings.js) zonder beeld.
import { Pace, Rhythm, LEVELS } from '../src/pace.js';
import { OPTIONS, changes, chosen, complete, is4K, kept, readOwn, withOwn } from '../src/settings.js';
let bad = 0; const check = (name, ok, x = '') => { if (!ok) bad++; console.log('tempo', name, x, ok ? 'ok' : 'FOUT'); };
// Doet een apparaat na: cost = ms per beeld op volle resolutie, fixed = deel dat niet van de resolutie afhangt, hz = scherm. Beelden wachten op het scherm.
function run(p, { cost, fixed = 2, hz = 60, goal = 0, secs = 60, t = 0 }) { let changes = 0; const end = t + secs * 1000, vs = 1000 / hz; while (t < end) { const l = p.level, need = fixed + (cost - fixed) * l.k * l.k * (l.fx < 1 ? 0.8 : 1); let raw = Math.max(vs, Math.ceil(need / vs - 0.02) * vs); if (goal) raw = Math.max(raw, 1000 / goal); t += raw; if (p.step(raw, t, goal)) changes++; } return { t, changes, i: p.i }; }
{ const p = new Pace(), r = run(p, { cost: 10 }); check('snel genoeg blijft scherp', r.i === 0 && r.changes === 0); }
{ const p = new Pace(), r = run(p, { cost: 22 }); check('te traag gaat omlaag', r.i > 0 && r.i < 4, `niveau ${r.i}`); const s = run(p, { cost: 8, t: r.t, secs: 120 }); check('ruimte over komt terug', s.i === 0); }
{ const p = new Pace(), r = run(p, { cost: 70 }); check('veel te traag gaat helemaal omlaag', r.i === LEVELS.length - 1); }
{ const p = new Pace(), r = run(p, { cost: 45, fixed: 44, secs: 20 }); check('helpt verlagen niet, dan blijft het beeld mooi', r.i === 0, `${r.changes} wissels`); }
{ const p = new Pace(), r = run(p, { cost: 5, goal: 120, secs: 20 }); check('doel 120 op een scherm van 60', r.i === 0); }
{ const p = new Pace(), r = run(p, { cost: 11, hz: 120, goal: 120 }); check('doel 120 op een scherm van 120', r.i > 0 && r.i < 4, `niveau ${r.i}`); }
{ const p = new Pace(), r = run(p, { cost: 20, goal: 30 }); check('doel 30', r.i === 0 && r.changes === 0); }
{ const p = new Pace(), r = run(p, { cost: 20, secs: 900 }); check('niet blijven wisselen', r.changes < 24, `${r.changes} wissels in 15 minuten`); }
// Ritme: scherm van hz, de grafische chip is cost ms bezig (15% wisselend) en er mogen twee beelden onderweg zijn. rms = verschil tussen de duur van een beeld op het scherm en het gemiddelde, in ms.
function screen({ hz, cost, secs = 60, even = true, auto = true, r = new Rhythm(), p = new Pace(), t0 = 0 }) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, vs = 1000 / hz, queue = [], shown = []; let gpu = t0, last = t0, low = 0, n = 0;
  for (let t = t0 + vs; t < t0 + secs * 1000; t += vs) {
    while (queue.length && queue[0] <= t) queue.shift(); if (queue.length >= 2) continue; if (even && r.skip(t)) continue; const raw = t - last; last = t;
    if (even) r.step(raw, t, !auto || p.stuck(t), p.i > 0); if (auto) p.step(raw, t, even ? r.goal : 0); const l = p.level; gpu = Math.max(gpu, t + 1) + (2 + (cost - 2) * l.k * l.k) * (0.85 + rnd() * 0.3); const s = Math.ceil(gpu / vs) * vs; queue.push(s); if (t > t0 + secs * 500) { shown.push(s); n++; low += p.i > 0; }
  }
  const d = shown.slice(1).map((x, i) => x - shown[i]), m = d.reduce((a, b) => a + b) / d.length; return { fps: 1000 / m, rms: Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / d.length), low: low / n, r, p, t: t0 + secs * 1000 };
}
const say = (o) => `${o.fps.toFixed(0)} fps, ongelijkheid ${o.rms.toFixed(1)} ms`;
{ const o = screen({ hz: 120, cost: 6 }); check('ritme: snel genoeg blijft op 120', o.fps > 117, say(o)); }
{ const o = screen({ hz: 120, cost: 11 }), v = screen({ hz: 120, cost: 11, even: false }); check('ritme: net geen 120 wordt gelijkmatig 60', Math.abs(o.fps - 60) < 2 && o.rms < 1.5 && o.rms < v.rms / 2 && !o.low, `${say(o)}; vrij ${say(v)}`); }
{ const o = screen({ hz: 120, cost: 21, auto: false }), v = screen({ hz: 120, cost: 21, even: false, auto: false }); check('ritme: 45 tot 50 wordt gelijkmatig 40', Math.abs(o.fps - 40) < 2 && o.rms < 2 && o.rms < v.rms / 2, `${say(o)}; vrij ${say(v)}`); }
{ const o = screen({ hz: 120, cost: 20 }); check('ritme: samen met bijregelen', o.fps > 57, `${say(o)}, lager beeld ${Math.round(o.low * 100)}%`); }
{ const o = screen({ hz: 60, cost: 14 }); check('ritme: scherm van 60', o.fps > 58 && o.r.n === 1, say(o)); }
{ const o = screen({ hz: 90, cost: 13 }); check('ritme: scherm van 90 zakt niet naar 45', o.r.n === 1 && o.fps > 60, say(o)); }
{ const a = screen({ hz: 120, cost: 11, secs: 30 }), b = screen({ hz: 120, cost: 5, r: a.r, p: a.p, t0: a.t, secs: 90 }); check('ritme: ruimte over gaat terug naar 120', a.r === b.r && b.fps > 115, say(b)); }
const base = complete({ mp: 0.55, msaa: 0, shadow: 1024, box: 28, parts: 1200, flakes: 520, lod: 0.8, view: 0.8, high: false, lite: true, rate: 0.75 });
for (const o of OPTIONS) if (o.key) { check(`instelling ${o.key} heeft een beginstand`, chosen(o, base) >= 0); for (const [i, [n]] of o.pick.entries()) if (chosen(o, withOwn(base, { [o.key]: n })) !== i) check(`instelling ${o.key} ${n}`, false); }
{ const o = kept({ storm: 'Uit', flakes: 'Uit', mp: 'Laag' }); check('weer uit blijft uit bij een andere stand', Object.keys(o).length === 2 && changes(o) === 0 && !withOwn(base, o).storm && withOwn(base, o).flakes === 0); }
check('kapotte opslag', Object.keys(readOwn('{x')).length === 0 && Object.keys(readOwn('[1]')).length === 0 && withOwn(base, { weg: 'x', mp: 'bestaat niet' }).mp === 0.55);
check('4K alleen op schermen die het aankunnen', is4K(3840, 2160, 1) && is4K(2560, 1440, 1.5) && is4K(2194, 1234, 1.75) && is4K(5120, 2880, 1) && !is4K(1920, 1080, 1) && !is4K(2560, 1440, 1) && !is4K(915, 412, 2.625) && !is4K(384, 854, 3.75));
check('4K en rustig beeld staan uit tot de speler ze kiest', !base.uhd && !base.taa && withOwn(base, { uhd: 'Aan' }).uhd && !withOwn(base, kept({ uhd: 'Aan' })).uhd && chosen(OPTIONS.find((o) => o.key === 'msaa'), complete({ msaa: 4 })) === 2);
process.exit(bad ? 1 : 0);
