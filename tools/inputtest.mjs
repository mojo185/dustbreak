// Wie geeft gas? Op het scherm van een telefoon gaat het vanzelf, met een controller of toetsen doe je het zelf.
let pads = [], bad = 0; const on = {}, zone = { querySelectorAll: () => [], addEventListener: (n, f) => { on[n] = f; } };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads, userAgent: 'Android' }, configurable: true });
globalThis.addEventListener = (n, f) => { on[n] = f; }; globalThis.document = { getElementById: () => zone };
const { Input, padHelp } = await import('../src/input.js');
const check = (name, ok) => { if (!ok) bad++; console.log(name, ok ? 'ok' : 'FOUT'); };
const pad = (rt = 0, x = 0) => ({ connected: true, mapping: 'standard', axes: [x, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ value: i === 7 ? rt : 0 })) });
const o = { steer: 0 }, i = new Input(), gas = () => { i.read(o, 1 / 60); return o.gas; }, tap = () => on.touchstart({ touches: [] });
i.begin(true); check('telefoon zonder controller: gas gaat vanzelf', gas() === 1);
pads = [pad(0.6)]; check('controller: gas volgt de trekker', gas() === 0.6); pads = [pad()]; check('trekker los is geen gas', gas() === 0);
i.begin(true); check('nieuwe race met controller: geen gas vanzelf', gas() === 0);
tap(); check('tik op het scherm: gas gaat weer vanzelf', gas() === 1); pads = [pad(0, 0.05)]; check('een stilliggende controller verandert niets', gas() === 1); pads = [pad(0, 0.8)]; check('sturen met de controller neemt over', gas() === 0);
pads = []; i.begin(true); check('controller weg: gas gaat vanzelf', gas() === 1); i.last = 'keys'; i.begin(false); check('computer: geen gas vanzelf', gas() === 0); on.keydown({ code: 'ArrowUp', target: {}, preventDefault() {} }); check('computer: pijl omhoog is gas', gas() === 1);
// PlayStation 5 op Android: in het menu al herkend, en een trekker die in rust op een half staat geeft geen gas
{ const p = new Input(), q = { steer: 0 }, ps = (l, r, st = 0) => ({ index: 0, id: 'DualSense Wireless Controller', connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 17 }, (_, k) => ({ value: k === 6 ? l : k === 7 ? r : k === 9 ? st : 0 })) });
  pads = [ps(0.5, 0.5)]; p.poll(); p.begin(true); p.read(q, 1 / 60); check('trekkers in rust op een half: geen gas en geen rem', q.gas === 0 && q.brake === 0); pads = [ps(0, 0.8)]; p.read(q, 1 / 60); check('R2 geeft gas', q.gas === 0.8 && q.brake === 0); pads = [ps(0, 0.5)]; p.read(q, 1 / 60); check('half gas blijft half gas', q.gas === 0.5); pads = [ps(0.7, 0)]; p.read(q, 1 / 60); check('L2 remt', q.brake === 0.7 && q.gas === 0);
  pads = [ps(0, 0, 1)]; p.poll(); p.poll(); check('Options telt een keer', p.hit('Start') && !p.hit('Start')); check('knopnamen passen bij de controller', padHelp('DualSense Wireless Controller')[1][1] === 'R2' && padHelp('Xbox Wireless Controller')[1][1] === 'RT'); pads = [{ ...ps(0, 0.9), mapping: '' }]; p.read(q, 1 / 60); check('onbekend merk op Android werkt ook', q.gas === 0.9); }
{ const p = new Input(), q = { steer: 0 }, at = (x, bike) => { pads = [pad(0, x)]; p.read(q, 1 / 60, bike); return q.steer; }; check('een motor reageert op een kleine beweging van de stick', at(0.6, true) > 1.3 * at(0.6, false) && at(1, true) === 1 && at(-1, true) === -1); pads = []; }
process.exit(bad ? 1 : 0);
