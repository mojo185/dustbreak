// Rekent alle klanken en muziek uit naast het spel, zodat het beeld niet hapert. Belangrijkste eerst.
import { ENGINES, LOOPS, SHOTS, engineSound } from './synth.js';
import { PARTS, clearCache } from './music.js';

export function* renderAll() {
  for (const [k, f] of Object.entries(SHOTS)) yield [k, [f()]];
  for (const [t, E] of Object.entries(ENGINES)) for (const r of E.rpm) for (const l of [1, 0]) yield [`${t}${r}${l}`, engineSound(t, r, l)];
  for (const [k, f] of Object.entries(LOOPS)) yield [k, [f()]];
  yield ['geluid-klaar', null];
  for (const [k, p] of Object.entries(PARTS)) yield [k, p.make()];
  clearCache();
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { for (const [name, ch] of renderAll()) postMessage([name, ch], ch ? ch.map((c) => c.buffer) : []); postMessage(['klaar', null]); }
