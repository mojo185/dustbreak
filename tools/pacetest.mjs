// Controleert de tempobewaker (src/pace.js) en de beeldinstellingen (src/settings.js) zonder beeld.
import { Pace, LEVELS } from '../src/pace.js';
import { OPTIONS, changes, chosen, complete, kept, readOwn, withOwn } from '../src/settings.js';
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
const base = complete({ mp: 0.55, msaa: 0, shadow: 1024, box: 28, parts: 1200, flakes: 520, lod: 0.8, view: 0.8, high: false, lite: true, rate: 0.75 });
for (const o of OPTIONS) if (o.key) { check(`instelling ${o.key} heeft een beginstand`, chosen(o, base) >= 0); for (const [i, [n]] of o.pick.entries()) if (chosen(o, withOwn(base, { [o.key]: n })) !== i) check(`instelling ${o.key} ${n}`, false); }
{ const o = kept({ storm: 'Uit', flakes: 'Uit', mp: 'Laag' }); check('weer uit blijft uit bij een andere stand', Object.keys(o).length === 2 && changes(o) === 0 && !withOwn(base, o).storm && withOwn(base, o).flakes === 0); }
check('kapotte opslag', Object.keys(readOwn('{x')).length === 0 && Object.keys(readOwn('[1]')).length === 0 && withOwn(base, { weg: 'x', mp: 'bestaat niet' }).mp === 0.55);
process.exit(bad ? 1 : 0);
