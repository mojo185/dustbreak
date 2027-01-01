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
// Reset op driehoek, en de richtingen voor de menu's
{ const p = new Input(), q = { steer: 0 }, set = (...on) => { const g = pad(); for (const k of on) g.buttons[k] = { value: 1 }; pads = [g]; p.poll(); };
  set(3); set(3); check('driehoek telt een keer', p.hit('Driehoek') && !p.hit('Driehoek')); set(13); check('pijltje omlaag is een richting', p.nav.dir === 'down'); pads = [{ ...pad(), axes: [0.2, -0.9] }]; p.poll(); check('stick omhoog is een richting', p.nav.dir === 'up' && p.nav.active);
  set(2); set(2); check('vierkant wisselt een keer van camera', p.hit('Vierkant') && !p.hit('Vierkant') && Object.fromEntries(padHelp('DualSense')).camera === 'vierkant');
  set(0); p.rest(); p.read(q, 1 / 60); check('kruisje uit het menu is geen boost', !q.boost); set(); set(0); p.read(q, 1 / 60); check('opnieuw kruisje is wel boost', q.boost); pads = []; }
{ const { stats } = await import('../src/garage.js'), { SPECS } = await import('../src/vehicle.js'), all = Object.keys(SPECS).map(stats), col = (i) => all.map((l) => l[i][1]);
  check('balkjes bij het voertuig lopen uiteen en passen', all.every((l) => l.length === 4 && l.every(([, v]) => v > 0 && v <= 1)) && [0, 1, 2, 3].every((i) => Math.max(...col(i)) - Math.min(...col(i)) > 0.4 && col(i).filter((v) => v === 1).length < 2)); }
{ const { step } = await import('../src/padmenu.js'), r = (left, top, w = 100, h = 40) => ({ left, top, right: left + w, bottom: top + h }), l = [r(0, 0), r(110, 0), r(220, 0), r(0, 60, 160), r(170, 60, 160), r(0, 120)];
  check('menu: rechts blijft op de regel', step(l[0], l, 'right') === 1 && step(l[2], l, 'right') === -1); check('menu: omlaag naar de volgende regel', step(l[2], l, 'down') === 4 && step(l[4], l, 'down') === 5); check('menu: omhoog naar de vorige regel', step(l[5], l, 'up') === 3 && step(l[0], l, 'up') === -1); }
// Rondkijken met de rechterstick
{ const { Look } = await import('../src/look.js'), at = (x, y) => ({ ...pad(), axes: [0, 0, x, y] }), p = new Input(), go = (l, x, y, n = 90) => { let hop = 0; for (let i = 0; i < n; i++) { const o = l.a; l.step(1 / 60, x, y); hop = Math.max(hop, Math.abs(l.a - o)); } return hop; }, near = (a, b) => Math.abs(a - b) < 0.05;
  pads = [at(-1, 0)]; p.poll(); check('stick die nooit in rust stond telt niet', p.eye[0] === 0); pads = [at(0.05, 0)]; p.poll(); pads = [at(0.9, 0)]; p.poll(); check('rechterstick kijkt opzij', p.eye[0] === 0.9); p.last = 'touch'; p.poll(); check('rondkijken neemt het gas niet over', p.last === 'touch'); pads = []; p.poll(); check('controller weg: weer vooruit', p.eye[0] === 0);
  const l = new Look(); go(l, 0.1, 0.1); check('stick in rust doet niets', l.a === 0); go(l, 1, 0); check('stick naar rechts is rechts kijken', near(l.a, Math.PI / 2)); go(l, 0, 0, 180); check('loslaten: camera terug achter de wagen', l.a === 0); go(l, -1, 0); check('stick naar links is links kijken', near(l.a, -Math.PI / 2));
  l.clear(); let hop = 0; for (let i = 0; i < 60; i++) hop = Math.max(hop, go(l, i & 1 ? 0.02 : -0.02, 1, 1)); check('stick naar je toe is achterom, zonder heen en weer te springen', Math.abs(l.a) > 3 && hop < 0.6); l.clear(); go(l, 0, -1); check('stick omhoog kijkt hoger', l.a === 0 && l.up > 0.95);
  l.clear(); for (let i = 0; i < 600; i++) { const h = i / 30; l.step(1 / 60, Math.sin(h), -Math.cos(h)); } check('rondjes draaien telt niet op', Math.abs(l.a) < 3.5); }
process.exit(bad ? 1 : 0);
