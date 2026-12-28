// Wie geeft gas? Op het scherm van een telefoon gaat het vanzelf, met een controller of toetsen doe je het zelf.
let pads = [], bad = 0; const on = {}, zone = { querySelectorAll: () => [], addEventListener: (n, f) => { on[n] = f; } };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
globalThis.addEventListener = (n, f) => { on[n] = f; }; globalThis.document = { getElementById: () => zone };
const { Input } = await import('../src/input.js');
const check = (name, ok) => { if (!ok) bad++; console.log(name, ok ? 'ok' : 'FOUT'); };
const pad = (rt = 0, x = 0) => ({ connected: true, mapping: 'standard', axes: [x, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ value: i === 7 ? rt : 0 })) });
const o = { steer: 0 }, i = new Input(), gas = () => { i.read(o, 1 / 60); return o.gas; }, tap = () => on.touchstart({ touches: [] });
i.begin(true); check('telefoon zonder controller: gas gaat vanzelf', gas() === 1);
pads = [pad(0.6)]; check('controller: gas volgt de trekker', gas() === 0.6); pads = [pad()]; check('trekker los is geen gas', gas() === 0);
i.begin(true); check('nieuwe race met controller: geen gas vanzelf', gas() === 0);
tap(); check('tik op het scherm: gas gaat weer vanzelf', gas() === 1); pads = [pad(0, 0.05)]; check('een stilliggende controller verandert niets', gas() === 1); pads = [pad(0, 0.8)]; check('sturen met de controller neemt over', gas() === 0);
pads = []; i.begin(true); check('controller weg: gas gaat vanzelf', gas() === 1); i.last = 'keys'; i.begin(false); check('computer: geen gas vanzelf', gas() === 0); on.keydown({ code: 'ArrowUp', target: {}, preventDefault() {} }); check('computer: pijl omhoog is gas', gas() === 1);
process.exit(bad ? 1 : 0);
