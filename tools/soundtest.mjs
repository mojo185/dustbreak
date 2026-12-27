// Controleert de uitgerekende klanken zonder ze af te spelen: geldig, niet te hard, lussen sluiten aan, delen op maat.
import { SR, ENGINES, peak, rms } from '../src/synth.js';
import { PARTS, BAR, TAIL } from '../src/music.js';
import { renderAll } from '../src/audioworker.js';
let bad = 0, n = 0, bytes = 0; const t0 = Date.now(), seen = new Set(), check = (name, ok, extra = '') => { if (!ok) { bad++; console.log(name, 'FOUT', extra); } };
for (const [name, ch] of renderAll()) {
  if (!ch) continue; n++; seen.add(name); for (const b of ch) { bytes += b.length * 4; let dc = 0; for (const v of b) dc += v / b.length; check(name + ' geldig', b.every(Number.isFinite)); check(name + ' piek', peak(b) <= 1 && peak(b) > 0.1, peak(b)); check(name + ' gelijkstroom', Math.abs(dc) < 0.02, dc); }
  const b = ch[0]; if (new RegExp(`^(${Object.keys(ENGINES).join('|')})\\d`).test(name)) { let step = 0; for (let i = 1; i < b.length; i++) step = Math.max(step, Math.abs(b[i] - b[i - 1])); check(name + ' naad', Math.abs(b[0] - b[b.length - 1]) <= step * 1.05); check(name + ' volume', Math.abs(rms(b) - 0.24) < 0.03, rms(b)); }
  if (PARTS[name]) { check(name + ' stereo', ch.length === 2); check(name + ' staart', Math.abs(b.length / SR - PARTS[name].len - TAIL) < 0.6 && peak(b.subarray(b.length - 200)) < 0.02); if (!['menu', 'winst', 'verlies'].includes(name)) check(name + ' hele maten', Math.abs(PARTS[name].len / BAR - Math.round(PARTS[name].len / BAR)) < 1e-6); }
}
for (const k of Object.keys(PARTS)) check('deel ' + k, seen.has(k));
console.log('geluid', n, 'klanken', (bytes / 1e6).toFixed(0), 'MB in', Date.now() - t0, 'ms', bad ? 'FOUT' : 'ok'); process.exit(bad ? 1 : 0);
