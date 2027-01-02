// Beeldinstellingen: wat de speler kan kiezen, wat dat in de kwaliteitsgegevens (q) verandert, en het scherm ervoor.
// Een nieuw effect krijgt hier een regel in OPTIONS: `name`, uitleg in `hint` en per keuze welke velden van q veranderen. `later` = werkt pas vanaf de volgende race, `when` = alleen te zien als dit waar is, `keep` = blijft staan als de speler een andere beeldstand kiest.
export const live = { sound: '' }; // wat het geluid nu doet, ingevuld door main.js
export const OPTIONS = [
  { group: 'Snelheid' },
  { key: 'fps', name: 'Beelden per seconde', hint: 'Gelijkmatig zoekt het hoogste tempo zonder schokken. Een grens houdt je telefoon koeler', pick: [['Gelijkmatig', { fps: 0, even: true }], ['Vrij', { fps: 0, even: false }], ['30', { fps: 30, even: false }], ['60', { fps: 60, even: false }], ['120', { fps: 120, even: false }]] },
  { key: 'auto', name: 'Automatisch bijregelen', hint: 'Verlaagt de resolutie als het spel te traag wordt', pick: [['Uit', { auto: false }], ['Aan', { auto: true }]] },
  { key: 'mp', name: 'Resolutie', hint: 'Scheelt het meest', pick: [['Laag', { mp: 0.33 }], ['Gewoon', { mp: 0.55 }], ['Scherp', { mp: 0.9 }], ['Extra scherp', { mp: 1.3 }], ['Hoogste', { mp: 2.1 }]] },
  { key: 'uhd', name: '4K', when: () => bigScreen(), hint: 'Vier keer zoveel beeldpunten als full hd, dus veel trager. Voor een groot scherm met een sterke videokaart. Gaat boven Resolutie', pick: [['Uit', { uhd: false }], ['Aan', { uhd: true }]] },
  { key: 'up', name: 'Slim opschalen', hint: 'Rekent minder beeldpunten uit en verscherpt het resultaat', pick: [['Uit', { up: 1 }], ['Licht', { up: 0.8 }], ['Sterk', { up: 0.65 }]] },
  { group: 'Weer' },
  { key: 'storm', name: 'Zandstorm', keep: true, hint: 'Trekt soms tijdens een race over de baan', pick: [['Uit', { storm: false }], ['Aan', { storm: true }]] },
  { key: 'gale', name: 'Orkaan', keep: true, hint: 'Op de strandbaan: rukwinden, hoge golven, buigende palmen en een waterhoos met brokstukken op de weg. In een kamer beslist de host', pick: [['Uit', { gale: false }], ['Aan', { gale: true }]] },
  { key: 'flakes', name: 'Sneeuwval', keep: true, hint: 'Op de sneeuwbaan', pick: [['Uit', { flakes: 0 }], ['Weinig', { flakes: 260 }], ['Gewoon', { flakes: 520 }], ['Veel', { flakes: 1400 }]] },
  { key: 'ash', name: 'As en vonken', keep: true, hint: 'Op het vulkaaneiland', pick: [['Uit', { ash: 0 }], ['Weinig', { ash: 200 }], ['Gewoon', { ash: 450 }], ['Veel', { ash: 1200 }]] },
  { key: 'fume', name: 'Vulkaanrook', keep: true, hint: 'Rook uit de krater en damp boven lava en bronnen', pick: [['Uit', { fume: 0 }], ['Weinig', { fume: 0.45 }], ['Veel', { fume: 1 }]] },
  { key: 'erupt', name: 'Uitbarsting', keep: true, hint: 'Op het vulkaaneiland, een keer per race. Brokstukken veranderen de weg. In een kamer beslist de host', pick: [['Uit', { erupt: false }], ['Aan', { erupt: true }]] },
  { key: 'steam', name: 'Stoom van geisers', keep: true, hint: 'In de Ketelvallei: damp boven bronnen en meer, en wolken stoom bij elke uitbarsting. Het water blijft altijd te zien', pick: [['Uit', { steam: 0 }], ['Weinig', { steam: 0.45 }], ['Veel', { steam: 1 }]] },
  { key: 'rain', name: 'Regen', keep: true, hint: 'Bij onweer en in de orkaan. De natte baan blijft', pick: [['Uit', { rain: 0 }], ['Weinig', { rain: 700 }], ['Gewoon', { rain: 1600 }], ['Veel', { rain: 3500 }]] },
  { key: 'bolt', name: 'Bliksem', keep: true, hint: 'Zacht: rustig oplichten zonder felle flitsen', pick: [['Uit', { bolt: 0 }], ['Zacht', { bolt: 1 }], ['Vol', { bolt: 2 }]] },
  { group: 'Licht en camera' },
  { key: 'lamps', name: 'Koplampen', hint: 'Hoeveel wagens in het donker echt de weg verlichten', pick: [['3 wagens', { lamps: 3, beams: false }], ['5 wagens', { lamps: 5, beams: true }], ['8 wagens', { lamps: 8, beams: true }]] },
  { key: 'shadow', name: 'Schaduwen', hint: 'Van wagens en decor in de buurt', pick: [['Uit', { shadow: 0, box: 22 }], ['Grof', { shadow: 512, box: 22 }], ['Gewoon', { shadow: 1024, box: 28 }], ['Scherp', { shadow: 2048, box: 28 }], ['Ver', { shadow: 2048, box: 42 }]] },
  { key: 'ao', name: 'Diepteschaduw', hint: 'Donkere hoeken en randen onder wagens', pick: [['Uit', { ao: false }], ['Aan', { ao: true }]] },
  { key: 'light', name: 'Zonlicht in het stof', hint: 'Zonnebundels en schaduwen in de lucht. Fijn rekent in kleinere stappen', pick: [['Uit', { light: 0 }], ['Zuinig', { light: 1 }], ['Gewoon', { light: 2 }], ['Fijn', { light: 3 }]] },
  { key: 'bounce', name: 'Weerkaatst licht', hint: 'Rotsen en grond kleuren de schaduw. Wisselt in het hoofdmenu', pick: [['Uit', { bounce: false }], ['Aan', { bounce: true }]] },
  { key: 'mirror', name: 'Spiegelingen', hint: 'Rotsen, wagens en vuur in water, natte modder en ijs', pick: [['Uit', { mirror: 0 }], ['Water en ijs', { mirror: 1 }], ['Ook in de lak', { mirror: 2 }]] },
  { key: 'surf', name: 'Zee', hint: 'Op de strandbaan. Vol: slierten schuim, spiegelend nat zand en meeuwen', pick: [['Eenvoudig', { surf: false }], ['Vol', { surf: true }]] },
  { key: 'mist', name: 'Nevel van watervallen', keep: true, hint: 'In het Nevelwoud: waaiende druppels, spetters en een regenboog', pick: [['Uit', { mist: 0 }], ['Weinig', { mist: 0.4 }], ['Veel', { mist: 1 }]] },
  { key: 'cloud', name: 'Wolken', keep: true, hint: 'Op Hemelkam en Hemelvlucht. Hoger: meer flarden, fijnere wolken bij de sprongen en meer wagens met een wolkspoor. Bepaalt ook hoe fijn de waterhoos op Schuimkust is', pick: [['Uit', { cloud: 0 }], ['Eenvoudig', { cloud: 1 }], ['Gewoon', { cloud: 2 }], ['Vol', { cloud: 3 }]] },
  { key: 'air', name: 'Luchtverstrooiing', hint: 'Op de bergbaan: hemel en verte berekend zoals zonlicht echt door de lucht valt. Wisselt in het hoofdmenu', pick: [['Uit', { air: false }], ['Aan', { air: true }]] },
  { key: 'glow', name: 'Gloed en zonnestralen', pick: [['Uit', { glow: false }], ['Aan', { glow: true }]] },
  { key: 'blur', name: 'Bewegingsonscherpte', pick: [['Uit', { blur: 0 }], ['Eenvoudig', { blur: 1 }], ['Per wagen', { blur: 2 }]] },
  { key: 'lens', name: 'Spatten op de camera', hint: 'Modder, water en regen op de lens', pick: [['Uit', { lens: 0 }], ['Weinig', { lens: 0.45 }], ['Veel', { lens: 1 }]] },
  { key: 'msaa', name: 'Randen verzachten', hint: 'Gewoon kost bijna niets. Extra tekent randen vier keer zo fijn. Rustig telt beelden bij elkaar op: ook minder geflikker in de verte, wel iets zachter', pick: [['Uit', { msaa: 0, edge: false, taa: false }], ['Gewoon', { msaa: 0, edge: true, taa: false }], ['Extra', { msaa: 4, edge: false, taa: false }], ['Rustig', { msaa: 0, edge: false, taa: true }]] },
  { key: 'coat', name: 'Glanzende lak', later: true, pick: [['Uit', { coat: false }], ['Aan', { coat: true }]] },
  { group: 'Wereld' },
  { key: 'dust', name: 'Stof, rook en modder', pick: [['Minimaal', { rate: 0.2, parts: 400 }], ['Weinig', { rate: 0.5, parts: 650 }], ['Gewoon', { rate: 0.75, parts: 1200 }], ['Veel', { rate: 1, parts: 2200 }]] },
  { key: 'slip', name: 'Luchtstrepen', hint: 'Bij slipstreamen. De extra snelheid blijft altijd werken', pick: [['Uit', { slip: false }], ['Aan', { slip: true }]] },
  { key: 'heat', name: 'Boostbalk', hint: 'Vuur bij opwarmen, stoom en druppels bij afkoelen', pick: [['Eenvoudig', { heat: false }], ['Vuur en stoom', { heat: true }]] },
  { key: 'blast', name: 'Explosies', hint: 'Zwaar: vuur verlicht de omgeving, met vonkenregens en lange rookpluimen', pick: [['Gewoon', { blast: false }], ['Zwaar', { blast: true }]] },
  { key: 'lod', name: 'Terrein', pick: [['Grof', { lod: 0.5, fine: false }], ['Gewoon', { lod: 0.8, fine: false }], ['Fijn', { lod: 1.2, fine: true }], ['Heel fijn', { lod: 1.5, fine: true }]] },
  { key: 'car', name: 'Voertuigen in detail', hint: 'Tot welke afstand andere wagens hun fijne vorm houden. Je eigen wagen is altijd fijn', pick: [['Dichtbij', { car: 5, mid: 14 }], ['Gewoon', { car: 8, mid: 28 }], ['Ver', { car: 18, mid: 60 }], ['Heel ver', { car: 40, mid: 120 }]] },
  { key: 'photo', name: 'Fototexturen', hint: 'Echte foto\'s van rots, grond en modder. Wisselt in het hoofdmenu', pick: [['Uit', { photo: false }], ['Aan', { photo: true }]] },
  { key: 'scan', name: 'Gescande rotsen', hint: 'Losse rotsen uit de echte wereld. Wisselt in het hoofdmenu', pick: [['Uit', { scan: false }], ['Aan', { scan: true }]] },
  { key: 'flora', name: 'Echte beplanting', hint: 'Planten en bomen uit de echte wereld, op alle banen. Wisselt in het hoofdmenu', pick: [['Uit', { flora: false }], ['Aan', { flora: true }]] },
  { key: 'view', name: 'Zicht op stenen en planten', pick: [['Dichtbij', { view: 0.6 }], ['Gewoon', { view: 0.8 }], ['Ver', { view: 1.4 }]] },
  { key: 'folk', name: 'Publiek', pick: [['Uit', { folk: false }], ['Aan', { folk: true }]] },
  { group: 'Geluid' },
  { key: 'speakers', name: 'Luidsprekers', keep: true, hint: () => `Automatisch kiest 5.1 surround als je apparaat zes kanalen aanbiedt, anders stereo. ${live.sound}`, pick: [['Automatisch', { stereo: false }], ['Stereo', { stereo: true }]] },
];
// Heeft dit scherm genoeg beeldpunten voor 4K? De schaal van het systeem geeft soms 3839,5, vandaar de marge.
export const is4K = (w, h, dpr) => Math.max(w, h) * dpr >= 3800 && Math.min(w, h) * dpr >= 1500;
const bigScreen = () => is4K(screen.width, screen.height, devicePixelRatio || 1);
export const MP4K = 8.3; // 3840 x 2160, in miljoen beeldpunten
const REAL = OPTIONS.filter((o) => o.key), byKey = Object.fromEntries(REAL.map((o) => [o.key, o]));
export const FIELDS = [...new Set(REAL.flatMap((o) => o.pick.flatMap(([, set]) => Object.keys(set))))];
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches; // wie minder beweging wil, krijgt geen felle flitsen
// Vult een kwaliteitsstand aan met de velden die hij niet zelf noemt
export const complete = (b) => ({ stereo: false, air: true, cloud: b.high ? 3 : b.label === 'laag' ? 1 : 2, fps: 0, even: true, auto: true, up: 1, uhd: false, edge: !b.msaa, taa: false, glow: true, folk: true, storm: true, gale: true, erupt: true, ash: b.high ? 1200 : b.label === 'laag' ? 200 : 450, fume: b.label === 'laag' ? 0.45 : 1, steam: b.label === 'laag' ? 0.45 : 1, rain: b.high ? 3500 : b.label === 'laag' ? 700 : 1600, bolt: calm ? 1 : 2, lamps: b.high ? 8 : b.label === 'laag' ? 3 : 5, beams: b.label !== 'laag', blur: b.film ? 2 : 1, slip: !calm, lens: b.label === 'laag' ? 0.45 : 1, ao: !!b.film, light: b.film ? (b.high ? 3 : 2) : 0, ...(b.high ? { car: 18, mid: 60 } : b.label === 'laag' ? { car: 5, mid: 14 } : { car: 8, mid: 28 }), coat: b.high, photo: b.label !== 'laag', scan: b.label !== 'laag', bounce: true, mirror: b.film ? 2 : b.label === 'laag' ? 0 : 1, blast: b.label !== 'laag', surf: b.label !== 'laag', mist: b.label === 'laag' ? 0.4 : 1, flora: b.label !== 'laag', heat: b.label !== 'laag' && !calm, ...b, fine: b.fine ?? !b.lite });
export const chosen = (o, q) => o.pick.findIndex(([, set]) => Object.entries(set).every(([k, v]) => q[k] === v));
// own = eigen keuzes, bewaard als { sleutel: naam van de keuze }. Onbekende of verouderde keuzes tellen niet mee.
export function withOwn(base, own) { const q = { ...base }; for (const [k, n] of Object.entries(own)) { const p = byKey[k]?.pick.find((x) => x[0] === n); if (p) Object.assign(q, p[1]); } return q; }
export function readOwn(text) { try { const o = JSON.parse(text || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } }

// Wat overblijft bij het kiezen van een andere stand, en hoeveel de speler buiten het weer zelf heeft aangepast
export const kept = (own) => Object.fromEntries(Object.entries(own).filter(([k]) => byKey[k]?.keep));
export const changes = (own) => Object.keys(own).filter((k) => !byKey[k]?.keep).length;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
// Het scherm zelf. get() geeft { q, own, preset }, onPreset(naam) en onPick(sleutel, keuze) voeren een keuze uit, onClose() bij sluiten.
export class SettingsPanel {
  constructor(root, { presets, get, onPreset, onPick, onClose }) {
    Object.assign(this, { root, presets, get, onPreset, onPick, onClose }); this.list = root.querySelector('.rows'); this.fps = root.querySelector('.nu');
    root.querySelector('.dicht').onclick = () => this.close();
    // toetsen horen hier bij de knoppen en niet bij het spel erachter
    root.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Escape') { e.preventDefault(); this.close(); } });
  }
  get open() { return !this.root.hidden; }
  show() { this.back = document.activeElement; this.root.hidden = false; this.draw(); this.root.scrollTop = 0; this.root.querySelector('.dicht').focus(); }
  close() { this.root.hidden = true; this.onClose(); this.back?.focus?.(); }
  row(name, hint, picks, on) {
    const r = el('div', 'row'), t = el('div', 'naam', name), b = el('div', 'keus'); if (hint) t.append(el('small', '', hint)); b.setAttribute('role', 'radiogroup'); b.setAttribute('aria-label', name);
    for (const [label, checked] of picks) { const k = el('button', '', label); k.setAttribute('role', 'radio'); k.setAttribute('aria-checked', !!checked); k.onclick = () => { on(label); this.draw(); [...this.root.querySelectorAll('.keus')].find((x) => x.getAttribute('aria-label') === name)?.querySelector('[aria-checked=true]')?.focus(); }; b.append(k); }
    r.append(t, b); return r;
  }
  draw() {
    const { q, own, preset } = this.get(), top = this.root.scrollTop, names = Object.values(this.presets), changed = changes(own);
    this.list.replaceChildren(this.row('Beeldkwaliteit', changed ? 'Met eigen aanpassingen hieronder. Kies een stand om ze te wissen' : 'Zet alles hieronder in een keer, behalve weer en geluid', names.map((n) => [n, !changed && n === this.presets[preset]]), (n) => this.onPreset(Object.keys(this.presets).find((k) => this.presets[k] === n))),
      ...OPTIONS.filter((o) => !o.when || o.when() || chosen(o, q) > 0).map((o) => { if (o.group) return el('h3', '', o.group); const c = chosen(o, q); return this.row(o.name, o.later ? 'Werkt vanaf de volgende race' : typeof o.hint === 'function' ? o.hint() : o.hint, o.pick.map(([n], i) => [n, i === c]), (n) => this.onPick(o.key, n)); }));
    this.root.scrollTop = top;
  }
}
